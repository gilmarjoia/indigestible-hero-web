/**
 * EstomagoModule.js — Bioma 03: Estômago (câmara + lago de ácido)
 *
 * Implementação (2026-12-17) a partir da arte conceito do usuário:
 * câmara muscular enorme vermelho/laranja, lago de ácido gástrico
 * amarelo borbulhante e plataformas orgânicas flutuantes sobre o
 * ácido. Nova mecânica: pular entre plataformas para não cair no
 * ácido. Identidade própria — sem dentes/gengiva/língua da Boca,
 * sem túnel muscular do Esôfago.
 *
 * Arquitetura igual aos biomas aprovados: cenário como GEOMETRIA
 * REAL DO MUNDO ao longo do traçado (curvas/morros), texturas
 * desenhadas fixas no mundo (uv.v = distância, offset zero),
 * movimento só da câmera avançando + animação orgânica. Nada de
 * plano preso à câmera, shader de fluxo ou padrão radial.
 *
 * PLATAFORMAS (mecânica principal): sequência determinística gerada
 * na entrada do bioma (âncora = z da transição), com restrições de
 * justiça verificáveis (ver getStats): vão máximo entre bordas,
 * degrau máximo de altura e troca máxima de faixa por pulo — tudo
 * bem dentro do alcance do pulo existente (vy=8, g=18: 0,89 s no ar,
 * ápice 1,78 m; a 13,8–17,3 m/s da fase, alcance horizontal de
 * 12–15 m). Tipos legíveis ANTES de pousar: segura (topo rosado),
 * móvel (aro dourado, balança lateral), sobe/desce, desabando
 * (topo pálido rachado, treme e afunda após o toque) e opcional que
 * some (rota de moedas, nunca o caminho principal). Plataformas de
 * recuperação largas a cada ~7 pulos. Cair no ácido = game over
 * existente (morte instantânea, sem vidas).
 *
 * Obstáculos dos chunks (acidJet/foodDebris/barrier) são remapeados
 * em Biomes.js: gêiser com aviso, detrito caindo com sombra e pilha
 * de detritos. Moedas do módulo marcam o caminho seguro sobre as
 * plataformas e em arco sobre alguns vãos.
 */
import * as THREE from 'three';
import { getEstomagoSceneTexture } from '../sprites/index.js';
import { getCoinMaterial } from '../entities/Coin.js';
import {
    trackCenterX, trackElevationY, trackHeading,
} from '../world/TrackPath.js';

const TAU = Math.PI * 2;
const ACID_Y = -1.55;          // superfície do ácido (altura lógica)
const ACID_DEATH_Y = -0.9;     // centro do jogador tocando o ácido
const PLATFORM_THICKNESS = 1.15;
const LANES = [-2, 0, 2];

const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const wrap = (v, span) => ((v % span) + span) % span;
const hash = n => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
};

/** RNG determinístico (mulberry32) — layout igual em toda corrida. */
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Gera a sequência de plataformas do Estômago (s = distância desde a
 * entrada do bioma). Restrições de justiça embutidas: vão entre
 * bordas de 5,2–6,4 m com borda→borda distante ≥ 20 m (o arco
 * natural pousa com pista restante), degrau de topo ≤ 0,35 m,
 * troca de faixa ≤ 1 por
 * pulo, recuperação larga a cada ~7 plataformas. Exportado para a
 * verificação de alcançabilidade ler os números reais.
 */
export function generateEstomagoLayout(seed = 20261217, length = 640) {
    const rng = mulberry32(seed);
    const platforms = [];
    const coins = [];
    let id = 0;
    const add = (s, laneIdx, halfW, halfL, top, type) => {
        const p = {
            id: id++, s, laneIdx, laneX: LANES[laneIdx],
            halfW, halfL, top, type,
            phase: rng() * TAU,
            state: 'idle', stateT: 0, sink: 0,
        };
        platforms.push(p);
        return p;
    };

    // Entrada segura: plataforma larga cobrindo as 3 faixas e
    // LONGA (s 0–22; a âncora fica 4 m antes da fronteira, então
    // ela cobre de 4 m antes até 18 m DEPOIS da fronteira).
    // Bug do usuário: sair do Esôfago pulando e cair direto no
    // ácido — o pulo a ~17 m/s viaja até ~15 m, e a plataforma
    // antiga terminava 8 m depois da fronteira (overshoot). Com
    // 18 m, qualquer arco que cruze a fronteira pousa nela, e
    // quem entra correndo/deslizando tem ~1 s de respiro antes
    // do primeiro vão.
    let prev = add(11, 1, 3.5, 11, 0, 'safe');
    // Linha de boas-vindas na plataforma de entrada: o caminho
    // de moedas começa ensinando por onde ir.
    for (const ds of [-6, -3, 0, 3, 6]) {
        coins.push({ s: 11 + ds, laneX: 0, y: 0.85, taken: false, kind: 'entry' });
    }
    let laneIdx = 1;
    let top = 0;
    const typeCycle = [
        'safe', 'safe', 'moving', 'safe', 'rising', 'safe',
        'collapsing', 'safe', 'safe', 'moving', 'safe', 'rising',
    ];
    let step = 0;
    while (prev.s < length) {
        step++;
        const recovery = step % 7 === 0;
        const type = recovery ? 'safe' : typeCycle[step % typeCycle.length];
        // Plataformas LONGAS (14,8–16,4 m) com vão de 5,2–6,4 m.
        // Correção 2026-12-19 (relato do usuário: "pulei na
        // plataforma e não tinha como desviar do ácido"): com o
        // layout anterior (plataforma de ~11 m, vão de ~4 m), o
        // arco NATURAL do pulo — decolar na borda, como o jogo
        // ensina — pousava no fim da plataforma seguinte ou além
        // dela: a 17,3 m/s (fim da fase, alcance 15,4 m) 5 de 29
        // transições caíam no ácido e a pista restante mínima era
        // negativa; a 15,5 m/s sobravam 0,56 m para o próximo
        // pulo. Agora borda→borda distante ≥ 20 m: decolando na
        // borda a 17,3 m/s pousa-se com ≥ 4,6 m de pista restante,
        // e decolando até 5 m ANTES da borda a 13,8 m/s ainda se
        // pousa dentro da próxima. Correr sem pular cai no ácido.
        const halfL = type === 'collapsing' ? 8.6 : 7.4 + rng() * 0.8;
        const gap = 5.2 + rng() * 1.2;
        const dz = prev.halfL + gap + halfL;
        const s = prev.s + dz;
        if (recovery) {
            laneIdx = 1;
        } else {
            laneIdx = Math.min(2, Math.max(0,
                laneIdx + (rng() < 0.38 ? (rng() < 0.5 ? -1 : 1) : 0)));
        }
        top = Math.min(0.7, Math.max(-0.05,
            top + (rng() - 0.5) * 0.6));
        if (Math.abs(top - prev.top) > 0.35) {
            top = prev.top + Math.sign(top - prev.top) * 0.35;
        }
        // Largura: a plataforma cobre a faixa dela E a vizinha
        // (halfW 2,35). Antes (1,3) ela cobria uma faixa só: um
        // obstáculo na faixa da plataforma não tinha desvio —
        // trocar de faixa era cair no ácido e pular por cima
        // pousava além da plataforma. Agora desviar continua
        // sobre a plataforma, e o ácido continua dos lados.
        const halfW = recovery ? 3.4 : (type === 'moving' ? 2.2 : 2.35);
        const p = add(s, laneIdx, halfW, halfL, top, type);

        // Consome os mesmos sorteios do layout antigo de moedas:
        // as plataformas validadas ficam byte a byte iguais, só
        // as moedas mudam.
        rng(); rng();
        // Caminho de moedas (2026-12-27, pedido do Gilmar):
        // linha sobre a plataforma na faixa dela + arco sobre
        // TODO vão, desenhando o pulo de uma plataforma à outra.
        // O arco nasce sobre a plataforma anterior e pousa sobre
        // a seguinte — seguir as moedas nunca aponta para o
        // ácido. Densidade ~0,33/m, igual aos biomas de chunk.
        for (const ds of [-4.5, 0, 4.5]) {
            coins.push({
                s: s + ds, laneX: p.laneX, y: top + 0.85,
                taken: false, kind: 'platform',
            });
        }
        const arcFrom = prev.s + prev.halfL - 1.5;
        const arcTo = s - halfL + 1.5;
        for (let k = 0; k < 4; k++) {
            const t = 0.2 + k * 0.2;
            coins.push({
                s: arcFrom + (arcTo - arcFrom) * t,
                laneX: prev.laneX + (p.laneX - prev.laneX) * t,
                y: Math.max(prev.top, top) + 0.85
                    + Math.sin(Math.PI * t) * 0.95,
                taken: false, kind: 'arc',
            });
        }
        // Plataforma opcional que some, ao lado do caminho, com
        // moedas: risco/recompensa, nunca obrigatória. Só quando
        // o caminho principal está numa faixa lateral (a opcional
        // fica na lateral oposta, longe da plataforma larga —
        // com o caminho no centro ela se sobrepunha ao suporte).
        if (step % 4 === 2 && !recovery && laneIdx !== 1) {
            const sideIdx = laneIdx === 0 ? 2 : 0;
            const opt = add(s + 4.5, sideIdx, 1.15, 3.0,
                Math.min(0.85, top + 0.25), 'vanish');
            for (let k = -2; k <= 2; k++) {
                coins.push({
                    s: opt.s + k * 1.4, laneX: opt.laneX,
                    y: opt.top + 0.85, taken: false, kind: 'vanish',
                });
            }
        }
        prev = p;
    }
    return { platforms, coins };
}

/** Números de justiça do layout (vão/degrau/faixa máximos). */
export function estomagoLayoutStats(layout) {
    const main = layout.platforms
        .filter(p => p.type !== 'vanish')
        .sort((a, b) => a.s - b.s);
    let maxGap = 0;
    let maxTopStep = 0;
    let maxLaneShift = 0;
    let minEdgeToFar = Infinity;
    for (let i = 1; i < main.length; i++) {
        const a = main[i - 1];
        const b = main[i];
        maxGap = Math.max(maxGap, (b.s - b.halfL) - (a.s + a.halfL));
        // Borda de decolagem → borda distante da próxima: precisa
        // superar o alcance do pulo na velocidade máxima da fase
        // (17,33 m/s × 0,889 s ≈ 15,4 m) com pista de sobra.
        minEdgeToFar = Math.min(minEdgeToFar,
            (b.s + b.halfL) - (a.s + a.halfL));
        maxTopStep = Math.max(maxTopStep, Math.abs(b.top - a.top));
        maxLaneShift = Math.max(maxLaneShift,
            Math.abs(b.laneIdx - a.laneIdx));
    }
    const counts = {};
    for (const p of layout.platforms) {
        counts[p.type] = (counts[p.type] || 0) + 1;
    }
    return {
        platforms: layout.platforms.length,
        mainPlatforms: main.length,
        coins: layout.coins.length,
        counts,
        maxGap: +maxGap.toFixed(2),
        maxTopStep: +maxTopStep.toFixed(2),
        maxLaneShift,
        minEdgeToFar: +minEdgeToFar.toFixed(2),
        // Pista restante após pousar decolando na borda a
        // 17,33 m/s (alcance ≈ 15,4 m).
        minLandingRunway: +(minEdgeToFar - 15.4).toFixed(2),
    };
}

export class EstomagoModule {
    constructor(scene) {
        this.group = new THREE.Group();
        this.group.visible = false;
        scene.add(this.group);

        this.active = false;
        // Mecânica (suporte/ácido/moedas) separada do VISUAL: na
        // transição suave o módulo é pré-ativado à frente da
        // fronteira só para ser visto através da passagem — a
        // física de plataforma/ácido só liga ao cruzar.
        this.mechanicsActive = false;
        this._time = 0;
        this._dummy = new THREE.Object3D();
        this._anchorZ = 0;
        this._layout = generateEstomagoLayout();
        this._acidDead = false;
        // Ligados pelo main.js: jogador + callbacks de moeda/ácido.
        this.playerRef = null;
        this.onCoin = null;
        this.onAcidDeath = null;
        // Ímã de Moedas (power-up): () → { active, radius }.
        this.magnetState = null;
        this.isPlaying = null;
        // Hazards de chunk ativos (gêiser/detrito/pilha), ligados
        // pelo main: () → [{ type, laneX, z }] em coordenadas de
        // pista. Moeda na faixa do hazard apaga (2026-12-30).
        this.hazardProvider = null;

        this._buildChamber();
        this._buildAcid();
        this._buildOpening();
        this._buildPlatforms();
        this._buildCoins();
        this._buildBubbles();
        this._buildFood();
        this._buildSideGeysers();
        this._buildAcidFalls();
        this._buildSplashes();
    }

    // ─── Câmara muscular enorme ────────────────────────────────
    static WALL_TILE = 34;
    static WALL_NEAR = -16;
    static WALL_LENGTH = 155;
    static CENTER_Y = 2.8;
    static RADIUS_X = 10.6;
    static RADIUS_Y = 6.9;

    _buildChamber() {
        const cols = 48;
        const rows = 120;
        this._wallCols = cols;
        this._wallRows = rows;
        const positions = new Float32Array((rows + 1) * (cols + 1) * 3);
        const uvs = new Float32Array((rows + 1) * (cols + 1) * 2);
        const indices = [];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const a = r * (cols + 1) + c;
                const b = a + cols + 1;
                indices.push(a, a + 1, b, b, a + 1, b + 1);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position',
            new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('uv',
            new THREE.BufferAttribute(uvs, 2).setUsage(THREE.DynamicDrawUsage));
        geo.setIndex(indices);
        this._wallTex = getEstomagoSceneTexture('chamberWall');
        this.chamber = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            map: this._wallTex, fog: false, side: THREE.DoubleSide,
        }));
        this.chamber.name = 'estomago-chamber';
        this.chamber.frustumCulled = false;
        this.group.add(this.chamber);
    }

    _updateChamber(playerZ) {
        const cols = this._wallCols;
        const rows = this._wallRows;
        const pos = this.chamber.geometry.attributes.position.array;
        const uv = this.chamber.geometry.attributes.uv.array;
        for (let r = 0; r <= rows; r++) {
            const localZ = EstomagoModule.WALL_NEAR
                + (r / rows) * EstomagoModule.WALL_LENGTH;
            const wz = playerZ + localZ;
            const cx = trackCenterX(wz);
            const ey = trackElevationY(wz);
            const taper = 1 - 0.12 * smooth((localZ - 35) / 95);
            // Respiração da câmara ancorada na distância (sem deriva
            // de relógio): a parede ondula devagar ao avançar.
            const breathe = Math.sin(wz * (TAU / 47) - playerZ * (TAU / 160)) * 0.012;
            for (let c = 0; c <= cols; c++) {
                const i = r * (cols + 1) + c;
                const u = c / cols;
                const ang = u * TAU;
                const radius = taper * (1 + breathe
                    + Math.sin(wz * 0.21 + ang * 3) * 0.045
                    + Math.sin(wz * 0.09 - ang * 2 + 1.9) * 0.035
                    + Math.sin(ang * 7 + Math.sin(wz * 0.12) * 1.6) * 0.022);
                pos[i * 3] = cx + Math.sin(ang) * EstomagoModule.RADIUS_X * radius;
                pos[i * 3 + 1] = ey + EstomagoModule.CENTER_Y
                    + Math.cos(ang) * EstomagoModule.RADIUS_Y * radius;
                pos[i * 3 + 2] = wz;
                uv[i * 2] = u;
                uv[i * 2 + 1] = wz / EstomagoModule.WALL_TILE;
            }
        }
        this.chamber.geometry.attributes.position.needsUpdate = true;
        this.chamber.geometry.attributes.uv.needsUpdate = true;
    }

    // ─── Lago de ácido ─────────────────────────────────────────
    static ACID_TILE = 7;
    static ACID_LENGTH = 185;

    _buildAcid() {
        this._acidTex = getEstomagoSceneTexture('acid').clone();
        this._acidTex.needsUpdate = true;
        const cols = 20;
        const rows = 100;
        this._acidCols = cols;
        this._acidRows = rows;
        const positions = new Float32Array((rows + 1) * (cols + 1) * 3);
        const uvs = new Float32Array((rows + 1) * (cols + 1) * 2);
        const indices = [];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const a = r * (cols + 1) + c;
                const b = a + cols + 1;
                indices.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position',
            new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('uv',
            new THREE.BufferAttribute(uvs, 2).setUsage(THREE.DynamicDrawUsage));
        geo.setIndex(indices);
        this.acid = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            map: this._acidTex, fog: false,
        }));
        this.acid.name = 'estomago-acid-lake';
        this.acid.frustumCulled = false;
        this.group.add(this.acid);
    }

    _updateAcid(playerZ) {
        const cols = this._acidCols;
        const rows = this._acidRows;
        const pos = this.acid.geometry.attributes.position.array;
        const uv = this.acid.geometry.attributes.uv.array;
        for (let r = 0; r <= rows; r++) {
            const localZ = -14 + (r / rows) * EstomagoModule.ACID_LENGTH;
            const wz = playerZ + localZ;
            const cx = trackCenterX(wz);
            const ey = trackElevationY(wz);
            for (let c = 0; c <= cols; c++) {
                const i = r * (cols + 1) + c;
                const u = c / cols;
                const x = -9.5 + u * 19;
                // Ondulação do lago presa ao mundo + respiro leve.
                const wave = Math.sin(wz * 0.55 + x * 0.5) * 0.045
                    + Math.sin(wz * 1.15 - x * 0.8 + this._time * 1.6) * 0.028;
                pos[i * 3] = cx + x;
                pos[i * 3 + 1] = ey + ACID_Y + wave;
                pos[i * 3 + 2] = wz;
                uv[i * 2] = u * 5.0;
                uv[i * 2 + 1] = wz / EstomagoModule.ACID_TILE;
            }
        }
        this.acid.geometry.attributes.position.needsUpdate = true;
        this.acid.geometry.attributes.uv.needsUpdate = true;
        // Textura travada no mundo (offset = distância / tile).
        this._acidTex.offset.y = (playerZ / EstomagoModule.ACID_TILE) % 1;
    }

    _buildOpening() {
        this.opening = new THREE.Mesh(
            new THREE.PlaneGeometry(30, 22),
            new THREE.MeshBasicMaterial({
                map: getEstomagoSceneTexture('opening'), fog: false,
            }),
        );
        this.opening.name = 'estomago-deep-opening';
        this.opening.frustumCulled = false;
        this.group.add(this.opening);
    }

    _updateOpening(playerZ) {
        const z = playerZ + 56;
        this.opening.position.set(
            trackCenterX(z), trackElevationY(z) + 2.6, z);
        this.opening.rotation.set(0, Math.PI + trackHeading(z), 0);
    }

    // ─── Plataformas flutuantes ────────────────────────────────
    /**
     * Geometria da plataforma em coordenadas LOCAIS normalizadas
     * (x/z em −1..1, y em −0,5..0,5), subdividida ao longo do
     * comprimento (24 fileiras) para poder ser DEFORMADA seguindo
     * a elevação e o centro do traçado (ver _deformPlatform).
     *
     * Correção 2026-12-20 (relato do usuário: "pulei em uma
     * plataforma, mas fiquei dentro dela"): a plataforma era um
     * cilindro PLANO posicionado na elevação do CENTRO dela,
     * enquanto o jogador segue a elevação do traçado na posição
     * DELE. Numa plataforma de ~15–17 m sobre um morro
     * (inclinação até 0,25 m/m), os pés ficavam até ~1,9 m
     * ABAIXO do topo visual numa ponta (dentro da plataforma) e
     * flutuando ~1,8 m acima na outra — 23 das 35 plataformas
     * afundavam mais de 0,30 m em algum ponto. O topo visual
     * agora é o topo lógico em todo o comprimento.
     *
     * O contorno do topo é uma superelipse (|x|⁴+|z|⁴=1): quase
     * retangular com cantos arredondados, e o suporte
     * (supportAt) usa a MESMA equação — antes o suporte era um
     * retângulo maior que a elipse visual, então nas faixas
     * laterais o jogador corria apoiado metros além da borda
     * visível e o pulo saía "de dentro"/depois da plataforma.
     */
    _platformGeometry() {
        const NZ = 24, NX = 8;
        const positions = [];
        const uvs = [];
        const topIdx = [], sideIdx = [], bottomIdx = [];
        const wobble = (x, z) => {
            const r = Math.sqrt(x * x + z * z);
            if (r < 0.01) return 1;
            const ang = Math.atan2(z, x);
            // Ondulação orgânica pequena (≤2%): a borda visual
            // tem que continuar sendo a borda do suporte.
            return 1 + Math.sin(ang * 3 + 1.2) * 0.012
                + Math.sin(ang * 5 - 0.6) * 0.008;
        };
        // Grade do topo (superelipse).
        for (let iz = 0; iz <= NZ; iz++) {
            const z = -1 + 2 * iz / NZ;
            const w = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z), 4)), 0.25);
            for (let ix = 0; ix <= NX; ix++) {
                const x = (-1 + 2 * ix / NX) * w;
                positions.push(x * wobble(x, z), 0.5, z);
                uvs.push((x + 1) / 2, (z + 1) / 2);
            }
        }
        const gridAt = (iz, ix) => iz * (NX + 1) + ix;
        for (let iz = 0; iz < NZ; iz++) {
            for (let ix = 0; ix < NX; ix++) {
                const a = gridAt(iz, ix), b = gridAt(iz, ix + 1);
                const c = gridAt(iz + 1, ix), d = gridAt(iz + 1, ix + 1);
                topIdx.push(a, c, b, b, c, d);
            }
        }
        // Contorno do topo, em ordem, para a lateral e a base.
        const loop = [];
        for (let ix = 0; ix <= NX; ix++) loop.push(gridAt(0, ix));
        for (let iz = 1; iz <= NZ; iz++) loop.push(gridAt(iz, NX));
        for (let ix = NX - 1; ix >= 0; ix--) loop.push(gridAt(NZ, ix));
        for (let iz = NZ - 1; iz >= 1; iz--) loop.push(gridAt(iz, 0));
        // Lateral: do contorno do topo até a base afunilada.
        const sideStart = positions.length / 3;
        loop.forEach((vi, i) => {
            const x = positions[vi * 3], z = positions[vi * 3 + 2];
            positions.push(x, 0.5, z);
            uvs.push(i / loop.length * 4, 1);
            positions.push(x * 0.78, -0.5, z * 0.86);
            uvs.push(i / loop.length * 4, 0);
        });
        for (let i = 0; i < loop.length; i++) {
            const j = (i + 1) % loop.length;
            const a = sideStart + i * 2, b = sideStart + j * 2;
            sideIdx.push(a, b, a + 1, b, b + 1, a + 1);
        }
        // Base: leque do centro até o contorno afunilado.
        const bottomCenter = positions.length / 3;
        positions.push(0, -0.5, 0);
        uvs.push(0.5, 0.5);
        const bottomStart = positions.length / 3;
        loop.forEach(vi => {
            const x = positions[vi * 3], z = positions[vi * 3 + 2];
            positions.push(x * 0.78, -0.5, z * 0.86);
            uvs.push((x + 1) / 2, (z + 1) / 2);
        });
        for (let i = 0; i < loop.length; i++) {
            const j = (i + 1) % loop.length;
            bottomIdx.push(bottomCenter, bottomStart + j, bottomStart + i);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position',
            new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex([...sideIdx, ...topIdx, ...bottomIdx]);
        // Grupos na ordem dos materiais: lateral, tampa, base.
        geo.addGroup(0, sideIdx.length, 0);
        geo.addGroup(sideIdx.length, topIdx.length, 1);
        geo.addGroup(sideIdx.length + topIdx.length, bottomIdx.length, 2);
        geo.computeVertexNormals();
        geo.userData.base = new Float32Array(positions);
        return geo;
    }

    /**
     * Deforma a plataforma para o mundo seguindo o traçado:
     * cada vértice vai para (centroX(z) + faixa + x·halfW,
     * elevação(z) + topo + (y−0,5)·espessura, z), com z ao longo
     * do comprimento dela. O topo visual passa a coincidir com
     * o topo lógico do suporte em qualquer ponto — pousar é
     * terminar SOBRE a plataforma, nunca dentro dela, em reta,
     * curva ou morro. Sem alocação: reusa a base e o atributo.
     */
    _deformPlatform(mesh, p, cz, top, shakeX) {
        const base = mesh.geometry.userData.base;
        const pos = mesh.geometry.attributes.position;
        const pcx = this._platformCenterX(p) + shakeX;
        for (let i = 0; i < pos.count; i++) {
            const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
            const wz = cz + bz * p.halfL;
            pos.setXYZ(i,
                trackCenterX(wz) + pcx + bx * p.halfW,
                trackElevationY(wz) + top + (by - 0.5) * PLATFORM_THICKNESS,
                wz);
        }
        pos.needsUpdate = true;
        mesh.position.set(0, 0, 0);
        mesh.rotation.set(0, 0, 0);
        mesh.scale.set(1, 1, 1);
    }

    _platformMaterials(kind, transparent = false) {
        const topName = kind === 'collapsing' ? 'platformTopCracked'
            : kind === 'moving' ? 'platformTopMoving' : 'platformTop';
        const sideName = kind === 'collapsing'
            ? 'platformSideCracked' : 'platformSide';
        const opts = { fog: false, transparent, opacity: 1 };
        // Grupos do CylinderGeometry: lateral, tampa, base.
        return [
            new THREE.MeshBasicMaterial({
                map: getEstomagoSceneTexture(sideName), ...opts,
            }),
            new THREE.MeshBasicMaterial({
                map: getEstomagoSceneTexture(topName), ...opts,
            }),
            new THREE.MeshBasicMaterial({
                map: getEstomagoSceneTexture(sideName), ...opts,
            }),
        ];
    }

    _buildPlatforms() {
        const geo = this._platformGeometry();
        this._platMats = {
            safe: this._platformMaterials('safe'),
            rising: this._platformMaterials('safe'),
            moving: this._platformMaterials('moving'),
            collapsing: this._platformMaterials('collapsing'),
        };
        this._platformPool = [];
        for (let i = 0; i < 26; i++) {
            // Geometria própria por mesh: a deformação pelo
            // traçado escreve vértices em coordenadas de mundo.
            const mesh = new THREE.Mesh(geo.clone(), this._platMats.safe);
            mesh.geometry.userData.base = geo.userData.base;
            mesh.name = `estomago-platform-${i}`;
            mesh.frustumCulled = false;
            mesh.visible = false;
            this.group.add(mesh);
            this._platformPool.push(mesh);
        }
        // Opcionais que somem: materiais próprios p/ opacidade.
        this._vanishPool = [];
        for (let i = 0; i < 8; i++) {
            const mesh = new THREE.Mesh(
                geo.clone(), this._platformMaterials('moving', true));
            mesh.geometry.userData.base = geo.userData.base;
            mesh.name = `estomago-vanish-platform-${i}`;
            mesh.frustumCulled = false;
            mesh.visible = false;
            this.group.add(mesh);
            this._vanishPool.push(mesh);
        }
    }

    /** Centro lateral atual (móvel balança; demais fixos). */
    _platformCenterX(p) {
        return p.laneX + (p.type === 'moving'
            ? Math.sin(this._time * 0.85 + p.phase) * 0.75 : 0);
    }

    /** Topo atual (flutuação + sobe/desce − afundamento). */
    _platformTop(p) {
        let top = p.top + Math.sin(this._time * 1.3 + p.phase) * 0.045;
        if (p.type === 'rising') {
            top += Math.sin(this._time * 0.9 + p.phase) * 0.18;
        }
        if (p.type === 'collapsing') top -= p.sink;
        return top;
    }

    /** Fase da plataforma que some: 0 visível … 1 sumida. */
    _vanishPhase(p) {
        return wrap(this._time * 0.22 + p.phase / TAU, 1);
    }

    _platformSolid(p) {
        if (p.type === 'vanish') {
            // Nunca some sob os pés: quem pousou nela tem o tempo
            // de atravessar e pular de volta (a corrida automática
            // garante que ninguém fica parado nela para sempre).
            // Antes, pousar no fim do ciclo fazia a plataforma
            // desaparecer em ~0,04 s — queda sem alternativa.
            if (this.playerRef?.isGrounded
                && this.playerRef.supportId === p.id) return true;
            return this._vanishPhase(p) < 0.58;
        }
        if (p.type === 'collapsing' && p.sink > 1.15) return false;
        return true;
    }

    /**
     * Suporte sob o jogador (coordenadas de pista). Retorna
     * { supported, height, id, type, top } — height é a altura
     * lógica do CENTRO do jogador em pé sobre a plataforma
     * (topo + 0,6, como o chão dos outros biomas). Sem plataforma:
     * supported=false e height = nível de morte no ácido.
     */
    supportAt(laneX, z) {
        if (!this.active || !this.mechanicsActive) return null;
        const s = z - this._anchorZ;
        let best = null;
        for (const p of this._layout.platforms) {
            // Suporte = superelipse do topo visual (mesma equação
            // da geometria), com tolerância pequena de borda.
            // Antes era retângulo (halfL+0,28 × halfW+0,22) sobre
            // uma elipse visual: nas faixas laterais o apoio
            // existia metros além da borda que o jogador via.
            const relS = (s - p.s) / p.halfL;
            if (Math.abs(relS) > 1.05) continue;
            const relX = (laneX - this._platformCenterX(p)) / p.halfW;
            if (Math.abs(relX) > 1.05) continue;
            if (Math.pow(relX, 4) + Math.pow(relS, 4) > 1.10) continue;
            if (!this._platformSolid(p)) continue;
            const top = this._platformTop(p);
            if (!best || top > best.top) {
                best = {
                    supported: true, height: top + 0.6,
                    id: p.id, type: p.type, top,
                };
            }
        }
        return best || {
            supported: false, height: ACID_DEATH_Y, id: -1,
            type: 'acid', top: ACID_Y,
        };
    }

    /**
     * Um obstáculo de chunk (gêiser/detrito/pilha) pode nascer
     * aqui sem criar armadilha sem saída? Só sobre plataforma
     * principal firme (nunca desabando/que some, nunca sobre o
     * ácido ou o vão), fora da zona de pouso natural (primeiros
     * 8 m) e longe da borda distante (≥ 3,5 m), numa faixa que a
     * plataforma cobre — assim sempre existe desvio sobre a
     * própria plataforma. Antes os obstáculos nasciam em
     * qualquer z/faixa do chunk, sem relação com o layout:
     * podiam fechar a única faixa da plataforma ou matar o arco
     * do pulo sobre o vão.
     */
    hazardSpotSafe(laneX, z) {
        if (!this.active) return null;
        const s = z - this._anchorZ;
        for (const p of this._layout.platforms) {
            if (p.type === 'vanish' || p.type === 'collapsing') continue;
            const into = s - (p.s - p.halfL);
            if (into < 8 || into > 2 * p.halfL - 3.5) continue;
            if (Math.abs(laneX - this._platformCenterX(p)) > 2.1) continue;
            // Retorna o id: o ChunkManager limita a UM perigo por
            // plataforma, para dois obstáculos nunca fecharem o
            // desvio um do outro.
            return p.id;
        }
        return null;
    }

    _updatePlatforms(playerZ) {
        const playerS = playerZ - this._anchorZ;
        const visible = this._layout.platforms
            .filter(p => p.s > playerS - 20 && p.s < playerS + 108)
            .sort((a, b) => a.s - b.s);
        let poolIdx = 0;
        let vanishIdx = 0;
        for (const p of visible) {
            const isVanish = p.type === 'vanish';
            const mesh = isVanish
                ? this._vanishPool[vanishIdx++]
                : this._platformPool[poolIdx++];
            if (!mesh) continue;
            if (!isVanish) mesh.material = this._platMats[p.type];
            const z = this._anchorZ + p.s;
            const top = this._platformTop(p);
            let shakeX = 0;
            if (p.type === 'collapsing' && p.state === 'warning') {
                shakeX = Math.sin(this._time * 46 + p.phase) * 0.045;
            }
            // Topo visual = topo lógico ao longo de todo o
            // comprimento (deformação pelo traçado; ver
            // _platformGeometry/_deformPlatform).
            this._deformPlatform(mesh, p, z, top, shakeX);
            mesh.visible = true;
            if (isVanish) {
                // Pisca de aviso antes de sumir; some de verdade —
                // exceto sob os pés do jogador (ver _platformSolid).
                const held = this.playerRef?.isGrounded
                    && this.playerRef.supportId === p.id;
                const phase = held ? 0 : this._vanishPhase(p);
                let opacity = 1;
                if (phase >= 0.62) opacity = 0;
                else if (phase >= 0.48) {
                    opacity = Math.floor(this._time * 9) % 2 === 0 ? 0.35 : 0.9;
                }
                for (const m of mesh.material) m.opacity = opacity;
                mesh.visible = opacity > 0;
            }
        }
        for (let i = poolIdx; i < this._platformPool.length; i++) {
            this._platformPool[i].visible = false;
        }
        for (let i = vanishIdx; i < this._vanishPool.length; i++) {
            this._vanishPool[i].visible = false;
        }
    }

    // ─── Moedas do caminho seguro ──────────────────────────────
    _buildCoins() {
        this._coinPool = [];
        // Material único compartilhado com as moedas dos chunks;
        // pool maior para o caminho frequente (janela de 95 m).
        for (let i = 0; i < 48; i++) {
            const sprite = new THREE.Sprite(getCoinMaterial());
            sprite.scale.set(0.54, 0.54, 1);
            sprite.visible = false;
            sprite.frustumCulled = false;
            this.group.add(sprite);
            this._coinPool.push(sprite);
        }
    }

    /**
     * Apagamento de moedas na faixa do hazard (decisão do
     * Gilmar, 2026-12-30; auditoria: em 40–50% dos hazards
     * havia moeda da plataforma na faixa dele a menos de
     * 2,2 m — o caminho apontava para dentro do perigo).
     * Mesmo espírito do apagamento do alimento por trás:
     * quando o hazard entra na janela legível (42 m à frente),
     * as moedas NÃO-arco na faixa dele a até 8 m do hazard
     * encolhem por distância (42→38 m) e somem; o caminho
     * segue nas faixas seguras e o ARCO do vão nunca apaga
     * (é ele que ensina o salto seguro sobre o ácido).
     * Moeda apagada não coleta nem com ímã e não conta como
     * perdida (moeda do módulo nunca contou perdida); o grão
     * passando dela apagada suprime de vez; ainda à frente
     * depois que o hazard fica para trás, volta crescendo.
     */
    static HAZARD_COIN = {
        aheadMeters: 42,   // hazard entra na janela legível
        fadeMeters: 4,     // encolhe ao longo destes metros
        laneReach: 1.01,   // faixa do hazard (curva incluída)
        coinWindow: 8,     // moedas a até isto do hazard apagam
    };

    /** Fator de apagamento (0 visível … 1 apagada) da moeda. */
    _hazardCoinFade(coin, playerS, hazards) {
        if (coin.kind === 'arc') return 0;
        const H = EstomagoModule.HAZARD_COIN;
        let fade = 0;
        for (const hz of hazards) {
            const hzS = hz.z - this._anchorZ;
            if (Math.abs(coin.laneX - hz.laneX) > H.laneReach) continue;
            if (Math.abs(coin.s - hzS) > H.coinWindow) continue;
            const dist = hzS - playerS;
            // À frente: apaga ao entrar na janela legível.
            // Hazard para trás: moeda ainda à frente do grão
            // volta crescendo ao longo dos metros seguintes;
            // moeda que o grão já passou apagada foi suprimida
            // e não reaparece atrás dele.
            const f = dist > H.aheadMeters ? 0
                : dist > H.aheadMeters - H.fadeMeters
                    ? (H.aheadMeters - dist) / H.fadeMeters
                    : dist >= 0 ? 1
                        : Math.max(0, 1 + dist / H.fadeMeters);
            fade = Math.max(fade, f);
        }
        return fade;
    }

    _updateCoins(playerZ, dt = 0) {
        const playerS = playerZ - this._anchorZ;
        const player = this.playerRef;
        const playing = this.mechanicsActive
            && (this.isPlaying ? this.isPlaying() : false);
        const magnet = this.magnetState?.();
        const hazards = this.hazardProvider
            ? this.hazardProvider() : [];
        let idx = 0;
        for (const coin of this._layout.coins) {
            if (coin.taken) continue;
            // Ímã de Moedas: deslocamento (ms/ml/my) da moeda em
            // direção ao grão, em coordenadas de pista; a moeda
            // voa até ele e coleta uma vez só (taken).
            coin.ms = coin.ms || 0; coin.ml = coin.ml || 0;
            coin.my = coin.my || 0;
            // Apagamento na faixa do hazard (ver HAZARD_COIN):
            // decide pela faixa ORIGINAL da moeda, como o
            // apagamento do alimento. Suprimida não reaparece.
            const fade = coin.suppressed
                ? 1 : this._hazardCoinFade(coin, playerS, hazards);
            coin.blackedOut = fade > 0;
            coin.blackoutFade = fade;
            if (coin.blackedOut && coin.s <= playerS + 0.3) {
                coin.suppressed = true;
            }
            if (playing && player && magnet?.active
                && !coin.blackedOut && !coin.suppressed) {
                const ds = playerS - (coin.s + coin.ms);
                const dl = player.laneX - (coin.laneX + coin.ml);
                const dy = player.heightY - (coin.y + coin.my);
                const dist = Math.hypot(ds, dl, dy);
                if (dist < magnet.radius && ds > -3 && dist > 0.001) {
                    const step = Math.min(dist,
                        (9 + (magnet.radius - dist) * 3) * dt);
                    coin.ms += (ds / dist) * step;
                    coin.ml += (dl / dist) * step;
                    coin.my += (dy / dist) * step;
                }
            }
            const effS = coin.s + coin.ms;
            const effLane = coin.laneX + coin.ml;
            const effY = coin.y + coin.my;
            if (effS < playerS - 1.6 || effS > playerS + 95) continue;
            // Coleta (mesma tolerância generosa dos chunks).
            // Apagada/suprimida não coleta, nem com ímã.
            if (playing && player
                && !coin.blackedOut && !coin.suppressed
                && Math.abs(effS - playerS) < 0.8
                && Math.abs(effLane - player.laneX) < 0.9
                && Math.abs(effY - player.heightY) < 1.0) {
                coin.taken = true;
                const z = this._anchorZ + effS;
                // Coletada pelo ímã (ele deslocou a moeda até o
                // grão): no DDA conta como perdida, não coletada
                // (2026-12-29, igual às moedas dos chunks).
                const viaMagnet = Math.hypot(
                    coin.ms, coin.ml, coin.my) > 0.25;
                this.onCoin?.(new THREE.Vector3(
                    trackCenterX(z) + effLane,
                    trackElevationY(z) + effY, z,
                ), viaMagnet);
                continue;
            }
            const sprite = this._coinPool[idx++];
            if (!sprite) break;
            const z = this._anchorZ + effS;
            sprite.position.set(
                trackCenterX(z) + effLane,
                trackElevationY(z) + effY
                    + Math.sin(this._time * 2.4 + coin.s) * 0.06,
                z,
            );
            // Giro retrô em 8 passos, como as moedas dos chunks.
            // Apagando: encolhe nos dois eixos e some.
            const shrink = Math.max(0, 1 - fade);
            const step = Math.floor(this._time * 9 + coin.s) % 8;
            sprite.scale.x = 0.54 * shrink
                * [1, 0.55, 0.18, 0.55][step % 4];
            sprite.scale.y = 0.54 * shrink;
            sprite.visible = shrink > 0.02;
        }
        for (let i = idx; i < this._coinPool.length; i++) {
            this._coinPool[i].visible = false;
        }
    }

    /** Moedas do módulo — sonda da prova do apagamento. */
    coinSnapshot() {
        return this._layout.coins
            .filter(c => !c.taken)
            .map(c => ({
                s: c.s, laneX: c.laneX, y: c.y, kind: c.kind,
                blackedOut: !!c.blackedOut,
                suppressed: !!c.suppressed,
                fade: c.blackoutFade ?? 0,
            }));
    }

    // ─── Bolhas do ácido ───────────────────────────────────────
    _buildBubbles() {
        const N = 42;
        this.bubbles = new THREE.InstancedMesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                map: getEstomagoSceneTexture('bubble'),
                transparent: true, alphaTest: 0.08, depthWrite: false,
                fog: false, side: THREE.DoubleSide,
            }),
            N,
        );
        this.bubbles.name = 'estomago-acid-bubbles';
        this.bubbles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.bubbles.frustumCulled = false;
        this._bubbleData = [];
        for (let i = 0; i < N; i++) {
            this._bubbleData.push({
                x: (hash(i * 3.7) - 0.5) * 15,
                zOff: hash(i * 5.9) * 175,
                phase: hash(i * 7.3),
                speed: 0.14 + hash(i * 9.1) * 0.16,
                size: 0.3 + hash(i * 11.7) * 0.55,
            });
        }
        this.group.add(this.bubbles);
    }

    _updateBubbles(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < this._bubbleData.length; i++) {
            const d = this._bubbleData[i];
            const z = playerZ + 2 + wrap(d.zOff - playerZ, 175);
            const p = wrap(this._time * d.speed + d.phase, 1);
            // Cresce na superfície, sobe um pouco e estoura.
            const grow = p < 0.75 ? 0.35 + (p / 0.75) * 0.75 : 1.1 - (p - 0.75) * 2.6;
            const s = Math.max(0.001, d.size * grow);
            dummy.position.set(
                trackCenterX(z) + d.x,
                trackElevationY(z) + ACID_Y + 0.10 + p * 0.55,
                z,
            );
            dummy.rotation.set(0, Math.PI + trackHeading(z), 0);
            dummy.scale.set(s, s, 1);
            dummy.updateMatrix();
            this.bubbles.setMatrixAt(i, dummy.matrix);
        }
        this.bubbles.instanceMatrix.needsUpdate = true;
    }

    // ─── Detritos de comida flutuando (decoração) ──────────────
    _buildFood() {
        this.food = [];
        for (let v = 0; v < 2; v++) {
            const mesh = new THREE.InstancedMesh(
                new THREE.PlaneGeometry(1, 1),
                new THREE.MeshBasicMaterial({
                    map: getEstomagoSceneTexture(`debris${v}`),
                    transparent: true, alphaTest: 0.1, depthWrite: false,
                    fog: false, side: THREE.DoubleSide, opacity: 0.92,
                }),
                9,
            );
            mesh.name = `estomago-food-debris-${v}`;
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this.food.push(mesh);
        }
        this._foodData = [];
        for (let i = 0; i < 18; i++) {
            const side = hash(i * 13.3) > 0.5 ? 1 : -1;
            this._foodData.push({
                x: side * (3.6 + hash(i * 3.9) * 3.4),
                y: 0.6 + hash(i * 5.1) * 3.6,
                zOff: hash(i * 7.7) * 175,
                phase: hash(i * 9.3) * TAU,
                size: 0.55 + hash(i * 11.1) * 0.7,
                spin: (hash(i * 15.7) - 0.5) * 0.7,
            });
        }
    }

    _updateFood(playerZ) {
        const dummy = this._dummy;
        const counts = [0, 0];
        for (let i = 0; i < this._foodData.length; i++) {
            const d = this._foodData[i];
            const z = playerZ + 3 + wrap(d.zOff - playerZ, 175);
            dummy.position.set(
                trackCenterX(z) + d.x + Math.sin(this._time * 0.6 + d.phase) * 0.25,
                trackElevationY(z) + d.y + Math.sin(this._time * 0.9 + d.phase * 1.6) * 0.22,
                z,
            );
            dummy.rotation.set(0, Math.PI + trackHeading(z),
                Math.sin(this._time * d.spin + d.phase) * 0.45);
            dummy.scale.set(d.size, d.size * 0.88, 1);
            dummy.updateMatrix();
            this.food[i % 2].setMatrixAt(counts[i % 2]++, dummy.matrix);
        }
        for (const mesh of this.food) mesh.instanceMatrix.needsUpdate = true;
    }

    // ─── Gêiseres laterais (decoração, fora das faixas) ────────
    _buildSideGeysers() {
        this._geysers = [];
        const geo = new THREE.CylinderGeometry(0.42, 0.62, 1, 12, 1, true);
        geo.translate(0, 0.5, 0); // base na origem, cresce p/ cima
        const mat = new THREE.MeshBasicMaterial({
            map: getEstomagoSceneTexture('geyser'),
            fog: false, side: THREE.DoubleSide,
            transparent: true, opacity: 0.94,
        });
        for (let i = 0; i < 6; i++) {
            const mesh = new THREE.Mesh(geo, mat);
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this._geysers.push({
                mesh,
                side: i % 2 === 0 ? -1 : 1,
                x: 5.4 + hash(i * 4.3) * 1.6,
                zOff: hash(i * 6.1) * 170,
                phase: hash(i * 8.7),
            });
        }
    }

    _updateSideGeysers(playerZ) {
        for (const g of this._geysers) {
            const z = playerZ + 4 + wrap(g.zOff - playerZ, 170);
            const cycle = wrap(this._time * 0.16 + g.phase, 1);
            // Aviso (bolha crescendo) → erupção → repouso.
            let h = 0.25;
            if (cycle > 0.55 && cycle < 0.8) {
                h = 0.25 + smooth((cycle - 0.55) / 0.12) * 3.4
                    * (1 - smooth((cycle - 0.72) / 0.08));
            } else if (cycle >= 0.4 && cycle <= 0.55) {
                h = 0.25 + (cycle - 0.4) * 2.2;
            }
            g.mesh.position.set(
                trackCenterX(z) + g.side * g.x,
                trackElevationY(z) + ACID_Y,
                z,
            );
            g.mesh.scale.set(1, Math.max(0.05, h), 1);
        }
    }

    // ─── Quedas de ácido nas paredes ───────────────────────────
    _buildAcidFalls() {
        this._falls = [];
        const geo = new THREE.PlaneGeometry(1.15, 5.6);
        const fallTex = getEstomagoSceneTexture('geyser').clone();
        fallTex.needsUpdate = true;
        fallTex.repeat.set(1, 3);
        const mat = new THREE.MeshBasicMaterial({
            map: fallTex,
            fog: false, side: THREE.DoubleSide,
            transparent: true, opacity: 0.62,
        });
        for (let i = 0; i < 4; i++) {
            const mesh = new THREE.Mesh(geo, mat);
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this._falls.push({
                mesh,
                side: i % 2 === 0 ? 1 : -1,
                zOff: 18 + i * 44 + hash(i * 3.3) * 16,
            });
        }
    }

    _updateAcidFalls(playerZ) {
        for (const f of this._falls) {
            const z = playerZ + 4 + wrap(f.zOff - playerZ, 176);
            f.mesh.position.set(
                trackCenterX(z) + f.side * 8.6,
                trackElevationY(z) + 1.35,
                z,
            );
            f.mesh.rotation.set(0, Math.PI + trackHeading(z) - f.side * 1.05, 0);
        }
    }

    // ─── Respingos no lago ─────────────────────────────────────
    _buildSplashes() {
        const N = 24;
        this.splashes = new THREE.InstancedMesh(
            new THREE.CircleGeometry(0.5, 14),
            new THREE.MeshBasicMaterial({
                color: 0xFFF3B0, transparent: true, opacity: 0.4,
                depthWrite: false, fog: false,
            }),
            N,
        );
        this.splashes.name = 'estomago-acid-splashes';
        this.splashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.splashes.frustumCulled = false;
        this._splashData = [];
        for (let i = 0; i < N; i++) {
            this._splashData.push({
                x: (hash(i * 4.9) - 0.5) * 14,
                zOff: hash(i * 6.7) * 175,
                phase: hash(i * 8.3),
            });
        }
        this.group.add(this.splashes);
    }

    _updateSplashes(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < this._splashData.length; i++) {
            const d = this._splashData[i];
            const z = playerZ + 2 + wrap(d.zOff - playerZ, 175);
            const p = wrap(this._time * 0.35 + d.phase, 1);
            const s = 0.3 + p * 1.5;
            dummy.position.set(
                trackCenterX(z) + d.x,
                trackElevationY(z) + ACID_Y + 0.07,
                z,
            );
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.scale.set(s, s, 1);
            dummy.updateMatrix();
            this.splashes.setMatrixAt(i, dummy.matrix);
        }
        this.splashes.instanceMatrix.needsUpdate = true;
    }

    // ─── Mecânica: desabamento + queda no ácido ────────────────
    _updateMechanics(playerZ, dt) {
        if (!this.mechanicsActive) return;
        const player = this.playerRef;
        const playing = this.isPlaying ? this.isPlaying() : false;
        const playerS = playerZ - this._anchorZ;

        for (const p of this._layout.platforms) {
            if (p.type !== 'collapsing') continue;
            if (p.state === 'idle') {
                if (playing && player && player.isGrounded
                    && player.supportId === p.id) {
                    p.state = 'warning';
                    p.stateT = 0;
                }
            } else if (p.state === 'warning') {
                p.stateT += dt;
                if (p.stateT >= 0.38) {
                    p.state = 'sinking';
                    p.stateT = 0;
                }
            } else if (p.state === 'sinking') {
                // Sob os pés do jogador, o afundamento tem TETO de
                // 0,55 m: a plataforma desce e pressiona, mas
                // nunca rebaixa o pulo a ponto de a próxima
                // plataforma ficar inalcançável nem some sob ele.
                // Antes afundava a 2,6 m/s sem teto: pousando no
                // arco natural a 13,83 m/s, chegava-se à borda
                // 0,91–1,11 m abaixo do topo nominal (pulo
                // rebaixado, relato do usuário) e o suporte
                // sumia (sink>1,15) 0,82 s após o toque — antes
                // da borda para quem pousava cedo. Sem o jogador
                // em cima, continua afundando até sumir no ácido.
                const held = playing && player && player.isGrounded
                    && player.supportId === p.id;
                const cap = held ? 0.55 : 1.6;
                if (p.sink < cap) {
                    p.sink = Math.min(cap, p.sink + dt * 2.2);
                }
            }
            // Recicla atrás do jogador (prova/repetição limpas).
            if (p.s < playerS - 24 && p.state !== 'idle') {
                p.state = 'idle';
                p.stateT = 0;
                p.sink = 0;
            }
        }

        if (playing && player) {
            if (player.heightY > 0.2) this._acidDead = false;
            if (!this._acidDead && player.heightY <= ACID_DEATH_Y + 0.02) {
                this._acidDead = true;
                this.onAcidDeath?.(player.position.clone());
            }
        }
    }

    /**
     * @param {boolean} active visual ligado/desligado
     * @param {number} playerZ z de referência (fronteira, na transição)
     * @param {object} [opts] { mechanics } — false pré-ativa só o
     *   visual à frente da fronteira (transição suave); a física
     *   de plataforma/ácido liga depois, em setMechanicsActive.
     */
    setActive(active, playerZ = 0, opts = {}) {
        const wasActive = this.active;
        this.active = active;
        this.group.visible = active;
        if (!active) this.mechanicsActive = false;
        else if (opts.mechanics !== false) this.mechanicsActive = true;
        if (active && !wasActive) {
            // Âncora na entrada: plataforma inicial segura sob o
            // jogador, layout e moedas resetados a cada visita.
            this._anchorZ = playerZ - 4;
            this._layout = generateEstomagoLayout();
            this._acidDead = false;
        }
        if (active) this.update(playerZ, 0, 8);
    }

    /**
     * Ponto seguro para o renascimento da Segunda Vida: centro da
     * próxima plataforma sólida à frente (nunca sobre o ácido,
     * nunca numa plataforma que some). Retorna { laneX, z, height }
     * com height = altura lógica do centro do jogador em pé.
     */
    safeRevivalSpot(playerZ) {
        const playerS = playerZ - this._anchorZ;
        const candidates = this._layout.platforms
            .filter(p => p.type !== 'vanish'
                && p.s + p.halfL > playerS + 3)
            .sort((a, b) => a.s - b.s);
        const p = candidates[0] || this._layout.platforms[0];
        return {
            laneX: this._platformCenterX(p),
            z: this._anchorZ + p.s,
            height: this._platformTop(p) + 0.6,
        };
    }

    /** Rearma a detecção de morte no ácido (após renascimento). */
    resetAcidDeath() { this._acidDead = false; }

    /** Liga/desliga só a mecânica (fronteira cruzada / saída). */
    setMechanicsActive(on) {
        this.mechanicsActive = !!on && this.active;
        if (on) this._acidDead = false;
    }

    update(playerZ, dt = 0, speed = 8) {
        if (!this.active) return;
        this._time += dt;
        this._updateChamber(playerZ);
        this._updateAcid(playerZ);
        this._updateOpening(playerZ);
        this._updateMechanics(playerZ, dt);
        this._updatePlatforms(playerZ);
        this._updateCoins(playerZ, dt);
        this._updateBubbles(playerZ);
        this._updateFood(playerZ);
        this._updateSideGeysers(playerZ);
        this._updateAcidFalls(playerZ);
        this._updateSplashes(playerZ);
    }

    getStats() {
        let meshes = 0;
        this.group.traverse(o => { if (o.isMesh) meshes++; });
        return {
            meshes,
            layers: ['chamber', 'acidLake', 'platforms', 'coins',
                'bubbles', 'foodDebris', 'sideGeysers', 'acidFalls'],
            wallTexOffset: [this._wallTex.offset.x, this._wallTex.offset.y],
            acidTexOffset: [this._acidTex.offset.x, this._acidTex.offset.y],
            anchorZ: this._anchorZ,
            layout: estomagoLayoutStats(this._layout),
        };
    }
}
