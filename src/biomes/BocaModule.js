/**
 * BocaModule.js — Boca ilustrada em camadas 2.5D
 *
 * Reconstrução visual (2026-12-15/16): a Boca é geometria real do
 * mundo com arte pixel-art 16-bit desenhada, como um arcade ilustrado:
 *   1. cavidade da boca: paredes (bochechas) e teto (palato/gengivas)
 *      como superfície longitudinal ao longo do traçado, textura fixa
 *      no mundo — o cenário inteiro avança por perspectiva real quando
 *      a câmera desce em direção à garganta (sem plano preso à câmera
 *      com textura rolando, que lia como caleidoscópio);
 *   2. garganta escura profunda e assimétrica ao fundo do traçado;
 *   3. dentes superiores nascendo da gengiva do teto + moldura de
 *      primeiro plano envolvendo a tela;
 *   4. língua orgânica como pista infinita, travada no mundo;
 *   5. dentes inferiores em variantes próprias recuando nas laterais;
 *   6. jogador, moedas e obstáculos continuam no mundo do gameplay.
 *
 * A língua é uma única fita contínua com silhueta curva irregular e
 * textura de dobras rolando na velocidade da corrida — sem segmentos
 * retangulares de estrada e sem geometria em escada. Os dentes são
 * sprites desenhados (variantes de silhueta), não blocos geométricos.
 *
 * Gameplay não muda: lanes, AABBs, chunks, DDA e controles são os
 * mesmos. O módulo só expõe `chewState` para o dente-obstáculo descer
 * no fechamento da mastigação, com aviso, como antes.
 *
 * Performance: instancing nos dentes/gotas, geometrias reutilizadas,
 * nenhum mesh criado por frame e nenhum objeto alocado no update.
 */
import * as THREE from 'three';
import { getBocaSceneTexture } from '../sprites/index.js';
import {
    trackCenterX, trackElevationY, trackHeading,
} from '../world/TrackPath.js';

const FOLD_LENGTH = 6.8;       // comprimento de uma dobra geométrica da língua (m)
const TONGUE_TEX_LENGTH = 27.2; // período da textura da língua (m): tile longo
                                // com 4 dobras irregulares, sem costura de faixa
const TONGUE_LENGTH = 190;
const LOWER_PER_SIDE = 32;
const LOWER_SPACING = 3.45;
const LOWER_SPAN = LOWER_PER_SIDE * LOWER_SPACING;
const UPPER_PER_SIDE = 64;
const UPPER_SPACING = 2.10;
const UPPER_SPAN = UPPER_PER_SIDE * UPPER_SPACING;
const DROP_COUNT = 18;
const TAU_WAVE = Math.PI * 2;

const CHEW_PHASES = [
    ['open', 1.7],
    ['warning', 0.85],
    ['closing', 0.65],
    ['hold', 0.75],
    ['opening', 0.9],
];
const CHEW_PERIOD = CHEW_PHASES.reduce((s, [, d]) => s + d, 0);

const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const wrap = (v, span) => ((v % span) + span) % span;
const hash = n => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
};

/** Altura visual da língua: plana sob as lanes, bordas caindo. */
function tongueProfileY(x) {
    // Domo suave e contínuo: a queda para as bordas começa cedo e
    // acelera aos poucos, sem quina longitudinal marcando onde o
    // plano das lanes termina (a costura visual das faixas).
    const edge = smooth((Math.abs(x) - 1.9) / 4.3);
    return -0.07 - 0.92 * Math.pow(edge, 1.7);
}

function layerMaterial(name, { foreground = false } = {}) {
    return new THREE.MeshBasicMaterial({
        map: getBocaSceneTexture(name),
        alphaTest: 0.5,
        transparent: foreground,
        depthTest: !foreground,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
    });
}

export class BocaModule {
    constructor(scene, camera) {
        this.group = new THREE.Group();
        this.group.visible = false;
        scene.add(this.group);

        this.active = false;
        this._time = 0;
        this._flow = 0;
        this._cycleTime = 0.4;
        this._forcedUntil = -1;
        this._dummy = new THREE.Object3D();
        this._camera = camera;
        this._aspect = camera.aspect || 0.5;
        this._fov = camera.fov || 62;

        this.chewState = { phase: 'open', amount: 0, warning: 0 };

        this._buildCavity();
        this._buildGumRidges();
        this._buildThroat();
        this._buildTongue();
        this._buildLowerTeeth();
        this._buildUpperTeeth();
        this._buildSaliva();
        this._buildPassingWorld();
        this._buildForegroundJaw(camera);
        this.handleResize(this._aspect, this._fov);
    }

    // ─── Cavidade: paredes + teto como geometria do mundo ─────
    // Perfil transversal da boca (x lateral, y altura), da base da
    // bochecha esquerda, subindo pela parede, atravessando o palato
    // e descendo pela bochecha direita. Assimétrico de propósito:
    // esquerda um pouco mais estreita e alta que a direita.
    static CAVITY_PROFILE = [
        [-5.60, -1.40], [-5.50, 0.60], [-5.35, 2.40], [-5.05, 3.90],
        [-4.55, 5.00], [-3.70, 5.85], [-2.20, 6.35], [-0.70, 6.55],
        [0.80, 6.50], [2.30, 6.28], [3.80, 5.78], [4.65, 4.92],
        [5.12, 3.82], [5.42, 2.30], [5.58, 0.50], [5.68, -1.40],
    ];
    static CAVITY_TILE = 24;   // comprimento de um tile da textura (m)
    static CAVITY_NEAR = -16;  // começa atrás da câmera
    static CAVITY_LENGTH = 132;

    _buildCavity() {
        const profile = BocaModule.CAVITY_PROFILE;
        const cols = 40;
        const rows = 132;
        this._cavityCols = cols;
        this._cavityRows = rows;
        // Amostra o perfil com Catmull-Rom para a silhueta orgânica.
        this._cavityProfileX = new Float32Array(cols + 1);
        this._cavityProfileY = new Float32Array(cols + 1);
        const pt = i => profile[Math.max(0, Math.min(profile.length - 1, i))];
        for (let c = 0; c <= cols; c++) {
            const t = (c / cols) * (profile.length - 1);
            const i = Math.min(profile.length - 2, Math.floor(t));
            const f = t - i;
            const [p0, p1, p2, p3] = [pt(i - 1), pt(i), pt(i + 1), pt(i + 2)];
            for (let axis = 0; axis < 2; axis++) {
                const v = 0.5 * ((2 * p1[axis])
                    + (-p0[axis] + p2[axis]) * f
                    + (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * f * f
                    + (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * f * f * f);
                if (axis === 0) this._cavityProfileX[c] = v;
                else this._cavityProfileY[c] = v;
            }
        }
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
        this._cavityTex = getBocaSceneTexture('cavity');
        this.cavity = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            map: this._cavityTex,
            fog: false,
            side: THREE.DoubleSide,
        }));
        this.cavity.name = 'boca-cavity-walls-ceiling';
        this.cavity.frustumCulled = false;
        this.group.add(this.cavity);
    }

    _updateCavity(playerZ) {
        const { amount } = this.chewState;
        const cols = this._cavityCols;
        const rows = this._cavityRows;
        const pos = this.cavity.geometry.attributes.position.array;
        const uv = this.cavity.geometry.attributes.uv.array;
        const tile = BocaModule.CAVITY_TILE;
        for (let r = 0; r <= rows; r++) {
            const localZ = BocaModule.CAVITY_NEAR
                + (r / rows) * BocaModule.CAVITY_LENGTH;
            const wz = playerZ + localZ;
            const cx = trackCenterX(wz);
            const ey = trackElevationY(wz);
            // Convergência suave ao fundo (a boca afunila em direção
            // à garganta) + respiração orgânica da largura presa ao
            // mundo: as paredes ondulam ao longo do percurso e os
            // detalhes passam pelas bordas por perspectiva real.
            const taper = 1 - 0.16 * smooth((localZ - 25) / 95);
            const widthPulse = 1 + Math.sin(wz * 0.23) * 0.022
                + Math.sin(wz * 0.071 + 2.0) * 0.016;
            const ceilPulse = 1 + Math.sin(wz * 0.19 + 1.1) * 0.018;
            for (let c = 0; c <= cols; c++) {
                const i = r * (cols + 1) + c;
                const px = this._cavityProfileX[c];
                const py = this._cavityProfileY[c];
                const topness = smooth((py - 3.2) / 3.2);
                // Mastigação: o teto desce e as paredes apertam um
                // pouco — a boca inteira fecha, não só os dentes.
                const bulge = Math.sign(px)
                    * Math.sin(wz * 0.45 + py * 0.8) * 0.07 * (1 - topness);
                pos[i * 3] = cx + px * taper * widthPulse
                    * (1 - amount * 0.035) + bulge;
                pos[i * 3 + 1] = ey + py * taper * ceilPulse
                    - amount * 0.55 * topness;
                pos[i * 3 + 2] = wz;
                // uv.v = distância do traçado: textura FIXA NO MUNDO,
                // offset sempre zero. O movimento é só a câmera
                // avançando pela cavidade.
                uv[i * 2] = c / cols;
                uv[i * 2 + 1] = wz / tile;
            }
        }
        this.cavity.geometry.attributes.position.needsUpdate = true;
        this.cavity.geometry.attributes.uv.needsUpdate = true;
    }

    // ─── Crista de gengiva contínua da fileira superior ───────
    // Faixa longitudinal de tecido de onde os dentes superiores
    // nascem: fita do mundo ao longo do traçado (mesma técnica da
    // cavidade/língua), perfil transversal do declive interno
    // junto ao palato, passando pela parte inferior da crista
    // (onde as raízes dos dentes entram) e fundindo na bochecha.
    // As extremidades do perfil ficam DENTRO da cavidade (acima do
    // teto / atrás da parede), então a transição crista→teto é
    // contínua em reta, curva, descida e mastigação — entre um
    // dente e outro aparece gengiva, nunca vão de cavidade
    // vermelha separando o dente do teto (dente-ilha da auditoria
    // de 2026-12-16). Textura fixa no mundo (uv.v = distância).
    static GUM_RIDGE_PROFILE = [
        [1.60, 6.55], [2.60, 6.22], [3.35, 5.80], [3.80, 5.46],
        [4.18, 5.22], [4.60, 4.96], [5.05, 4.58], [5.38, 4.05],
    ];
    static GUM_RIDGE_TILE = 9;    // comprimento de um tile (m)
    static GUM_RIDGE_NEAR = -14;  // começa atrás da câmera
    static GUM_RIDGE_LENGTH = 154;

    _buildGumRidges() {
        const profile = BocaModule.GUM_RIDGE_PROFILE;
        const cols = 14;
        const rows = 120;
        this._ridgeCols = cols;
        this._ridgeRows = rows;
        // Amostra o perfil com Catmull-Rom (silhueta orgânica).
        this._ridgeProfileX = new Float32Array(cols + 1);
        this._ridgeProfileY = new Float32Array(cols + 1);
        const pt = i => profile[Math.max(0, Math.min(profile.length - 1, i))];
        for (let c = 0; c <= cols; c++) {
            const t = (c / cols) * (profile.length - 1);
            const i = Math.min(profile.length - 2, Math.floor(t));
            const f = t - i;
            const [p0, p1, p2, p3] = [pt(i - 1), pt(i), pt(i + 1), pt(i + 2)];
            for (let axis = 0; axis < 2; axis++) {
                const v = 0.5 * ((2 * p1[axis])
                    + (-p0[axis] + p2[axis]) * f
                    + (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * f * f
                    + (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * f * f * f);
                if (axis === 0) this._ridgeProfileX[c] = v;
                else this._ridgeProfileY[c] = v;
            }
        }
        this._gumRidgeTex = getBocaSceneTexture('gumRidge');
        this.gumRidges = [];
        for (const side of [-1, 1]) {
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
            const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
                map: this._gumRidgeTex,
                fog: false,
                side: THREE.DoubleSide,
            }));
            mesh.name = side < 0 ? 'boca-upper-gum-ridge-left' : 'boca-upper-gum-ridge-right';
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this.gumRidges.push({ side, mesh });
        }
    }

    _updateGumRidges(playerZ) {
        const { amount } = this.chewState;
        const cols = this._ridgeCols;
        const rows = this._ridgeRows;
        const tile = BocaModule.GUM_RIDGE_TILE;
        for (const { side, mesh } of this.gumRidges) {
            const pos = mesh.geometry.attributes.position.array;
            const uv = mesh.geometry.attributes.uv.array;
            for (let r = 0; r <= rows; r++) {
                const localZ = BocaModule.GUM_RIDGE_NEAR
                    + (r / rows) * BocaModule.GUM_RIDGE_LENGTH;
                const wz = playerZ + localZ;
                const cx = trackCenterX(wz);
                const ey = trackElevationY(wz);
                // Mesma convergência/respiração/mastigação da
                // cavidade: a crista acompanha o teto em curva,
                // morro e fechamento, sem descolar dele.
                const taper = 1 - 0.16 * smooth((localZ - 25) / 95);
                const widthPulse = 1 + Math.sin(wz * 0.23) * 0.022
                    + Math.sin(wz * 0.071 + 2.0) * 0.016;
                const ceilPulse = 1 + Math.sin(wz * 0.19 + 1.1) * 0.018;
                for (let c = 0; c <= cols; c++) {
                    const i = r * (cols + 1) + c;
                    const px = side * this._ridgeProfileX[c];
                    const py = this._ridgeProfileY[c];
                    const topness = smooth((py - 3.2) / 3.2);
                    const bulge = Math.sign(px)
                        * Math.sin(wz * 0.45 + py * 0.8) * 0.07 * (1 - topness);
                    pos[i * 3] = cx + px * taper * widthPulse
                        * (1 - amount * 0.035) + bulge;
                    pos[i * 3 + 1] = ey + py * taper * ceilPulse
                        - amount * 0.55 * topness;
                    pos[i * 3 + 2] = wz;
                    uv[i * 2] = c / cols;
                    uv[i * 2 + 1] = wz / tile;
                }
            }
            mesh.geometry.attributes.position.needsUpdate = true;
            mesh.geometry.attributes.uv.needsUpdate = true;
        }
    }

    // ─── Garganta: destino escuro ao fundo do traçado ──────────
    _buildThroat() {
        this.throat = new THREE.Mesh(
            new THREE.PlaneGeometry(19, 14),
            new THREE.MeshBasicMaterial({
                map: getBocaSceneTexture('throat'),
                fog: false,
            }),
        );
        this.throat.name = 'boca-throat';
        this.throat.frustumCulled = false;
        this.group.add(this.throat);
    }

    _updateThroat(playerZ) {
        // Plano do mundo no fim do trecho visível, centrado na
        // direção do traçado (curva/morro): é para onde o milho
        // desce. Sem pulso, sem escala animada, sem movimento próprio.
        const z = playerZ + 36;
        this.throat.position.set(
            trackCenterX(z), trackElevationY(z) + 2.45, z);
        this.throat.rotation.set(0, Math.PI + trackHeading(z), 0);
    }

    _frustumAt(distance) {
        const height = 2 * distance * Math.tan(THREE.MathUtils.degToRad(this._fov) / 2);
        return { width: height * this._aspect, height };
    }

    handleResize(aspect, fov = this._fov) {
        if (!aspect) return;
        this._aspect = aspect;
        this._fov = fov || this._fov;
        this._layoutForegroundJaw();
    }

    // ─── Camada 5: língua orgânica contínua ────────────────────
    _buildTongue() {
        this._tongueTex = getBocaSceneTexture('tongue').clone();
        this._tongueTex.needsUpdate = true;
        this._tongueTex.repeat.set(1, 1); // UV já está em unidades do tile longo

        const cols = 25;
        const rows = 110;
        const positions = [];
        const uvs = [];
        const indices = [];
        for (let r = 0; r <= rows; r++) {
            const t = r / rows;
            const z = -14 + t * TONGUE_LENGTH;
            // Silhueta: larga perto da câmera, estreita em direção à
            // garganta, com ondulação irregular nas bordas.
            const far = smooth((z - 8) / 78);
            const halfW = 6.85 - far * 2.05
                + Math.sin(z * 0.31) * 0.16
                + Math.sin(z * 0.117 + 1.3) * 0.13;
            for (let c = 0; c <= cols; c++) {
                const u = c / cols;
                const x = -halfW + u * halfW * 2;
                // Dobra geométrica suave alinhada à textura; sob as
                // lanes a altura do jogador não muda.
                const foldY = Math.sin(z * (Math.PI * 2 / FOLD_LENGTH)) * 0.055
                    * (1 - smooth((Math.abs(x) - 2.4) / 3.4) * 0.55);
                positions.push(x, tongueProfileY(x) + foldY, z);
                uvs.push(u, z / TONGUE_TEX_LENGTH);
            }
        }
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const a = r * (cols + 1) + c;
                const b = a + cols + 1;
                indices.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        // Base local da fita: a cada frame os vértices são reposicionados
        // pelo traçado (curva + morro) — geometria reutilizada, sem
        // criar mesh novo. Ver _updateTongue.
        this._tongueCols = cols;
        this._tongueRows = rows;
        this._tongueBaseX = new Float32Array(positions.length / 3);
        this._tongueBaseZ = new Float32Array(positions.length / 3);
        for (let i = 0; i < positions.length / 3; i++) {
            this._tongueBaseX[i] = positions[i * 3];
            this._tongueBaseZ[i] = positions[i * 3 + 2];
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);

        this._tongue = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            map: this._tongueTex,
            fog: false,
        }));
        this._tongue.name = 'boca-tongue';
        this._tongue.frustumCulled = false;
        this.group.add(this._tongue);
    }

    _updateTongue(playerZ) {
        const { amount } = this.chewState;
        // Fita contínua seguindo o traçado: cada fileira de vértices
        // recebe o centro/elevação da pista na sua distância, então a
        // língua curva e sobe/desce junto com o gameplay. Por cima,
        // a onda viva do músculo: dobras rolando em direção à câmera
        // (fase avança com o tempo e com a velocidade via _flow) —
        // amplitude pequena sob as lanes, maior nas bordas, para o
        // chão jogável continuar legível.
        const pos = this._tongue.geometry.attributes.position;
        const arr = pos.array;
        const squeeze = 1 - amount * 0.022;
        // Onda presa ao MUNDO (fase = distância), sem fase de
        // relógio: as dobras passam pelo jogador exatamente na
        // velocidade da corrida. Antes a fase avançava com o tempo
        // e a língua parecia se mover sozinha para frente.
        const breathe = 0.85 + 0.15 * Math.sin(this._time * 2.2);
        for (let r = 0; r <= this._tongueRows; r++) {
            const localZ = this._tongueBaseZ[r * (this._tongueCols + 1)];
            const wz = playerZ + localZ;
            const cx = trackCenterX(wz);
            const ey = trackElevationY(wz) - amount * 0.025;
            const fold = Math.sin(wz * (Math.PI * 2 / FOLD_LENGTH)) * breathe;
            for (let c = 0; c <= this._tongueCols; c++) {
                const i = r * (this._tongueCols + 1) + c;
                const lx = this._tongueBaseX[i];
                const edge = smooth((Math.abs(lx) - 2.4) / 3.6);
                const waveY = fold * (0.045 + edge * 0.085)
                    + Math.sin(wz * 0.85 + lx * 0.7) * 0.028 * (0.4 + edge);
                arr[i * 3] = cx + lx * squeeze;
                arr[i * 3 + 1] = ey + tongueProfileY(lx) + waveY;
                arr[i * 3 + 2] = wz;
            }
        }
        pos.needsUpdate = true;
        // Textura travada no mundo: uv.y já é zLocal/TONGUE_TEX_LENGTH
        // e o vértice está em wz = playerZ + zLocal, então o offset
        // que fixa o padrão no mundo é +playerZ/TONGUE_TEX_LENGTH
        // (amostragem = wz/TONGUE_TEX_LENGTH). O sinal negativo
        // anterior fazia o padrão rolar para frente a ~2× a
        // velocidade da corrida — a sensação de esteira que o
        // usuário relatou. Sem deriva extra: as dobras da textura
        // passam exatamente na velocidade da corrida.
        this._tongueTex.offset.y = (playerZ / TONGUE_TEX_LENGTH) % 1;
    }

    // ─── Camada 6: dentes inferiores com variantes próprias ────
    _buildLowerTeeth() {
        this.lowerTeeth = [];
        for (let v = 0; v < 4; v++) {
            const mesh = new THREE.InstancedMesh(
                new THREE.PlaneGeometry(1, 1),
                new THREE.MeshBasicMaterial({
                    map: getBocaSceneTexture(`lowerTooth${v}`),
                    alphaTest: 0.5,
                    fog: false,
                    side: THREE.DoubleSide,
                }),
                Math.ceil(LOWER_PER_SIDE * 2 / 4),
            );
            mesh.name = `boca-lower-teeth-${v}`;
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this.lowerTeeth.push(mesh);
        }
        this.molars = this.lowerTeeth[0]; // compatibilidade com ferramentas
    }

    _updateLowerTeeth(playerZ) {
        const { amount, warning } = this.chewState;
        const dummy = this._dummy;
        const counts = [0, 0, 0, 0];
        for (const side of [-1, 1]) {
            for (let i = 0; i < LOWER_PER_SIDE; i++) {
                const seed = i * 2 + (side > 0 ? 1 : 0);
                const variant = (i + (side > 0 ? 2 : 0)) % 4;
                const z = playerZ - 5 + wrap(i * LOWER_SPACING + (hash(seed * 8.3) - 0.5) * 1.1 - playerZ, LOWER_SPAN);
                const vary = 0.90 + hash(seed * 3.7) * 0.24;
                const tremble = warning > 0
                    ? Math.sin(this._time * 45 + seed * 9) * 0.018 * warning : 0;
                dummy.position.set(
                    trackCenterX(z)
                        + side * (4.32 - amount * 0.14 + (hash(seed * 1.9) - 0.5) * 0.14) + tremble,
                    trackElevationY(z) + 0.48 + amount * 0.24
                        + Math.sin(this._time * 2 + seed) * 0.012,
                    z,
                );
                dummy.rotation.set(0, Math.PI + trackHeading(z) - side * 0.34,
                    (hash(seed * 5.1) - 0.5) * 0.07);
                dummy.scale.set(3.05 * vary, 2.00 * vary, 1);
                dummy.updateMatrix();
                this.lowerTeeth[variant].setMatrixAt(counts[variant]++, dummy.matrix);
            }
        }
        for (const mesh of this.lowerTeeth) mesh.instanceMatrix.needsUpdate = true;
    }

    // ─── Camada 4: dentes superiores recuando em perspectiva ───
    _buildUpperTeeth() {
        this.upperTeeth = [];
        for (let v = 0; v < 3; v++) {
            const mesh = new THREE.InstancedMesh(
                new THREE.PlaneGeometry(1, 1),
                new THREE.MeshBasicMaterial({
                    map: getBocaSceneTexture(`upperTooth${v}`),
                    alphaTest: 0.5,
                    fog: false,
                    side: THREE.DoubleSide,
                }),
                Math.ceil(UPPER_PER_SIDE * 2 / 3),
            );
            mesh.name = `boca-upper-teeth-${v}`;
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this.upperTeeth.push(mesh);
        }
    }

    _updateUpperTeeth(playerZ) {
        const { amount, warning } = this.chewState;
        const dummy = this._dummy;
        const counts = [0, 0, 0];
        for (const side of [-1, 1]) {
            for (let i = 0; i < UPPER_PER_SIDE; i++) {
                const seed = 100 + i * 2 + (side > 0 ? 1 : 0);
                const variant = (i + (side > 0 ? 1 : 0)) % 3;
                // Recicla a partir de +1 m: o dente colado na câmera
                // mostrava o topo do trapézio contra o palato.
                const z = playerZ + 1 + wrap(i * UPPER_SPACING + (hash(seed * 6.1) - 0.5) * 0.7 - playerZ, UPPER_SPAN);
                // Variação estreita: mesmo o menor dente precisa
                // manter a raiz embutida na crista de gengiva.
                const vary = 0.95 + hash(seed * 2.9) * 0.13;
                const tremble = warning > 0
                    ? Math.sin(this._time * 43 + seed * 7) * 0.016 * warning : 0;
                // Fileira densa (espaçamento 2,10 m, dente 2,08 m de
                // largura) com a faixa de gengiva do sprite em
                // largura total: as gengivas vizinhas se encostam e
                // o topo do sprite (centro y=5,42 + metade de
                // 2,90 m ≈ 6,87) fica dentro da crista/teto. A
                // coroa nasce da gengiva contínua em qualquer
                // ângulo — sem ilha flutuante. Desce com o teto na
                // mastigação, igual à crista e à cavidade.
                dummy.position.set(
                    trackCenterX(z)
                        + side * (3.78 - amount * 0.10 + (hash(seed * 1.7) - 0.5) * 0.10) + tremble,
                    trackElevationY(z) + 5.14 - amount * 0.55
                        + (hash(seed * 4.3) - 0.5) * 0.10,
                    z,
                );
                dummy.rotation.set(0, Math.PI + trackHeading(z) - side * 0.18,
                    side * (0.02 + hash(seed) * 0.03));
                dummy.scale.set(2.08 * vary, 2.50 * vary, 1);
                dummy.updateMatrix();
                this.upperTeeth[variant].setMatrixAt(counts[variant]++, dummy.matrix);
            }
        }
        for (const mesh of this.upperTeeth) mesh.instanceMatrix.needsUpdate = true;
    }

    // ─── Saliva: gotas caindo e respingos na língua ────────────
    _buildSaliva() {
        this.drops = new THREE.InstancedMesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                map: getBocaSceneTexture('saliva'),
                transparent: true,
                alphaTest: 0.1,
                depthWrite: false,
                fog: false,
                side: THREE.DoubleSide,
            }),
            DROP_COUNT,
        );
        this.drops.name = 'boca-saliva-drops';
        this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.drops.frustumCulled = false;

        this.splashes = new THREE.InstancedMesh(
            new THREE.CircleGeometry(0.48, 14),
            new THREE.MeshBasicMaterial({
                color: 0xBDEFFF, transparent: true, opacity: 0.5,
                depthWrite: false, fog: false,
            }),
            DROP_COUNT,
        );
        this.splashes.name = 'boca-saliva-splashes';
        this.splashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.splashes.frustumCulled = false;

        this._dropData = [];
        for (let i = 0; i < DROP_COUNT; i++) {
            const side = i % 3 === 2 ? 0 : (i % 2 === 0 ? -1 : 1);
            this._dropData.push({
                x: side * (2.75 + hash(i * 3.3) * 0.75)
                    + (side === 0 ? (hash(i * 4.1) - 0.5) * 2.6 : 0),
                zOff: hash(i * 5.7) * 170,
                phase: hash(i * 7.9),
                speed: 0.24 + hash(i * 9.4) * 0.2,
            });
        }
        this.group.add(this.drops, this.splashes);
    }

    _updateSaliva(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < this._dropData.length; i++) {
            const d = this._dropData[i];
            const z = playerZ + 4 + wrap(d.zOff - playerZ, 170);
            const p = wrap(this._time * d.speed + d.phase, 1);
            const falling = p > 0.45 && p < 0.92;
            const fallP = falling ? (p - 0.45) / 0.47 : 0;
            const y = falling ? 5.45 - fallP * fallP * 5.32 : 5.52;
            const grow = p <= 0.45 ? 0.5 + (p / 0.45) * 0.75 : 1.25;
            dummy.position.set(trackCenterX(z) + d.x, trackElevationY(z) + y, z);
            dummy.rotation.set(0, Math.PI + trackHeading(z), 0);
            dummy.scale.set(0.40 * grow, (0.62 + fallP * 0.36) * grow, 1);
            dummy.updateMatrix();
            this.drops.setMatrixAt(i, dummy.matrix);

            const splashP = p >= 0.92 ? (p - 0.92) / 0.08 : 0;
            const s = splashP > 0 ? 0.4 + splashP * 1.2 : 0.0001;
            dummy.position.set(trackCenterX(z) + d.x,
                trackElevationY(z) + tongueProfileY(d.x) + 0.13, z);
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.scale.set(s, s, 1);
            dummy.updateMatrix();
            this.splashes.setMatrixAt(i, dummy.matrix);
        }
        this.drops.instanceMatrix.needsUpdate = true;
        this.splashes.instanceMatrix.needsUpdate = true;
    }


    // ─── Mundo passando: arcos de tecido + filetes nas paredes ──
    // Elementos do MUNDO (não presos à câmera) reciclados ao longo
    // do traçado: arcos da garganta se aproximando e passando por
    // cima do jogador e filetes de saliva/papilas nas paredes
    // laterais. É o que vende a sensação de correr PELO cenário,
    // em vez de o cenário ser uma esteira sob o grão.
    _buildPassingWorld() {
        const ARCH_COUNT = 14;
        // Espaçamentos irregulares pré-computados (7,5–16 m): arco
        // em ritmo regular e simétrico vira padrão de caleidoscópio.
        this._archData = [];
        {
            let acc = 0;
            for (let i = 0; i < ARCH_COUNT; i++) {
                this._archData.push({
                    offset: acc,
                    xJitter: (hash(i * 4.7) - 0.5) * 1.1,
                    yJitter: hash(i * 9.2) * 0.55,
                    roll: (hash(i * 6.9) - 0.5) * 1.05,
                    scaleX: 0.92 + hash(i * 3.3) * 0.24,
                    scaleY: 0.86 + hash(i * 8.1) * 0.32,
                });
                acc += 7.5 + hash(i * 5.9) * 8.5;
            }
            this._archSpan = acc;
        }
        // Arco PARCIAL (só o topo, como dobra do palato passando por
        // cima) — anel completo aproximando lia como alvo/caleidoscópio.
        this._archArc = Math.PI * 0.60;
        this.arches = new THREE.InstancedMesh(
            new THREE.TorusGeometry(4.9, 0.20, 6, 20, this._archArc),
            new THREE.MeshBasicMaterial({
                color: 0x9E2344, transparent: true, opacity: 0.24,
                depthWrite: false, fog: false,
            }),
            ARCH_COUNT,
        );
        this.arches.name = 'boca-throat-arches';
        this.arches.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.arches.frustumCulled = false;

        const STREAK_COUNT = 44;
        this._streakSpacing = 3.8;
        this._streakSpan = STREAK_COUNT * this._streakSpacing;
        this.wallStreaks = new THREE.InstancedMesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                map: getBocaSceneTexture('saliva'),
                transparent: true, alphaTest: 0.1, depthWrite: false,
                fog: false, side: THREE.DoubleSide, opacity: 0.85,
            }),
            STREAK_COUNT,
        );
        this.wallStreaks.name = 'boca-wall-streaks';
        this.wallStreaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.wallStreaks.frustumCulled = false;
        this._streakData = [];
        for (let i = 0; i < STREAK_COUNT; i++) {
            this._streakData.push({
                // Lado sorteado (não alternado): sem espelhamento.
                side: hash(i * 11.7) > 0.44 ? 1 : -1,
                zJitter: (hash(i * 7.3) - 0.5) * 3.4,
                xDist: 4.72 + hash(i * 1.3) * 0.55,
                y: 0.9 + hash(i * 3.1) * 3.9,
                len: 0.8 + hash(i * 5.3) * 1.7,
                wid: 0.24 + hash(i * 9.7) * 0.22,
            });
        }
        this.group.add(this.arches, this.wallStreaks);
    }

    _updatePassingWorld(playerZ) {
        const dummy = this._dummy;
        const archCount = this.arches.count;
        const archBaseRoll = (Math.PI - this._archArc) / 2;
        for (let i = 0; i < archCount; i++) {
            const d = this._archData[i];
            const z = playerZ - 4 + wrap(d.offset - playerZ, this._archSpan);
            dummy.position.set(trackCenterX(z) + d.xJitter,
                trackElevationY(z) + 1.05 + d.yJitter, z);
            dummy.rotation.order = 'YXZ';
            dummy.rotation.set(0, trackHeading(z), archBaseRoll + d.roll);
            dummy.scale.set(d.scaleX, d.scaleY, 1);
            dummy.updateMatrix();
            this.arches.setMatrixAt(i, dummy.matrix);
        }
        dummy.rotation.order = 'XYZ';
        this.arches.instanceMatrix.needsUpdate = true;

        for (let i = 0; i < this._streakData.length; i++) {
            const d = this._streakData[i];
            const z = playerZ - 3
                + wrap(i * this._streakSpacing + d.zJitter - playerZ, this._streakSpan);
            dummy.position.set(
                trackCenterX(z) + d.side * d.xDist,
                trackElevationY(z) + d.y,
                z,
            );
            dummy.rotation.set(0, Math.PI + trackHeading(z) - d.side * 0.5, 0);
            dummy.scale.set(d.wid, d.len, 1);
            dummy.updateMatrix();
            this.wallStreaks.setMatrixAt(i, dummy.matrix);
        }
        this.wallStreaks.instanceMatrix.needsUpdate = true;
    }

    // ─── Moldura de primeiro plano: mandíbulas envolvendo a tela ─
    _buildForegroundJaw(camera) {
        this._frame = new THREE.Group();
        this._frame.visible = false;
        camera.add(this._frame);

        this._frameTeeth = [];
        for (let i = -3; i <= 3; i++) {
            const variant = Math.abs(i + (i > 0 ? 1 : 0)) % 3;
            const tooth = new THREE.Mesh(
                new THREE.PlaneGeometry(1, 1),
                layerMaterial(`upperTooth${variant}`, { foreground: true }),
            );
            tooth.name = `boca-frame-upper-${i}`;
            tooth.renderOrder = 20;
            tooth.frustumCulled = false;
            tooth.userData.index = i;
            tooth.userData.heightVar = 0.92 + hash(i * 7.3 + 20) * 0.24;
            this._frame.add(tooth);
            this._frameTeeth.push(tooth);
        }

        this._cornerMolars = [];
        for (const side of [-1, 1]) {
            const molar = new THREE.Mesh(
                new THREE.PlaneGeometry(1, 1),
                layerMaterial(side < 0 ? 'lowerTooth0' : 'lowerTooth3', { foreground: true }),
            );
            molar.name = `boca-frame-lower-${side}`;
            molar.renderOrder = 20;
            molar.frustumCulled = false;
            molar.userData.side = side;
            this._frame.add(molar);
            this._cornerMolars.push(molar);
        }

        this._frameDrops = [];
        for (let i = 0; i < 5; i++) {
            const drop = new THREE.Mesh(
                new THREE.PlaneGeometry(1, 1),
                layerMaterial('saliva', { foreground: true }),
            );
            drop.name = `boca-frame-saliva-${i}`;
            drop.renderOrder = 21;
            drop.frustumCulled = false;
            drop.userData.slot = i - 2;
            drop.userData.phase = hash(i * 6.3 + 1);
            drop.userData.speed = 0.15 + hash(i * 3.9) * 0.1;
            this._frame.add(drop);
            this._frameDrops.push(drop);
        }
    }

    _layoutForegroundJaw() {
        if (!this._frame) return;
        const distance = 6.2;
        const f = this._frustumAt(distance);
        this._frame.position.z = -distance;
        this._frame.userData.frustum = f;

        const toothW = f.width / 4.65;
        for (const tooth of this._frameTeeth) {
            const i = tooth.userData.index;
            // Sprite superior novo é 64×96 com faixa de gengiva no
            // topo: altura maior e centro mais alto para a gengiva
            // sair da tela e só a coroa emoldurar, como antes.
            const h = toothW * 1.46 * tooth.userData.heightVar;
            tooth.scale.set(toothW, h, 1);
            tooth.position.x = i * toothW * 0.94;
            tooth.position.y = f.height / 2 - h * 0.35
                - Math.cos(i * 0.42) * f.height * 0.012;
            tooth.position.z = 0;
            tooth.rotation.z = -i * 0.035;
            tooth.userData.baseY = tooth.position.y;
            tooth.userData.height = h;
        }
        for (const molar of this._cornerMolars) {
            const side = molar.userData.side;
            const w = f.width * 0.34;
            const h = w * (80 / 72);
            molar.scale.set(w, h, 1);
            molar.position.x = side * (f.width / 2 - w * 0.30);
            molar.position.y = -f.height / 2 + h * 0.24;
            molar.position.z = 0.05;
            molar.rotation.z = side * 0.09;
            molar.userData.baseX = molar.position.x;
            molar.userData.baseY = molar.position.y;
            molar.userData.height = h;
        }
        for (const drop of this._frameDrops) {
            drop.userData.x = drop.userData.slot * toothW * 0.94
                + (hash(drop.userData.slot * 3.1) - 0.5) * toothW * 0.3;
            drop.userData.topY = f.height / 2 - toothW * 0.92;
            drop.scale.set(toothW * 0.24, toothW * 0.38, 1);
            drop.position.z = 0.08;
        }
    }

    _updateForegroundJaw() {
        const { amount, warning } = this.chewState;
        const f = this._frame.userData.frustum;
        if (!f) return;
        const tremble = warning > 0 ? Math.sin(this._time * 42) * 0.012 * warning : 0;
        for (const tooth of this._frameTeeth) {
            tooth.position.y = tooth.userData.baseY
                - amount * tooth.userData.height * 0.20 + tremble;
        }
        for (const molar of this._cornerMolars) {
            const side = molar.userData.side;
            molar.position.y = molar.userData.baseY + amount * molar.userData.height * 0.13;
            molar.position.x = molar.userData.baseX - side * amount * f.width * 0.012;
        }
        for (const drop of this._frameDrops) {
            const p = wrap(this._time * drop.userData.speed + drop.userData.phase, 1);
            const baseScaleX = drop.scale.x;
            if (p < 0.62) {
                const g = 0.45 + (p / 0.62) * 0.8;
                drop.position.x = drop.userData.x;
                drop.position.y = drop.userData.topY - amount * f.height * 0.035 - (g - 0.45) * 0.08;
                drop.scale.y = baseScaleX * 1.58 * g * (1 + (p / 0.62) * 0.3);
                drop.material.opacity = 1;
            } else {
                const fp = (p - 0.62) / 0.38;
                drop.position.x = drop.userData.x;
                drop.position.y = drop.userData.topY - fp * fp * f.height * 0.58;
                drop.scale.y = baseScaleX * 2.25;
                drop.material.opacity = fp > 0.78 ? 1 - (fp - 0.78) / 0.22 : 1;
            }
        }
    }

    // ─── Ciclo da mastigação ───────────────────────────────────
    _computeChew() {
        let t = wrap(this._cycleTime, CHEW_PERIOD);
        for (const [phase, dur] of CHEW_PHASES) {
            if (t < dur) {
                const p = dur > 0 ? t / dur : 0;
                this.chewState.phase = phase;
                this.chewState.warning = phase === 'warning' ? p : 0;
                this.chewState.amount =
                    phase === 'closing' ? smooth(p)
                        : phase === 'hold' ? 1
                            : phase === 'opening' ? 1 - smooth(p)
                                : 0;
                return;
            }
            t -= dur;
        }
        this.chewState.phase = 'open';
        this.chewState.amount = 0;
        this.chewState.warning = 0;
    }

    /** Trava o ciclo numa fase (verificação/captura; não usado pelo jogo). */
    forceChewPhase(phase, lockSeconds = 10) {
        const starts = { open: 0.8, warning: 2.1, closing: 2.85, hold: 3.55, opening: 4.35 };
        if (!(phase in starts)) return false;
        this._cycleTime = starts[phase];
        this._forcedUntil = this._time + lockSeconds;
        this._computeChew();
        return true;
    }

    setActive(active, playerZ = 0) {
        this.active = active;
        this.group.visible = active;
        this._frame.visible = active;
        if (active) this.update(playerZ, 0, 8);
    }

    update(playerZ, dt = 0, speed = 8) {
        if (!this.active) return;
        this._time += dt;
        this._flow += dt * (0.055 + speed * 0.006);
        if (this._time >= this._forcedUntil) this._cycleTime += dt;
        this._computeChew();

        this._updateCavity(playerZ);
        this._updateGumRidges(playerZ);
        this._updateThroat(playerZ);
        this._updateTongue(playerZ);
        this._updateLowerTeeth(playerZ);
        this._updateUpperTeeth(playerZ);
        this._updateSaliva(playerZ);
        this._updatePassingWorld(playerZ);
        this._updateForegroundJaw();
    }

    getStats() {
        let meshes = 0;
        this.group.traverse(o => { if (o.isMesh) meshes++; });
        this._frame.traverse(o => { if (o.isMesh) meshes++; });
        return {
            meshes,
            layers: ['cavityWallsCeiling', 'upperGumRidges', 'throat',
                'upperTeeth', 'tongue', 'lowerTeeth', 'foregroundJaw'],
            cavityTexOffset: [this._cavityTex.offset.x, this._cavityTex.offset.y],
            gumRidgeTexOffset: [this._gumRidgeTex.offset.x, this._gumRidgeTex.offset.y],
            lowerToothInstances: LOWER_PER_SIDE * 2,
            upperToothInstances: UPPER_PER_SIDE * 2,
            drops: this._dropData.length + this._frameDrops.length,
            chew: { ...this.chewState },
        };
    }
}
