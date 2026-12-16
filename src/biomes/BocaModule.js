/**
 * BocaModule.js — Boca ilustrada em camadas 2.5D
 *
 * Reconstrução visual (2026-12-15): a Boca deixou de ser uma cena 3D
 * reduzida/pixelizada e passou a ser composta por assets pixel-art em
 * camadas, como um arcade 16-bit ilustrado:
 *   1. garganta profunda (fundo desenhado preso à câmera);
 *   2. céu da boca e gengivas;
 *   3. bochechas esquerda/direita assimétricas, com parallax leve;
 *   4. dentes superiores (fileira de primeiro plano + fileiras que
 *      recuam em perspectiva);
 *   5. língua orgânica animada como pista infinita;
 *   6. dentes inferiores em variantes próprias recuando nas laterais;
 *   7. jogador, moedas e obstáculos continuam no mundo do gameplay.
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

const FOLD_LENGTH = 6.8;       // comprimento de uma dobra da língua (m)
const TONGUE_LENGTH = 190;
const LOWER_PER_SIDE = 30;
const LOWER_SPACING = 3.65;
const LOWER_SPAN = LOWER_PER_SIDE * LOWER_SPACING;
const UPPER_PER_SIDE = 19;
const UPPER_SPACING = 7.2;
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
    const edge = smooth((Math.abs(x) - 2.85) / 3.1);
    return -0.07 - 0.92 * Math.pow(edge, 1.35);
}

function layerMaterial(name, { foreground = false, scroll = false } = {}) {
    const map = scroll ? getBocaSceneTexture(name).clone() : getBocaSceneTexture(name);
    if (scroll) {
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.RepeatWrapping;
        map.needsUpdate = true;
        // Scroll LONGITUDINAL só da cor: o alfa (silhueta desenhada)
        // fica fixo no plano e o padrão interno rola na direção da
        // corrida. Rolar a textura inteira movia a silhueta junto e
        // o fluxo para fora, espelhado dos dois lados, lia como
        // caleidoscópio (feedback do usuário, 2026-12-16).
        const uniforms = {
            map: { value: map },
            uScroll: { value: new THREE.Vector2(0, 0) },
            uRepeat: { value: new THREE.Vector2(1, 1) },
        };
        const mat = new THREE.ShaderMaterial({
            uniforms,
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: `
                uniform sampler2D map;
                uniform vec2 uScroll;
                uniform vec2 uRepeat;
                varying vec2 vUv;
                void main() {
                    float alpha = texture2D(map, vUv).a;
                    if (alpha < 0.5) discard;
                    vec3 rgb = texture2D(map, fract(vUv * uRepeat + uScroll)).rgb;
                    gl_FragColor = vec4(rgb, alpha);
                }`,
            depthWrite: false,
            side: THREE.DoubleSide,
        });
        mat.userData.uniforms = uniforms;
        return mat;
    }
    return new THREE.MeshBasicMaterial({
        map,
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

        this._buildBackgroundLayers(camera);
        this._buildTongue();
        this._buildLowerTeeth();
        this._buildUpperTeeth();
        this._buildSaliva();
        this._buildPassingWorld();
        this._buildForegroundJaw(camera);
        this.handleResize(this._aspect, this._fov);
    }

    // ─── Camadas 1–3: garganta, palato/gengivas e bochechas ────
    _buildBackgroundLayers(camera) {
        this._layers = new THREE.Group();
        this._layers.visible = false;
        camera.add(this._layers);

        const unit = new THREE.PlaneGeometry(1, 1);
        const makeLayer = (name, distance, renderOrder) => {
            const mesh = new THREE.Mesh(unit, layerMaterial(name, { scroll: true }));
            mesh.name = `boca-${name}`;
            mesh.position.z = -distance;
            mesh.renderOrder = renderOrder;
            mesh.frustumCulled = false;
            mesh.userData.distance = distance;
            this._layers.add(mesh);
            return mesh;
        };

        this._throat = makeLayer('throat', 19, -100);
        this._cheekLeft = makeLayer('cheekLeft', 13.5, -90);
        this._cheekRight = makeLayer('cheekRight', 13.5, -90);
        this._palate = makeLayer('palate', 11.5, -80);
    }

    _frustumAt(distance) {
        const height = 2 * distance * Math.tan(THREE.MathUtils.degToRad(this._fov) / 2);
        return { width: height * this._aspect, height };
    }

    /**
     * Reposiciona as camadas presas à câmera para a proporção real do
     * aparelho. O fundo usa "cover" (preenche sem distorcer; recorta o
     * excesso), então não sobra margem preta em 360×740 nem 412×915.
     */
    handleResize(aspect, fov = this._fov) {
        if (!aspect) return;
        this._aspect = aspect;
        this._fov = fov || this._fov;
        if (!this._layers) return;

        // Garganta: cobre a tela inteira atrás de tudo.
        {
            const d = this._throat.userData.distance;
            const f = this._frustumAt(d);
            const mapAspect = 256 / 512;
            const h = Math.max(f.height, f.width / mapAspect) * 1.02;
            this._throat.scale.set(h * mapAspect, h, 1);
            this._throat.userData.baseScale = { x: h * mapAspect, y: h };
            this._throat.position.x = 0;
            this._throat.position.y = 0;
        }
        // Bochechas: massas laterais grandes, com a borda interna
        // avançando sobre o fundo e parallax oposto ao palato.
        for (const [mesh, side] of [[this._cheekLeft, -1], [this._cheekRight, 1]]) {
            const f = this._frustumAt(mesh.userData.distance);
            const h = f.height * 0.68;
            const w = h * (144 / 384);
            mesh.scale.set(w, h, 1);
            mesh.position.x = side * (f.width / 2 - w * 0.03);
            mesh.position.y = f.height * 0.075;
            mesh.userData.baseX = mesh.position.x;
            mesh.userData.baseY = mesh.position.y;
            mesh.userData.baseScale = { x: w, y: h };
            mesh.userData.side = side;
        }
        // Palato/gengivas: faixa superior larga, descendo na mastigação.
        {
            const f = this._frustumAt(this._palate.userData.distance);
            const w = f.width * 1.18;
            const h = w * (160 / 256);
            this._palate.scale.set(w, h, 1);
            this._palate.position.x = 0;
            this._palate.position.y = f.height / 2 - h * 0.34;
            this._palate.userData.baseY = this._palate.position.y;
            this._palate.userData.height = h;
            this._palate.userData.baseScale = { x: w, y: h };
        }
        this._layoutForegroundJaw();
    }

    _updateBackgroundLayers(playerZ = 0) {
        const { amount, warning } = this.chewState;
        const breathe = Math.sin(this._time * 0.9) * 0.006;
        // A garganta fica na direção do traçado: quando a pista curva
        // ou sobe à frente, o fundo desloca junto (parallax), para a
        // boca parecer virar com a corrida em vez de um cenário fixo.
        const curveAhead = Math.max(-0.10, Math.min(0.10,
            (trackCenterX(playerZ + 42) - trackCenterX(playerZ)) * 0.024));
        const hillAhead = Math.max(-0.07, Math.min(0.07,
            (trackElevationY(playerZ + 42) - trackElevationY(playerZ)) * 0.022));
        this._curveAhead = curveAhead;
        // Garganta: ponto de fuga estável na direção do traçado.
        // Sem deriva de relógio e sem pulso de escala — expandir o
        // fundo a partir do centro era o efeito caleidoscópio.
        this._throat.position.x = curveAhead;
        this._throat.position.y = hillAhead;
        for (const mesh of [this._cheekLeft, this._cheekRight]) {
            const side = mesh.userData.side;
            mesh.position.x = mesh.userData.baseX + curveAhead * 0.55
                + side * amount * 0.055;
            mesh.position.y = mesh.userData.baseY + breathe - amount * 0.035;
        }
        const tremble = warning > 0 ? Math.sin(this._time * 42) * 0.012 * warning : 0;
        this._palate.position.y = this._palate.userData.baseY
            - amount * this._palate.userData.height * 0.16 + tremble;
        this._palate.position.x = curveAhead * 0.4 + tremble * 0.7;

        // ── Avanço em profundidade das camadas de fundo ─────────
        // Correção do caleidoscópio (2026-12-16): nada expande a
        // partir do centro nem flui para fora em espelho. O padrão
        // interno de bochechas/palato rola LONGITUDINALMENTE (na
        // direção da corrida, descendo pelas bordas da tela), com
        // parallax e ritmos diferentes por lado; a garganta é a
        // abertura escura estável ao fundo e quem vende a
        // profundidade são os elementos do mundo passando pelas
        // laterais/topo (dentes, arcos parciais, saliva).
        const dist = playerZ;
        for (const mesh of [this._cheekLeft, this._cheekRight]) {
            const bs = mesh.userData.baseScale;
            if (!bs) continue;
            const side = mesh.userData.side;
            const repeatY = side < 0 ? 1.45 : 1.2;
            const parallax = side < 0 ? 0.26 : 0.36;
            const phase = side < 0 ? 0 : 0.37;
            const u = mesh.material.userData.uniforms;
            u.uRepeat.value.set(1, repeatY);
            u.uScroll.value.set(0,
                (dist * parallax / (bs.y / repeatY) + phase) % 1);
        }
        {
            const bs = this._palate.userData.baseScale;
            if (bs) {
                const repeatY = 1.7;
                const u = this._palate.material.userData.uniforms;
                u.uRepeat.value.set(1, repeatY);
                u.uScroll.value.set(0,
                    (dist * 0.42 / (bs.y / repeatY)) % 1);
            }
        }
        {
            const bs = this._throat.userData.baseScale;
            if (bs) {
                // Escala fixa: sem pulso, sem zoom, sem anéis
                // expandindo. Só o ponto de fuga acompanha a curva.
                this._throat.scale.set(bs.x, bs.y, 1);
                const u = this._throat.material.userData.uniforms;
                u.uRepeat.value.set(1, 1);
                u.uScroll.value.set(0, 0);
            }
        }
    }

    // ─── Camada 5: língua orgânica contínua ────────────────────
    _buildTongue() {
        this._tongueTex = getBocaSceneTexture('tongue').clone();
        this._tongueTex.needsUpdate = true;
        this._tongueTex.repeat.set(1, 1); // UV já está em unidades de dobra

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
                uvs.push(u, z / FOLD_LENGTH);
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
        // Textura travada no mundo: uv.y já é zLocal/FOLD_LENGTH e o
        // vértice está em wz = playerZ + zLocal, então o offset que
        // fixa o padrão no mundo é +playerZ/FOLD_LENGTH (amostragem =
        // wz/FOLD_LENGTH). O sinal negativo anterior fazia o padrão
        // rolar para frente a ~2× a velocidade da corrida — a
        // sensação de esteira que o usuário relatou. Sem deriva extra.
        this._tongueTex.offset.y = (playerZ / FOLD_LENGTH) % 1;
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
                        + side * (4.28 - amount * 0.14 + (hash(seed * 1.9) - 0.5) * 0.16) + tremble,
                    trackElevationY(z) + 0.52 + amount * 0.24
                        + Math.sin(this._time * 2 + seed) * 0.012,
                    z,
                );
                dummy.rotation.set(0, Math.PI + trackHeading(z) - side * 0.34,
                    (hash(seed * 5.1) - 0.5) * 0.07);
                dummy.scale.set(2.62 * vary, 1.78 * vary, 1);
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
                const z = playerZ - 3 + wrap(i * UPPER_SPACING + (hash(seed * 6.1) - 0.5) * 2.2 - playerZ, UPPER_SPAN);
                const vary = 0.88 + hash(seed * 2.9) * 0.28;
                const tremble = warning > 0
                    ? Math.sin(this._time * 43 + seed * 7) * 0.016 * warning : 0;
                dummy.position.set(
                    trackCenterX(z)
                        + side * (6.1 - amount * 0.12 + (hash(seed * 1.7) - 0.5) * 0.2) + tremble,
                    trackElevationY(z) + 5.65 - amount * 0.52
                        + (hash(seed * 4.3) - 0.5) * 0.18,
                    z,
                );
                dummy.rotation.set(0, Math.PI + trackHeading(z) - side * 0.30,
                    side * (0.04 + hash(seed) * 0.05));
                dummy.scale.set(1.12 * vary, 1.48 * vary, 1);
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
            const y = falling ? 3.75 - fallP * fallP * 3.62 : 3.82;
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
            new THREE.TorusGeometry(5.6, 0.22, 6, 20, this._archArc),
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
                xDist: 4.7 + hash(i * 1.3) * 1.15,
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
            const h = toothW * 1.34 * tooth.userData.heightVar;
            tooth.scale.set(toothW, h, 1);
            tooth.position.x = i * toothW * 0.94;
            tooth.position.y = f.height / 2 - h * 0.30
                - Math.cos(i * 0.42) * f.height * 0.012;
            tooth.position.z = 0;
            tooth.rotation.z = -i * 0.035;
            tooth.userData.baseY = tooth.position.y;
            tooth.userData.height = h;
        }
        for (const molar of this._cornerMolars) {
            const side = molar.userData.side;
            const w = f.width * 0.34;
            const h = w * (72 / 64);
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
        this._layers.visible = active;
        this._frame.visible = active;
        if (active) this.update(playerZ, 0, 8);
    }

    update(playerZ, dt = 0, speed = 8) {
        if (!this.active) return;
        this._time += dt;
        this._flow += dt * (0.055 + speed * 0.006);
        if (this._time >= this._forcedUntil) this._cycleTime += dt;
        this._computeChew();

        this._updateBackgroundLayers(playerZ);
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
        this._layers.traverse(o => { if (o.isMesh) meshes++; });
        this._frame.traverse(o => { if (o.isMesh) meshes++; });
        return {
            meshes,
            layers: ['throat', 'palate', 'cheekLeft', 'cheekRight',
                'upperTeeth', 'tongue', 'lowerTeeth', 'foregroundJaw'],
            lowerToothInstances: LOWER_PER_SIDE * 2,
            upperToothInstances: UPPER_PER_SIDE * 2,
            drops: this._dropData.length + this._frameDrops.length,
            chew: { ...this.chewState },
        };
    }
}
