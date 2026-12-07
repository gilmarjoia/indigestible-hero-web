/**
 * SceneManager.js — Three.js scene, lights, camera, tunnel, floor and biome decor
 *
 * REFORMULAÇÃO VISUAL 2 — REALISMO ORGÂNICO (2026-12-05). O usuário
 * testou a versão anterior e disse: as pistas parecem RUAS (e não uma
 * boca com língua e dentes) e o personagem olha para a câmera, não
 * para frente. O que estava errado:
 *  • A pista tinha linhas brancas contínuas + tracejadas e uma seta
 *    branca — literalmente marcação de asfalto — sobre um chão plano.
 *  • O túnel era um cilindro toon de cor única; o "chão" era um plano
 *    liso; nada parecia tecido vivo.
 *  • O rosto do milho ficava em -Z (para a câmera), como um mascote
 *    posando — num endless runner o personagem corre de costas.
 *
 * Agora:
 *  • ZERO pintura de rua: nenhuma linha branca, nenhuma seta. As 3
 *    faixas são sugeridas por 2 fileiras de papilas (relevos do
 *    tecido) nas divisórias x=±1 e por vincos suaves no chão.
 *  • Chão de tecido vivo: plano deslocado (dobras orgânicas, período
 *    de 20 m, travado no mundo) com MeshPhysicalMaterial molhado
 *    (clearcoat 1.0, roughness ~0.3) + textura de canvas manchada
 *    (2-3 tons) que rola com o jogador. Na Boca o chão É a língua:
 *    rosa brilhante, papilas espalhadas e sulco central.
 *  • Paredes do túnel também molhadas (MeshPhysicalMaterial com
 *    clearcoat) + anéis musculares + decoração por bioma. Na Boca,
 *    dentes de verdade: molares com coroa e 4 cúspides (branco
 *    amarelado, brilhante), pendurados do teto e nas laterais.
 *  • Luz quente que acompanha o jogador (PointLight) + névoa que
 *    escurece o fundo para um vermelho profundo + partículas sutis
 *    flutuando (bolhas/saliva).
 *  • O milho corre de costas (rosto para +Z, ver PlayerController):
 *    fora da corrida ele vira para a câmera e o rosto aparece.
 */
import * as THREE from 'three';
import { BIOME_COLORS } from '../core/GameManager.js';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { createToonMaterial, createWetMaterial } from './ToonMaterial.js';
import { createMolarMesh } from '../entities/Biomes.js';

const RING_COUNT = 12;
const RING_SPACING = 16;
const DECOR_SPAN = RING_COUNT * RING_SPACING; // 192 — janela de reciclagem
const FLOOR_TILE = 20; // período das dobras do chão (m) — o plano é travado no mundo em múltiplos de 20 m
const FLOOR_LENGTH = 240;

// Altura do chão (tecido) num ponto (x, z) do mundo. Mesma fórmula
// do deslocamento da geometria do plano: as frequências em z são
// múltiplas de 2π/20, então o padrão é travado no mundo quando o
// plano fica em múltiplos de 20 m (ver _buildTrack).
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
        // da corrida; o milho corre de costas para a câmera).
        this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 300);
        this.camera.position.set(0, 3, -6);
        this.camera.lookAt(0, 1, 10);
        this._targetCamPos = new THREE.Vector3(0, 3, -6);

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

        this.setBiome('boca');

        window.addEventListener('resize', () => this._onResize());
    }

    // ─── Túnel (tecido úmido) ───────────────────────────────────
    _buildTunnel() {
        // Cilindro orgânico com ruído, agora com material molhado:
        // clearcoat alto + roughness baixo = brilho de muco nas paredes.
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

        this.tunnelMat = createWetMaterial(0xC95048, { roughness: 0.35, clearcoat: 0.9, clearcoatRoughness: 0.3 });
        this.tunnelMat.side = THREE.BackSide;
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

        // Textura manchada (tons neutros — a cor do bioma vem do
        // material): base + manchas claras/escuras suaves + estrias
        // longitudinais, para o tecido ter variação de tom, não cor chapada.
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#c8c8c8';
        ctx.fillRect(0, 0, 256, 512);
        const blob = (x, y, r, shade) => {
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, shade);
            g.addColorStop(1, 'rgba(200,200,200,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        };
        for (let i = 0; i < 70; i++) {
            blob(Math.random() * 256, Math.random() * 512, 12 + Math.random() * 42,
                Math.random() < 0.5 ? 'rgba(150,150,150,0.35)' : 'rgba(235,235,235,0.35)');
        }
        // Estrias longitudinais suaves (dobras do tecido).
        ctx.strokeStyle = 'rgba(160,160,160,0.25)';
        ctx.lineWidth = 5;
        for (const x of [40, 95, 150, 210]) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.bezierCurveTo(x + 14, 170, x - 14, 340, x + 6, 512);
            ctx.stroke();
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 12); // cada tile = 20 m de chão
        tex.anisotropy = 4;
        // RETRÔ: filtro Nearest — as manchas do tecido ficam em
        // blocos grandes de pixel, como textura de SNES, em vez de
        // borrar com interpolação.
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        this._floorTex = tex;

        // Material molhado: clearcoat 1.0 + roughness 0.3 = brilho de
        // saliva/muco. A cor (floorColor) muda por bioma em setBiome.
        this.trackMat = createWetMaterial(0xD65A78, { roughness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.25 });
        this.trackMat.map = tex;
        this.track = new THREE.Mesh(geo, this.trackMat);
        this.track.rotation.x = -Math.PI / 2;
        this.track.position.set(0, 0, 100);
        this.scene.add(this.track);

        // Sulco central da língua (só visível na Boca): vinco escuro e
        // discreto no meio do chão, como a linha do meio da língua —
        // rente ao chão (não é uma faixa pintada: é um sulco do tecido).
        this.tongueGroove = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.02, FLOOR_LENGTH),
            createWetMaterial(0xA83A58, { roughness: 0.25, clearcoat: 1.0 }),
        );
        this.tongueGroove.position.set(0, 0.02, 100);
        this.scene.add(this.tongueGroove);
    }

    // ─── Anéis / costelas do túnel ──────────────────────────────
    _buildRings() {
        const geo = new THREE.TorusGeometry(4.7, 0.32, 10, 28);
        this.ringMat = createWetMaterial(0xE88AA0, { roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.35 });
        this.rings = new THREE.InstancedMesh(geo, this.ringMat, RING_COUNT);
        this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.rings);
        this._ringDummy = new THREE.Object3D();
    }

    _updateRings(playerZ) {
        // Anéis distribuídos 8..200 m à frente, reciclados por wrap.
        for (let i = 0; i < RING_COUNT; i++) {
            const z = playerZ + 8 + (((i * RING_SPACING - playerZ) % DECOR_SPAN) + DECOR_SPAN) % DECOR_SPAN;
            this._ringDummy.position.set(0, 0, z);
            this._ringDummy.rotation.set(0, 0, 0);
            this._ringDummy.updateMatrix();
            this.rings.setMatrixAt(i, this._ringDummy.matrix);
        }
        this.rings.instanceMatrix.needsUpdate = true;
    }

    // ─── Papilas (relevos do tecido; marcam as faixas) ─────────
    _buildPapillae() {
        // Fileiras nas divisórias das faixas (x=±1): o jogador sabe em
        // qual faixa está pelo relevo, não por pintura. Cor = chão
        // escurecido (setBiome), material molhado.
        const geo = new THREE.SphereGeometry(0.085, 8, 6);
        this.papillaMat = createWetMaterial(0x8A3550, { roughness: 0.3, clearcoat: 0.9 });
        this.papillae = new THREE.InstancedMesh(geo, this.papillaMat, 64);
        this.papillae.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.papillae);
        this._papillaDummy = new THREE.Object3D();

        // Papilas espalhadas da língua (só na Boca): o chão inteiro é
        // língua, com relevos por toda parte.
        this.tonguePapillaMat = createWetMaterial(0xE85A7A, { roughness: 0.28, clearcoat: 1.0 });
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
            this._papillaDummy.position.set(x, floorHeightAt(x, z) + 0.05, z);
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
                this._papillaDummy.position.set(d.x, floorHeightAt(d.x, z) + 0.04, z);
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
            pos[i * 3] = bx + Math.sin(this._time * 0.6 + i) * 0.3;
            pos[i * 3 + 1] = by + Math.sin(this._time * 0.9 + i * 1.7) * 0.25;
            pos[i * 3 + 2] = playerZ + 8 + (((bz - playerZ) % 182) + 182) % 182;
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
    _wrapDecor(playerZ) {
        const group = this._decorGroups[this._currentBiome];
        if (!group) return;
        for (const m of group.children) {
            if (m === this._villi || m === this._exitDisc) continue;
            if (m.position.z < playerZ - 12) m.position.z += DECOR_SPAN;
        }
        // Vilosidades (instanciadas): recalcula matrizes com wrap.
        if (this._currentBiome === 'intestino_delgado') this._updateVilli(playerZ);
        // Disco da Saída: sempre 170 m à frente.
        if (this._currentBiome === 'saida' && this._exitDisc) {
            this._exitDisc.position.z = playerZ + 170;
        }
    }

    _updateVilli(playerZ) {
        for (let i = 0; i < this._villiData.length; i++) {
            const d = this._villiData[i];
            const z = playerZ + 10 + (((d.zOff - playerZ) % 180) + 180) % 180;
            const x = Math.cos(d.ang) * d.r;
            const y = Math.sin(d.ang) * d.r;
            this._villiDummy.position.set(x, y, z);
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
    updateCamera(playerPos, dt) {
        const desiredPos = new THREE.Vector3(
            playerPos.x * 0.3,
            playerPos.y + 3,
            playerPos.z - 6,
        );
        this.camera.position.lerp(desiredPos, Math.min(dt * 8, 1));
        const lookAt = new THREE.Vector3(playerPos.x * 0.3, playerPos.y + 1, playerPos.z + 10);
        this.camera.lookAt(lookAt);

        // Luz quente acompanha o jogador (logo acima/atrás dele).
        this.playerLight.position.set(
            playerPos.x * 0.5, playerPos.y + 2.2, playerPos.z - 1.5,
        );
    }

    /** Advance tunnel/track/rings/decor to follow player. */
    updateTunnel(playerZ, dt = 0) {
        this._playerZ = playerZ;
        this._time += dt;

        if (playerZ > this.tunnel.position.z - 150) {
            this.tunnel.position.z = playerZ + 180;
        }

        // Chão travado no mundo em múltiplos de 20 m: as dobras não
        // deslizam junto com o jogador; a textura manchada rola.
        const floorZ = Math.round((playerZ + 100) / FLOOR_TILE) * FLOOR_TILE;
        this.track.position.z = floorZ;
        this.tongueGroove.position.z = floorZ;
        this._floorTex.offset.y = (floorZ / FLOOR_TILE) % 1;

        this._updateRings(playerZ);
        this._updatePapillae(playerZ);
        this._updateParticles(playerZ);
        this._wrapDecor(playerZ);

        // Bolhas flutuando (ácido e gás).
        for (const b of this._bobbers) {
            if (!b.mesh.parent?.visible) continue;
            b.mesh.position.y = b.baseY + Math.sin(this._time * 1.5 + b.phase) * 0.25;
        }

        // Luz da Saída acompanha o jogador.
        this.exitLight.position.z = playerZ + 40;
    }

    /** Switch biome atmosphere (fog + lights + tunnel/track/ring colors + decor). */
    setBiome(biome) {
        this._currentBiome = biome;
        const colors = BIOME_COLORS[biome];
        if (!colors) return;
        const cfg = GAME_CONFIG.biomes[biome] || {};

        this.scene.fog.color.setHex(colors.fog);
        // Fundo = fog escurecido: o túnel some num vermelho profundo.
        this.scene.background.setHex(colors.fog);
        this.scene.background.multiplyScalar(0.55);
        this.hemiLight.color.setHex(colors.ambient);
        this.ambientLight.intensity = cfg.lightLevel ? cfg.lightLevel * 0.22 : 0.3;
        this.dirLight.intensity = 1.2;

        // Cores do cenário da fase.
        if (this.tunnelMat) this.tunnelMat.color.setHex(cfg.tunnelColor ?? colors.fog);
        if (this.trackMat) this.trackMat.color.setHex(cfg.floorColor ?? colors.fog);
        if (this.ringMat) this.ringMat.color.setHex(cfg.ringColor ?? colors.ambient);
        if (this.papillaMat) {
            this.papillaMat.color.setHex(cfg.floorColor ?? colors.fog);
            this.papillaMat.color.multiplyScalar(0.65); // papilas mais escuras que o chão
        }

        // Língua (Boca): sulco central + papilas espalhadas só aqui.
        const isBoca = biome === 'boca';
        if (this.tongueGroove) this.tongueGroove.visible = isBoca;
        if (this.tonguePapillae) this.tonguePapillae.visible = isBoca;

        // Decoração: só o grupo do bioma atual fica visível.
        for (const [id, g] of Object.entries(this._decorGroups)) {
            g.visible = id === biome;
        }
        this._reseedDecor(this._playerZ);

        // Saída: luz branca forte no fim do túnel.
        this.exitLight.intensity = biome === 'saida' ? 60 : 0;
    }

    _onResize() {
        const w = window.innerWidth, h = window.innerHeight;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
    }
}
