/**
 * Coin.js — Collectible spinning coin with pool support
 *
 * MIGRAÇÃO PIXEL ART (2026-12-07): a moeda deixou de ser um cilindro
 * 3D com estrelas e passou a ser um SPRITE de pixel art — plano
 * billboard com a textura gerada a partir do MAPA DE PIXEL ART em
 * texto (src/sprites/obstacles.js: moeda de ouro com estrela, 16×16),
 * NearestFilter e alphaTest. O giro continua em 8 passos por volta,
 * mas agora é o giro clássico de sprite 2D: achatamento em X (a moeda
 * "vira de lado"), em vez de rotação 3D.
 *
 * AABB e posição de ativação NÃO mudaram (a colisão é a mesma).
 */
import * as THREE from 'three';
import { getCoinTexture } from '../sprites/index.js';

export class Coin {
    constructor(scene) {
        this._scene = scene;

        // Sprite pixel da moeda (0,58 × 0,58 m — brilhante e
        // proporcional ao milho pequeno; AABB hw 0,3 não mudou).
        const mat = new THREE.SpriteMaterial({
            map: getCoinTexture(),
            transparent: true,
            alphaTest: 0.5,
        });
        this.mesh = new THREE.Sprite(mat);
        this.mesh.scale.set(0.58, 0.58, 1);
        this.mesh.center.set(0.5, 0.5);
        this.mesh.visible = false;

        // AABB half-extents (inalterado)
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.3, hh: 0.3, hd: 0.3 };
        // Giro retrô: a moeda "vira de lado" em 8 passos por volta,
        // como sprite de SNES — achatamento em X, não rotação 3D.
        this._spinStep = 0;
        this._spinTick = 0;
        // Ímã de Moedas: moeda voando até o grão (não conta como
        // perdida ao passar do plano do jogador). Ver ChunkManager.
        this.magnetized = false;
        scene.add(this.mesh);
    }

    activate(position) {
        this.mesh.position.copy(position);
        this.mesh.visible = true;
        // Volta à largura cheia ao reativar (o giro achata em X).
        this._spinStep = 0;
        this._spinTick = 0;
        this.magnetized = false;
        this.mesh.scale.set(0.58, 0.58, 1);
        this._updateAABB();
    }

    deactivate() {
        this.magnetized = false;
        this.mesh.visible = false;
    }

    update() {
        // 8 passos por volta: escala X em [1, 0.55, 0.18, 0.55].
        if (++this._spinTick >= 5) {
            this._spinTick = 0;
            this._spinStep = (this._spinStep + 1) % 8;
            const squash = [1, 0.55, 0.18, 0.55, 1, 0.55, 0.18, 0.55][this._spinStep];
            this.mesh.scale.x = 0.58 * squash;
        }
        this._updateAABB();
    }

    _updateAABB() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}
