/**
 * EsofagoModule.js — Bioma 02: Esôfago (túnel muscular vivo)
 *
 * Implementação (2026-12-17) a partir da arte conceito do usuário:
 * túnel muscular orgânico em pixel art 16-bit (vermelho profundo,
 * carmesim, magenta, rosa, destaques laranja, sombras roxo-escuras),
 * pista de tecido muscular com ondas peristálticas e abertura escura
 * profunda ao fundo. ESÔFAGO NÃO TEM DENTES: nada de dentes, gengivas,
 * língua ou mandíbula — identidade biológica própria, sem reutilizar
 * elementos da Boca.
 *
 * Arquitetura igual à da Boca aprovada: cenário inteiro como
 * GEOMETRIA REAL DO MUNDO ao longo do traçado (curvas/morros),
 * texturas desenhadas fixas no mundo (uv.v = distância, offset zero),
 * movimento só da câmera avançando + animação orgânica dos tecidos.
 * Nada de plano preso à câmera com textura rolando, padrão radial/
 * espelhado ou ritmo regular (caleidoscópio).
 *
 * Peristaltismo: cristas de contração viajam pelo túnel (fase ancorada
 * na distância percorrida, não em relógio solto), o túnel estreita em
 * ciclos de contração, muco pinga do teto/paredes e partículas de
 * comida flutuam. Obstáculos dos chunks são remapeados em Biomes.js
 * (onda peristáltica, dobra de tecido, parede de tecido) sem mudar
 * AABBs/JSONs.
 *
 * Performance: instancing em gotas/partículas/protrusões, geometrias
 * reutilizadas, nenhum mesh criado por frame.
 */
import * as THREE from 'three';
import { getEsofagoSceneTexture } from '../sprites/index.js';
import {
    trackCenterX, trackElevationY, trackHeading, trackSlopeY,
    esofagoDescentAmount,
} from '../world/TrackPath.js';

const TRACK_TEX_LENGTH = 27.2; // período da textura da pista (m)
const TRACK_LENGTH = 190;
const FOLD_LENGTH = 6.8;       // dobra geométrica da pista (m)
const DROP_COUNT = 16;
const FOOD_COUNT = 22;
const WALL_FOLD_COUNT = 26;
const STREAK_COUNT = 36;
const SLIDE_STREAK_COUNT = 46; // filetes de muco no chão (tobogã íngreme)
const TAU = Math.PI * 2;

const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const wrap = (v, span) => ((v % span) + span) % span;
const hash = n => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
};

/** Altura visual do chão do túnel: fundo quase plano do tubo
 *  muscular, caindo só nas bordas para fundir nas paredes —
 *  sem o domo de fita arredondada da língua (2026-12-18). */
function trackProfileY(x) {
    const edge = smooth((Math.abs(x) - 2.6) / 3.8);
    return -0.05 - 0.58 * Math.pow(edge, 1.8);
}

export class EsofagoModule {
    constructor(scene) {
        this.group = new THREE.Group();
        this.group.visible = false;
        scene.add(this.group);

        this.active = false;
        this._time = 0;
        this._dummy = new THREE.Object3D();
        this._forcedSqueeze = null;
        this._forcedUntil = -1;

        // Estado da contração (leitura p/ verificação e avisos):
        // amount 0 aberto … 1 contraído; warning sobe antes do pico.
        this.squeezeState = { amount: 0, warning: 0 };

        this._buildTunnel();
        this._buildTrack();
        this._buildOpening();
        this._buildMucus();
        this._buildFood();
        this._buildWallFolds();
        this._buildStreaks();
        this._buildSlideStreaks();
    }

    // ─── Túnel muscular: geometria do mundo ao longo do traçado ──
    // Perfil elíptico irregular (centro y=2,05; raios 5,7 × 4,75),
    // amostrado em volta completa. u da textura dá a volta (0 topo),
    // v = distância do traçado / tile — textura fixa no mundo.
    static TUNNEL_TILE = 30;    // comprimento de um tile (m)
    static TUNNEL_NEAR = -16;   // começa atrás da câmera
    static TUNNEL_LENGTH = 150;
    static CENTER_Y = 2.05;
    static RADIUS_X = 5.7;
    static RADIUS_Y = 4.75;

    _buildTunnel() {
        const cols = 48;
        const rows = 180; // denso: a curvatura da queda não faceta
        this._tunnelCols = cols;
        this._tunnelRows = rows;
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
        this._tunnelTex = getEsofagoSceneTexture('tunnelWall');
        this.tunnel = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            map: this._tunnelTex,
            fog: false,
            side: THREE.DoubleSide,
        }));
        this.tunnel.name = 'esofago-muscular-tunnel';
        this.tunnel.frustumCulled = false;
        this.group.add(this.tunnel);
    }

    _updateTunnel(playerZ) {
        const cols = this._tunnelCols;
        const rows = this._tunnelRows;
        const pos = this.tunnel.geometry.attributes.position.array;
        const uv = this.tunnel.geometry.attributes.uv.array;
        const tile = EsofagoModule.TUNNEL_TILE;
        const { amount } = this.squeezeState;
        for (let r = 0; r <= rows; r++) {
            const localZ = EsofagoModule.TUNNEL_NEAR
                + (r / rows) * EsofagoModule.TUNNEL_LENGTH;
            const wz = playerZ + localZ;
            const cx = trackCenterX(wz);
            const ey = trackElevationY(wz);
            // Convergência suave ao fundo, em direção à abertura.
            const taper = 1 - 0.10 * smooth((localZ - 30) / 90);
            // Crista peristáltica viajando: a fase mistura a distância
            // do mundo com a distância percorrida, então a crista
            // avança pelo túnel a ~20% da velocidade do jogador e ele
            // a ultrapassa — onda viajando, sem deriva de relógio.
            const crestPhase = wz * (TAU / 19) - playerZ * (TAU / 95);
            for (let c = 0; c <= cols; c++) {
                const i = r * (cols + 1) + c;
                const u = c / cols;
                const ang = u * TAU; // 0 topo, sentido horário
                const sinA = Math.sin(ang);
                const cosA = Math.cos(ang);
                // Irregularidade orgânica presa ao mundo (assimétrica:
                // esquerda ≠ direita) + crista peristáltica QUEBRADA
                // por ângulo (correção da auditoria 2026-12-17: nada
                // de anel/espiral concêntrica) — a fase da crista
                // desloca forte com o ângulo e a amplitude some em
                // setores inteiros da volta, então a contração viaja
                // como onda diagonal irregular, nunca como alvo.
                // Cristas LONGITUDINAIS presas ao mundo reforçam a
                // direção da viagem e quebram a concentricidade.
                const crestSector = 0.20 + 0.80 * Math.pow(
                    Math.abs(Math.sin(ang * 1.5 + 1.1
                        + Math.sin(wz * 0.05) * 0.8)), 1.5);
                const crest = Math.pow(
                    Math.max(0, Math.sin(crestPhase
                        + Math.sin(ang * 2 + 0.6) * 1.15
                        + Math.sin(ang * 5 - 0.8) * 0.40)),
                    3,
                ) * crestSector;
                const longRidge = Math.sin(ang * 9
                    + Math.sin(wz * 0.16) * 1.4 + Math.sin(ang * 3) * 0.8) * 0.020
                    + Math.sin(ang * 15 - wz * 0.05 + 1.9) * 0.009;
                // Guarda perto da câmera + piso de raio (iteração da
                // prova): a contração nunca estreita o trecho ao
                // redor da câmera/jogador nem invade a pista — o
                // aperto acontece à frente, visível como onda, e o
                // raio jamais cai abaixo de 90% do nominal.
                const nearGuard = smooth((localZ - 2) / 16);
                const radius = Math.max(0.90, taper
                    * (1 + Math.sin(wz * 0.31 + ang * 3) * 0.035
                        + Math.sin(wz * 0.13 - ang * 2 + 1.7) * 0.025
                        + longRidge
                        - crest * 0.036 * nearGuard
                        - amount * 0.035 * nearGuard));
                pos[i * 3] = cx + sinA * EsofagoModule.RADIUS_X * radius;
                pos[i * 3 + 1] = ey + EsofagoModule.CENTER_Y
                    + cosA * EsofagoModule.RADIUS_Y * radius;
                pos[i * 3 + 2] = wz;
                // Textura FIXA NO MUNDO: offset sempre zero.
                uv[i * 2] = u;
                uv[i * 2 + 1] = wz / tile;
            }
        }
        this.tunnel.geometry.attributes.position.needsUpdate = true;
        this.tunnel.geometry.attributes.uv.needsUpdate = true;
    }

    // ─── Pista de tecido muscular ──────────────────────────────
    // Fundo contínuo do túnel seguindo o traçado, largo perto da
    // câmera e afinando ao fundo, ondulação muscular presa ao
    // mundo. Identidade de esôfago: sem sulco, sem papilas, sem
    // fita de língua e sem linhas de faixa.
    _buildTrack() {
        this._trackTex = getEsofagoSceneTexture('trackFloor').clone();
        this._trackTex.needsUpdate = true;
        this._trackTex.repeat.set(1, 1);

        const cols = 25;
        const rows = 150; // idem: pista suave na rampa da queda
        const positions = [];
        const uvs = [];
        const indices = [];
        for (let r = 0; r <= rows; r++) {
            const t = r / rows;
            const z = -14 + t * TRACK_LENGTH;
            const far = smooth((z - 8) / 78);
            const halfW = 6.85 - far * 2.05
                + Math.sin(z * 0.29 + 2.0) * 0.16
                + Math.sin(z * 0.113 + 0.4) * 0.13;
            for (let c = 0; c <= cols; c++) {
                const u = c / cols;
                const x = -halfW + u * halfW * 2;
                const foldY = Math.sin(z * (TAU / FOLD_LENGTH) + 1.1) * 0.055
                    * (1 - smooth((Math.abs(x) - 2.4) / 3.4) * 0.55);
                positions.push(x, trackProfileY(x) + foldY, z);
                uvs.push(u, z / TRACK_TEX_LENGTH);
            }
        }
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const a = r * (cols + 1) + c;
                const b = a + cols + 1;
                indices.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        this._trackCols = cols;
        this._trackRows = rows;
        this._trackBaseX = new Float32Array(positions.length / 3);
        this._trackBaseZ = new Float32Array(positions.length / 3);
        for (let i = 0; i < positions.length / 3; i++) {
            this._trackBaseX[i] = positions[i * 3];
            this._trackBaseZ[i] = positions[i * 3 + 2];
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);

        this.track = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            map: this._trackTex,
            fog: false,
        }));
        this.track.name = 'esofago-muscular-track';
        this.track.frustumCulled = false;
        this.group.add(this.track);
    }

    _updateTrack(playerZ) {
        const pos = this.track.geometry.attributes.position;
        const arr = pos.array;
        const { amount } = this.squeezeState;
        // Onda do músculo presa ao mundo (fase = distância): o
        // tecido passa na velocidade da corrida. A amplitude só
        // respira de leve com o tempo.
        const breathe = 0.85 + 0.15 * Math.sin(this._time * 2.0 + 1.0);
        const squeeze = 1 - amount * 0.02;
        for (let r = 0; r <= this._trackRows; r++) {
            const localZ = this._trackBaseZ[r * (this._trackCols + 1)];
            const wz = playerZ + localZ;
            const cx = trackCenterX(wz);
            const ey = trackElevationY(wz);
            const fold = Math.sin(wz * (TAU / FOLD_LENGTH) + 1.1) * breathe;
            for (let c = 0; c <= this._trackCols; c++) {
                const i = r * (this._trackCols + 1) + c;
                const lx = this._trackBaseX[i];
                const edge = smooth((Math.abs(lx) - 2.4) / 3.6);
                const waveY = fold * (0.045 + edge * 0.085)
                    + Math.sin(wz * 0.8 + lx * 0.65 + 2.0) * 0.028 * (0.4 + edge);
                arr[i * 3] = cx + lx * squeeze;
                arr[i * 3 + 1] = ey + trackProfileY(lx) + waveY;
                arr[i * 3 + 2] = wz;
            }
        }
        pos.needsUpdate = true;
        // Textura travada no mundo (offset = distância / tile).
        this._trackTex.offset.y = (playerZ / TRACK_TEX_LENGTH) % 1;
    }

    // ─── Abertura profunda ao fundo do traçado ─────────────────
    _buildOpening() {
        this.opening = new THREE.Mesh(
            new THREE.PlaneGeometry(20, 15),
            new THREE.MeshBasicMaterial({
                map: getEsofagoSceneTexture('opening'),
                fog: false,
            }),
        );
        this.opening.name = 'esofago-deep-opening';
        this.opening.frustumCulled = false;
        this.group.add(this.opening);
    }

    _updateOpening(playerZ) {
        // Plano do mundo no fim do trecho visível, na direção do
        // traçado: destino estável, sem pulso nem escala animada.
        const z = playerZ + 40;
        this.opening.position.set(
            trackCenterX(z), trackElevationY(z) + 2.55, z);
        this.opening.rotation.set(0, Math.PI + trackHeading(z), 0);
    }

    // ─── Muco: gotas penduradas pingando ───────────────────────
    _buildMucus() {
        this.drops = new THREE.InstancedMesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                map: getEsofagoSceneTexture('mucusDrop'),
                transparent: true,
                alphaTest: 0.1,
                depthWrite: false,
                fog: false,
                side: THREE.DoubleSide,
            }),
            DROP_COUNT,
        );
        this.drops.name = 'esofago-mucus-drops';
        this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.drops.frustumCulled = false;

        this.splashes = new THREE.InstancedMesh(
            new THREE.CircleGeometry(0.46, 14),
            new THREE.MeshBasicMaterial({
                color: 0xE8B7D4, transparent: true, opacity: 0.45,
                depthWrite: false, fog: false,
            }),
            DROP_COUNT,
        );
        this.splashes.name = 'esofago-mucus-splashes';
        this.splashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.splashes.frustumCulled = false;

        this._dropData = [];
        for (let i = 0; i < DROP_COUNT; i++) {
            const side = i % 3 === 2 ? 0 : (i % 2 === 0 ? -1 : 1);
            this._dropData.push({
                x: side * (2.4 + hash(i * 3.1) * 1.6)
                    + (side === 0 ? (hash(i * 4.7) - 0.5) * 3.0 : 0),
                zOff: hash(i * 5.3) * 170,
                phase: hash(i * 7.7),
                speed: 0.20 + hash(i * 9.1) * 0.18,
            });
        }
        this.group.add(this.drops, this.splashes);
    }

    /** Altura do teto do túnel num offset lateral x (elipse). */
    _ceilingY(x) {
        const t = Math.min(0.98, Math.abs(x) / EsofagoModule.RADIUS_X);
        return EsofagoModule.CENTER_Y
            + EsofagoModule.RADIUS_Y * Math.sqrt(1 - t * t);
    }

    _updateMucus(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < this._dropData.length; i++) {
            const d = this._dropData[i];
            const z = playerZ + 4 + wrap(d.zOff - playerZ, 170);
            const topY = this._ceilingY(d.x) - 0.15;
            const p = wrap(this._time * d.speed + d.phase, 1);
            const falling = p > 0.45 && p < 0.92;
            const fallP = falling ? (p - 0.45) / 0.47 : 0;
            const floorY = trackProfileY(d.x) + 0.10;
            const y = falling
                ? topY - fallP * fallP * (topY - floorY)
                : topY;
            const grow = p <= 0.45 ? 0.5 + (p / 0.45) * 0.75 : 1.25;
            // Na descida íngreme a gota cai na vertical e o chão
            // foge morro abaixo: ela pousa ~2,2 m à frente de
            // onde pingou e estica na queda — gravidade legível
            // contra a inclinação (cue de ladeira, não de plano).
            const drift = esofagoDescentAmount(z) * 2.2;
            const dropZ = z + fallP * fallP * drift;
            dummy.position.set(trackCenterX(dropZ) + d.x,
                trackElevationY(dropZ) + y, dropZ);
            dummy.rotation.set(0, Math.PI + trackHeading(dropZ), 0);
            dummy.scale.set(0.36 * grow,
                (0.72 + fallP * (0.4 + drift * 0.22)) * grow, 1);
            dummy.updateMatrix();
            this.drops.setMatrixAt(i, dummy.matrix);

            const splashP = p >= 0.92 ? (p - 0.92) / 0.08 : 0;
            const s = splashP > 0 ? 0.4 + splashP * 1.1 : 0.0001;
            const splashZ = z + drift;
            dummy.position.set(trackCenterX(splashZ) + d.x,
                trackElevationY(splashZ) + floorY + 0.03, splashZ);
            dummy.rotation.order = 'YXZ';
            dummy.rotation.set(-Math.PI / 2 - Math.atan(trackSlopeY(splashZ)),
                trackHeading(splashZ), 0);
            dummy.rotation.order = 'XYZ';
            dummy.scale.set(s, s, 1);
            dummy.updateMatrix();
            this.splashes.setMatrixAt(i, dummy.matrix);
        }
        this.drops.instanceMatrix.needsUpdate = true;
        this.splashes.instanceMatrix.needsUpdate = true;
    }

    // ─── Partículas de comida flutuando ────────────────────────
    _buildFood() {
        this.food = [];
        for (let v = 0; v < 2; v++) {
            const mesh = new THREE.InstancedMesh(
                new THREE.PlaneGeometry(1, 1),
                new THREE.MeshBasicMaterial({
                    map: getEsofagoSceneTexture(`foodChunk${v}`),
                    // Decoração leve (auditoria 2026-12-17): pequena,
                    // translúcida e sem profundidade — nunca lê como
                    // obstáculo sólido que mata. Sem colisão, como
                    // sempre foi.
                    transparent: true,
                    opacity: 0.52,
                    alphaTest: 0.08,
                    depthWrite: false,
                    fog: false,
                    side: THREE.DoubleSide,
                }),
                Math.ceil(FOOD_COUNT / 2),
            );
            mesh.name = `esofago-food-particles-${v}`;
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this.food.push(mesh);
        }
        this._foodData = [];
        for (let i = 0; i < FOOD_COUNT; i++) {
            // Fora da altura/centro das faixas: a maioria junto às
            // paredes, o resto alto junto ao teto — decoração nas
            // bordas do túnel, nunca no caminho de leitura do
            // jogador (auditoria 2026-12-17).
            const nearWall = hash(i * 17.9) < 0.72;
            const side = hash(i * 19.3) > 0.5 ? 1 : -1;
            this._foodData.push({
                x: nearWall
                    ? side * (3.0 + hash(i * 3.9) * 1.7)
                    : (hash(i * 3.9) - 0.5) * 3.4,
                y: nearWall
                    ? 1.3 + hash(i * 5.1) * 3.4
                    : 4.3 + hash(i * 5.1) * 1.3,
                zOff: hash(i * 7.3) * 175,
                phase: hash(i * 9.7) * TAU,
                size: 0.15 + hash(i * 11.3) * 0.16,
                spin: (hash(i * 13.7) - 0.5) * 0.9,
            });
        }
    }

    _updateFood(playerZ) {
        const dummy = this._dummy;
        const counts = [0, 0];
        for (let i = 0; i < this._foodData.length; i++) {
            const d = this._foodData[i];
            const variant = i % 2;
            const z = playerZ + 3 + wrap(d.zOff - playerZ, 175);
            dummy.position.set(
                trackCenterX(z) + d.x + Math.sin(this._time * 0.7 + d.phase) * 0.22,
                trackElevationY(z) + d.y + Math.sin(this._time * 1.1 + d.phase * 1.7) * 0.20,
                z,
            );
            dummy.rotation.set(0, Math.PI + trackHeading(z),
                Math.sin(this._time * d.spin + d.phase) * 0.5);
            dummy.scale.set(d.size, d.size, 1);
            dummy.updateMatrix();
            this.food[variant].setMatrixAt(counts[variant]++, dummy.matrix);
        }
        for (const mesh of this.food) mesh.instanceMatrix.needsUpdate = true;
    }

    // ─── Protrusões de tecido nas paredes (mundo passando) ─────
    // Dobras musculares salientes embutidas nas paredes, recicladas
    // em espaçamento irregular e lados sorteados: passam pelo
    // jogador em profundidade, sem ritmo de caleidoscópio.
    _buildWallFolds() {
        this.wallFolds = [];
        for (let v = 0; v < 2; v++) {
            const mesh = new THREE.InstancedMesh(
                new THREE.PlaneGeometry(1, 1),
                new THREE.MeshBasicMaterial({
                    map: getEsofagoSceneTexture(`wallFold${v}`),
                    alphaTest: 0.5,
                    fog: false,
                    side: THREE.DoubleSide,
                }),
                Math.ceil(WALL_FOLD_COUNT / 2),
            );
            mesh.name = `esofago-wall-folds-${v}`;
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.frustumCulled = false;
            this.group.add(mesh);
            this.wallFolds.push(mesh);
        }
        this._wallFoldData = [];
        let acc = 0;
        for (let i = 0; i < WALL_FOLD_COUNT; i++) {
            this._wallFoldData.push({
                offset: acc,
                side: hash(i * 11.9) > 0.46 ? 1 : -1,
                y: 0.9 + hash(i * 3.3) * 3.6,
                size: 1.35 + hash(i * 5.7) * 0.95,
                roll: (hash(i * 7.1) - 0.5) * 0.8,
            });
            acc += 5.5 + hash(i * 9.3) * 6.5;
        }
        this._wallFoldSpan = acc;
    }

    _updateWallFolds(playerZ) {
        const dummy = this._dummy;
        const counts = [0, 0];
        for (let i = 0; i < this._wallFoldData.length; i++) {
            const d = this._wallFoldData[i];
            const variant = i % 2;
            const z = playerZ + 2 + wrap(d.offset - playerZ, this._wallFoldSpan);
            // Centro embutido na parede: a silhueta sobrepõe a parede
            // atrás dela, sem ilha flutuante separada do tecido.
            const wallX = EsofagoModule.RADIUS_X
                * Math.sqrt(Math.max(0.05,
                    1 - ((d.y - EsofagoModule.CENTER_Y) / EsofagoModule.RADIUS_Y) ** 2));
            dummy.position.set(
                trackCenterX(z) + d.side * (wallX - 0.15),
                trackElevationY(z) + d.y,
                z,
            );
            dummy.rotation.set(0, Math.PI + trackHeading(z) - d.side * 0.55, d.roll);
            dummy.scale.set(d.size, d.size * 0.92, 1);
            dummy.updateMatrix();
            this.wallFolds[variant].setMatrixAt(counts[variant]++, dummy.matrix);
        }
        for (const mesh of this.wallFolds) mesh.instanceMatrix.needsUpdate = true;
    }

    // ─── Filetes de muco nas paredes ───────────────────────────
    _buildStreaks() {
        this.streaks = new THREE.InstancedMesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                map: getEsofagoSceneTexture('mucusDrop'),
                transparent: true, alphaTest: 0.1, depthWrite: false,
                fog: false, side: THREE.DoubleSide, opacity: 0.55,
            }),
            STREAK_COUNT,
        );
        this.streaks.name = 'esofago-wall-mucus-streaks';
        this.streaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.streaks.frustumCulled = false;
        this._streakData = [];
        let acc = 0;
        for (let i = 0; i < STREAK_COUNT; i++) {
            this._streakData.push({
                offset: acc,
                side: hash(i * 12.7) > 0.44 ? 1 : -1,
                y: 1.1 + hash(i * 3.7) * 3.8,
                // Filetes longos escorrendo morro abaixo: na
                // parede eles apontam a direção da queda.
                len: 1.5 + hash(i * 5.9) * 2.4,
                wid: 0.22 + hash(i * 9.9) * 0.20,
            });
            acc += 3.2 + hash(i * 7.9) * 3.4;
        }
        this._streakSpan = acc;
        this.group.add(this.streaks);
    }

    _updateStreaks(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < this._streakData.length; i++) {
            const d = this._streakData[i];
            const z = playerZ + 2 + wrap(d.offset - playerZ, this._streakSpan);
            const wallX = EsofagoModule.RADIUS_X
                * Math.sqrt(Math.max(0.05,
                    1 - ((d.y - EsofagoModule.CENTER_Y) / EsofagoModule.RADIUS_Y) ** 2));
            dummy.position.set(
                trackCenterX(z) + d.side * (wallX - 0.28),
                trackElevationY(z) + d.y,
                z,
            );
            // Inclinado com a ladeira: o filete escorre na
            // direção da descida, não na vertical do plano.
            dummy.rotation.order = 'YXZ';
            dummy.rotation.set(Math.atan(trackSlopeY(z)) * 0.85,
                Math.PI + trackHeading(z) - d.side * 0.5, 0);
            dummy.rotation.order = 'XYZ';
            dummy.scale.set(d.wid,
                d.len * (0.65 + esofagoDescentAmount(z) * 0.7), 1);
            dummy.updateMatrix();
            this.streaks.setMatrixAt(i, dummy.matrix);
        }
        this.streaks.instanceMatrix.needsUpdate = true;
    }

    // ─── Filetes de muco no chão (tobogã) ──────────────────────
    // Brilhos alongados de muco sobre a pista, geometria do
    // mundo reciclada em espaçamento irregular: passam pelo
    // jogador reforçando a descida escorregando. Rosa pálido e
    // translúcido, sem cor de aviso (laranja/azul são dos
    // alimentos por trás) e sem fechar faixa nenhuma — decoração
    // rente ao chão, nunca obstáculo.
    _buildSlideStreaks() {
        this.slideStreaks = new THREE.InstancedMesh(
            new THREE.CircleGeometry(0.5, 14),
            new THREE.MeshBasicMaterial({
                color: 0xF6C6DA, transparent: true, opacity: 0.34,
                depthWrite: false, fog: false,
            }),
            SLIDE_STREAK_COUNT,
        );
        this.slideStreaks.name = 'esofago-toboggan-mucus-streaks';
        this.slideStreaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.slideStreaks.frustumCulled = false;
        this._slideStreakData = [];
        let acc = 0;
        for (let i = 0; i < SLIDE_STREAK_COUNT; i++) {
            this._slideStreakData.push({
                offset: acc,
                x: (hash(i * 14.3) - 0.5) * 5.6,
                // Rastros longos de muco morro abaixo (3–7,5 m):
                // linhas de velocidade presas ao chão do tobogã.
                len: 3.0 + hash(i * 6.1) * 3.6,
                wid: 0.14 + hash(i * 8.7) * 0.20,
            });
            acc += 3.0 + hash(i * 10.9) * 3.8;
        }
        this._slideStreakSpan = acc;
        this.group.add(this.slideStreaks);
    }

    _updateSlideStreaks(playerZ) {
        const dummy = this._dummy;
        for (let i = 0; i < this._slideStreakData.length; i++) {
            const d = this._slideStreakData[i];
            const z = playerZ - 6 + wrap(d.offset - playerZ, this._slideStreakSpan);
            dummy.position.set(
                trackCenterX(z) + d.x,
                trackElevationY(z) + trackProfileY(d.x) + 0.07,
                z,
            );
            // Deitado NA inclinação: rastro acompanha a ladeira
            // sem afundar/flutuar nas pontas.
            dummy.rotation.order = 'YXZ';
            dummy.rotation.set(-Math.PI / 2 - Math.atan(trackSlopeY(z)),
                trackHeading(z), 0);
            dummy.rotation.order = 'XYZ';
            dummy.scale.set(d.wid,
                d.len * (0.55 + esofagoDescentAmount(z) * 0.75), 1);
            dummy.updateMatrix();
            this.slideStreaks.setMatrixAt(i, dummy.matrix);
        }
        this.slideStreaks.instanceMatrix.needsUpdate = true;
    }

    // ─── Ciclo de contração ────────────────────────────────────
    // Fase ancorada na distância percorrida: a cada ~64 m o túnel
    // aperta e solta; warning sobe na aproximação do pico.
    _computeSqueeze(playerZ) {
        if (this._forcedSqueeze !== null && this._time < this._forcedUntil) {
            this.squeezeState.amount = this._forcedSqueeze;
            this.squeezeState.warning = this._forcedSqueeze;
            return;
        }
        const phase = (playerZ * (TAU / 64) - 1.2) % TAU;
        const raw = 0.5 + 0.5 * Math.sin(phase);
        this.squeezeState.amount = smooth(raw);
        // Aviso: subindo em direção ao pico (derivada positiva).
        this.squeezeState.warning = Math.cos(phase) > 0
            ? smooth((raw - 0.45) / 0.55) : 0;
    }

    /** Trava a contração num valor (verificação/captura). */
    forceContraction(amount, lockSeconds = 10) {
        this._forcedSqueeze = clamp01(amount);
        this._forcedUntil = this._time + lockSeconds;
        return true;
    }

    setActive(active, playerZ = 0) {
        this.active = active;
        this.group.visible = active;
        if (active) this.update(playerZ, 0, 8);
    }

    update(playerZ, dt = 0, speed = 8) {
        if (!this.active) return;
        this._time += dt;
        this._computeSqueeze(playerZ);

        this._updateTunnel(playerZ);
        this._updateTrack(playerZ);
        this._updateOpening(playerZ);
        this._updateMucus(playerZ);
        this._updateFood(playerZ);
        this._updateWallFolds(playerZ);
        this._updateStreaks(playerZ);
        this._updateSlideStreaks(playerZ);
    }

    getStats() {
        let meshes = 0;
        this.group.traverse(o => { if (o.isMesh) meshes++; });
        return {
            meshes,
            layers: ['muscularTunnel', 'muscularTrack', 'deepOpening',
                'mucusDrops', 'foodParticles', 'wallFolds', 'mucusStreaks',
                'tobogganMucusStreaks'],
            tunnelTexOffset: [this._tunnelTex.offset.x, this._tunnelTex.offset.y],
            trackTexOffset: [this._trackTex.offset.x, this._trackTex.offset.y],
            drops: this._dropData.length,
            food: this._foodData.length,
            wallFolds: this._wallFoldData.length,
            squeeze: { ...this.squeezeState },
        };
    }
}
