/**
 * DelgadoModule.js — Bioma 04: Intestino Delgado
 *
 * Implementação (2026-12-19) a partir da arte conceito e da spec
 * do usuário: montanha-russa orgânica descendente — pista
 * sinuosa em S (curvas do traçado global) descendo entre
 * florestas densas de vilosidades rosa/magenta/laranja, descidas
 * íngremes, quedas distintas para trechos mais baixos com trilha
 * de moedas e pouso seguro, passagens estreitas entre
 * vilosidades, setas claras na pista indicando descida/queda.
 * Identidade própria: sem dentes/língua, sem túnel muscular
 * escuro, sem lago de ácido/plataformas. O vírus roxo da arte é
 * decoração de parede (fora das faixas), não inimigo.
 *
 * Como a descida funciona sem quebrar os outros biomas:
 * o traçado global (curvas/morros) é o mesmo do jogo todo; o
 * Delgado soma um PERFIL DE CHÃO próprio da fase
 * (delgadoProfileAt): trechos planos, descidas íngremes,
 * subidas de montanha-russa e QUEDAS (degrau de ~1,7 m no
 * perfil). O perfil alimenta:
 *  - a geometria da pista/paredes/vilosidades (mundo real);
 *  - o groundProvider do jogador (supportAt): na borda da queda
 *    o suporte cai mais que o limite de acompanhamento e o
 *    jogador entra em queda livre curta, pousando na seção
 *    baixa — sem vazio infinito, pouso sempre alcançável;
 *  - a altura dos obstáculos/moedas dos chunks (Biomes.js e
 *    ChunkManager somam groundOffsetAt(z)), então colisão e
 *    visual acompanham o chão em descida/queda/curva.
 * O perfil é 0 na entrada (janela de segurança da transição) e
 * volta a 0 antes da saída (setExit mistura o perfil de volta
 * ao nível do traçado), então Estômago e Intestino Grosso não
 * sentem degrau. Zonas de pouso (borda da queda −6 m … +15 m)
 * são entregues ao ChunkManager para nenhum obstáculo de chunk
 * nascer onde o jogador pousa: pouso sempre seguro e visível,
 * queda anunciada por setas + trilha de moedas antes da borda.
 *
 * Cenário inteiro como GEOMETRIA REAL DO MUNDO ao longo do
 * traçado (critério do usuário): pista, paredes do cânion, arco
 * superior, terraços laterais mais baixos (camadas em S da arte
 * conceito), vilosidades instanciadas, muco, comida e vírus —
 * texturas fixas no mundo (uv.v = distância, offset zero).
 * Nada de plano preso à câmera, shader rolando ou padrão radial.
 */
import * as THREE from 'three';
import {
    getDelgadoSceneTexture, getCoinTexture,
} from '../sprites/index.js';
import {
    trackCenterX, trackElevationY, trackHeading,
} from '../world/TrackPath.js';

const TAU = Math.PI * 2;
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const wrap = (v, span) => ((v % span) + span) % span;
const hash = n => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
};

// ─── Perfil de chão da fase (layout determinístico) ──────────
// s = distância desde a âncora (fronteira − 4 m). Entrada plana
// até s=36 (janela de segurança de 30 m + margem), depois ciclos
// de 150 m de montanha-russa. Cada ciclo: descida íngreme,
// vale, subida, platô, QUEDA, pouso, subida, platô, QUEDA,
// pouso, subida de volta. Quedas são degraus no perfil.
export const DELGADO_ENTRY_FLAT = 36;
export const DELGADO_CYCLE = 150;
// [p, altura] — interpolação suave entre pontos.
const PROFILE_POINTS = [
    [0, 0.0], [15, -1.9], [30, -1.9], [48, 0.4], [58, 0.4],
    [64, 0.4],           // borda da queda 1 (antes do degrau)
    [80, -1.3], [94, 0.2], [104, 0.2],
    [110, 0.2],          // borda da queda 2 (antes do degrau)
    [126, -1.5], [150, 0.0],
];
// Quedas do ciclo: posição p, altura do degrau, faixa das moedas.
const CYCLE_DROPS = [
    { p: 64, height: 1.7, after: -1.3, lane: -2 },
    { p: 110, height: 1.7, after: -1.5, lane: 2 },
];
// Descidas íngremes do ciclo (para setas e estatísticas).
const CYCLE_DOWNHILLS = [
    { from: 0, to: 15 }, { from: 80, to: 86 },
];
// Passagens estreitas visuais (vilosidades da parede fecham).
const CYCLE_NARROW = [
    { from: 18, to: 30 }, { from: 128, to: 142 },
];

function cycleProfile(p) {
    for (const drop of CYCLE_DROPS) {
        if (p >= drop.p && p < drop.p + 16) {
            // Logo após a borda o chão já está no nível baixo e
            // segue plano até o próximo ponto do perfil.
            const next = PROFILE_POINTS.find(([pp]) => pp > drop.p);
            const t = smooth((p - drop.p) / (next[0] - drop.p));
            return drop.after + (next[1] - drop.after) * t;
        }
    }
    for (let i = 0; i < PROFILE_POINTS.length - 1; i++) {
        const [p0, h0] = PROFILE_POINTS[i];
        const [p1, h1] = PROFILE_POINTS[i + 1];
        if (p >= p0 && p <= p1) {
            return h0 + (h1 - h0) * smooth((p - p0) / (p1 - p0));
        }
    }
    return 0;
}

/** Altura do chão do Delgado em s (relativa ao traçado). */
export function delgadoProfileAt(s, exitS = null) {
    if (s <= DELGADO_ENTRY_FLAT) return 0;
    const p = (s - DELGADO_ENTRY_FLAT) % DELGADO_CYCLE;
    let h = cycleProfile(p);
    if (exitS !== null && s > exitS - 46) {
        // Volta ao nível do traçado antes da saída: a fase
        // seguinte não recebe degrau nem salto do jogador.
        h *= 1 - smooth((s - (exitS - 46)) / 40);
    }
    return h;
}

/** Posições s das quedas até maxS (borda, altura, faixa moedas). */
export function delgadoDrops(maxS = 960) {
    const drops = [];
    for (let base = DELGADO_ENTRY_FLAT; base < maxS; base += DELGADO_CYCLE) {
        for (const d of CYCLE_DROPS) {
            const s = base + d.p;
            if (s < maxS) {
                drops.push({
                    s, height: d.height,
                    lane: (drops.length % 2 === 0 ? d.lane : -d.lane),
                });
            }
        }
    }
    return drops;
}

/** Estatísticas do layout p/ prova de justiça (números reais). */
export function delgadoLayoutStats() {
    let maxSlope = 0;
    let minH = Infinity;
    let maxH = -Infinity;
    let prev = delgadoProfileAt(0);
    for (let s = 0.25; s < 900; s += 0.25) {
        const h = delgadoProfileAt(s);
        minH = Math.min(minH, h);
        maxH = Math.max(maxH, h);
        // Degrau da queda não é inclinação: ignora saltos > 0,5 m.
        if (Math.abs(h - prev) < 0.5) {
            maxSlope = Math.max(maxSlope, Math.abs(h - prev) / 0.25);
        }
        prev = h;
    }
    const drops = delgadoDrops(900);
    return {
        entryFlat: DELGADO_ENTRY_FLAT,
        cycle: DELGADO_CYCLE,
        minHeight: +minH.toFixed(2),
        maxHeight: +maxH.toFixed(2),
        maxSlope: +maxSlope.toFixed(3),
        maxSlopeDeg: +(Math.atan(maxSlope) * 180 / Math.PI).toFixed(1),
        dropsIn900m: drops.length,
        dropHeight: CYCLE_DROPS[0].height,
        // Queda livre de 1,7 m (g=18): t=√(2h/g); distância até
        // pousar nas velocidades da fase (17,3–21,4 m/s).
        fallTime: +Math.sqrt(2 * 1.7 / 18).toFixed(3),
        landingDistanceMin: +(Math.sqrt(2 * 1.7 / 18) * 17.3).toFixed(1),
        landingDistanceMax: +(Math.sqrt(2 * 1.7 / 18) * 21.4).toFixed(1),
        clearZoneBefore: 6,
        clearZoneAfter: 15,
    };
}

const TRACK_TILE = 26;     // período da textura da pista (m)
const WALL_TILE = 30;      // período da textura da parede (m)
const SCENERY_NEAR = -16;
const SCENERY_LENGTH = 190;
const VILLUS_COUNT = 300;
const MUCUS_COUNT = 26;
const FOOD_COUNT = 18;
const VIRUS_COUNT = 5;
const ARROW_COUNT = 28;

export class DelgadoModule {
    constructor(scene) {
        this.group = new THREE.Group();
        this.group.visible = false;
        scene.add(this.group);

        this.active = false;
        this.mechanicsActive = false;
        this._time = 0;
        this._dummy = new THREE.Object3D();
        this._anchorZ = 0;
        this._exitS = null;
        // Ligados pelo main.js (moedas/colisão do módulo).
        this.playerRef = null;
        this.isPlaying = () => false;
        this.onCoin = null;
        // onDeath(pos) → true se o golpe foi absorvido por
        // power-up (escudo/armadura/vida); o aglomerado/detrito
        // vira atravessável em vez de matar no frame seguinte.
        this.onDeath = null;
        // Ímã de Moedas (power-up): () → { active, radius }.
        this.magnetState = null;

        this._buildTrack();
        this._buildWalls();
        this._buildTerraces();
        this._buildVilli();
        this._buildOpening();
        this._buildMucus();
        this._buildFood();
        this._buildViruses();
        this._buildArrows();
        this._buildCoins();
        this._buildClusters();
        this._buildDebris();
    }

    // ─── Ativação / mecânica ─────────────────────────────────
    setActive(active, playerZ = 0, options = {}) {
        const wasActive = this.active;
        this.active = active;
        this.group.visible = active;
        if (active && !wasActive) {
            // Âncora 4 m antes da fronteira (mesmo padrão do
            // Estômago): perfil 0 nos primeiros 32 m da fase.
            this._anchorZ = playerZ - 4;
            this._exitS = null;
            this._resetCoins();
            for (const c of this._clusters) c._passedThrough = false;
            for (const d of this._debris) d._passedThrough = false;
        }
        if (active) {
            this.mechanicsActive = options.mechanics !== false;
            this._updateScenery(playerZ);
        } else {
            this.mechanicsActive = false;
        }
    }

    /** Fronteira de saída conhecida (transição preparada):
     *  o perfil volta a 0 antes dela. */
    setExit(boundaryZ) {
        this._exitS = boundaryZ - this._anchorZ;
    }

    setMechanicsActive(active) {
        this.mechanicsActive = active && this.active;
    }

    /** Z da fronteira de entrada (âncora + 4 m). */
    get boundaryZ() { return this._anchorZ + 4; }

    /** Zonas sem obstáculos de chunk: abordagem + pouso de cada
     *  queda. Entregues ao ChunkManager pelo main.js. */
    clearZones() {
        return delgadoDrops(960).map(d => ({
            from: this._anchorZ + d.s - 6,
            to: this._anchorZ + d.s + 15,
        }));
    }

    /** Deslocamento do chão em z (obstáculos/moedas dos chunks). */
    groundOffsetAt(z) {
        if (!this.active) return 0;
        return delgadoProfileAt(z - this._anchorZ, this._exitS);
    }

    /** Suporte do jogador (groundProvider): chão contínuo em
     *  toda a fase — na queda o suporte desce de uma vez e o
     *  jogador cai até a seção baixa. Sem vazio, sem morte. */
    supportAt(laneX, z) {
        if (!this.active || !this.mechanicsActive) return null;
        const h = delgadoProfileAt(z - this._anchorZ, this._exitS);
        return {
            supported: true, height: h + 0.6,
            id: 0, type: 'delgado', top: h,
        };
    }

    getStats() {
        return {
            active: this.active,
            mechanicsActive: this.mechanicsActive,
            anchorZ: +this._anchorZ.toFixed(1),
            exitS: this._exitS,
            ...delgadoLayoutStats(),
        };
    }

    update(playerZ, dt = 0) {
        if (!this.active) return;
        this._time += dt;
        this._updateScenery(playerZ);
        if (this.mechanicsActive && this.isPlaying()) {
            this._updateCoinCollection(playerZ, dt);
            this._updateHazardCollision(playerZ);
        }
    }

    _updateScenery(playerZ) {
        this._updateTrack(playerZ);
        this._updateWalls(playerZ);
        this._updateTerraces(playerZ);
        this._updateVilli(playerZ);
        this._updateOpening(playerZ);
        this._updateMucus(playerZ);
        this._updateFood(playerZ);
        this._updateViruses(playerZ);
        this._updateArrows(playerZ);
        this._updateCoinMeshes(playerZ);
        this._updateClusterMeshes(playerZ);
        this._updateDebrisMeshes(playerZ);
    }

    _profileAtZ(z) {
        return delgadoProfileAt(z - this._anchorZ, this._exitS);
    }

    _inNarrow(s) {
        if (s <= DELGADO_ENTRY_FLAT) return 0;
        const p = (s - DELGADO_ENTRY_FLAT) % DELGADO_CYCLE;
        for (const zone of CYCLE_NARROW) {
            if (p >= zone.from && p <= zone.to) {
                const edge = Math.min(p - zone.from, zone.to - p);
                return smooth(edge / 4);
            }
        }
        return 0;
    }

    // ─── Pista orgânica descendente ──────────────────────────
    // Fita larga de tecido seguindo traçado + perfil da fase,
    // bordas enrolando para cima como na arte conceito. A borda
    // da queda é o degrau do perfil: face quase vertical entre
    // fileiras vizinhas, visível antes de cair.
    _buildTrack() {
        const cols = 25;
        const rows = 150;
        this._trackCols = cols;
        this._trackRows = rows;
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
        this.track = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            map: getDelgadoSceneTexture('track'),
            fog: false,
            side: THREE.DoubleSide,
        }));
        this.track.name = 'delgado-organic-track';
        this.track.frustumCulled = false;
        this.group.add(this.track);
    }

    _updateTrack(playerZ) {
        const cols = this._trackCols;
        const rows = this._trackRows;
        const pos = this.track.geometry.attributes.position.array;
        const uv = this.track.geometry.attributes.uv.array;
        const breathe = 0.85 + 0.15 * Math.sin(this._time * 1.7 + 0.6);
        for (let r = 0; r <= rows; r++) {
            const localZ = SCENERY_NEAR + (r / rows) * SCENERY_LENGTH;
            const wz = playerZ + localZ;
            const cx = trackCenterX(wz);
            const ey = trackElevationY(wz) + this._profileAtZ(wz);
            const far = smooth((localZ - 10) / 80);
            const halfW = 4.35 - far * 0.75
                + Math.sin(wz * 0.21 + 1.3) * 0.22
                + Math.sin(wz * 0.07 + 4.0) * 0.18;
            const fold = Math.sin(wz * (TAU / 5.4) + 0.9) * breathe;
            for (let c = 0; c <= cols; c++) {
                const i = r * (cols + 1) + c;
                const u = c / cols;
                const lx = -halfW + u * halfW * 2;
                const edge = smooth((Math.abs(lx) - 2.9) / 1.5);
                // Borda enrolada p/ cima + domo suave no centro +
                // ondulação de tecido presa ao mundo.
                const y = -0.04 + edge * edge * 0.85
                    + (1 - Math.pow(lx / halfW, 2)) * 0.10
                    + fold * (0.035 + edge * 0.07)
                    + Math.sin(wz * 0.9 + lx * 0.8) * 0.022;
                pos[i * 3] = cx + lx;
                pos[i * 3 + 1] = ey + y;
                pos[i * 3 + 2] = wz;
                uv[i * 2] = u;
                uv[i * 2 + 1] = wz / TRACK_TILE;
            }
        }
        this.track.geometry.attributes.position.needsUpdate = true;
        this.track.geometry.attributes.uv.needsUpdate = true;
    }

    // ─── Paredes do cânion + arco superior ───────────────────
    // Duas paredes orgânicas assimétricas e um arco de tecido
    // por cima — cânion vivo, não cilindro: larguras e alturas
    // variam com a distância, a parede acompanha a descida.
    static WALL_PROFILE = [
        // [x, y] da base ao topo (lado direito; esquerdo espelha
        // com variação própria)
        [3.9, -1.7], [4.3, -0.4], [4.9, 0.9], [5.8, 2.4],
        [7.0, 4.0], [8.6, 5.6], [10.4, 6.8],
    ];

    _buildWalls() {
        this._walls = [];
        for (const side of [-1, 1]) {
            const mesh = this._makeRibbon(
                DelgadoModule.WALL_PROFILE.length, 110,
                getDelgadoSceneTexture('wall'));
            mesh.name = side < 0 ? 'delgado-wall-left' : 'delgado-wall-right';
            this.group.add(mesh);
            this._walls.push({ mesh, side });
        }
        // Arco superior ligando as paredes (tecido com vilosidades).
        this._arch = this._makeRibbon(17, 110,
            getDelgadoSceneTexture('wall'));
        this._arch.name = 'delgado-upper-arch';
        this.group.add(this._arch);
    }

    _makeRibbon(cols, rows, texture, color = 0xffffff) {
        const positions = new Float32Array((rows + 1) * cols * 3);
        const uvs = new Float32Array((rows + 1) * cols * 2);
        const indices = [];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols - 1; c++) {
                const a = r * cols + c;
                const b = a + cols;
                indices.push(a, a + 1, b, b, a + 1, b + 1);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position',
            new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('uv',
            new THREE.BufferAttribute(uvs, 2).setUsage(THREE.DynamicDrawUsage));
        geo.setIndex(indices);
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            map: texture, fog: false, side: THREE.DoubleSide, color,
        }));
        mesh.frustumCulled = false;
        mesh.userData.cols = cols;
        mesh.userData.rows = rows;
        return mesh;
    }

    _updateWalls(playerZ) {
        const profile = DelgadoModule.WALL_PROFILE;
        for (const { mesh, side } of this._walls) {
            const cols = mesh.userData.cols;
            const rows = mesh.userData.rows;
            const pos = mesh.geometry.attributes.position.array;
            const uv = mesh.geometry.attributes.uv.array;
            for (let r = 0; r <= rows; r++) {
                const localZ = SCENERY_NEAR + (r / rows) * SCENERY_LENGTH;
                const wz = playerZ + localZ;
                const cx = trackCenterX(wz);
                const ey = trackElevationY(wz) + this._profileAtZ(wz) * 0.92;
                const narrow = this._inNarrow(wz - this._anchorZ);
                // Largura do cânion respira com a distância (cada
                // lado no seu ritmo) e fecha nas passagens
                // estreitas — sem nunca invadir as faixas.
                const widthVar = 1 + Math.sin(wz * 0.045 + side * 2.1) * 0.13
                    + Math.sin(wz * 0.11 + side * 5.0) * 0.06
                    - narrow * 0.10;
                for (let c = 0; c < cols; c++) {
                    const i = r * cols + c;
                    const [px, py] = profile[c];
                    const bulge = Math.sin(wz * 0.16 + c * 1.35 + side) * 0.16
                        + Math.sin(wz * 0.37 + c * 2.6) * 0.07;
                    pos[i * 3] = cx + side * (px * widthVar + bulge);
                    pos[i * 3 + 1] = ey + py
                        + Math.sin(wz * 0.13 + c * 1.8 + side * 3.0) * 0.14;
                    pos[i * 3 + 2] = wz;
                    // u = altura da parede, v = distância do mundo.
                    uv[i * 2] = 1 - c / (cols - 1);
                    uv[i * 2 + 1] = wz / WALL_TILE;
                }
            }
            mesh.geometry.attributes.position.needsUpdate = true;
            mesh.geometry.attributes.uv.needsUpdate = true;
        }
        // Arco superior.
        {
            const mesh = this._arch;
            const cols = mesh.userData.cols;
            const rows = mesh.userData.rows;
            const pos = mesh.geometry.attributes.position.array;
            const uv = mesh.geometry.attributes.uv.array;
            for (let r = 0; r <= rows; r++) {
                const localZ = SCENERY_NEAR + (r / rows) * SCENERY_LENGTH;
                const wz = playerZ + localZ;
                const cx = trackCenterX(wz);
                const ey = trackElevationY(wz) + this._profileAtZ(wz) * 0.92;
                const widthVar = 1 + Math.sin(wz * 0.04 + 1.2) * 0.10;
                for (let c = 0; c < cols; c++) {
                    const i = r * cols + c;
                    const u = c / (cols - 1);
                    const ang = Math.PI * (1 - u); // esquerda → direita
                    const rx = 10.2 * widthVar;
                    const ry = 2.7 + Math.sin(wz * 0.09 + u * 4.0) * 0.35;
                    pos[i * 3] = cx + Math.cos(ang) * rx;
                    pos[i * 3 + 1] = ey + 7.1 + Math.sin(ang) * ry;
                    pos[i * 3 + 2] = wz;
                    // Escala menor no arco: as dobras não viram
                    // arcos concêntricos sobre a pista.
                    uv[i * 2] = 0.3 + u * 0.4;
                    uv[i * 2 + 1] = wz / (WALL_TILE * 1.8);
                }
            }
            mesh.geometry.attributes.position.needsUpdate = true;
            mesh.geometry.attributes.uv.needsUpdate = true;
        }
    }

    // ─── Terraços laterais (camadas em S da arte) ────────────
    // Trechos de pista mais baixos serpenteando ao lado, fora de
    // alcance: separação vertical + perspectiva em camadas
    // comunicando a descida, como na arte conceito.
    _buildTerraces() {
        this._terraces = [];
        for (const side of [-1, 1]) {
            const mesh = this._makeRibbon(9, 90,
                getDelgadoSceneTexture('track'), 0xc9a0b8);
            mesh.name = side < 0
                ? 'delgado-terrace-left' : 'delgado-terrace-right';
            this.group.add(mesh);
            this._terraces.push({ mesh, side });
        }
    }

    _updateTerraces(playerZ) {
        for (const { mesh, side } of this._terraces) {
            const cols = mesh.userData.cols;
            const rows = mesh.userData.rows;
            const pos = mesh.geometry.attributes.position.array;
            const uv = mesh.geometry.attributes.uv.array;
            // Fase deslocada: o terraço curva em outro ritmo que a
            // pista principal, lendo como o S vizinho da arte.
            const phase = side < 0 ? -26 : 18;
            for (let r = 0; r <= rows; r++) {
                const localZ = SCENERY_NEAR + (r / rows) * SCENERY_LENGTH;
                const wz = playerZ + localZ;
                const cx = trackCenterX(wz + phase) + side * 12.5;
                const ey = trackElevationY(wz + phase)
                    + this._profileAtZ(wz) - 3.6
                    + Math.sin(wz * 0.05 + side * 2.0) * 0.5;
                for (let c = 0; c < cols; c++) {
                    const i = r * cols + c;
                    const u = c / (cols - 1);
                    const lx = -3.1 + u * 6.2;
                    const edge = smooth((Math.abs(lx) - 1.9) / 1.2);
                    pos[i * 3] = cx + lx;
                    pos[i * 3 + 1] = ey + edge * edge * 0.7
                        + Math.sin(wz * 0.5 + lx) * 0.05;
                    pos[i * 3 + 2] = wz;
                    uv[i * 2] = u;
                    uv[i * 2 + 1] = (wz + phase) / TRACK_TILE;
                }
            }
            mesh.geometry.attributes.position.needsUpdate = true;
            mesh.geometry.attributes.uv.needsUpdate = true;
        }
    }

    // ─── Floresta de vilosidades decorativas ─────────────────
    // Dedos instanciados nas paredes/terraços, fora das faixas,
    // balançando de leve. Menores e mais apagados que o
    // aglomerado-obstáculo (que tem contorno e ponta pálida).
    _buildVilli() {
        const geo = new THREE.CapsuleGeometry(0.34, 1.0, 3, 8);
        geo.translate(0, 0.84, 0); // base na origem
        const mat = new THREE.MeshBasicMaterial({
            map: getDelgadoSceneTexture('villusSkin'),
            fog: false,
        });
        this.villi = new THREE.InstancedMesh(geo, mat, VILLUS_COUNT);
        this.villi.name = 'delgado-villi-forest';
        this.villi.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.villi.frustumCulled = false;
        const color = new THREE.Color();
        this._villusData = [];
        for (let i = 0; i < VILLUS_COUNT; i++) {
            const side = i % 2 === 0 ? -1 : 1;
            const terrace = hash(i * 3.7) > 0.82;
            const data = {
                side,
                terrace,
                zOff: hash(i * 1.31) * SCENERY_LENGTH,
                xOff: terrace
                    ? 9.6 + hash(i * 2.17) * 5.4
                    : 3.75 + Math.pow(hash(i * 2.17), 1.4) * 4.6,
                height: 0.9 + Math.pow(hash(i * 4.13), 1.6) * 2.0,
                radius: 0.7 + hash(i * 5.71) * 0.65,
                lean: 0.10 + hash(i * 6.37) * 0.30,
                phase: hash(i * 7.93) * TAU,
            };
            this._villusData.push(data);
            // Magenta → rosa → laranja, variação por instância.
            const pick = hash(i * 8.51);
            if (pick < 0.45) color.setRGB(1.0, 0.62, 0.82);
            else if (pick < 0.75) color.setRGB(1.0, 0.78, 0.92);
            else color.setRGB(1.0, 0.72, 0.55);
            this.villi.setColorAt(i, color);
        }
        if (this.villi.instanceColor) {
            this.villi.instanceColor.needsUpdate = true;
        }
        this.group.add(this.villi);
    }

    _updateVilli(playerZ) {
        const d = this._dummy;
        for (let i = 0; i < VILLUS_COUNT; i++) {
            const v = this._villusData[i];
            const wz = playerZ + SCENERY_NEAR
                + wrap(v.zOff - playerZ, SCENERY_LENGTH);
            const s = wz - this._anchorZ;
            const narrow = v.terrace ? 0 : this._inNarrow(s);
            const xOff = Math.max(3.35, v.xOff * (1 - narrow * 0.16));
            const baseY = trackElevationY(wz) + this._profileAtZ(wz)
                + (v.terrace ? -3.5 : -0.35)
                + (v.terrace ? 0 : Math.max(0, xOff - 4.4) * 0.55);
            d.position.set(
                trackCenterX(wz) + v.side * xOff, baseY, wz);
            // Inclina para a pista e balança como tecido vivo.
            const sway = Math.sin(this._time * 1.5 + v.phase) * 0.055;
            d.rotation.set(
                Math.sin(this._time * 1.1 + v.phase * 1.7) * 0.04,
                v.phase,
                -v.side * (v.lean + sway));
            d.scale.set(v.radius, v.height, v.radius);
            d.updateMatrix();
            this.villi.setMatrixAt(i, d.matrix);
        }
        this.villi.instanceMatrix.needsUpdate = true;
    }

    // ─── Abertura profunda ───────────────────────────────────
    _buildOpening() {
        this.opening = new THREE.Mesh(
            new THREE.PlaneGeometry(36, 26),
            new THREE.MeshBasicMaterial({
                map: getDelgadoSceneTexture('opening'),
                fog: false,
            }));
        this.opening.name = 'delgado-deep-opening';
        this.opening.frustumCulled = false;
        this.group.add(this.opening);
    }

    _updateOpening(playerZ) {
        const z = playerZ + 54;
        this.opening.position.set(
            trackCenterX(z),
            trackElevationY(z) + this._profileAtZ(z) + 2.4,
            z);
        this.opening.rotation.set(0, Math.PI + trackHeading(z), 0);
    }

    // ─── Muco pingando das paredes ───────────────────────────
    _buildMucus() {
        this.mucus = new THREE.InstancedMesh(
            new THREE.PlaneGeometry(0.42, 0.55),
            new THREE.MeshBasicMaterial({
                map: getDelgadoSceneTexture('mucusDrop'),
                transparent: true, alphaTest: 0.1,
                depthWrite: false, fog: false,
                side: THREE.DoubleSide,
            }),
            MUCUS_COUNT);
        this.mucus.name = 'delgado-mucus-drops';
        this.mucus.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mucus.frustumCulled = false;
        this.group.add(this.mucus);
    }

    _updateMucus(playerZ) {
        const d = this._dummy;
        for (let i = 0; i < MUCUS_COUNT; i++) {
            const side = i % 2 === 0 ? -1 : 1;
            const wz = playerZ + SCENERY_NEAR
                + wrap(hash(i * 3.3) * SCENERY_LENGTH - playerZ,
                    SCENERY_LENGTH);
            const cycle = wrap(this._time * 0.14 + hash(i * 5.9), 1);
            const topY = 4.6 + hash(i * 7.1) * 2.2;
            const y = trackElevationY(wz) + this._profileAtZ(wz)
                + topY - cycle * cycle * (topY + 0.4);
            d.position.set(
                trackCenterX(wz) + side * (3.6 + hash(i * 9.4) * 2.6),
                y, wz);
            d.rotation.set(0, Math.PI, 0);
            const stretch = 1 + cycle * 0.7;
            d.scale.set(1, stretch, 1);
            d.updateMatrix();
            this.mucus.setMatrixAt(i, d.matrix);
        }
        this.mucus.instanceMatrix.needsUpdate = true;
    }

    // ─── Partículas de comida flutuando (fora das faixas) ────
    _buildFood() {
        this.food = [];
        for (let v = 0; v < 2; v++) {
            const mesh = new THREE.InstancedMesh(
                new THREE.PlaneGeometry(0.85, 0.75),
                new THREE.MeshBasicMaterial({
                    map: getDelgadoSceneTexture(`food${v}`),
                    transparent: true, alphaTest: 0.1,
                    depthWrite: false, fog: false,
                    side: THREE.DoubleSide, opacity: 0.92,
                }),
                FOOD_COUNT / 2);
            mesh.name = `delgado-food-particles-${v}`;
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this.food.push(mesh);
        }
    }

    _updateFood(playerZ) {
        const d = this._dummy;
        for (let v = 0; v < 2; v++) {
            for (let j = 0; j < FOOD_COUNT / 2; j++) {
                const i = v * (FOOD_COUNT / 2) + j;
                const side = i % 2 === 0 ? -1 : 1;
                const wz = playerZ + SCENERY_NEAR
                    + wrap(hash(i * 4.7 + 2) * SCENERY_LENGTH - playerZ,
                        SCENERY_LENGTH);
                const bob = Math.sin(this._time * 1.3 + i * 1.9) * 0.22;
                d.position.set(
                    trackCenterX(wz) + side * (3.4 + hash(i * 6.1) * 2.8),
                    trackElevationY(wz) + this._profileAtZ(wz)
                        + 0.9 + hash(i * 8.3) * 2.6 + bob,
                    wz);
                d.rotation.set(0, Math.PI, this._time * 0.25 + i);
                const sc = 0.7 + hash(i * 9.7) * 0.7;
                d.scale.set(sc, sc, 1);
                d.updateMatrix();
                this.food[v].setMatrixAt(j, d.matrix);
            }
            this.food[v].instanceMatrix.needsUpdate = true;
        }
    }

    // ─── Vírus roxo decorativo na parede ─────────────────────
    _buildViruses() {
        this.viruses = [];
        for (let i = 0; i < VIRUS_COUNT; i++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
                map: getDelgadoSceneTexture('virus'),
                transparent: true, alphaTest: 0.05, fog: false,
            }));
            sprite.name = 'delgado-virus-decoration';
            sprite.scale.set(1.5, 1.5, 1);
            this.group.add(sprite);
            this.viruses.push(sprite);
        }
    }

    _updateViruses(playerZ) {
        for (let i = 0; i < VIRUS_COUNT; i++) {
            const side = i % 2 === 0 ? 1 : -1;
            const wz = playerZ + SCENERY_NEAR
                + wrap((i / VIRUS_COUNT) * SCENERY_LENGTH
                    + hash(i * 11.3) * 22 - playerZ, SCENERY_LENGTH);
            const bob = Math.sin(this._time * 1.8 + i * 2.4) * 0.12;
            this.viruses[i].position.set(
                trackCenterX(wz) + side * 5.4,
                trackElevationY(wz) + this._profileAtZ(wz) + 1.15 + bob,
                wz);
            this.viruses[i].material.rotation =
                Math.sin(this._time * 0.9 + i * 1.7) * 0.14;
        }
    }

    // ─── Setas de descida/queda na pista ─────────────────────
    // Chevron claro deitado na pista (parte do cenário, como na
    // arte): fileiras antes de cada queda e no início das
    // descidas íngremes — antecipação visual clara.
    _arrowPositions() {
        const list = [];
        for (let base = DELGADO_ENTRY_FLAT; base < 960;
            base += DELGADO_CYCLE) {
            for (const d of CYCLE_DROPS) {
                list.push(base + d.p - 13, base + d.p - 8.5,
                    base + d.p - 4);
            }
            for (const dh of CYCLE_DOWNHILLS) {
                list.push(base + dh.from + 2, base + dh.from + 6.5);
            }
        }
        return list;
    }

    _buildArrows() {
        this._arrowS = this._arrowPositions();
        this.arrows = new THREE.InstancedMesh(
            new THREE.PlaneGeometry(1.9, 1.9),
            new THREE.MeshBasicMaterial({
                map: getDelgadoSceneTexture('chevron'),
                transparent: true, alphaTest: 0.05,
                depthWrite: false, fog: false, opacity: 0.9,
            }),
            ARROW_COUNT);
        this.arrows.name = 'delgado-descent-arrows';
        this.arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.arrows.frustumCulled = false;
        this.arrows.renderOrder = 2;
        this.group.add(this.arrows);
    }

    _updateArrows(playerZ) {
        const d = this._dummy;
        const playerS = playerZ - this._anchorZ;
        // As setas mais próximas à frente (e algumas atrás).
        const near = this._arrowS
            .filter(s => s > playerS - 16 && s < playerS + 150)
            .slice(0, ARROW_COUNT);
        for (let i = 0; i < ARROW_COUNT; i++) {
            if (i >= near.length) {
                d.position.set(0, -100, playerZ - 30);
                d.scale.set(0.001, 0.001, 0.001);
                d.rotation.set(0, 0, 0);
            } else {
                const wz = this._anchorZ + near[i];
                d.position.set(
                    trackCenterX(wz),
                    trackElevationY(wz) + this._profileAtZ(wz) + 0.09,
                    wz);
                // Deitada na pista, ponta p/ a direção da corrida
                // (o topo do mapa vira +z após a rotação).
                d.rotation.set(-Math.PI / 2, 0, -trackHeading(wz));
                const pulse = 1 + Math.sin(this._time * 3.2
                    - near[i] * 0.35) * 0.07;
                d.scale.set(pulse, pulse, 1);
            }
            d.updateMatrix();
            this.arrows.setMatrixAt(i, d.matrix);
        }
        this.arrows.instanceMatrix.needsUpdate = true;
    }

    // ─── Moedas do módulo: trilhas de queda e descida ────────
    // Arco de moedas acompanhando a queda (como na arte) e
    // fileiras nas descidas. Coleta igual à do Estômago.
    _coinLayout() {
        const coins = [];
        for (const drop of delgadoDrops(960)) {
            // Arco da queda: sobe um pouco na borda e desce com o
            // jogador até o pouso.
            const arc = [
                [-3.5, 0.85], [-0.5, 1.05], [2.5, 0.55],
                [5.5, -0.35], [8.5, -1.05], [11.5, -1.25],
            ];
            for (const [ds, dy] of arc) {
                coins.push({
                    s: drop.s + ds, lane: drop.lane,
                    y: delgadoProfileAt(drop.s - 1) + dy + 0.85,
                    taken: false,
                });
            }
        }
        for (let base = DELGADO_ENTRY_FLAT; base < 960;
            base += DELGADO_CYCLE) {
            // Fileiras nas descidas/curvas do ciclo (fora das
            // faixas bloqueadas pelos aglomerados do mesmo trecho).
            const rows = [
                { p: 3, lane: 0, n: 5, step: 3 },
                { p: 34, lane: -2, n: 3, step: 3 },
                { p: 88, lane: 0, n: 3, step: 3 },
                { p: 128, lane: 0, n: 3, step: 3 },
                { p: 144, lane: 2, n: 3, step: 2.5 },
            ];
            for (const row of rows) {
                for (let k = 0; k < row.n; k++) {
                    const s = base + row.p + k * row.step;
                    coins.push({
                        s, lane: row.lane,
                        y: delgadoProfileAt(s) + 0.85, taken: false,
                    });
                }
            }
        }
        return coins.sort((a, b) => a.s - b.s);
    }

    _buildCoins() {
        this._coins = this._coinLayout();
        // Pool de sprites com a MESMA moeda dos chunks/Estômago.
        this._coinPool = [];
        const tex = getCoinTexture();
        for (let i = 0; i < 40; i++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
                map: tex, transparent: true, alphaTest: 0.5, fog: false,
            }));
            sprite.name = 'delgado-coin';
            sprite.scale.set(0.62, 0.62, 1);
            sprite.visible = false;
            this.group.add(sprite);
            this._coinPool.push(sprite);
        }
    }

    _resetCoins() {
        for (const coin of this._coins) {
            coin.taken = false;
            coin.ms = 0; coin.ml = 0; coin.my = 0;
        }
    }

    _updateCoinMeshes(playerZ) {
        const playerS = playerZ - this._anchorZ;
        let poolIdx = 0;
        for (const coin of this._coins) {
            const effS = coin.s + (coin.ms || 0);
            const rel = effS - playerS;
            if (coin.taken || rel < -14 || rel > 90) continue;
            if (poolIdx >= this._coinPool.length) break;
            const sprite = this._coinPool[poolIdx++];
            const wz = this._anchorZ + effS;
            sprite.visible = true;
            sprite.position.set(
                trackCenterX(wz) + coin.lane + (coin.ml || 0),
                trackElevationY(wz) + coin.y + (coin.my || 0)
                    + Math.sin(this._time * 2.6 + coin.s) * 0.07,
                wz);
            // Giro retrô em passos (achatamento em X, como Coin.js).
            const step = Math.floor(this._time * 9 + coin.s) % 8;
            const squash = [1, 0.55, 0.18, 0.55][step % 4];
            sprite.scale.set(0.62 * squash, 0.62, 1);
        }
        for (; poolIdx < this._coinPool.length; poolIdx++) {
            this._coinPool[poolIdx].visible = false;
        }
    }

    // ─── Aglomerados de vilosidades (obstáculo principal) ────
    // Layout determinístico por ciclo (segmentos especiais da
    // spec): ALTO magenta de pontas pálidas = trocar de faixa
    // (topo do AABB 1,90 m — pulo não passa); BAIXO laranja e
    // largo = pular ou desviar (topo 1,10 m). Nenhuma fileira
    // bloqueia as 3 faixas, nenhuma nasce em zona de pouso de
    // queda, espaçamento mínimo 8 m entre fileiras. Os altos
    // balançam e se estendem para a pista (formação móvel) com
    // amplitude que nunca fecha a faixa vizinha. Colisão em
    // coordenadas de pista, espelhando PlayerController.
    static CLUSTER_ROWS = [
        // [p, faixa, tipo] — tipo: 'tall' | 'low'
        [12, 0, 'low'],
        [22, -2, 'tall'],
        [32, 2, 'tall'], [32, 0, 'low'],
        [42, 0, 'tall'],
        [52, -2, 'low'], [52, 2, 'low'],
        // queda p=64, pouso livre até p=79; quem pula na borda
        // pousa até ~21 m depois (p≈85) — primeiro aglomerado
        // só em p=90, com a faixa central livre.
        [90, 2, 'tall'],
        [98, 0, 'low'], [98, -2, 'tall'],
        // queda p=110, pouso livre até p=125
        [132, -2, 'tall'], [132, 2, 'tall'],
        [142, 0, 'low'],
    ];

    _clusterLayout() {
        const list = [];
        for (let base = DELGADO_ENTRY_FLAT; base < 960;
            base += DELGADO_CYCLE) {
            for (const [p, lane, kind] of DelgadoModule.CLUSTER_ROWS) {
                list.push({ s: base + p, lane, kind });
            }
        }
        return list;
    }

    _buildClusters() {
        this._clusters = this._clusterLayout();
        this._clusterPool = [];
        for (let i = 0; i < 24; i++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
                map: getDelgadoSceneTexture('villusTall'),
                transparent: true, alphaTest: 0.05, fog: false,
            }));
            sprite.name = 'delgado-villus-cluster';
            sprite.visible = false;
            const shadow = new THREE.Mesh(
                new THREE.CircleGeometry(0.85, 14),
                new THREE.MeshBasicMaterial({
                    color: 0x2A0418, transparent: true, opacity: 0.34,
                    depthWrite: false, fog: false,
                }));
            shadow.rotation.x = -Math.PI / 2;
            shadow.visible = false;
            shadow.renderOrder = 1;
            this.group.add(sprite, shadow);
            this._clusterPool.push({ sprite, shadow });
        }
    }

    /** Geometria lógica do aglomerado (visual = vão real). */
    static clusterBox(kind) {
        return kind === 'tall'
            ? { center: 0.95, hw: 0.5, hh: 0.95, hd: 0.35 }
            : { center: 0.55, hw: 0.65, hh: 0.55, hd: 0.35 };
    }

    _clusterSway(cluster) {
        // Formação móvel: balanço lateral + extensão (escala).
        const amp = cluster.kind === 'tall' ? 0.22 : 0.10;
        return Math.sin(this._time * 1.9 + cluster.s * 0.7) * amp;
    }

    _updateClusterMeshes(playerZ) {
        const playerS = playerZ - this._anchorZ;
        let idx = 0;
        for (const cluster of this._clusters) {
            const rel = cluster.s - playerS;
            if (rel < -14 || rel > 95) continue;
            if (idx >= this._clusterPool.length) break;
            const { sprite, shadow } = this._clusterPool[idx++];
            const wz = this._anchorZ + cluster.s;
            const groundY = trackElevationY(wz) + this._profileAtZ(wz);
            const box = DelgadoModule.clusterBox(cluster.kind);
            const sway = this._clusterSway(cluster);
            const x = trackCenterX(wz) + cluster.lane + sway;
            // Fade depois de passar o jogador, antes da câmera
            // (billboard cruzando a câmera vira cortina).
            const fade = Math.max(0, Math.min(1, (rel + 3.2) / 2.6));
            sprite.visible = fade > 0;
            sprite.material.map = getDelgadoSceneTexture(
                cluster.kind === 'tall' ? 'villusTall' : 'villusLow');
            sprite.material.opacity = fade;
            const extend = cluster.kind === 'tall'
                ? 1 + Math.sin(this._time * 2.3 + cluster.s) * 0.06 : 1;
            if (cluster.kind === 'tall') {
                sprite.scale.set(1.75 * extend, 2.3, 1);
                sprite.position.set(x, groundY + 1.0, wz);
            } else {
                sprite.scale.set(2.0, 1.3, 1);
                sprite.position.set(x, groundY + 0.58, wz);
            }
            sprite.material.rotation =
                Math.sin(this._time * 1.9 + cluster.s * 0.7) * 0.05;
            shadow.visible = fade > 0;
            shadow.position.set(x, groundY + 0.05, wz);
            shadow.scale.set(
                cluster.kind === 'tall' ? 1.0 : 1.25, 0.55, 1);
            shadow.material.opacity = 0.34 * fade;
            cluster._box = box;
            cluster._sway = sway;
        }
        for (; idx < this._clusterPool.length; idx++) {
            this._clusterPool[idx].sprite.visible = false;
            this._clusterPool[idx].shadow.visible = false;
        }
    }

    // ─── Detritos caindo (com sombra de aviso) ───────────────
    static DEBRIS_ROWS = [
        [46, 2], [90, -2], [136, 2],
    ];
    // p=90: detrito na faixa -2 + aglomerado alto na 2 = centro
    // livre logo após o pouso da queda.

    _buildDebris() {
        this._debris = [];
        for (let base = DELGADO_ENTRY_FLAT; base < 960;
            base += DELGADO_CYCLE) {
            for (const [p, lane] of DelgadoModule.DEBRIS_ROWS) {
                this._debris.push({ s: base + p, lane });
            }
        }
        this._debrisPool = [];
        for (let i = 0; i < 8; i++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
                map: getDelgadoSceneTexture(`food${i % 2}`),
                transparent: true, alphaTest: 0.05, fog: false,
            }));
            sprite.name = 'delgado-falling-debris';
            sprite.scale.set(1.0, 0.9, 1);
            sprite.visible = false;
            const shadow = new THREE.Mesh(
                new THREE.CircleGeometry(0.5, 14),
                new THREE.MeshBasicMaterial({
                    color: 0x2A0418, transparent: true, opacity: 0,
                    depthWrite: false, fog: false,
                }));
            shadow.rotation.x = -Math.PI / 2;
            shadow.visible = false;
            shadow.renderOrder = 1;
            this.group.add(sprite, shadow);
            this._debrisPool.push({ sprite, shadow });
        }
    }

    /** Altura lógica do detrito no ciclo (cai, pousa, some). */
    _debrisHeight(debris) {
        const cycle = wrap(this._time + debris.s * 0.47, 2.8);
        if (cycle < 1.15) {
            const p = cycle / 1.15;
            return { y: 4.3 - p * p * 3.75, shadowP: p };
        }
        if (cycle < 2.2) return { y: 0.55, shadowP: 1 };
        return { y: 4.3, shadowP: 0 };
    }

    _updateDebrisMeshes(playerZ) {
        const playerS = playerZ - this._anchorZ;
        let idx = 0;
        for (const debris of this._debris) {
            const rel = debris.s - playerS;
            if (rel < -14 || rel > 95) continue;
            if (idx >= this._debrisPool.length) break;
            const { sprite, shadow } = this._debrisPool[idx++];
            const wz = this._anchorZ + debris.s;
            const groundY = trackElevationY(wz) + this._profileAtZ(wz);
            const { y, shadowP } = this._debrisHeight(debris);
            const fade = Math.max(0, Math.min(1, (rel + 3.2) / 2.6));
            sprite.visible = fade > 0;
            sprite.material.opacity = fade;
            sprite.position.set(
                trackCenterX(wz) + debris.lane, groundY + y, wz);
            sprite.material.rotation =
                Math.sin(this._time * 3 + debris.s) * 0.18;
            shadow.visible = fade > 0 && shadowP > 0;
            shadow.position.set(
                trackCenterX(wz) + debris.lane, groundY + 0.05, wz);
            const ss = 0.35 + shadowP * 0.85;
            shadow.scale.set(ss, ss * 0.6, 1);
            shadow.material.opacity = (0.12 + shadowP * 0.42) * fade;
        }
        for (; idx < this._debrisPool.length; idx++) {
            this._debrisPool[idx].sprite.visible = false;
            this._debrisPool[idx].shadow.visible = false;
        }
    }

    /** Colisão aglomerado/detrito em coordenadas de pista. */
    _updateHazardCollision(playerZ) {
        const player = this.playerRef;
        if (!player || !this.onDeath) return;
        const playerS = playerZ - this._anchorZ;
        const playerHH = player.isSliding ? 0.25 : 0.5;
        const hit = (s, laneX, centerY, hw, hh, hd) => (
            Math.abs(playerS - s) < 0.4 + hd
            && Math.abs(player.laneX - laneX) < 0.4 + hw
            && Math.abs(player.heightY - centerY) < playerHH + hh
        );
        for (const cluster of this._clusters) {
            if (cluster._passedThrough) continue;
            if (Math.abs(cluster.s - playerS) > 2) continue;
            const box = DelgadoModule.clusterBox(cluster.kind);
            const centerY = this._profileAtZ(this._anchorZ + cluster.s)
                + box.center;
            if (hit(cluster.s, cluster.lane + this._clusterSway(cluster),
                centerY, box.hw, box.hh, box.hd)) {
                if (this.onDeath(player.position)) {
                    cluster._passedThrough = true;
                }
                return;
            }
        }
        for (const debris of this._debris) {
            if (debris._passedThrough) continue;
            if (Math.abs(debris.s - playerS) > 2) continue;
            const { y } = this._debrisHeight(debris);
            const centerY = this._profileAtZ(this._anchorZ + debris.s) + y;
            if (hit(debris.s, debris.lane, centerY, 0.4, 0.4, 0.4)) {
                if (this.onDeath(player.position)) {
                    debris._passedThrough = true;
                }
                return;
            }
        }
    }

    _updateCoinCollection(playerZ, dt = 0) {
        const player = this.playerRef;
        if (!player) return;
        const playerS = playerZ - this._anchorZ;
        const magnet = this.magnetState?.();
        for (const coin of this._coins) {
            if (coin.taken) continue;
            coin.ms = coin.ms || 0; coin.ml = coin.ml || 0;
            coin.my = coin.my || 0;
            // Ímã de Moedas: a moeda voa até o grão (coordenadas
            // de pista), sem precisar trocar de faixa.
            if (magnet?.active) {
                const ds = playerS - (coin.s + coin.ms);
                const dl = player.laneX - (coin.lane + coin.ml);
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
            if (Math.abs(coin.s + coin.ms - playerS) > 1.1) continue;
            if (Math.abs(player.laneX - (coin.lane + coin.ml)) > 0.95) continue;
            if (Math.abs(player.heightY - (coin.y + coin.my)) > 1.15) continue;
            coin.taken = true;
            if (this.onCoin) this.onCoin(coin);
        }
    }
}
