/**
 * SceneManager.js — Three.js scene, lights, camera, tunnel, track and biome decor
 *
 * REESCRITO 2026-12-05 (reformulação visual). O que estava errado na
 * captura do usuário (fundo rosa chapado, sem chão, milho preto):
 *  • O túnel era um cilindro de cor única com ShaderMaterial sem fog —
 *    cor chapada, sem profundidade, sem pista: o jogador flutuava num
 *    vazio rosa e o túnel tinha o raio de 5 m com o "chão" em y=-5,
 *    muito abaixo do milho (y=0.6).
 *  • Não havia luz hemisférica nem preenchimento: com o ToonMaterial
 *    customizado, superfícies viradas para longe da luz ficavam pretas.
 *  • Não existia pista, anéis ou detalhes — nada para o olho se apoiar.
 *
 * Agora:
 *  • MeshToonMaterial em tudo (respeita luzes e fog) + HemisphereLight
 *    + AmbientLight de preenchimento + DirectionalLight: nada fica preto.
 *  • Pista de verdade em y=0 com 3 faixas marcadas (textura de canvas
 *    com linhas brancas, rolando com o jogador).
 *  • Anéis/costelas do túnel (InstancedMesh, 12) com cor por bioma.
 *  • Decoração por bioma (dentes e língua na Boca, bolhas de ácido no
 *    Estômago, vilosidades no Delgado, gases no Grosso, luz branca na
 *    Saída) — tudo com reciclagem por wrap na frente do jogador.
 *  • FogExp2 com densidade 0.008: dá profundidade sem lavar a cena.
 */
import * as THREE from 'three';
import { BIOME_COLORS } from '../core/GameManager.js';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { createToonMaterial } from './ToonMaterial.js';

const RING_COUNT = 12;
const RING_SPACING = 16;
const DECOR_SPAN = RING_COUNT * RING_SPACING; // 192 — janela de reciclagem

export class SceneManager {
    constructor(renderer) {
        this.renderer = renderer;
        this.scene = new THREE.Scene();
        this._currentBiome = 'boca';
        this._playerZ = 0;
        this._time = 0;

        // Chase camera
        this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 300);
        this.camera.position.set(0, 3, -6);
        this.camera.lookAt(0, 1, 10);
        this._targetCamPos = new THREE.Vector3(0, 3, -6);

        // ─── Luzes: preenchimento forte para nada ficar preto ───
        // Hemisférica (céu = cor do bioma, chão = escuro quente) +
        // ambiente baixa + direcional vindo de trás/cima da câmera, que
        // ilumina o lado do milho que a câmera vê (-Z).
        this.hemiLight = new THREE.HemisphereLight(0xff9e9e, 0x553333, 0.5);
        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
        this.dirLight = new THREE.DirectionalLight(0xffffff, 1.1);
        this.dirLight.position.set(2, 6, -4);
        this.scene.add(this.hemiLight, this.ambientLight, this.dirLight);
        // Luz da Saída (só visível nesse bioma).
        this.exitLight = new THREE.PointLight(0xffffff, 0, 70, 1.2);
        this.exitLight.position.set(0, 3, 40);
        this.scene.add(this.exitLight);

        // Fog com profundidade de verdade: o túnel próximo fica nítido
        // e o fundo some numa cor viva do bioma (densidade antiga 0.015
        // lavava tudo para uma cor só).
        this.scene.fog = new THREE.FogExp2(0xD45A70, 0.008);
        this.scene.background = new THREE.Color(0xD45A70);

        // Túnel, pista, anéis e decoração
        this._buildTunnel();
        this._buildTrack();
        this._buildRings();
        this._buildDecor();

        this.setBiome('boca');

        window.addEventListener('resize', () => this._onResize());
    }

    // ─── Túnel ──────────────────────────────────────────────────
    _buildTunnel() {
        // Cilindro orgânico com ruído (como antes), mas agora com
        // MeshToonMaterial: respeita luz e fog, sem cor chapada.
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

        const mat = createToonMaterial(0xC95048);
        mat.side = THREE.BackSide;
        this.tunnel = new THREE.Mesh(geo, mat);
        this.tunnel.rotation.x = Math.PI / 2;
        this.tunnel.position.z = 180;
        this.scene.add(this.tunnel);
    }

    // ─── Pista (3 faixas) ───────────────────────────────────────
    _buildTrack() {
        // Chão: plano sólido com a cor do piso do bioma.
        this.trackMat = createToonMaterial(0xB04A5E);
        this.track = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 240), this.trackMat);
        this.track.rotation.x = -Math.PI / 2;
        this.track.position.set(0, 0.02, 100);
        this.scene.add(this.track);

        // Marcações das faixas: textura de canvas (linhas brancas sobre
        // fundo transparente), num plano levemente acima do chão, com
        // MeshBasicMaterial — sempre branca e legível, sem depender da luz.
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, 256, 512);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        // Linhas das bordas (contínuas)
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(14, 512); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(242, 0); ctx.lineTo(242, 512); ctx.stroke();
        // Divisórias das 3 faixas (tracejadas) — faixas em x ≈ 85 e 171
        ctx.setLineDash([42, 30]);
        ctx.beginPath(); ctx.moveTo(85, 0); ctx.lineTo(85, 512); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(171, 0); ctx.lineTo(171, 512); ctx.stroke();
        ctx.setLineDash([]);
        // Seta no centro da faixa do meio (aponta o sentido da corrida)
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.moveTo(128, 300); ctx.lineTo(108, 340); ctx.lineTo(122, 340);
        ctx.lineTo(122, 380); ctx.lineTo(134, 380); ctx.lineTo(134, 340);
        ctx.lineTo(148, 340); ctx.closePath(); ctx.fill();

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 12); // cada tile = 20 m de pista
        tex.anisotropy = 4;
        this._trackTex = tex;

        this.trackMarks = new THREE.Mesh(
            new THREE.PlaneGeometry(7.5, 240),
            new THREE.MeshBasicMaterial({
                map: tex, transparent: true, opacity: 0.85, depthWrite: false,
            }),
        );
        this.trackMarks.rotation.x = -Math.PI / 2;
        this.trackMarks.position.set(0, 0.05, 100);
        this.scene.add(this.trackMarks);
    }

    // ─── Anéis / costelas do túnel ──────────────────────────────
    _buildRings() {
        const geo = new THREE.TorusGeometry(4.7, 0.32, 10, 28);
        this.ringMat = createToonMaterial(0xE88AA0);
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

        // ── BOCA: dentes brancos no teto/chão + língua rosa ──
        const boca = new THREE.Group();
        const toothGeo = new THREE.ConeGeometry(0.5, 1.3, 8);
        [[-2.4, 4.3, 30, 0], [0, 4.4, 70, 0], [2.4, 4.3, 110, 0], [-1.2, 4.35, 150, 0]].forEach(([x, y, z]) => {
            // Dente do teto: ponta para baixo.
            boca.add(this._decorMesh(toothGeo, 0xFFFFFF, x, y, z, { rotation: [Math.PI, 0, 0] }));
        });
        [[-3.2, 0.7, 50], [3.2, 0.7, 130]].forEach(([x, y, z]) => {
            // Dente do chão (lateral): ponta para cima.
            boca.add(this._decorMesh(toothGeo, 0xFFF6E8, x, y, z));
        });
        // Língua rosa no chão, à esquerda da pista.
        const tongue = this._decorMesh(
            new THREE.SphereGeometry(1, 12, 10), 0xFF6B9D, -3.1, 0.15, 90,
            { scale: [1.1, 0.35, 1.8] },
        );
        boca.add(tongue);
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
    }

    /** Advance tunnel/track/rings/decor to follow player. */
    updateTunnel(playerZ, dt = 0) {
        this._playerZ = playerZ;
        this._time += dt;

        if (playerZ > this.tunnel.position.z - 150) {
            this.tunnel.position.z = playerZ + 180;
        }

        // Pista acompanha o jogador; as marcações rolam com a distância.
        this.track.position.z = playerZ + 100;
        this.trackMarks.position.z = playerZ + 100;
        this._trackTex.offset.y = (playerZ / 20) % 1;

        this._updateRings(playerZ);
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
        this.scene.background.setHex(colors.fog);
        this.hemiLight.color.setHex(colors.ambient);
        this.ambientLight.intensity = cfg.lightLevel ? cfg.lightLevel * 0.22 : 0.3;
        this.dirLight.intensity = 1.1;

        // Cores do cenário da fase.
        if (this.tunnel) this.tunnel.material.color.setHex(cfg.tunnelColor ?? colors.fog);
        if (this.trackMat) this.trackMat.color.setHex(cfg.floorColor ?? colors.fog);
        if (this.ringMat) this.ringMat.color.setHex(cfg.ringColor ?? colors.ambient);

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
