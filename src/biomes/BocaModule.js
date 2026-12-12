/**
 * BocaModule.js — Cenário independente do bioma Boca
 *
 * Refinamento pedido pelo usuário (2026-12-12): a Boca deixa de ser um
 * túnel genérico com dentes espalhados e vira uma BOCA VIVA:
 *  • a LÍNGUA é o caminho (geometria procedural ondulante, reciclada em
 *    segmentos, textura de pixel da Boca);
 *  • fileiras de dentes superiores e inferiores emolduram a língua e a
 *    MANDÍBULA mastiga em ciclo (aberta → aviso → fecha → segura → abre);
 *  • gotas de saliva caem dos dentes e espirram na língua;
 *  • o dente-OBSTÁCULO dos chunks só desce sobre a pista durante o
 *    fechamento (ver Biomes.js/ToothObstacle, que lê `chewState`).
 *
 * O módulo é ativado/desativado pelo SceneManager conforme o bioma e
 * não conhece GameManager, chunks nem colisões: só cenário + o estado
 * da mastigação (`chewState`, objeto reutilizado, sem alocação/frame).
 * Os outros biomas continuam com o cenário genérico do SceneManager.
 *
 * Performance (alvo 60 FPS no celular): dentes, papilas, gotas e
 * respingos são InstancedMesh (1 draw call cada); a língua são 10
 * segmentos reciclados com vértices animados por senos; nenhum mesh é
 * criado por frame e nenhum objeto é alocado no update (dummy e
 * chewState são reutilizados).
 */
import * as THREE from 'three';
import { createToonMaterial } from '../rendering/ToonMaterial.js';
import { getTileTexture, getObstacleTexture } from '../sprites/index.js';

const SEG_COUNT = 10;
const SEG_LENGTH = 20;
const SEG_SPAN = SEG_COUNT * SEG_LENGTH; // 200 m de língua reciclada
const TONGUE_WIDTH = 7.5;
const TEETH_SPAN = 198;
const DROP_COUNT = 28;
const PAPILLA_COUNT = 96;

// Ciclo da mastigação (segundos): aberta, aviso, fechando, segura, abrindo.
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
// Pseudo-aleatório determinístico (layout estável entre loads).
const hash = n => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
};

/**
 * Altura visual da língua em (x, z). Sutil sob as lanes (|x| <= 2): o
 * jogador NÃO muda de altura por causa da ondulação — quem exige pulo
 * são os obstáculos (montinhos de comida/açúcar, poça de saliva).
 */
function tongueHeightAt(x, z, flow, chewAmount) {
    const edge = smooth((Math.abs(x) - 2.2) / 1.55); // 0 no centro, 1 nas bordas
    // Cartoon (2026-12-12): ondas GRANDES e lisas como na referência —
    // comprimento de onda maior e amplitude mais marcada nas bordas;
    // sob as lanes continua sutil (jogador não muda de altura).
    const roll = Math.pow(Math.max(Math.sin(z * 0.38 + flow + x * 0.16), 0), 2);
    return -0.02
        + 0.13 * roll
        + 0.035 * Math.sin(z * 0.7 + flow * 1.4 + x * 0.4)
        + edge * 0.22 * Math.sin(z * 0.3 + flow * 0.7)
        + edge * 0.16                                   // bordas sobem (língua, não pista)
        - 0.05 * Math.exp(-(x * x) / 0.18)             // sulco central
        - chewAmount * 0.03 * (1 - edge);               // contração ao mastigar
}

export class BocaModule {
    constructor(scene) {
        this.group = new THREE.Group();
        this.group.visible = false;
        scene.add(this.group);

        this.active = false;
        this._time = 0;
        this._flow = 0;          // fase das ondas (avança com a velocidade)
        this._cycleTime = 0.4;   // começa com a mandíbula aberta
        this._forcedUntil = -1;
        this._frame = 0;
        this._dummy = new THREE.Object3D();
        this._color = new THREE.Color();

        // Estado da mastigação lido pelos obstáculos (Biomes.js).
        // amount: 0 = aberta, 1 = totalmente fechada.
        // warning: 0..1 durante o aviso (antes de fechar).
        this.chewState = { phase: 'open', amount: 0, warning: 0 };

        this._buildTongue();
        this._buildFolds();
        this._buildGums();
        this._buildTeeth();
        this._buildPapillae();
        this._buildSaliva();
        this._buildThroat();
    }

    // ─── Língua: segmentos reciclados com vértices ondulantes ──
    _buildTongue() {
        // Textura clonada: o repeat do módulo (3×8 por segmento) não
        // pode mexer no repeat do chão genérico (3×96) dos outros biomas.
        this._tongueTex = getTileTexture('boca', 'floor').clone();
        this._tongueTex.needsUpdate = true;
        this._tongueTex.repeat.set(2, SEG_LENGTH / 5); // tile cartoon grande (bandas largas)
        this._tongueTex.anisotropy = 4;
        const mat = createToonMaterial(0xffffff);
        mat.map = this._tongueTex;

        this._segments = [];
        for (let s = 0; s < SEG_COUNT; s++) {
            const geo = new THREE.PlaneGeometry(TONGUE_WIDTH, SEG_LENGTH, 14, 28);
            geo.rotateX(-Math.PI / 2); // deitado: x = largura, z = comprimento
            const pos = geo.attributes.position;
            const baseX = new Float32Array(pos.count);
            const baseZ = new Float32Array(pos.count);
            for (let i = 0; i < pos.count; i++) {
                baseX[i] = pos.getX(i);
                baseZ[i] = pos.getZ(i);
            }
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.z = -10 + s * SEG_LENGTH;
            mesh.frustumCulled = false; // segmentos longos: evita sumiço na borda
            this.group.add(mesh);
            this._segments.push({ mesh, geo, baseX, baseZ });
        }
    }

    _updateTongue(playerZ) {
        const { amount } = this.chewState;
        const sway = Math.sin(this._time * 1.4) * 0.06; // balanço lateral suave
        for (let s = 0; s < this._segments.length; s++) {
            const seg = this._segments[s];
            // Reciclagem: segmento que ficou para trás volta para a frente.
            while (seg.mesh.position.z + SEG_LENGTH / 2 < playerZ - 15) {
                seg.mesh.position.z += SEG_SPAN;
            }
            seg.mesh.position.x = sway;
            seg.mesh.scale.x = 1 - amount * 0.03; // contração da língua

            const pos = seg.geo.attributes.position;
            const arr = pos.array;
            const segZ = seg.mesh.position.z;
            for (let i = 0; i < pos.count; i++) {
                const x = seg.baseX[i];
                const z = seg.baseZ[i];
                const edge = smooth((Math.abs(x) - 2.2) / 1.55);
                arr[i * 3] = x + edge * 0.05 * Math.sin((segZ + z) * 0.35 + this._flow);
                arr[i * 3 + 1] = tongueHeightAt(x, segZ + z, this._flow, amount);
            }
            pos.needsUpdate = true;
            // Normais recalculadas em rodízio (2 segmentos/frame): a
            // ondulação é sutil, não precisa de tudo todo frame.
            if ((this._frame + s) % 5 === 0) seg.geo.computeVertexNormals();
        }
        // O padrão do tile anda devagar em direção à câmera (língua viva),
        // somado ao movimento natural do jogador pelo mundo.
        this._tongueTex.offset.y = (this._flow * 0.02) % 1;
    }

    // ─── Dobras transversais da língua (leitura da ondulação) ──
    _buildFolds() {
        // Cilindros achatados atravessando a língua, reciclados a cada
        // 7 m: são as dobras que rolam em direção à câmera e fazem a
        // língua parecer viva (a geometria sozinha lia como tapete).
        const geo = new THREE.CylinderGeometry(0.1, 0.1, 6.9, 10);
        geo.rotateZ(Math.PI / 2); // eixo ao longo de x
        this.folds = new THREE.InstancedMesh(
            geo, createToonMaterial(0xE8385A), 28,
        );
        this.folds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.folds.frustumCulled = false;
        this.group.add(this.folds);
    }

    _updateFolds(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < 28; i++) {
            const z = playerZ - 7 + wrap(i * 7 - playerZ, 196);
            dummy.position.set(
                Math.sin(this._time * 1.4) * 0.06,
                tongueHeightAt(0, z, this._flow, this.chewState.amount) + 0.015,
                z,
            );
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1 - this.chewState.amount * 0.03, 0.5, 0.85);
            dummy.updateMatrix();
            this.folds.setMatrixAt(i, dummy.matrix);
        }
        this.folds.instanceMatrix.needsUpdate = true;
    }

    // ─── Gengivas (bancos laterais onde os dentes nascem) ──────
    _buildGums() {
        const geo = new THREE.BoxGeometry(1.6, 1.15, 215);
        this._gumLowerMat = createToonMaterial(0xE5486B);
        this._gumUpperMat = createToonMaterial(0xF0566E);
        this._gums = [];
        for (const side of [-1, 1]) {
            const lower = new THREE.Mesh(geo, this._gumLowerMat);
            lower.position.set(side * 3.85, 0.05, 85);
            const upper = new THREE.Mesh(geo, this._gumUpperMat);
            upper.position.set(side * 3.85, 5.05, 85);
            this.group.add(lower, upper);
            this._gums.push({ lower, upper, side });
        }
    }

    _updateGums(playerZ) {
        const { amount } = this.chewState;
        const z = Math.round((playerZ + 85) / 10) * 10;
        for (const g of this._gums) {
            g.lower.position.z = z;
            g.upper.position.z = z;
            g.lower.position.y = 0.05 + amount * 0.3;
            g.upper.position.y = 5.05 - amount * 0.85;
            g.lower.position.x = g.side * (3.85 - amount * 0.15);
            g.upper.position.x = g.side * (3.85 - amount * 0.15);
        }
    }

    // ─── Dentes: fileiras superiores/inferiores (instanciados) ─
    _buildTeeth() {
        // Dados de cada dente: fileira lateral inferior/superior e arco
        // superior (dentes atravessando o teto, como na referência).
        // Cartoon (2026-12-12): molares GRANDES e densos emoldurando a
        // tela inteira, como na imagem de referência — fileiras
        // laterais embaixo e em cima a cada 3,4 m e arco de dentes
        // pendurados atravessando o topo a cada 16 m.
        this._teethData = [];
        for (const side of [-1, 1]) {
            for (let i = 0; i < 48; i++) {
                const zOff = i * 4.2;
                this._teethData.push({ kind: 'lower', side, zOff, seed: i * 2 + (side > 0 ? 1 : 0) });
                this._teethData.push({ kind: 'upper', side, zOff: zOff + 2.1, seed: 100 + i * 2 + (side > 0 ? 1 : 0) });
            }
        }
        for (let j = 0; j < 19; j++) {
            for (const x of [-2.7, -1.35, 0, 1.35, 2.7]) {
                this._teethData.push({ kind: 'arc', x, zOff: j * 11 + 6, seed: 300 + j * 6 + (x + 2.7) });
            }
        }

        const mat = new THREE.MeshBasicMaterial({
            map: getObstacleTexture('tooth'),
            alphaTest: 0.5,
            side: THREE.DoubleSide,
        });
        this.teeth = new THREE.InstancedMesh(
            new THREE.PlaneGeometry(1, 1), mat, this._teethData.length,
        );
        this.teeth.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.teeth.frustumCulled = false;
        // Variação de tom creme por dente (uma vez, na construção).
        for (let i = 0; i < this._teethData.length; i++) {
            const v = 0.92 + hash(this._teethData[i].seed) * 0.08;
            this.teeth.setColorAt(i, this._color.setRGB(v, v * 0.98, v * 0.92));
        }
        if (this.teeth.instanceColor) this.teeth.instanceColor.needsUpdate = true;
        this.group.add(this.teeth);
    }

    _updateTeeth(playerZ) {
        const { amount, warning } = this.chewState;
        const dummy = this._dummy;
        for (let i = 0; i < this._teethData.length; i++) {
            const d = this._teethData[i];
            const z = playerZ - 8 + wrap(d.zOff - playerZ, TEETH_SPAN);
            const vary = 0.92 + hash(d.seed * 3.7) * 0.18;
            const bob = Math.sin(this._time * 2 + d.seed) * 0.03;
            // Tremida de aviso: os dentes vibram antes de fechar.
            const tremble = warning > 0
                ? Math.sin(this._time * 45 + d.seed * 9) * 0.03 * warning
                : 0;

            let x, y, sx, sy, ry = 0;
            if (d.kind === 'lower') {
                x = d.side * (3.3 - amount * 0.22) + tremble;
                y = 0.92 + amount * 0.3 + bob;
                sx = 2.05 * vary; sy = -2.35 * vary; // cúspides para cima
                ry = -d.side * 0.3;
            } else if (d.kind === 'upper') {
                x = d.side * (3.35 - amount * 0.22) + tremble;
                y = 4.45 - amount * 0.85 + bob;
                sx = 1.95 * vary; sy = 2.25 * vary; // cúspides para baixo
                ry = -d.side * 0.3;
            } else { // arco superior (fileira pendurada no topo)
                x = d.x + tremble;
                y = 4.95 - amount * 1.0 + bob;
                sx = 2.2 * vary; sy = 2.6 * vary;
            }
            // Arco muito perto da câmera encolhe (não tampa a tela ao
            // passar por cima do jogador, como nos runners clássicos).
            if (d.kind === 'arc') {
                const near = clamp01((z - playerZ - 1) / 7);
                const k = 0.35 + 0.65 * smooth(near);
                sx *= k; sy *= k;
            }
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, ry, Math.sin(d.seed * 5.1) * 0.05);
            dummy.scale.set(sx, sy, 1);
            dummy.updateMatrix();
            this.teeth.setMatrixAt(i, dummy.matrix);
        }
        this.teeth.instanceMatrix.needsUpdate = true;
    }

    // ─── Papilas da língua (relevos; as fileiras marcam as lanes) ─
    _buildPapillae() {
        const geo = new THREE.SphereGeometry(0.13, 8, 6);
        this.papillae = new THREE.InstancedMesh(
            geo, createToonMaterial(0xFF7A95), PAPILLA_COUNT,
        );
        this.papillae.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.papillae.frustumCulled = false;
        this._papillaData = [];
        for (let i = 0; i < PAPILLA_COUNT; i++) {
            if (i < 48) {
                // Fileiras nas divisórias das lanes (x=±1): orientação
                // pelo relevo, sem pintura de rua.
                this._papillaData.push({
                    x: i % 2 === 0 ? -1 : 1,
                    zOff: Math.floor(i / 2) * 8,
                    s: 0.9, lane: true,
                });
            } else {
                this._papillaData.push({
                    x: -3.3 + hash(i * 1.3) * 6.6,
                    zOff: hash(i * 2.9) * 190,
                    s: 0.7 + hash(i * 4.1) * 0.7, lane: false,
                });
            }
        }
        this.group.add(this.papillae);
    }

    _updatePapillae(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < this._papillaData.length; i++) {
            const d = this._papillaData[i];
            const z = playerZ + 5 + wrap(d.zOff - playerZ, 190);
            const x = d.x + (d.lane ? Math.sin(z * 0.4) * 0.08 : 0);
            dummy.position.set(
                x,
                tongueHeightAt(x, z, this._flow, this.chewState.amount) + 0.045,
                z,
            );
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(d.s, d.s * 0.55, d.s);
            dummy.updateMatrix();
            this.papillae.setMatrixAt(i, dummy.matrix);
        }
        this.papillae.instanceMatrix.needsUpdate = true;
    }

    // ─── Saliva: gotas caindo dos dentes + respingos ───────────
    _buildSaliva() {
        const dropMat = new THREE.MeshBasicMaterial({
            map: getObstacleTexture('salivaDrop'),
            transparent: true,
            alphaTest: 0.1,
            depthWrite: false,
            side: THREE.DoubleSide,
        });
        this.drops = new THREE.InstancedMesh(
            new THREE.PlaneGeometry(1, 1), dropMat, DROP_COUNT,
        );
        this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.drops.frustumCulled = false;

        const splashMat = new THREE.MeshBasicMaterial({
            color: 0xBDEFFF, transparent: true, opacity: 0.5, depthWrite: false,
        });
        this.splashes = new THREE.InstancedMesh(
            new THREE.CircleGeometry(0.48, 12), splashMat, DROP_COUNT,
        );
        this.splashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.splashes.frustumCulled = false;

        // Gotas penduradas nos dentes de cima (arco + fileiras
        // superiores), grandes e brilhantes como na referência.
        const dropX = [-2.7, -1.8, -0.9, 0, 0.9, 1.8, 2.7];
        this._dropData = [];
        for (let i = 0; i < DROP_COUNT; i++) {
            this._dropData.push({
                x: dropX[i % dropX.length] + (hash(i * 3.3) - 0.5) * 0.5,
                zOff: hash(i * 5.7) * 185,
                phase: hash(i * 7.9),
                speed: 0.28 + hash(i * 9.4) * 0.22,
            });
        }
        this.group.add(this.drops, this.splashes);
    }

    _updateSaliva(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < this._dropData.length; i++) {
            const d = this._dropData[i];
            const z = playerZ + 6 + wrap(d.zOff - playerZ, 185);
            // Ciclo da gota: forma no dente, cai, respinga na língua.
            const p = wrap(this._time * d.speed + d.phase, 1);
            const falling = p > 0.45 && p < 0.92;
            const fallP = falling ? (p - 0.45) / 0.47 : 0;
            const y = falling ? 3.3 - fallP * fallP * 3.15 : 3.35;
            const grow = p <= 0.45 ? 0.45 + (p / 0.45) * 0.75 : 1.2;
            dummy.position.set(d.x, y, z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(0.68 * grow, (1.05 + fallP * 0.5) * grow, 1);
            dummy.updateMatrix();
            this.drops.setMatrixAt(i, dummy.matrix);

            // Respingo: anel achatado que abre quando a gota chega.
            const splashP = p >= 0.92 ? (p - 0.92) / 0.08 : 0;
            const s = splashP > 0 ? 0.4 + splashP * 1.3 : 0.0001;
            dummy.position.set(d.x, 0.06, z);
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.scale.set(s, s, 1);
            dummy.updateMatrix();
            this.splashes.setMatrixAt(i, dummy.matrix);
        }
        this.drops.instanceMatrix.needsUpdate = true;
        this.splashes.instanceMatrix.needsUpdate = true;
    }

    // ─── Garganta escura ao fundo (profundidade) ───────────────
    _buildThroat() {
        this.throat = new THREE.Group();
        const outer = new THREE.Mesh(
            new THREE.CircleGeometry(5.6, 24),
            new THREE.MeshBasicMaterial({ color: 0x4A0818 }),
        );
        const inner = new THREE.Mesh(
            new THREE.CircleGeometry(3.4, 24),
            new THREE.MeshBasicMaterial({ color: 0x14020A }),
        );
        inner.position.z = 0.5;
        this.throat.add(outer, inner);
        this.throat.position.set(0, 2.25, 188);
        this.group.add(this.throat);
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

    /**
     * Trava o ciclo numa fase por alguns segundos (verificação/captura).
     * Não é usado pelo jogo — só pelo script de screenshots.
     */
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
        if (active) {
            // Realinha os segmentos da língua ao redor do jogador.
            const base = Math.floor((playerZ - 10) / SEG_LENGTH) * SEG_LENGTH + 10;
            for (let s = 0; s < this._segments.length; s++) {
                this._segments[s].mesh.position.z = base + s * SEG_LENGTH;
            }
            this.update(playerZ, 0, 8);
        }
    }

    update(playerZ, dt = 0, speed = 8) {
        if (!this.active) return;
        this._frame++;
        this._time += dt;
        // Ondas sincronizadas com a corrida: quanto mais rápido o
        // jogador, mais rápido a língua se move em direção à câmera.
        this._flow += dt * (2.2 + speed * 0.22);
        if (this._time >= this._forcedUntil) this._cycleTime += dt;
        this._computeChew();

        this._updateTongue(playerZ);
        this._updateFolds(playerZ);
        this._updateGums(playerZ);
        this._updateTeeth(playerZ);
        this._updatePapillae(playerZ);
        this._updateSaliva(playerZ);
        this.throat.position.z = playerZ + 188;
    }

    /** Contagem de meshes/draw calls do módulo (para o relatório). */
    getStats() {
        let meshes = 0;
        this.group.traverse(o => { if (o.isMesh) meshes++; });
        return {
            meshes,
            tongueSegments: this._segments.length,
            teethInstances: this._teethData.length,
            papillae: this._papillaData.length,
            drops: this._dropData.length,
            chew: { ...this.chewState },
        };
    }
}
