/**
 * PowerUpPickup.js — Power-up coletável no mundo (pool)
 *
 * Ícone pixel art grande (0,95 m — bem maior que a moeda de
 * 0,58 m) dentro de um anel de brilho tingido pela cor do tipo:
 * legível à distância e distinguível de moeda e de obstáculo
 * antes da coleta. Flutua e pulsa; a posição lógica é em
 * coordenadas de pista (laneX, z, y lógico) e o ChunkManager
 * reprojeta para o mundo a cada frame (curva/morro/plataforma).
 */
import * as THREE from 'three';
import { getPowerUpTexture } from '../sprites/index.js';
import { GAME_CONFIG } from '../config/GameConfig.js';

export class PowerUpPickup {
    constructor(scene) {
        this.group = new THREE.Group();
        this._ring = new THREE.Sprite(new THREE.SpriteMaterial({
            map: getPowerUpTexture('glowRing'),
            transparent: true, opacity: 0.9, depthWrite: false,
        }));
        this._ring.scale.set(1.45, 1.45, 1);
        this._ring.renderOrder = 12;
        this.group.add(this._ring);

        this._icon = new THREE.Sprite(new THREE.SpriteMaterial({
            transparent: true, alphaTest: 0.08, depthWrite: false,
        }));
        this._icon.scale.set(0.95, 0.95, 1);
        this._icon.renderOrder = 13;
        this.group.add(this._icon);

        this.group.visible = false;
        scene.add(this.group);

        this.type = null;
        this.laneX = 0;
        this.z = 0;
        this.y = 0.95;          // altura lógica (chão = 0,6)
        this.reachable = true;  // false sobre o ácido (esconde)
        // Apagado pelo aviso de alimento por trás (2026-12-29):
        // pickup brilhante na faixa ocupada é isca mais forte que
        // moeda — apaga igual, na mesma janela. suppressed = o
        // grão já passou dele apagado; não reaparece atrás dele.
        this.blackedOut = false;
        this.suppressed = false;
        this.blackoutScale = 1; // encolhimento do apagamento
        this._phase = Math.random() * Math.PI * 2;
        // AABB em coordenadas de mundo, sincronizado no update —
        // coleta pela mesma arquitetura das moedas/obstáculos.
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.55, hh: 0.65, hd: 0.55 };
    }

    activate(type, laneX, z, y = 0.95) {
        this.type = type;
        this.laneX = laneX;
        this.z = z;
        this.y = y;
        this.reachable = true;
        this.blackedOut = false;
        this.suppressed = false;
        this.blackoutScale = 1;
        this._icon.material.map = getPowerUpTexture(type);
        const color = GAME_CONFIG.powerups[type]?.color ?? '#FFFFFF';
        this._ring.material.color.set(color);
        this.group.visible = true;
    }

    deactivate() {
        this.type = null;
        this.blackedOut = false;
        this.suppressed = false;
        this.blackoutScale = 1;
        this.group.visible = false;
    }

    /**
     * @param {number} time — relógio do jogo (flutuação/pulso)
     * @param {{x:number,y:number,z:number}} worldPos — posição de
     *   mundo já projetada pelo ChunkManager (traçado + apoio).
     */
    update(time, worldPos) {
        const bob = Math.sin(time * 3.2 + this._phase) * 0.09;
        this.group.position.set(worldPos.x, worldPos.y + bob, worldPos.z);
        const pulse = 1 + Math.sin(time * 5 + this._phase) * 0.08;
        // Encolhe rápido no apagamento do aviso (blackoutScale
        // 1→0 por distância, como as moedas) e some.
        const shrink = this.blackoutScale;
        this._ring.scale.set(
            1.45 * pulse * shrink, 1.45 * pulse * shrink, 1);
        this._ring.material.rotation += 0.02;
        this._icon.scale.set(
            0.95 * pulse * shrink, 0.95 * pulse * shrink, 1);
        this.group.visible = this.reachable && shrink > 0.02;
        this.aabb.x = worldPos.x;
        this.aabb.y = worldPos.y;
        this.aabb.z = worldPos.z;
    }
}
