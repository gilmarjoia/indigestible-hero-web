/**
 * SceneManager.js — Three.js scene, lights, camera, tunnel, floor and biome decor
 *
 * MIGRAÇÃO PIXEL ART (2026-12-07): o mundo deixou de ser 3D orgânico
 * "molhado" (MeshPhysicalMaterial com clearcoat) e passou a ser PIXEL
 * ART 16-bit de verdade:
 *  • Chão e paredes do túnel usam TILES DE PIXEL por bioma
 *    (src/sprites/tiles.js: padrões 32×32 em texto + paleta por bioma),
 *    com materiais planos (MeshToonMaterial) — pixel art pede cor plana,
 *    não brilho de muco. O padrão do tile fica travado no mundo
 *    (offset compensa o movimento do chão/túnel).
 *  • Papilas, anéis e decoração continuam 3D, mas com materiais planos.
 *
 * MANTIDOS (o usuário pediu): o chão de língua/tecido (geometria
 * ondulada + sulco central da língua), os molares da Boca, as papilas
 * que marcam as 3 faixas, a decoração por bioma, as luzes e o fog.
 * Sequência e durações das fases intactas. ZERO pintura de rua.
 */
import * as THREE from 'three';
import { BIOME_COLORS } from '../core/GameManager.js';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { createToonMaterial } from './ToonMaterial.js';
import { createMolarMesh } from '../entities/Biomes.js';
import { getTileTexture } from '../sprites/index.js';
import { BocaModule } from '../biomes/BocaModule.js';
import { EsofagoModule } from '../biomes/EsofagoModule.js';
import { EstomagoModule } from '../biomes/EstomagoModule.js';
import { DelgadoModule } from '../biomes/DelgadoModule.js';
import {
    trackCenterX, trackElevationY, trackHeading, trackCurvature,
    esofagoDescentAmount,
} from '../world/TrackPath.js';

const RING_COUNT = 12;
const RING_SPACING = 16;
const DECOR_SPAN = RING_COUNT * RING_SPACING; // 192 — janela de reciclagem
const FLOOR_TILE = 20; // período das dobras do chão (m) — o plano é travado no mundo em múltiplos de 20 m
const FLOOR_LENGTH = 240;
// Tamanho do tile de pixel no mundo (m): chão 7,5 m / 3 = 2,5 m;
// túnel 400 m / 100 = 4 m. O offset da textura compensa o movimento
// para o padrão ficar travado no mundo (ver updateTunnel).
const FLOOR_TILE_WORLD = FLOOR_LENGTH / 96; // 2,5 m
const TUNNEL_TILE_WORLD = 400 / 100; // 4 m

// Altura do chão (tecido) num ponto (x, z) do mundo. Mesma fórmula
// do deslocamento da geometria do plano: as frequências em z são
// múltiplas de 2π/20, então o padrão é travado no mundo quando o
// plano fica em múltiplos de 20 m (ver _buildTrack).
const decorHash = n => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
};

function floorHeightAt(x, z) {
    return -0.02
        - 0.04 * Math.sin(z * (Math.PI * 2 / FLOOR_TILE))
        - 0.025 * Math.sin(z * (Math.PI * 2 / 10) - x)
        - 0.012 * Math.sin(z * (Math.PI * 2 / 4))
        + 0.03 * Math.sin(x * 1.5);
}

export class SceneManager {
    constructor(renderer) {
        this.renderer = renderer;
        this.scene = new THREE.Scene();
        this._currentBiome = 'boca';
        this._playerZ = 0;
        this._time = 0;

        // Chase camera (atrás do jogador, olhando para +Z — a direção
        // da corrida; o milho corre de costas para a câmera). A
        // proporção acompanha o viewport real do celular; o FOV
        // vertical compensa aparelhos estreitos para as três lanes e
        // as fileiras de dentes continuarem legíveis sem letterbox.
        const aspect = Math.max(0.35, Math.min(2.2,
            (window.innerWidth || 360) / (window.innerHeight || 740)));
        this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 300);
        this.camera.position.set(0, 2.05, -5.75);
        this.camera.lookAt(0, 1.18, 10);
        this._applyCameraAspect(aspect);
        // A câmera entra na cena: a moldura da mandíbula da Boca
        // (dentes superiores em primeiro plano) é filha dela.
        this.scene.add(this.camera);
        this._targetCamPos = new THREE.Vector3(0, 2.05, -5.75);
        this._bank = 0; // inclinação da câmera nas curvas (suavizada)
        this._baseFov = this.camera.fov;
        this._fovBoost = 0; // FOV extra da descida íngreme (suavizado)

        // ─── Luzes ───
        this.hemiLight = new THREE.HemisphereLight(0xff9e9e, 0x553333, 0.65);
        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
        this.dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
        this.dirLight.position.set(2, 6, -4);
        // Luz quente que acompanha o jogador: dá profundidade e o
        // brilho molhado do tecido ao redor dele.
        this.playerLight = new THREE.PointLight(0xffc98a, 9, 15, 1.5);
        this.playerLight.position.set(0, 2.8, -1.5);
        // Luz da Saída (só visível nesse bioma).
        this.exitLight = new THREE.PointLight(0xffffff, 0, 70, 1.2);
        this.exitLight.position.set(0, 3, 40);
        this.scene.add(this.hemiLight, this.ambientLight, this.dirLight, this.playerLight, this.exitLight);

        // Névoa: dá profundidade e escurece o fundo para um vermelho
        // profundo (não lava a cena para uma cor só). O fundo é o fog
        // escurecido (ver setBiome).
        this.scene.fog = new THREE.FogExp2(0xD45A70, 0.01);
        this.scene.background = new THREE.Color(0x6E2D38);

        // Túnel, chão, anéis, papilas, partículas e decoração
        this._buildTunnel();
        this._buildTrack();
        this._buildRings();
        this._buildPapillae();
        this._buildParticles();
        this._buildDecor();

        // Módulo independente do bioma Boca (língua ondulante,
        // mandíbula que mastiga, saliva). Ativado só na Boca — os
        // outros biomas usam o cenário genérico acima.
        this.bocaModule = new BocaModule(this.scene, this.camera);
        // Módulo independente do bioma Esôfago (túnel muscular,
        // peristaltismo, muco). Ativado só no Esôfago — Boca e os
        // demais biomas não mudam.
        this.esofagoModule = new EsofagoModule(this.scene);
        // Módulo independente do bioma Estômago (câmara + lago de
        // ácido + plataformas flutuantes). Ativado só no Estômago.
        this.estomagoModule = new EstomagoModule(this.scene);
        // Módulo independente do bioma Intestino Delgado (cânion
        // de vilosidades, descidas e quedas). Ativado só nele.
        this.delgadoModule = new DelgadoModule(this.scene);
        this._applyCameraAspect(this.camera.aspect);

        // Transição suave entre fases: o próximo bioma é
        // pré-ativado à frente da fronteira e os dois cenários são
        // costurados por planos de clipping do MUNDO (anterior
        // atrás da costura, próximo à frente), com uma passagem
        // orgânica (esfíncter de tecido) marcando a fronteira e
        // fog/fundo/luz/câmera interpolando ao longo da travessia.
        // Nada de plano preso à câmera nem corte seco de cenário.
        if (renderer?.renderer) {
            renderer.renderer.localClippingEnabled = true;
        }
        this._transition = null;
        this._buildPassageGate();

        this.setBiome('boca');

        window.addEventListener('resize', () => this._onResize());
    }

    // ─── Túnel (tecido em pixel art) ───────────────────────────
    _buildTunnel() {
        // Cilindro orgânico com ruído, agora com TILE DE PIXEL por
        // bioma: o padrão 32×32 (fibras musculares) se repete ao longo
        // do túnel e a cor vem da paleta do bioma (ver setBiome).
        // Material PLANO (toon): pixel art pede cor plana, não brilho.
        const geo = new THREE.CylinderGeometry(5, 5, 400, 24, 40, true);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i);
            const ang = Math.atan2(pos.getZ(i), pos.getX(i));
            const noise = Math.sin(y * 0.4) * 0.3 + Math.cos(ang * 3 + y * 0.2) * 0.4;
            const r = 5 + noise;
            pos.setX(i, Math.cos(ang) * r);
            pos.setZ(i, Math.sin(ang) * r);
        }
        geo.computeVertexNormals();
        // Base local para deformar o túnel pelo traçado (curvas/morros)
        // a cada frame, reutilizando a mesma geometria.
        this._tunnelBase = geo.attributes.position.array.slice();
        geo.attributes.position.setUsage(THREE.DynamicDrawUsage);

        this.tunnelMat = createToonMaterial(0xffffff);
        this.tunnelMat.side = THREE.BackSide;
        this._tunnelTex = getTileTexture('boca', 'wall');
        this._tunnelTex.repeat.set(10, 100);
        this.tunnelMat.map = this._tunnelTex;
        this.tunnel = new THREE.Mesh(geo, this.tunnelMat);
        this.tunnel.rotation.x = Math.PI / 2;
        this.tunnel.position.z = 180;
        this.scene.add(this.tunnel);
    }

    // ─── Chão de tecido vivo (NÃO é pista de rua) ───────────────
    _buildTrack() {
        // Geometria ondulada: dobras orgânicas com período de 20 m em
        // z (e 10/4 m), mais vincos em x. O plano é posicionado em
        // múltiplos de 20 m (ver updateTunnel), então as dobras ficam
        // travadas no mundo — o chão não desliza junto com o jogador.
        const geo = new THREE.PlaneGeometry(7.5, FLOOR_LENGTH, 12, 160);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const ly = pos.getY(i); // vira -z no mundo após a rotação
            const d = 0.04 * Math.sin(ly * (Math.PI * 2 / FLOOR_TILE))
                + 0.025 * Math.sin(ly * (Math.PI * 2 / 10) + x)
                + 0.012 * Math.sin(ly * (Math.PI * 2 / 4))
                + 0.03 * Math.sin(x * 1.5);
            pos.setZ(i, -0.02 + d);
        }
        geo.computeVertexNormals();
        this._trackBase = geo.attributes.position.array.slice();
        geo.attributes.position.setUsage(THREE.DynamicDrawUsage);

        // TILE DE PIXEL do chão (32×32, repetível): manchas + estrias
        // do tecido + pontinhos de acento da cor do bioma. A cor vem
        // da paleta do tile (ver setBiome) — o material fica branco
        // para não tingir o mapa duas vezes. NearestFilter: os pixels
        // do tile ficam duros, como textura de SNES.
        this._floorTex = getTileTexture('boca', 'floor');
        this._floorTex.repeat.set(3, 96); // cada tile = 2,5 m de chão
        this._floorTex.anisotropy = 4;

        // Material PLANO (toon): pixel art pede cor plana, não brilho.
        this.trackMat = createToonMaterial(0xffffff);
        this.trackMat.map = this._floorTex;
        this.track = new THREE.Mesh(geo, this.trackMat);
        this.track.rotation.x = -Math.PI / 2;
        this.track.position.set(0, 0, 100);
        this.scene.add(this.track);

        // Sulco central da língua (só visível na Boca): vinco escuro e
        // discreto no meio do chão, como a linha do meio da língua —
        // rente ao chão (não é uma faixa pintada: é um sulco do tecido).
        this.tongueGroove = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.02, FLOOR_LENGTH),
            createToonMaterial(0xA83A58),
        );
        this.tongueGroove.position.set(0, 0.02, 100);
        this.scene.add(this.tongueGroove);
    }

    // ─── Anéis / costelas do túnel ──────────────────────────────
    _buildRings() {
        const geo = new THREE.TorusGeometry(4.7, 0.32, 10, 28);
        this.ringMat = createToonMaterial(0xE88AA0);
        this.rings = new THREE.InstancedMesh(geo, this.ringMat, RING_COUNT);
        this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.rings);
        this._ringDummy = new THREE.Object3D();
        // Espaçamento/escala irregulares: anel completo em ritmo
        // regular e simétrico lê como caleidoscópio expandindo
        // (feedback do usuário na Boca, 2026-12-16) — o mesmo vale
        // para as costelas dos outros biomas.
        this._ringData = [];
        let acc = 0;
        for (let i = 0; i < RING_COUNT; i++) {
            this._ringData.push({
                offset: acc,
                xJitter: (decorHash(i * 4.3) - 0.5) * 0.7,
                yJitter: (decorHash(i * 8.9) - 0.5) * 0.5,
                roll: (decorHash(i * 6.1) - 0.5) * 0.22,
                scaleX: 0.94 + decorHash(i * 3.7) * 0.16,
                scaleY: 0.90 + decorHash(i * 9.4) * 0.20,
            });
            acc += 10 + decorHash(i * 5.3) * 11;
        }
        this._ringSpan = acc;
    }

    _updateRings(playerZ) {
        // Costelas distribuídas à frente, recicladas por wrap,
        // passando pelo jogador em profundidade.
        for (let i = 0; i < RING_COUNT; i++) {
            const d = this._ringData[i];
            const z = playerZ + 8
                + (((d.offset - playerZ) % this._ringSpan) + this._ringSpan) % this._ringSpan;
            this._ringDummy.position.set(
                trackCenterX(z) + d.xJitter, trackElevationY(z) + d.yJitter, z);
            this._ringDummy.rotation.order = 'YXZ';
            this._ringDummy.rotation.set(0, trackHeading(z), d.roll);
            this._ringDummy.scale.set(d.scaleX, d.scaleY, 1);
            this._ringDummy.updateMatrix();
            this.rings.setMatrixAt(i, this._ringDummy.matrix);
        }
        this._ringDummy.rotation.order = 'XYZ';
        this.rings.instanceMatrix.needsUpdate = true;
    }

    // ─── Papilas (relevos do tecido; marcam as faixas) ─────────
    _buildPapillae() {
        // Fileiras nas divisórias das faixas (x=±1): o jogador sabe em
        // qual faixa está pelo relevo, não por pintura. Cor = chão
        // escurecido (setBiome), material plano.
        const geo = new THREE.SphereGeometry(0.085, 8, 6);
        this.papillaMat = createToonMaterial(0x8A3550);
        this.papillae = new THREE.InstancedMesh(geo, this.papillaMat, 64);
        this.papillae.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.papillae);
        this._papillaDummy = new THREE.Object3D();

        // Papilas espalhadas da língua (só na Boca): o chão inteiro é
        // língua, com relevos por toda parte.
        this.tonguePapillaMat = createToonMaterial(0xE85A7A);
        this.tonguePapillae = new THREE.InstancedMesh(geo, this.tonguePapillaMat, 90);
        this.tonguePapillae.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.tonguePapillae);
        this._tonguePapillaData = [];
        for (let i = 0; i < 90; i++) {
            this._tonguePapillaData.push({
                x: -3.4 + Math.random() * 6.8,
                zOff: 10 + (i / 90) * 180 + Math.random() * 6,
                s: 0.7 + Math.random() * 0.7,
            });
        }
    }

    _updatePapillae(playerZ) {
        for (let i = 0; i < 64; i++) {
            const side = i % 2 === 0 ? -1 : 1;
            const idx = Math.floor(i / 2);
            const z = playerZ + 6 + (((idx * 6 - playerZ) % 192) + 192) % 192;
            const x = side * 1 + Math.sin(z * 0.4) * 0.08;
            this._papillaDummy.position.set(trackCenterX(z) + x,
                trackElevationY(z) + floorHeightAt(x, z) + 0.05, z);
            this._papillaDummy.scale.set(1, 0.55, 1);
            this._papillaDummy.rotation.set(0, 0, 0);
            this._papillaDummy.updateMatrix();
            this.papillae.setMatrixAt(i, this._papillaDummy.matrix);
        }
        this.papillae.instanceMatrix.needsUpdate = true;

        if (this._currentBiome === 'boca') {
            for (let i = 0; i < this._tonguePapillaData.length; i++) {
                const d = this._tonguePapillaData[i];
                const z = playerZ + 6 + (((d.zOff - playerZ) % 180) + 180) % 180;
                this._papillaDummy.position.set(trackCenterX(z) + d.x,
                    trackElevationY(z) + floorHeightAt(d.x, z) + 0.04, z);
                this._papillaDummy.scale.set(d.s, d.s * 0.55, d.s);
                this._papillaDummy.rotation.set(0, 0, 0);
                this._papillaDummy.updateMatrix();
                this.tonguePapillae.setMatrixAt(i, this._papillaDummy.matrix);
            }
            this.tonguePapillae.instanceMatrix.needsUpdate = true;
        }
    }

    // ─── Partículas flutuando (bolhas/saliva) ───────────────────
    _buildParticles() {
        const N = 70;
        this._particleBase = new Float32Array(N * 3);
        const pos = new Float32Array(N * 3);
        for (let i = 0; i < N; i++) {
            this._particleBase[i * 3] = -4 + Math.random() * 8;
            this._particleBase[i * 3 + 1] = 0.3 + Math.random() * 4.2;
            this._particleBase[i * 3 + 2] = 8 + Math.random() * 182;
            pos.set(this._particleBase.subarray(i * 3, i * 3 + 3), i * 3);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        this._particleGeo = geo;
        this.particles = new THREE.Points(geo, new THREE.PointsMaterial({
            color: 0xFFD9C0, size: 0.12, transparent: true, opacity: 0.45,
            depthWrite: false, sizeAttenuation: true,
        }));
        this.scene.add(this.particles);
    }

    _updateParticles(playerZ) {
        const pos = this._particleGeo.attributes.position.array;
        for (let i = 0; i < pos.length / 3; i++) {
            const bx = this._particleBase[i * 3];
            const by = this._particleBase[i * 3 + 1];
            const bz = this._particleBase[i * 3 + 2];
            const wz = playerZ + 8 + (((bz - playerZ) % 182) + 182) % 182;
            pos[i * 3] = trackCenterX(wz) + bx + Math.sin(this._time * 0.6 + i) * 0.3;
            pos[i * 3 + 1] = trackElevationY(wz) + by + Math.sin(this._time * 0.9 + i * 1.7) * 0.25;
            pos[i * 3 + 2] = wz;
        }
        this._particleGeo.attributes.position.needsUpdate = true;
    }

    // ─── Decoração por bioma ────────────────────────────────────
    _decorMesh(geo, color, x, y, z, opts = {}) {
        const mat = createToonMaterial(color, opts);
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        if (opts.rotation) m.rotation.set(...opts.rotation);
        if (opts.scale) m.scale.set(...opts.scale);
        m.userData.span = DECOR_SPAN;
        m.userData.baseX = x;
        m.userData.baseY = y;
        return m;
    }

    _buildDecor() {
        this._decorGroups = {};
        this._bobbers = []; // { mesh, baseY, phase } — bolhas que flutuam

        // ── BOCA: molares de verdade + língua (o chão) ──
        // Dentes = molares com coroa e 4 cúspides, branco levemente
        // amarelado e brilhante (esmalte). Pendurados do teto (cúspides
        // para baixo) e em pé nas laterais (cúspides para cima).
        const boca = new THREE.Group();
        [[-2.4, 4.3, 30], [0, 4.4, 70], [2.4, 4.3, 110], [-1.2, 4.35, 150]].forEach(([x, y, z]) => {
            const molar = createMolarMesh({ roots: false });
            molar.position.set(x, y, z);
            molar.rotation.x = Math.PI; // teto: cúspides para baixo
            molar.userData.span = DECOR_SPAN;
            boca.add(molar);
        });
        [[-3.4, 0.7, 50], [3.4, 0.7, 130], [-3.4, 0.7, 170]].forEach(([x, y, z]) => {
            const molar = createMolarMesh();
            molar.position.set(x, y, z);
            molar.userData.span = DECOR_SPAN;
            boca.add(molar);
        });
        this._decorGroups.boca = boca;

        // ── ESÔFAGO: anéis já são as ondas musculares; aqui, muco ──
        const esofago = new THREE.Group();
        const blobGeo = new THREE.SphereGeometry(0.4, 10, 8);
        [[-4.2, 2.2, 25], [4.2, 3.0, 55], [-4.3, 3.4, 95], [4.2, 1.6, 125], [-4.2, 2.6, 165]].forEach(([x, y, z], i) => {
            esofago.add(this._decorMesh(blobGeo, i % 2 ? 0xFF8FA3 : 0xE85D75, x, y, z, { scale: [1, 1, 1.4] }));
        });
        this._decorGroups.esofago = esofago;

        // ── ESTÔMAGO: poças de ácido + bolhas ──
        const estomago = new THREE.Group();
        const poolGeo = new THREE.CylinderGeometry(1.1, 1.1, 0.06, 16);
        [[-3.4, 40], [3.4, 80], [-3.2, 120], [3.3, 160]].forEach(([x, z]) => {
            estomago.add(this._decorMesh(poolGeo, 0xC6E81F, x, 0.06, z));
        });
        const bubbleGeo = new THREE.SphereGeometry(0.22, 8, 8);
        for (let i = 0; i < 8; i++) {
            const b = this._decorMesh(bubbleGeo, 0xD8F53C, (i % 2 ? 2.8 : -2.8), 1.2 + (i % 3) * 0.8, 20 + i * 20);
            estomago.add(b);
            this._bobbers.push({ mesh: b, baseY: b.position.y, phase: i * 0.9 });
        }
        this._decorGroups.estomago = estomago;

        // ── INTESTINO DELGADO: vilosidades rosas nas paredes ──
        const delgado = new THREE.Group();
        const villusGeo = new THREE.ConeGeometry(0.28, 1.4, 6);
        this._villi = new THREE.InstancedMesh(villusGeo, createToonMaterial(0xFF7FA8), 48);
        this._villi.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this._villiData = [];
        for (let i = 0; i < 48; i++) {
            // Ângulo no círculo da parede, só acima do chão (sin > 0.1).
            const ang = 0.15 + Math.random() * (Math.PI - 0.3);
            this._villiData.push({
                ang, r: 4.35,
                zOff: 10 + (i / 48) * 180 + Math.random() * 6,
            });
        }
        this._villiDummy = new THREE.Object3D();
        this._villiDir = new THREE.Vector3();
        delgado.add(this._villi);
        this._decorGroups.intestino_delgado = delgado;

        // ── INTESTINO GROSSO: bolhas de gás verde-claras ──
        const grosso = new THREE.Group();
        const gasGeo = new THREE.SphereGeometry(0.55, 10, 8);
        for (let i = 0; i < 10; i++) {
            const g = this._decorMesh(
                gasGeo, 0xB8E986, (i % 2 ? 2.2 : -2.2) + (Math.random() - 0.5),
                1.2 + (i % 4) * 0.7, 15 + i * 18,
                { transparent: true, opacity: 0.7 },
            );
            grosso.add(g);
            this._bobbers.push({ mesh: g, baseY: g.position.y, phase: i * 1.3 });
        }
        this._decorGroups.intestino_grosso = grosso;

        // ── SAÍDA: disco de luz branca no fim do túnel ──
        const saida = new THREE.Group();
        this._exitDisc = new THREE.Mesh(
            new THREE.CircleGeometry(5.5, 24),
            new THREE.MeshBasicMaterial({ color: 0xFFFFFF, fog: false }),
        );
        this._exitDisc.position.set(0, 1, 170);
        saida.add(this._exitDisc);
        this._decorGroups.saida = saida;

        for (const g of Object.values(this._decorGroups)) {
            g.visible = false;
            this.scene.add(g);
        }
    }

    /** Recoloca os itens de decoração à frente do jogador ao trocar de fase. */
    _reseedDecor(playerZ) {
        for (const g of Object.values(this._decorGroups)) {
            for (const m of g.children) {
                if (m === this._villi) continue;
                if (m === this._exitDisc) continue;
                // Espalha os itens entre 10 e 190 m à frente.
                const span = m.userData.span || DECOR_SPAN;
                if (m.position.z < playerZ + 8) {
                    m.position.z = playerZ + 10 + (Math.abs(m.position.z * 7.3) % (span - 20));
                }
            }
        }
    }

    /** Recicla itens de decoração que ficaram para trás. */
    _wrapDecor(playerZ, biome = this._currentBiome) {
        const group = this._decorGroups[biome];
        if (!group) return;
        for (const m of group.children) {
            if (m === this._villi || m === this._exitDisc) continue;
            if (m.position.z < playerZ - 12) m.position.z += DECOR_SPAN;
            // Decoração acompanha o traçado (curva + morro).
            if (m.userData.baseX !== undefined) {
                m.position.x = m.userData.baseX + trackCenterX(m.position.z);
                m.position.y = m.userData.baseY + trackElevationY(m.position.z);
            }
        }
        // Vilosidades (instanciadas): recalcula matrizes com wrap.
        if (biome === 'intestino_delgado') this._updateVilli(playerZ);
        // Disco da Saída: sempre 170 m à frente.
        if (biome === 'saida' && this._exitDisc) {
            this._exitDisc.position.z = playerZ + 170;
            this._exitDisc.position.x = trackCenterX(playerZ + 170);
            this._exitDisc.position.y = 1 + trackElevationY(playerZ + 170);
        }
    }

    _updateVilli(playerZ) {
        for (let i = 0; i < this._villiData.length; i++) {
            const d = this._villiData[i];
            const z = playerZ + 10 + (((d.zOff - playerZ) % 180) + 180) % 180;
            const x = Math.cos(d.ang) * d.r;
            const y = Math.sin(d.ang) * d.r;
            this._villiDummy.position.set(trackCenterX(z) + x, trackElevationY(z) + y, z);
            // Aponta para o centro do túnel (para dentro).
            this._villiDir.set(-Math.cos(d.ang), -Math.sin(d.ang), 0).normalize();
            this._villiDummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this._villiDir);
            this._villiDummy.updateMatrix();
            this._villi.setMatrixAt(i, this._villiDummy.matrix);
        }
        this._villi.instanceMatrix.needsUpdate = true;
    }

    /** Ensure lighting uniforms are up to date. Call periodically or on changes. */
    syncMaterials() {
        this.setBiome(this._currentBiome || 'boca');
    }

    /**
     * Update chase camera to follow the player.
     * @param {THREE.Vector3} playerPos
     * @param {number} dt
     */
    updateCamera(playerPos, dt, speed = 8) {
        // Câmera estilo Subway Surfers: atrás e um pouco acima do
        // grão, posicionada sobre o traçado atrás dele e olhando com
        // lookahead para a curva/morro que vem — a pista à frente
        // fica visível para reagir. A faixa do jogador entra com peso
        // parcial (a câmera não gruda em cada troca de lane).
        const pz = playerPos.z;
        const laneOffset = playerPos.x - trackCenterX(pz);
        // Descida íngreme do Esôfago (2026-12-27): 0 no plano,
        // 1 no trecho sustentado de -0,44 m/m. A câmera sobe,
        // recua um pouco e olha ladeira abaixo — é a altura +
        // o olhar para baixo que fazem o chão à frente
        // despencar no quadro e a foto parada ler "tobogã
        // íngreme". FOV abre +7° p/ sensação de
        // velocidade sem mexer na velocidade real.
        const descent = esofagoDescentAmount(pz);
        const camZ = pz - 5.75 - descent * 0.90;
        // A câmera acompanha o centro com atraso (ponto 10 m atrás):
        // é o atraso que faz a curva "varrer" a tela em vez de a
        // pista parecer sempre reta em frente ao jogador.
        const centerHere = trackCenterX(pz);
        // Estômago: câmera mais alta para ler plataformas/ácido e
        // não ficar atrás da plataforma em primeiro plano. Na
        // transição o lift interpola (sem salto de câmera).
        const camLift = this._biomeCamLift(pz) + descent * 0.72;
        const desiredPos = new THREE.Vector3(
            centerHere - (centerHere - trackCenterX(pz - 8)) * 0.30
                + laneOffset * 0.35,
trackElevationY(pz) + 2.05 + camLift
                + (trackElevationY(pz - 6) - trackElevationY(pz)) * 0.3
                // Bob de passo preso à distância (não ao relógio):
                // sobe/desce com as passadas, reforçando que é o
                // jogador quem corre. Amplitude pequena, sem enjoar.
                + Math.sin(pz * (Math.PI * 2 / 2.3)) * 0.028
                    * Math.min(1, speed / 8),
            camZ,
        );
        this.camera.position.lerp(desiredPos, Math.min(dt * 6.5, 1));
        const lookZ = pz + 18;
        const lookAt = new THREE.Vector3(
            centerHere + (trackCenterX(lookZ) - centerHere) * 0.55
                + laneOffset * 0.30,
            // Elevação do lookahead amortecida: olhar o topo do morro
            // inteiro jogava o grão para fora do quadro na subida.
            // Na descida íngreme o olhar desce MAIS que a
            // inclinação média (0,45 → 0,82): câmera alta
            // olhando ladeira abaixo, o horizonte do chão cai
            // no quadro e o túnel à frente fica abaixo do grão.
            trackElevationY(pz)
                + (trackElevationY(lookZ) - trackElevationY(pz))
                    * (0.45 + descent * 0.37) + 1.0
                + this._biomeCamLift(pz) * 0.26,
            lookZ,
        );
        this.camera.lookAt(lookAt);

        // FOV da descida: abre suave ao entrar no íngreme e
        // fecha ao nivelar (nunca de repente, sem enjoar).
        const targetBoost = descent * 7;
        this._fovBoost += (targetBoost - this._fovBoost)
            * Math.min(dt * 2.2, 1);
        const fov = (this._baseFov ?? 60) + this._fovBoost;
        if (Math.abs(fov - this.camera.fov) > 0.01) {
            this.camera.fov = fov;
            this.camera.updateProjectionMatrix();
        }

        // Banking leve nas curvas, proporcional à curvatura e à
        // velocidade, suavizado para não enjoar.
        const targetBank = THREE.MathUtils.clamp(
            trackCurvature(pz + 6) * speed * 1.15, -0.085, 0.085);
        this._bank += (targetBank - this._bank) * Math.min(dt * 4, 1);
        this.camera.rotateZ(this._bank);

        // Luz quente acompanha o jogador (logo acima/atrás dele).
        this.playerLight.position.set(
            playerPos.x * 0.5, playerPos.y + 2.2, playerPos.z - 1.5,
        );
    }

    /** Atualiza o cenário de UM bioma (módulo próprio ou genérico). */
    _updateBiomeScenery(biome, playerZ, dt, speed) {
        if (biome === 'boca') {
            this.bocaModule.update(playerZ, dt, speed);
        } else if (biome === 'esofago') {
            this.esofagoModule.update(playerZ, dt, speed);
        } else if (biome === 'estomago') {
            this.estomagoModule.update(playerZ, dt, speed);
        } else if (biome === 'intestino_delgado') {
            this.delgadoModule.update(playerZ, dt, speed);
        } else {
            // Chão genérico deformado pelo traçado (curva + morro);
            // o tile de pixel rola com a distância para o padrão
            // ficar travado no mundo. Sinal negativo: com o plano
            // em playerZ+100 e uv.y invertido pela rotação, é ele
            // que trava o padrão; o positivo rolava a ~2×.
            this.track.position.z = playerZ + 100;
            this._deformTrack(playerZ);
            this.tongueGroove.position.z = playerZ + 100;
            this._floorTex.offset.y = (-(playerZ + 100) / FLOOR_TILE_WORLD) % 1;
            this._updateRings(playerZ);
            this._updatePapillae(playerZ);
        }
    }

    /** Advance tunnel/track/rings/decor to follow player. */
    updateTunnel(playerZ, dt = 0, speed = 8) {
        this._playerZ = playerZ;
        this._time += dt;

        this.tunnel.position.z = playerZ + 180;
        if (this.tunnel.visible) this._deformTunnel(playerZ);
        // O padrão do tile da parede fica travado no mundo: o offset
        // compensa o movimento do túnel (o sinal foi verificado na
        // captura — o padrão não desliza junto com o jogador).
        this._tunnelTex.offset.y = (this.tunnel.position.z
            / (this._currentBiome === 'boca' ? 400 / 36 : TUNNEL_TILE_WORLD)) % 1;

        if (this._transition) {
            // Travessia: os DOIS cenários vivem e avançam como
            // geometria do mundo, costurados na fronteira pelos
            // planos de clipping (ver prepareTransition). Fog,
            // fundo, luzes e lift de câmera interpolam pela
            // distância percorrida na janela da transição.
            const tr = this._transition;
            const t = this._transitionProgress(playerZ);
            this._applyAtmosphere(
                this._atmosphere(tr.from), this._atmosphere(tr.to), t);
            for (const biome of [tr.from, tr.to]) {
                this._updateBiomeScenery(biome, playerZ, dt, speed);
            }
            // Passagem orgânica: o esfíncter ABRE ao aproximar
            // (dobras afastam radialmente do centro, como músculo
            // relaxando) e desvanece logo ao cruzar — some ANTES
            // de encostar na câmera (que vem ~5,75 m atrás do
            // jogador), para os gomos não voltarem grandes nos
            // cantos inferiores competindo com a fase nova.
            // A moldura da mandíbula da Boca desvanece ao sair dela.
            const past = playerZ - tr.boundaryZ;
            // A costura acompanha a travessia DEPOIS que o jogador
            // cruza: ela recua rapidamente até atrás da câmera,
            // (começa 0,8 m antes e fecha 0,8 m depois, para o
            // primeiro plano já ser do destino ao cruzar),
            // levando junto o primeiro plano do bioma anterior
            // (língua rosa e dentes da Boca ocupavam a parte de
            // baixo da tela já com o HUD no Esôfago — auditoria
            // 2026-12-18). Antes da fronteira a costura fica na
            // fronteira e a língua segue normal; ao cruzar, o
            // chão sob/atrás da câmera já é tecido do destino,
            // como a passagem desvanecendo ao passar. Os dois
            // planos usam a mesma costura: sem sobreposição nem
            // buraco entre os cenários.
            if (tr.prevPlane && tr.nextPlane) {
                const sweepRaw = Math.min(1, Math.max(0, (past + 0.8) / 1.6));
                const sweep = sweepRaw * sweepRaw * (3 - 2 * sweepRaw);
                const seam = tr.boundaryZ - 7.5 * sweep;
                tr.prevPlane.constant = seam;
                tr.nextPlane.constant = -seam;
            }
            const openRaw = Math.min(1, Math.max(0, (past + 8) / 10));
            const open = openRaw * openRaw * (3 - 2 * openRaw);
            for (const rec of this._gateParts) {
                rec.mesh.position.set(
                    rec.base.x + rec.dir.x * open * rec.openDist,
                    rec.base.y + rec.dir.y * open * rec.openDist,
                    rec.base.z,
                );
            }
            const gateFade = past <= -0.5 ? 1
                : Math.max(0, 1 - (past + 0.5) / 3);
            for (const m of this._gateMats) {
                m.opacity = gateFade;
                m.depthWrite = gateFade >= 1;
            }
            this._gate.visible = gateFade > 0;
            if (tr.frameMats.length) {
                // Moldura da mandíbula (dentes dos cantos): abre e
                // some na aproximação da passagem, já invisível ao
                // cruzar — o fade antigo de 14 m deixava dentes de
                // Boca nos cantos da entrada do Esôfago.
                const frameFade = past <= -3.5 ? 1
                    : Math.max(0, 1 - (past + 3.5) / 4.1);
                for (const rec of tr.frameMats) {
                    rec.mat.opacity = rec.opacity * frameFade;
                }
            }
            this._updateParticles(playerZ);
            this._wrapDecor(playerZ, tr.from);
            this._wrapDecor(playerZ, tr.to);
            if (playerZ >= tr.endZ) this._finishTransition();
        } else {
            this._updateBiomeScenery(
                this._currentBiome, playerZ, dt, speed);
            this._updateParticles(playerZ);
            this._wrapDecor(playerZ);
        }

        // Bolhas flutuando (ácido e gás), sobre a elevação da pista.
        for (const b of this._bobbers) {
            if (!b.mesh.parent?.visible) continue;
            b.mesh.position.y = trackElevationY(b.mesh.position.z)
                + b.baseY + Math.sin(this._time * 1.5 + b.phase) * 0.25;
        }

        // Luz da Saída acompanha o jogador e o traçado.
        this.exitLight.position.set(
            trackCenterX(playerZ + 40), trackElevationY(playerZ + 40) + 3, playerZ + 40);
    }

    /**
     * Deforma o cilindro do túnel genérico pelo traçado: cada anel de
     * vértices recebe o centro/elevação da pista na sua distância.
     * Geometria reutilizada (~1k vértices), nenhum mesh novo.
     * Cilindro local: eixo Y vira Z do mundo após rotation.x = π/2
     * (worldZ = mesh.z + localY; worldY = -localZ).
     */
    _deformTunnel(playerZ) {
        const pos = this.tunnel.geometry.attributes.position;
        const arr = pos.array;
        const base = this._tunnelBase;
        const meshZ = this.tunnel.position.z;
        let lastY = null; let cx = 0; let ey = 0;
        for (let i = 0; i < pos.count; i++) {
            const by = base[i * 3 + 1];
            if (by !== lastY) {
                lastY = by;
                const wz = meshZ + by;
                cx = trackCenterX(wz);
                ey = trackElevationY(wz);
            }
            arr[i * 3] = base[i * 3] + cx;
            arr[i * 3 + 2] = base[i * 3 + 2] - ey;
        }
        pos.needsUpdate = true;
    }

    /**
     * Deforma o chão genérico pelo traçado. Plano local: rotation.x =
     * -π/2, então worldZ = mesh.z - localY e worldY = mesh.y + localZ.
     */
    _deformTrack(playerZ) {
        const pos = this.track.geometry.attributes.position;
        const arr = pos.array;
        const base = this._trackBase;
        const meshZ = this.track.position.z;
        let lastY = null; let cx = 0; let ey = 0;
        for (let i = 0; i < pos.count; i++) {
            const by = base[i * 3 + 1];
            if (by !== lastY) {
                lastY = by;
                const wz = meshZ - by;
                cx = trackCenterX(wz);
                ey = trackElevationY(wz);
            }
            arr[i * 3] = base[i * 3] + cx;
            arr[i * 3 + 2] = base[i * 3 + 2] + ey;
        }
        pos.needsUpdate = true;
    }

    // ─── Transição suave entre fases ───────────────────────────
    // Antes a troca era corte seco: cenário, fog, fundo e câmera
    // trocavam num frame, e cruzar pulando para o Estômago podia
    // cair direto no ácido (feedback do usuário). Agora:
    //  1. prepareTransition() é chamado ~2,4 s ANTES da fronteira:
    //     o próximo bioma nasce à frente, costurado ao atual por
    //     planos de clipping do mundo na fronteira (anterior atrás,
    //     próximo à frente) — o jogador VÊ o destino através da
    //     passagem orgânica e corre até ele, sem corte.
    //  2. setBiome() na fronteira só troca a lógica (mecânica do
    //     Estômago liga/desliga); o visual continua costurado.
    //  3. Fog/fundo/luzes/lift de câmera interpolam pela distância
    //     de 34 m antes até 20 m depois da fronteira.
    //  4. _finishTransition() desfaz clipping/passagem e desliga
    //     o bioma anterior. Geometria real do mundo o tempo todo:
    //     nada preso à câmera, sem shader de fluxo, sem caleidoscópio.
    static OWN_SCENE = new Set([
        'boca', 'esofago', 'estomago', 'intestino_delgado',
    ]);
    static TRANSITION_BEFORE = 34; // m de aproximação interpolando
    static TRANSITION_AFTER = 20;  // m depois da fronteira até fechar

    _isOwnScene(biome) { return SceneManager.OWN_SCENE.has(biome); }

    /** Atmosfera alvo de um bioma (fog/fundo/luzes/lift). */
    _atmosphere(biome) {
        const colors = BIOME_COLORS[biome] || BIOME_COLORS.boca;
        const cfg = GAME_CONFIG.biomes[biome] || {};
        const own = this._isOwnScene(biome);
        // Fundo = fog escurecido; biomas com cenário próprio têm
        // fundo quase preto e fog bem leve (fog forte lavava a
        // paleta pixel art num gradiente suave — direção de arte).
        const bg = new THREE.Color(colors.fog)
            .multiplyScalar(own ? 0.18 : 0.55);
        return {
            fog: new THREE.Color(colors.fog),
            bg,
            density: own ? 0.0055 : 0.01,
            hemi: new THREE.Color(colors.ambient),
            ambient: cfg.lightLevel ? cfg.lightLevel * 0.22 : 0.3,
            exit: biome === 'saida' ? 60 : 0,
            // Estômago: câmera alta p/ ver plataformas/ácido.
            // Delgado: câmera um pouco baixa p/ o jogador seguir
            // no quadro nas descidas/vales do perfil da fase.
            // Esôfago tobogã: leve lift p/ ler a descida sentado
            // e o vão sob a ponta (interpola na transição).
            camLift: biome === 'estomago' ? 0.95
                : biome === 'esofago' ? 0.18
                : (biome === 'intestino_delgado' ? -0.55 : 0),
        };
    }

    _applyAtmosphere(a, b, t) {
        this.scene.fog.color.copy(a.fog).lerp(b.fog, t);
        this.scene.background.copy(a.bg).lerp(b.bg, t);
        this.scene.fog.density = a.density + (b.density - a.density) * t;
        this.hemiLight.color.copy(a.hemi).lerp(b.hemi, t);
        this.ambientLight.intensity = a.ambient + (b.ambient - a.ambient) * t;
        this.dirLight.intensity = 1.2;
        this.exitLight.intensity = a.exit + (b.exit - a.exit) * t;
    }

    /** Progresso 0–1 da transição na distância playerZ. */
    _transitionProgress(playerZ) {
        const tr = this._transition;
        if (!tr) return 1;
        const start = tr.boundaryZ - SceneManager.TRANSITION_BEFORE;
        const span = SceneManager.TRANSITION_BEFORE
            + SceneManager.TRANSITION_AFTER;
        const raw = Math.min(1, Math.max(0, (playerZ - start) / span));
        return raw * raw * (3 - 2 * raw); // smoothstep
    }

    /** Lift de câmera do bioma, interpolado na transição. */
    _biomeCamLift(playerZ) {
        if (!this._transition) {
            return this._atmosphere(this._currentBiome).camLift;
        }
        const a = this._atmosphere(this._transition.from).camLift;
        const b = this._atmosphere(this._transition.to).camLift;
        return a + (b - a) * this._transitionProgress(playerZ);
    }

    /**
     * Textura pixel de TECIDO MUSCULAR da passagem, desenhada em
     * runtime como dados (canvas 32×32 ampliado, NearestFilter):
     * dobras onduladas, manchas em blocos, sombra roxa e brilho
     * úmido. A paleta é da família de tecido do bioma vizinho —
     * nunca o tile de parede genérico (o do Estômago é
     * laranja-marrom e fazia os gomos lerem como pedras/cocos).
     */
    _gateTissueTexture(palette, seed) {
        const S = 32;
        const canvas = document.createElement('canvas');
        canvas.width = S; canvas.height = S;
        const ctx = canvas.getContext('2d');
        for (let y = 0; y < S; y++) {
            for (let x = 0; x < S; x++) {
                // Dobras: bandas onduladas + ruído em blocos 3×3.
                const fold = Math.sin((x + Math.sin(y * 0.55 + seed) * 2.2)
                    * 1.15 + seed * 3.1);
                const block = decorHash(
                    Math.floor(x / 2) * 17.3 + Math.floor(y / 2) * 29.7
                    + seed * 101.3);
                const tone = fold * 0.5 + (block - 0.5) * 0.9;
                let color = palette[1];
                if (tone < -0.45) color = palette[0];
                else if (tone > 0.78) color = palette[3];
                else if (tone > 0.42) color = palette[2];
                // Brilho úmido esparso, em cluster curto.
                if (block > 0.96 && fold > 0.3) color = palette[4];
                ctx.fillStyle = color;
                ctx.fillRect(x, y, 1, 1);
            }
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
    }

    /** Paleta de tecido da passagem por bioma vizinho. */
    static GATE_TISSUE = {
        boca: ['#6E0A24', '#A81634', '#D12A4E', '#F0566E', '#FFB3C1'],
        esofago: ['#560A24', '#8A102C', '#B81E3E', '#D63A50', '#FF9A7A'],
        estomago: ['#5E0B1E', '#8E1428', '#B91C2E', '#D63A2F', '#FF9A5C'],
        intestino_delgado: ['#6E1A45', '#A82A63', '#D94F86', '#F080B0', '#FFC4D6'],
        intestino_grosso: ['#4A1F33', '#7E2F4A', '#A8485E', '#7FBF62', '#D8F5A0'],
        saida: ['#7A4250', '#B06A72', '#D9A0A0', '#F2D5C4', '#FFF3D6'],
    };

    /** Passagem orgânica (esfíncter de tecido) da fronteira. */
    _buildPassageGate() {
        this._gate = new THREE.Group();
        this._gate.visible = false;
        this._gateParts = [];
        // Três variantes de tecido: lado de origem, lado de
        // destino e lábio interno mais escuro. As texturas são
        // trocadas em _showPassageGate conforme os biomas.
        this._gateMats = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 1,
            depthWrite: true, side: THREE.DoubleSide,
        }));

        const CY = 2.7; // centro vertical da abertura
        const addPart = (mesh, dirX, dirY, openDist) => {
            const len = Math.hypot(dirX, dirY) || 1;
            this._gateParts.push({
                mesh,
                base: mesh.position.clone(),
                dir: { x: dirX / len, y: dirY / len },
                openDist,
            });
            this._gate.add(mesh);
        };

        // Fundo contínuo do esfíncter: anel elíptico irregular
        // atrás das dobras, para não haver vão entre gomos nem
        // silhueta de pedras separadas — é uma parede de tecido
        // com abertura, não um colar de esferas.
        {
            const SEG = 72;
            const positions = [];
            const uvs = [];
            const indices = [];
            for (let i = 0; i <= SEG; i++) {
                const ang = (i / SEG) * Math.PI * 2;
                const wob = 1 + (decorHash(i * 2.9) - 0.5) * 0.10
                    + Math.sin(ang * 3 + 1.3) * 0.035;
                const cos = Math.cos(ang); const sin = Math.sin(ang);
                // Borda interna (abertura) e externa (some na parede).
                positions.push(cos * 4.55 * wob, CY + sin * 2.95 * wob, -0.85);
                positions.push(cos * 7.6 * wob, CY + sin * 5.4 * wob, -1.35);
                uvs.push(i / SEG * 10, 0, i / SEG * 10, 1.6);
                if (i < SEG) {
                    const a = i * 2;
                    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
                }
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position',
                new THREE.Float32BufferAttribute(positions, 3));
            geo.setAttribute('uv',
                new THREE.Float32BufferAttribute(uvs, 2));
            geo.setIndex(indices);
            const backing = new THREE.Mesh(geo, this._gateMats[2]);
            addPart(backing, 0, 0, 0);
        }

        // Dobras musculares sobrepostas e alongadas no sentido
        // tangencial (como feixes do esfíncter), com tamanho,
        // profundidade e ângulo irregulares — sem ritmo de anel
        // de pedras. Duas fileiras: externa maior e interna menor
        // convergindo para a abertura.
        const foldGeo = new THREE.SphereGeometry(1, 12, 9);
        const rows = [
            { n: 30, rx: 5.75, ry: 3.75, len: 1.9, thick: 0.64, z: -0.25 },
            { n: 26, rx: 5.05, ry: 3.25, len: 1.55, thick: 0.52, z: 0.22 },
        ];
        rows.forEach((row, rowIdx) => {
            for (let i = 0; i < row.n; i++) {
                const ang = (i / row.n) * Math.PI * 2
                    + (decorHash(i * 3.1 + rowIdx * 40) - 0.5) * 0.14
                    + rowIdx * 0.13;
                const rx = row.rx + (decorHash(i * 5.7 + rowIdx) - 0.5) * 0.55;
                const ry = row.ry + (decorHash(i * 7.9 + rowIdx) - 0.5) * 0.42;
                const fold = new THREE.Mesh(
                    foldGeo, this._gateMats[(i + rowIdx) % 2]);
                fold.position.set(
                    Math.cos(ang) * rx,
                    CY + Math.sin(ang) * ry,
                    row.z + (decorHash(i * 9.3 + rowIdx) - 0.5) * 0.55,
                );
                const len = row.len * (0.82 + decorHash(i * 4.9) * 0.45);
                const thick = row.thick * (0.85 + decorHash(i * 6.7) * 0.4);
                fold.scale.set(len, thick, thick * 1.25);
                // Eixo longo tangencial à abertura, com torção leve.
                fold.rotation.set(
                    (decorHash(i * 6.3) - 0.5) * 0.5,
                    (decorHash(i * 8.1) - 0.5) * 0.5,
                    ang + Math.PI / 2 + (decorHash(i * 3.7) - 0.5) * 0.35,
                );
                addPart(fold, Math.cos(ang), Math.sin(ang),
                    rowIdx === 0 ? 1.15 : 1.55);
            }
        });

        // Lábio interno do esfíncter: toro achatado de tecido
        // escuro marcando a borda da abertura.
        const lip = new THREE.Mesh(
            new THREE.TorusGeometry(4.85, 0.34, 8, 36),
            this._gateMats[2],
        );
        lip.position.set(0, CY, 0.28);
        lip.scale.set(1.02, 0.66, 1);
        addPart(lip, 0, 0, 0);

        // Fios de muco pendurados no topo, fora do centro da
        // abertura (não viram pilar na vista do destino).
        const strandGeo = new THREE.ConeGeometry(0.11, 1.25, 6);
        for (const sx of [-3.3, -2.0, 2.0, 3.3]) {
            const strand = new THREE.Mesh(strandGeo, this._gateMats[1]);
            strand.position.set(
                sx + (decorHash(sx * 11.3) - 0.5) * 0.4,
                5.55 - Math.abs(sx) * 0.16,
                (decorHash(sx * 13.7) - 0.5) * 0.6,
            );
            strand.rotation.x = Math.PI;
            strand.scale.y = 0.75 + decorHash(sx * 15.1) * 0.6;
            addPart(strand, Math.sign(sx), 0.55, 1.3);
        }
        this.scene.add(this._gate);
    }

    _showPassageGate(from, to, boundaryZ) {
        // Tecido dos dois lados da fronteira, na família de cor
        // de cada bioma vizinho; lábio/fundo mais escuros.
        const palFrom = SceneManager.GATE_TISSUE[from]
            || SceneManager.GATE_TISSUE.boca;
        const palTo = SceneManager.GATE_TISSUE[to]
            || SceneManager.GATE_TISSUE.boca;
        const texFrom = this._gateTissueTexture(palFrom, 1);
        texFrom.repeat.set(3, 2);
        const texTo = this._gateTissueTexture(palTo, 2);
        texTo.repeat.set(3, 2);
        const texLip = this._gateTissueTexture(
            [palFrom[0], palFrom[1], palFrom[2], palTo[2], palTo[3]], 3);
        texLip.repeat.set(3, 1);
        this._gateMats[0].map = texFrom;
        this._gateMats[1].map = texTo;
        this._gateMats[2].map = texLip;
        for (const m of this._gateMats) {
            m.opacity = 1;
            m.depthWrite = true;
            m.needsUpdate = true;
        }
        // Dobras de volta à posição fechada (a abertura é
        // animada em updateTunnel conforme a aproximação).
        for (const rec of this._gateParts) {
            rec.mesh.position.copy(rec.base);
        }
        this._gate.position.set(
            trackCenterX(boundaryZ),
            trackElevationY(boundaryZ),
            boundaryZ,
        );
        this._gate.rotation.set(0, trackHeading(boundaryZ), 0);
        this._gate.visible = true;
    }

    /** Objetos de cenário de um bioma (para clipping/visibilidade). */
    _biomeSceneryObjects(biome) {
        if (biome === 'boca') return [this.bocaModule.group];
        if (biome === 'esofago') return [this.esofagoModule.group];
        if (biome === 'estomago') return [this.estomagoModule.group];
        if (biome === 'intestino_delgado') return [this.delgadoModule.group];
        return [
            this.tunnel, this.track, this.rings, this.papillae,
            this.particles, this._decorGroups[biome],
        ].filter(Boolean);
    }

    /** Aplica plano de clipping aos materiais dos objetos. */
    _clipObjects(objects, plane, clipped) {
        for (const obj of objects) {
            obj?.traverse?.(node => {
                const mats = Array.isArray(node.material)
                    ? node.material : (node.material ? [node.material] : []);
                for (const mat of mats) {
                    if (clipped.some(rec => rec.mat === mat)) continue;
                    clipped.push({ mat, planes: mat.clippingPlanes });
                    mat.clippingPlanes = [plane];
                    mat.needsUpdate = true;
                }
            });
        }
    }

    _restoreClipping(clipped) {
        for (const rec of clipped || []) {
            rec.mat.clippingPlanes = rec.planes;
            rec.mat.needsUpdate = true;
        }
    }

    /**
     * Pré-ativa o próximo bioma à frente da fronteira estimada.
     * Chamado pelo main ~2,4 s antes da troca de fase.
     */
    prepareTransition(toBiome, boundaryZ, playerZ) {
        const from = this._currentBiome;
        if (!toBiome || toBiome === from) return false;
        if (this._transition?.to === toBiome) return true;
        if (this._transition) this._finishTransition(true);

        const seamZ = boundaryZ;
        const clipped = [];
        const prevPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), seamZ);
        const nextPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -seamZ);
        const fromOwn = this._isOwnScene(from);
        const toOwn = this._isOwnScene(toBiome);

        // Costura: anterior só atrás da fronteira, próximo só à
        // frente. Genérico→genérico compartilha túnel/chão (um
        // mesh só): costura só a decoração e troca o tile na
        // fronteira, com a passagem cobrindo a troca.
        if (fromOwn || toOwn) {
            this._clipObjects(this._biomeSceneryObjects(from), prevPlane, clipped);
            this._clipObjects(this._biomeSceneryObjects(toBiome), nextPlane, clipped);
        } else {
            this._clipObjects([this._decorGroups[from]], prevPlane, clipped);
            this._clipObjects([this._decorGroups[toBiome]], nextPlane, clipped);
        }

        // Ativa os dois lados. Estômago entra só no visual
        // (mecânica liga na fronteira); saindo do Estômago a
        // mecânica continua até a fronteira.
        if (from === 'boca') this.bocaModule.setActive(true, playerZ);
        if (from === 'esofago') this.esofagoModule.setActive(true, playerZ);
        if (from === 'estomago') {
            this.estomagoModule.setActive(true, playerZ);
        }
        if (from === 'intestino_delgado') {
            this.delgadoModule.setActive(true, playerZ);
            // Perfil de chão volta a 0 antes da saída.
            this.delgadoModule.setExit(boundaryZ);
        }
        if (toBiome === 'boca') this.bocaModule.setActive(true, playerZ);
        if (toBiome === 'esofago') this.esofagoModule.setActive(true, playerZ);
        if (toBiome === 'estomago') {
            this.estomagoModule.setActive(true, boundaryZ, { mechanics: false });
        }
        if (toBiome === 'intestino_delgado') {
            // Só visual antes da fronteira; mecânica (perfil de
            // chão/colisão) liga ao cruzar, como no Estômago.
            this.delgadoModule.setActive(
                true, boundaryZ, { mechanics: false });
        }
        // Cenário genérico visível se algum lado é genérico; tile
        // do destino já aplicado quando ele é o lado genérico
        // (o lado anterior próprio está costurado atrás).
        const genericVisible = !fromOwn || !toOwn;
        for (const obj of [this.tunnel, this.track, this.rings,
            this.papillae, this.particles]) {
            if (obj) obj.visible = genericVisible;
        }
        this.tongueGroove.visible = false;
        this.tonguePapillae.visible = false;
        if (!toOwn && fromOwn) this._applyBiomeTextures(toBiome);
        for (const [id, g] of Object.entries(this._decorGroups)) {
            g.visible = (id === from || id === toBiome)
                && !this._isOwnScene(id);
        }
        this._reseedDecor(playerZ);

        // Moldura da mandíbula da Boca: desvanece depois da
        // fronteira em vez de sumir num frame.
        const frameMats = [];
        if (from === 'boca') {
            this.bocaModule._frame.visible = true;
            this.bocaModule._frame.traverse(node => {
                const mats = Array.isArray(node.material)
                    ? node.material : (node.material ? [node.material] : []);
                for (const mat of mats) {
                    if (frameMats.some(rec => rec.mat === mat)) continue;
                    frameMats.push({
                        mat, opacity: mat.opacity,
                        transparent: mat.transparent,
                    });
                    mat.transparent = true;
                }
            });
        }

        this._transition = {
            from, to: toBiome, boundaryZ, seamZ,
            endZ: boundaryZ + SceneManager.TRANSITION_AFTER,
            finalized: false, clipped, frameMats, prevPlane, nextPlane,
        };
        this._showPassageGate(from, toBiome, boundaryZ);
        return true;
    }

    /** Fecha a transição: desfaz costura/passagem, desliga o anterior. */
    _finishTransition(immediate = false) {
        const tr = this._transition;
        if (!tr) return;
        this._restoreClipping(tr.clipped);
        for (const rec of tr.frameMats) {
            rec.mat.opacity = rec.opacity;
            rec.mat.transparent = rec.transparent;
        }
        this._gate.visible = false;
        this._transition = null;
        // Estado final = bioma destino, exatamente como setBiome.
        this._currentBiome = tr.to;
        this._applyAtmosphere(
            this._atmosphere(tr.to), this._atmosphere(tr.to), 0);
        this._applyBiomeTextures(tr.to);
        this._applyBiomeVisibility(tr.to);
        this._reseedDecor(this._playerZ);
    }

    /** Tiles/cores do cenário genérico para um bioma. */
    _applyBiomeTextures(biome) {
        const colors = BIOME_COLORS[biome];
        if (!colors) return;
        const cfg = GAME_CONFIG.biomes[biome] || {};
        if (this.tunnelMat) {
            this._tunnelTex = getTileTexture(biome, 'wall');
            if (biome === 'boca') this._tunnelTex.repeat.set(4, 36);
            else this._tunnelTex.repeat.set(10, 100);
            this.tunnelMat.map = this._tunnelTex;
        }
        if (this.trackMat) {
            this._floorTex = getTileTexture(biome, 'floor');
            this._floorTex.repeat.set(3, 96);
            this.trackMat.map = this._floorTex;
        }
        if (this.ringMat) this.ringMat.color.setHex(cfg.ringColor ?? colors.ambient);
        if (this.papillaMat) {
            this.papillaMat.color.setHex(cfg.floorColor ?? colors.fog);
            this.papillaMat.color.multiplyScalar(0.65);
        }
    }

    /** Visibilidade/módulos de um único bioma (estado estável). */
    _applyBiomeVisibility(biome) {
        const isBoca = biome === 'boca';
        const isEsofago = biome === 'esofago';
        const isEstomago = biome === 'estomago';
        const isDelgado = biome === 'intestino_delgado';
        const generic = !isBoca && !isEsofago && !isEstomago && !isDelgado;
        if (this.tunnel) this.tunnel.visible = generic;
        if (this.track) this.track.visible = generic;
        if (this.rings) this.rings.visible = generic;
        if (this.papillae) this.papillae.visible = generic;
        this.tongueGroove.visible = false;
        this.tonguePapillae.visible = false;
        if (this.particles) this.particles.visible = generic;
        this.bocaModule?.setActive(isBoca, this._playerZ);
        this.esofagoModule?.setActive(isEsofago, this._playerZ);
        this.estomagoModule?.setActive(isEstomago, this._playerZ);
        this.delgadoModule?.setActive(isDelgado, this._playerZ);
        for (const [id, g] of Object.entries(this._decorGroups)) {
            g.visible = id === biome && !this._isOwnScene(id);
        }
    }

    /**
     * Troca de bioma. Se a transição foi preparada, isto só troca
     * a LÓGICA na fronteira (mecânica do Estômago liga/desliga) e
     * o visual costurado continua até fechar atrás do jogador.
     * Sem preparo (início de corrida, menu), troca imediata como
     * antes — e desfaz qualquer transição pendente.
     */
    setBiome(biome, playerZ = this._playerZ) {
        if (!BIOME_COLORS[biome]) return;
        this._playerZ = playerZ;
        const tr = this._transition;
        if (tr && tr.to === biome && !tr.finalized) {
            tr.finalized = true;
            this._currentBiome = biome;
            if (biome === 'estomago') {
                this.estomagoModule.setMechanicsActive(true);
            }
            if (tr.from === 'estomago') {
                this.estomagoModule.setMechanicsActive(false);
            }
            if (biome === 'intestino_delgado') {
                this.delgadoModule.setMechanicsActive(true);
            }
            if (tr.from === 'intestino_delgado') {
                this.delgadoModule.setMechanicsActive(false);
            }
            // Genérico→genérico: tile troca na fronteira, sob a
            // passagem orgânica.
            if (!this._isOwnScene(tr.from) && !this._isOwnScene(biome)) {
                this._applyBiomeTextures(biome);
            }
            return;
        }
        if (tr) {
            // Troca não preparada no meio de uma transição (ex.:
            // morte e reinício): desfaz tudo e aplica o destino.
            this._restoreClipping(tr.clipped);
            for (const rec of tr.frameMats) {
                rec.mat.opacity = rec.opacity;
                rec.mat.transparent = rec.transparent;
            }
            this._gate.visible = false;
            this._transition = null;
        }
        this._currentBiome = biome;
        this._applyAtmosphere(
            this._atmosphere(biome), this._atmosphere(biome), 0);
        this._applyBiomeTextures(biome);
        this._applyBiomeVisibility(biome);
        this._reseedDecor(playerZ);
    }

    /** Estado da transição (sonda de verificação). */
    get transitionState() {
        const tr = this._transition;
        if (!tr) return null;
        return {
            from: tr.from, to: tr.to, boundaryZ: tr.boundaryZ,
            endZ: tr.endZ, finalized: tr.finalized,
            progress: +this._transitionProgress(this._playerZ).toFixed(3),
        };
    }

    _applyCameraAspect(aspect) {
        // Mantém aproximadamente o mesmo campo horizontal em retrato
        // estreito e em telas mais largas. É só enquadramento visual:
        // lanes, AABBs e simulação não dependem da câmera.
        this.camera.aspect = aspect;
        const halfHorizontalTan = 0.34;
        const fov = THREE.MathUtils.radToDeg(
            2 * Math.atan(halfHorizontalTan / Math.max(0.3, aspect)),
        );
        this._baseFov = THREE.MathUtils.clamp(fov, 46, 72);
        this.camera.fov = this._baseFov + (this._fovBoost || 0);
        this.camera.updateProjectionMatrix();
        this.bocaModule?.handleResize?.(aspect, this.camera.fov);
    }

    handleResize(width, height) {
        if (!width || !height) return;
        this._applyCameraAspect(Math.max(0.35, Math.min(2.2, width / height)));
    }

    _onResize() {
        this.handleResize(window.innerWidth, window.innerHeight);
    }
}
