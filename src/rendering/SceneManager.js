/**
 * SceneManager.js — Three.js scene, lights, camera, and biome atmosphere
 */
import * as THREE from 'three';
import { BIOME_COLORS } from '../core/GameManager.js';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { createToonMaterial } from './ToonMaterial.js';

export class SceneManager {
    constructor(renderer) {
        this.renderer = renderer;
        this.scene = new THREE.Scene();
        this._currentBiome = 'boca';

        // Chase camera
        this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 300);
        this.camera.position.set(0, 3, -6);
        this.camera.lookAt(0, 1, 10);
        this._targetCamPos = new THREE.Vector3(0, 3, -6);

        // Lights - Balanced for vibrancy
        // Intensidade inicial = lightLevel da Boca (GameConfig); setBiome
        // atualiza a cada troca de fase. Nunca abaixo de 1.2 — biomas
        // escuros demais eram o bug de "tudo vai ficando escuro".
        this.ambientLight = new THREE.AmbientLight(0xff9e9e, 1.3);
        this.dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
        this.dirLight.position.set(3, 6, 2);
        this.scene.add(this.ambientLight, this.dirLight);

        // Fog - Subtle depth (cor inicial = Boca, clareada em 2026-12-05).
        this.scene.fog = new THREE.FogExp2(0xD45A70, 0.015);

        // Normal render target (for outline pass)
        this.normalDepthTarget = this._createNormalTarget();

        // Background tunnel geometry
        this._buildTunnel();

        window.addEventListener('resize', () => this._onResize());
    }

    _createNormalTarget() {
        const { width, height } = this.renderer.getSize(new THREE.Vector2());
        const target = new THREE.WebGLRenderTarget(width, height, {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            type: THREE.HalfFloatType,
            depthBuffer: true,
        });
        target.depthTexture = new THREE.DepthTexture(width, height);
        target.depthTexture.type = THREE.UnsignedShortType;
        target.depthTexture.format = THREE.DepthFormat;
        return target;
    }

    _buildTunnel() {
        // Procedural organic tunnel (cylinder with noise-displaced verts)
        const geo = new THREE.CylinderGeometry(5, 5, 400, 16, 60, true);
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

        // Ambient do túnel com piso claro: o valor antigo (0x441111) era
        // tão escuro que o túnel ficava quase preto mesmo com fog claro.
        const mat = createToonMaterial(0xC95048, {
            ambient: 0x996666,
            shininess: 10,
            specularStrength: 0.2
        });
        mat.side = THREE.BackSide;
        this.tunnel = new THREE.Mesh(geo, mat);
        this.tunnel.rotation.x = Math.PI / 2;
        this.tunnel.position.z = 180;
        this.scene.add(this.tunnel);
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

    /** Advance tunnel position to follow player (loop the tunnel geometry). */
    updateTunnel(playerZ) {
        if (playerZ > this.tunnel.position.z - 150) {
            this.tunnel.position.z = playerZ + 180;
        }
    }

    /** Switch biome atmosphere (fog + ambient light + tunnel color). */
    setBiome(biome) {
        this._currentBiome = biome;
        const colors = BIOME_COLORS[biome];
        if (!colors) return;
        this.scene.fog.color.setHex(colors.fog);
        this.ambientLight.color.setHex(colors.ambient);

        // Intensidade da luz ambiente da fase (GameConfig.biomes[].lightLevel):
        // a Saída (1.6) é a mais clara; nenhum bioma fica abaixo de 1.2.
        const cfg = GAME_CONFIG.biomes[biome];
        this.ambientLight.intensity = cfg?.lightLevel ?? 1.2;

        // Cor do túnel da fase (GameConfig.biomes[].tunnelColor).
        const tunnelColor = GAME_CONFIG.biomes[biome]?.tunnelColor;
        if (tunnelColor !== undefined && this.tunnel?.material?.uniforms?.uColor) {
            this.tunnel.material.uniforms.uColor.value.setHex(tunnelColor);
        }

        // Update ALL materials in the scene that are toon-based
        this.scene.traverse(obj => {
            if (obj.isMesh && obj.material && obj.material.uniforms) {
                const u = obj.material.uniforms;
                if (u.uAmbient) u.uAmbient.value.setHex(colors.ambient);
                if (u.uWorldLightDir) u.uWorldLightDir.value.copy(this.dirLight.position).normalize();
            }
        });
    }

    _onResize() {
        const w = window.innerWidth, h = window.innerHeight;
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
        this.normalDepthTarget.setSize(w, h);
    }
}
