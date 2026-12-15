/**
 * BocaModule.js — Cenário independente do bioma Boca
 *
 * CORREÇÃO VISUAL (2026-12-15): o usuário testou a versão anterior e
 * ela NÃO correspondia à imagem de referência (boca aberta de desenho
 * animado em pixel art 16-bit). A cena foi REFEITA a partir da
 * composição da referência, adaptada ao retrato do celular:
 *  • fileira de DENTES SUPERIORES grandes emoldurando o topo da tela
 *    (grupo preso à câmera, cortado pelo quadro como na referência),
 *    com gengiva acima e gotas de saliva penduradas;
 *  • fileiras de MOLARES INFERIORES grandes recuando nas laterais da
 *    língua, mais dois molares de primeiro plano nos cantos inferiores;
 *  • a LÍNGUA é a pista: geometria arredondada (seção curva, bordas
 *    caindo na sombra), larga perto da câmera e afinando na
 *    perspectiva, com dobras horizontais texturizadas (vale escuro,
 *    sombra magenta, crista com brilho molhado) rolando em direção à
 *    câmera na velocidade da corrida;
 *  • PAREDES internas e CÉU DA BOCA próprios (o cilindro genérico do
 *    SceneManager fica escondido na Boca);
 *  • GARGANTA escura e profunda ao fundo: anéis concêntricos de
 *    tecido convergindo para um buraco negro, mais arcos de tecido
 *    reciclados passando pelo jogador (profundidade por sobreposição,
 *    como nos jogos de 16 bits);
 *  • MASTIGAÇÃO perceptível: a fileira superior desce e os molares
 *    inferiores sobem no fechamento (ciclo com aviso, como antes);
 *    o dente-OBSTÁCULO dos chunks só desce sobre a pista durante o
 *    fechamento (ver Biomes.js/ToothObstacle, que lê `chewState`).
 *
 * Estilo: pixel art 16-bit autêntico — sprites/texturas desenhados em
 * dados de pixel (src/sprites/bocaScene.js), paleta limitada, sombras
 * em blocos de cor, contornos escuros, materiais NÃO iluminados
 * (MeshBasicMaterial: a paleta não é lavada por luz nem por gradiente)
 * e fog bem leve só na Boca. Nada de material realista/PBR.
 *
 * O módulo é ativado/desativado pelo SceneManager conforme o bioma e
 * não conhece GameManager, chunks nem colisões: só cenário + o estado
 * da mastigação (`chewState`, objeto reutilizado, sem alocação/frame).
 * Os outros biomas continuam com o cenário genérico do SceneManager.
 *
 * Performance (alvo 60 FPS no celular): molares e gotas são
 * InstancedMesh (1 draw call cada); língua são 8 segmentos reciclados;
 * paredes/teto/garganta são planos únicos que acompanham o jogador com
 * offset de textura compensado (padrão travado no mundo); nenhum mesh
 * é criado por frame e nenhum objeto é alocado no update.
 */
import * as THREE from 'three';
import { getBocaSceneTexture } from '../sprites/index.js';
import { getObstacleTexture } from '../sprites/index.js';

const SEG_COUNT = 10;
const SEG_LENGTH = 17;              // 2 dobras de 8,5 m por segmento
const SEG_SPAN = SEG_COUNT * SEG_LENGTH;
const TONGUE_WIDTH = 10.4;
const FOLD_LENGTH = 8.5;            // comprimento de uma dobra da língua (m)

const MOLAR_COUNT_PER_SIDE = 38;
const MOLAR_SPACING = 2.35;
const MOLAR_SPAN = MOLAR_COUNT_PER_SIDE * MOLAR_SPACING;
const ARCH_COUNT = 3;
const ARCH_SPACING = 34;
const ARCH_SPAN = ARCH_COUNT * ARCH_SPACING;
const DROP_COUNT = 16;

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
 * Perfil transversal da língua: centro alto e arredondado, bordas
 * caindo para a sombra junto aos molares. Sob as lanes (|x| <= 2) é
 * praticamente plano — o jogador NÃO muda de altura por causa da
 * ondulação (quem exige pulo são os obstáculos).
 */
function tongueProfileY(x) {
    const edge = smooth((Math.abs(x) - 2.7) / 2.5);
    return -0.04 - 0.98 * Math.pow(edge, 1.35);
}

export class BocaModule {
    constructor(scene, camera) {
        this.group = new THREE.Group();
        this.group.visible = false;
        scene.add(this.group);

        this.active = false;
        this._time = 0;
        this._flow = 0;          // fase das ondas da língua
        this._cycleTime = 0.4;   // começa com a mandíbula aberta
        this._forcedUntil = -1;
        this._dummy = new THREE.Object3D();
        this._camera = camera;

        // Estado da mastigação lido pelos obstáculos (Biomes.js).
        // amount: 0 = aberta, 1 = totalmente fechada.
        // warning: 0..1 durante o aviso (antes de fechar).
        this.chewState = { phase: 'open', amount: 0, warning: 0 };

        this._buildTongue();
        this._buildMolars();
        this._buildWallsAndPalate();
        this._buildArchesAndThroat();
        this._buildSaliva();
        this._buildJawFrame(camera);
    }

    // ─── Língua: segmentos reciclados, seção arredondada ───────
    _buildTongue() {
        // Textura clonada: repeat/offset próprios do módulo.
        this._tongueTex = getBocaSceneTexture('tongue').clone();
        this._tongueTex.needsUpdate = true;
        this._tongueTex.repeat.set(1, SEG_LENGTH / FOLD_LENGTH);
        const mat = new THREE.MeshBasicMaterial({ map: this._tongueTex });

        this._segments = [];
        for (let s = 0; s < SEG_COUNT; s++) {
            const geo = new THREE.PlaneGeometry(TONGUE_WIDTH, SEG_LENGTH, 24, 34);
            geo.rotateX(-Math.PI / 2); // deitado: x = largura, z = comprimento
            const pos = geo.attributes.position;
            const baseX = new Float32Array(pos.count);
            const baseZ = new Float32Array(pos.count);
            for (let i = 0; i < pos.count; i++) {
                baseX[i] = pos.getX(i);
                baseZ[i] = pos.getZ(i);
                pos.setY(i, tongueProfileY(baseX[i]));
            }
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.z = -8.5 + s * SEG_LENGTH;
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this._segments.push({ mesh, geo, baseX, baseZ });
        }
    }

    _updateTongue(playerZ, speed) {
        const { amount } = this.chewState;
        for (const seg of this._segments) {
            while (seg.mesh.position.z + SEG_LENGTH / 2 < playerZ - 14) {
                seg.mesh.position.z += SEG_SPAN;
            }
            seg.mesh.scale.x = 1 - amount * 0.025; // contração ao mastigar
            const pos = seg.geo.attributes.position;
            const arr = pos.array;
            const segZ = seg.mesh.position.z;
            for (let i = 0; i < pos.count; i++) {
                const x = seg.baseX[i];
                const z = segZ + seg.baseZ[i];
                // Ondulação longitudinal viva: a crista geométrica
                // acompanha a dobra da textura (mesmo comprimento de
                // onda) e deriva devagar em direção à câmera, além do
                // movimento natural do chão travado no mundo.
                const edge = smooth((Math.abs(x) - 2.7) / 2.5);
                arr[i * 3 + 1] = tongueProfileY(x)
                    + 0.09 * Math.sin(z * (Math.PI * 2 / FOLD_LENGTH) - this._flow)
                        * (1 - edge * 0.5)
                    - amount * 0.03 * (1 - edge);
            }
            pos.needsUpdate = true;
        }
        // Deriva lenta do padrão (língua viva), somada ao rolamento
        // natural do chão em direção à câmera.
        this._tongueTex.offset.y = (this._flow / (Math.PI * 2)) % 1;
    }

    // ─── Molares inferiores (duas variantes instanciadas) ─────
    _buildMolars() {
        this.molarMeshes = ['molar', 'molarAlt'].map(name => {
            const mat = new THREE.MeshBasicMaterial({
                map: getBocaSceneTexture(name),
                alphaTest: 0.5,
                side: THREE.DoubleSide,
            });
            const mesh = new THREE.InstancedMesh(
                new THREE.PlaneGeometry(1, 1), mat, MOLAR_COUNT_PER_SIDE,
            );
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.frustumCulled = false;
            this.group.add(mesh);
            return mesh;
        });
        // Compatibilidade com estatísticas/ferramentas antigas.
        this.molars = this.molarMeshes[0];

        const gumMat = new THREE.MeshBasicMaterial({ color: 0x8E0E2A });
        this._gumBanks = [];
        for (const side of [-1, 1]) {
            const bank = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.75, 190), gumMat);
            bank.position.set(side * 4.2, -0.58, 80);
            bank.frustumCulled = false;
            this.group.add(bank);
            this._gumBanks.push(bank);
        }
    }

    _updateMolars(playerZ) {
        const { amount, warning } = this.chewState;
        const dummy = this._dummy;
        const variantIndex = [0, 0];
        for (const side of [-1, 1]) {
            for (let i = 0; i < MOLAR_COUNT_PER_SIDE; i++) {
                const seed = i * 2 + (side > 0 ? 1 : 0);
                const variant = (i + (side > 0 ? 1 : 0)) % 2;
                const z = playerZ - 4 + wrap(i * MOLAR_SPACING - playerZ, MOLAR_SPAN);
                const vary = 0.90 + hash(seed * 3.7) * 0.22;
                const tremble = warning > 0
                    ? Math.sin(this._time * 45 + seed * 9) * 0.018 * warning
                    : 0;
                dummy.position.set(
                    side * (3.55 - amount * 0.12) + tremble,
                    0.55 + amount * 0.20 + Math.sin(this._time * 2 + seed) * 0.012,
                    z,
                );
                dummy.rotation.set(0, Math.PI - side * 0.30, (hash(seed * 5.1) - 0.5) * 0.06);
                dummy.scale.set(1.68 * vary, 1.60 * vary, 1);
                dummy.updateMatrix();
                this.molarMeshes[variant].setMatrixAt(variantIndex[variant]++, dummy.matrix);
            }
        }
        for (const mesh of this.molarMeshes) mesh.instanceMatrix.needsUpdate = true;
        for (const bank of this._gumBanks) {
            bank.position.z = playerZ + 80;
            bank.position.y = -0.58 + amount * 0.20;
        }
    }

    // ─── Paredes internas + céu da boca convergentes ───────────
    // Em vez de planos paralelos (corredor), as paredes estreitam e o
    // palato desce em direção à garganta: uma cavidade de boca com
    // profundidade desenhada, como na referência.
    _buildWallsAndPalate() {
        this._wallTexL = getBocaSceneTexture('wall').clone();
        this._wallTexL.needsUpdate = true;
        this._wallTexR = getBocaSceneTexture('wall').clone();
        this._wallTexR.needsUpdate = true;

        const makeWall = (side, tex) => {
            const zSteps = 28;
            const ySteps = 6;
            const positions = [];
            const uvs = [];
            const indices = [];
            for (let zi = 0; zi <= zSteps; zi++) {
                const t = zi / zSteps;
                const z = -82 + t * 82; // relativo ao mesh (playerZ + 82)
                const converge = smooth((t - 0.18) / 0.82);
                for (let yi = 0; yi <= ySteps; yi++) {
                    const v = yi / ySteps;
                    const y = -1.2 + v * (8.4 - converge * 2.2);
                    const bulge = Math.sin(v * Math.PI) * 0.55;
                    const x = side * (6.9 - converge * 3.35 + bulge);
                    positions.push(x, y, z);
                    uvs.push(t * 8, v);
                }
            }
            for (let zi = 0; zi < zSteps; zi++) {
                for (let yi = 0; yi < ySteps; yi++) {
                    const a = zi * (ySteps + 1) + yi;
                    const b = a + ySteps + 1;
                    indices.push(a, b, a + 1, b, b + 1, a + 1);
                }
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
            geo.setIndex(indices);
            const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
                map: tex, side: THREE.DoubleSide,
            }));
            mesh.position.z = 82;
            mesh.frustumCulled = false;
            return mesh;
        };
        this._wallL = makeWall(-1, this._wallTexL);
        this._wallR = makeWall(1, this._wallTexR);

        this._palateTex = getBocaSceneTexture('palate').clone();
        this._palateTex.needsUpdate = true;
        const makePalate = () => {
            const zSteps = 28;
            const xSteps = 10;
            const positions = [];
            const uvs = [];
            const indices = [];
            for (let zi = 0; zi <= zSteps; zi++) {
                const t = zi / zSteps;
                const z = -57 + t * 57; // palato começa à frente; topo próximo é a moldura
                const converge = smooth((t - 0.15) / 0.85);
                const halfW = 6.9 - converge * 3.3;
                for (let xi = 0; xi <= xSteps; xi++) {
                    const u = xi / xSteps;
                    const x = -halfW + u * halfW * 2;
                    const y = 7.15 - converge * 2.45 - Math.abs(x) * 0.10;
                    positions.push(x, y, z);
                    uvs.push(u, t * 7);
                }
            }
            for (let zi = 0; zi < zSteps; zi++) {
                for (let xi = 0; xi < xSteps; xi++) {
                    const a = zi * (xSteps + 1) + xi;
                    const b = a + xSteps + 1;
                    indices.push(a, a + 1, b, b, a + 1, b + 1);
                }
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
            geo.setIndex(indices);
            const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
                map: this._palateTex, color: 0x7D565E, side: THREE.DoubleSide,
            }));
            mesh.position.z = 82;
            mesh.frustumCulled = false;
            return mesh;
        };
        this._palate = makePalate();
        this.group.add(this._wallL, this._wallR, this._palate);
    }

    _updateWallsAndPalate(playerZ) {
        const z = playerZ + 82;
        this._wallL.position.z = z;
        this._wallR.position.z = z;
        this._palate.position.z = z;
        // Padrão travado no mundo: 8 repetições em 92 m nas paredes,
        // 7 no palato. O sinal acompanha a orientação dos UVs.
        this._wallTexL.offset.x = (-z * 8 / 82) % 1;
        this._wallTexR.offset.x = (-z * 8 / 82) % 1;
        this._palateTex.offset.y = (-z * 7 / 57) % 1;
        this._palate.position.y = -this.chewState.amount * 0.35;
    }

    // ─── Arcos de tecido + garganta ao fundo ───────────────────
    _buildArchesAndThroat() {
        const archMat = new THREE.MeshBasicMaterial({
            map: getBocaSceneTexture('arch'),
            alphaTest: 0.5,
            side: THREE.DoubleSide,
        });
        this._arches = [];
        for (let i = 0; i < ARCH_COUNT; i++) {
            const arch = new THREE.Mesh(new THREE.PlaneGeometry(19, 13.5), archMat);
            arch.position.set(0, 2.8, i * ARCH_SPACING);
            arch.frustumCulled = false;
            arch.visible = false; // anéis vêm da camada da garganta
            this.group.add(arch);
            this._arches.push(arch);
        }

        // Garganta: camada de fundo 2.5D desenhada atrás de toda a
        // cena (depthTest/Write desligados + renderOrder baixo). Ela
        // é presa à câmera na moldura, então os anéis roxo/vermelhos
        // e o buraco negro ficam visíveis na abertura central sem
        // cobrir língua, obstáculos ou moedas.
        this._throat = new THREE.Mesh(
            new THREE.PlaneGeometry(11.5, 19.5),
            new THREE.MeshBasicMaterial({
                map: getBocaSceneTexture('throat'),
                fog: false,
                depthTest: false,
                depthWrite: false,
            }),
        );
        this._throat.position.set(0, 0.35, -16.6);
        this._throat.renderOrder = -100;
        this._throat.frustumCulled = false;    }

    _updateArchesAndThroat(playerZ) {
        for (let i = 0; i < this._arches.length; i++) {
            const arch = this._arches[i];
            arch.position.z = playerZ - 4 + wrap(i * ARCH_SPACING - playerZ, ARCH_SPAN);
            // Respiração do tecido: o arco contrai levemente ao mastigar.
            const k = 1 - this.chewState.amount * 0.03;
            arch.scale.set(k, k, 1);
        }
        // Garganta é camada de fundo presa à câmera; compensa a
        // descida da moldura para não acompanhar a mastigação.
        this._throat.position.y = 0.35 + this.chewState.amount * 0.30;
    }

    // ─── Saliva: gotas caindo das laterais + respingos ─────────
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

        this._dropData = [];
        for (let i = 0; i < DROP_COUNT; i++) {
            // Perto das fileiras de dentes (laterais) e algumas no centro.
            const side = i % 3 === 2 ? 0 : (i % 2 === 0 ? -1 : 1);
            this._dropData.push({
                x: side * (2.7 + hash(i * 3.3) * 0.7) + (side === 0 ? (hash(i * 4.1) - 0.5) * 2.4 : 0),
                zOff: hash(i * 5.7) * 170,
                phase: hash(i * 7.9),
                speed: 0.26 + hash(i * 9.4) * 0.2,
            });
        }
        this.group.add(this.drops, this.splashes);
    }

    _updateSaliva(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < this._dropData.length; i++) {
            const d = this._dropData[i];
            const z = playerZ + 5 + wrap(d.zOff - playerZ, 170);
            const p = wrap(this._time * d.speed + d.phase, 1);
            const falling = p > 0.45 && p < 0.92;
            const fallP = falling ? (p - 0.45) / 0.47 : 0;
            const y = falling ? 3.85 - fallP * fallP * 3.7 : 3.9;
            const grow = p <= 0.45 ? 0.5 + (p / 0.45) * 0.7 : 1.2;
            dummy.position.set(d.x, y, z);
            dummy.rotation.set(0, Math.PI, 0);
            dummy.scale.set(0.42 * grow, (0.68 + fallP * 0.38) * grow, 1);
            dummy.updateMatrix();
            this.drops.setMatrixAt(i, dummy.matrix);

            const splashP = p >= 0.92 ? (p - 0.92) / 0.08 : 0;
            const s = splashP > 0 ? 0.4 + splashP * 1.2 : 0.0001;
            dummy.position.set(d.x, tongueProfileY(d.x) + 0.12, z);
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.scale.set(s, s, 1);
            dummy.updateMatrix();
            this.splashes.setMatrixAt(i, dummy.matrix);
        }
        this.drops.instanceMatrix.needsUpdate = true;
        this.splashes.instanceMatrix.needsUpdate = true;
    }

    // ─── Moldura da mandíbula (presa à câmera) ─────────────────
    // A composição da referência é uma MOLDURA: dentes superiores
    // grandes cortados pelo topo do quadro, gengiva acima, gotas de
    // saliva penduradas e molares nos cantos inferiores. Como num
    // jogo de 16 bits, essa moldura acompanha a câmera (primeiro
    // plano) e se move com a mastigação — é ela que faz a boca
    // "envolver" o jogador em retrato ou paisagem.
    _buildJawFrame(camera) {
        this._frame = new THREE.Group();
        this._frame.position.z = -3.4;
        this._frame.visible = false;
        if (!camera.parent) {
            // A câmera precisa estar na cena para os filhos renderizarem;
            // o SceneManager garante isso, mas não dependemos dele.
        }
        camera.add(this._frame);
        this._frame.add(this._throat);

        const toothMat = new THREE.MeshBasicMaterial({
            map: getBocaSceneTexture('upperTooth'),
            alphaTest: 0.5,
            fog: false,
        });
        // Fileira superior: 9 dentes (o retrato mostra os 5 centrais;
        // a paisagem revela os das pontas).
        for (let i = -3; i <= 3; i++) {
            const hVar = 0.94 + hash(i * 7.3 + 20) * 0.20; // alturas variadas
            const tooth = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.92 * hVar), toothMat);
            const arc = Math.cos(i * 0.42); // centro um pouco mais baixo
            tooth.position.set(i * 0.50, 1.84 - arc * 0.055 - (hVar - 1) * 0.24, 0);
            tooth.rotation.z = -i * 0.035;
            tooth.renderOrder = 10;
            this._frame.add(tooth);
        }
        // Gengiva acima dos dentes (banda rosada com rugas do palato).
        const gumTex = getBocaSceneTexture('palate').clone();
        gumTex.needsUpdate = true;
        gumTex.repeat.set(4, 1);
        const gum = new THREE.Mesh(
            new THREE.PlaneGeometry(4.3, 0.52),
            new THREE.MeshBasicMaterial({ map: gumTex, fog: false }),
        );
        gum.position.set(0, 2.16, -0.06);
        gum.renderOrder = 9;
        this._frame.add(gum);

        // Molares de primeiro plano nos cantos inferiores (mandíbula
        // inferior emoldurando a língua, como na referência).
        const molarMat = new THREE.MeshBasicMaterial({
            map: getBocaSceneTexture('molar'),
            alphaTest: 0.5,
            fog: false,
        });
        this._cornerMolars = [];
        for (const side of [-1, 1]) {
            const molar = new THREE.Mesh(new THREE.PlaneGeometry(0.80, 0.73), molarMat);
            molar.position.set(side * 1.08, -1.74, 0);
            molar.rotation.z = side * 0.10;
            molar.renderOrder = 10;
            this._frame.add(molar);
            this._cornerMolars.push({ molar, side });
        }

        // Gotas de saliva penduradas nos dentes superiores: crescem,
        // esticam e caem pela tela (ciclo próprio por gota).
        this._frameDrops = [];
        const dropXs = [-0.82, -0.28, 0.36, 0.92];
        for (let i = 0; i < dropXs.length; i++) {
            const mat = new THREE.MeshBasicMaterial({
                map: getObstacleTexture('salivaDrop'),
                transparent: true,
                alphaTest: 0.1,
                depthWrite: false,
                fog: false,
            });
            const drop = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.27), mat);
            drop.position.set(dropXs[i], 1.32, 0.02);
            drop.renderOrder = 11;
            this._frame.add(drop);
            this._frameDrops.push({
                drop, x: dropXs[i],
                phase: hash(i * 6.3 + 1), speed: 0.16 + hash(i * 3.9) * 0.1,
            });
        }
    }

    _updateJawFrame() {
        const { amount, warning } = this.chewState;
        // Em paisagem a moldura estica em x para continuar cobrindo a
        // largura (os dentes das pontas entram em quadro).
        const aspect = this._camera.aspect || 0.5625;
        this._frame.scale.x = Math.min(1.9, Math.max(1, aspect / 0.5625));
        // Mandíbula superior desce no fechamento; tremida no aviso.
        const tremble = warning > 0 ? Math.sin(this._time * 42) * 0.012 * warning : 0;
        this._frame.position.y = -amount * 0.30 + tremble;
        this._frame.position.x = tremble * 0.6;
        // Molares dos cantos sobem ao encontro dos dentes de cima.
        for (const { molar, side } of this._cornerMolars) {
            molar.position.y = -1.74 + amount * 0.14;
            molar.position.x = side * (1.08 - amount * 0.04);
        }
        // Gotas penduradas: formam, esticam e caem.
        for (const d of this._frameDrops) {
            const p = wrap(this._time * d.speed + d.phase, 1);
            if (p < 0.62) {
                // Pendurada: cresce e estica sob o dente.
                const g = 0.45 + (p / 0.62) * 0.75;
                d.drop.position.set(d.x, 1.32 - (g - 0.45) * 0.09, 0.02);
                d.drop.scale.set(g, g * (1 + (p / 0.62) * 0.35), 1);
                d.drop.material.opacity = 1;
            } else {
                // Caindo pela tela, sumindo no fim.
                const fp = (p - 0.62) / 0.38;
                d.drop.position.set(d.x, 1.20 - fp * fp * 2.15, 0.02);
                d.drop.scale.set(1.05, 1.5, 1);
                d.drop.material.opacity = fp > 0.75 ? 1 - (fp - 0.75) / 0.25 : 1;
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
        this._frame.visible = active;
        if (active) {
            const base = Math.floor((playerZ - 8.5) / SEG_LENGTH) * SEG_LENGTH + 8.5;
            for (let s = 0; s < this._segments.length; s++) {
                this._segments[s].mesh.position.z = base + s * SEG_LENGTH;
            }
            this.update(playerZ, 0, 8);
        }
    }

    update(playerZ, dt = 0, speed = 8) {
        if (!this.active) return;
        this._time += dt;
        // Ondas da língua sincronizadas com a corrida.
        this._flow += dt * (0.9 + speed * 0.16);
        if (this._time >= this._forcedUntil) this._cycleTime += dt;
        this._computeChew();

        this._updateTongue(playerZ, speed);
        this._updateMolars(playerZ);
        this._updateWallsAndPalate(playerZ);
        this._updateArchesAndThroat(playerZ);
        this._updateSaliva(playerZ);
        this._updateJawFrame();
    }

    /** Contagem de meshes/instâncias do módulo (para o relatório). */
    getStats() {
        let meshes = 0;
        this.group.traverse(o => { if (o.isMesh) meshes++; });
        this._frame.traverse(o => { if (o.isMesh) meshes++; });
        return {
            meshes,
            tongueSegments: this._segments.length,
            molarInstances: MOLAR_COUNT_PER_SIDE * 2,
            arches: this._arches.length,
            drops: this._dropData.length + this._frameDrops.length,
            chew: { ...this.chewState },
        };
    }
}
