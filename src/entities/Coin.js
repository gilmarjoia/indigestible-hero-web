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

// Material ÚNICO compartilhado por todas as moedas (2026-12-27,
// caminhos frequentes): antes cada moeda do pool tinha o seu
// SpriteMaterial; com ~4x mais moedas no ar, compartilhar é o
// que mantém o custo igual — o giro é escala do sprite, não
// material. Estômago usa o mesmo material no pool dele.
let _sharedMat = null;
export function getCoinMaterial() {
    if (!_sharedMat) {
        _sharedMat = new THREE.SpriteMaterial({
            map: getCoinTexture(),
            transparent: true,
            alphaTest: 0.5,
        });
    }
    return _sharedMat;
}

export class Coin {
    constructor(scene) {
        this._scene = scene;

        // Sprite pixel da moeda (0,54 × 0,54 m — um pouco menor
        // que antes para o caminho frequente não esconder o
        // obstáculo atrás; AABB hw 0,3 não mudou, coleta continua
        // generosa em relação ao desenho).
        this.mesh = new THREE.Sprite(getCoinMaterial());
        this.mesh.scale.set(0.54, 0.54, 1);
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
        // Coordenadas de pista do spawn (laneX contínuo + z):
        // o apagamento de moedas do aviso de alimento por trás
        // (2026-12-28) decide pela faixa ORIGINAL da moeda, não
        // pela posição de mundo — curva/morro/ímã não mudam a
        // faixa que o caminho estava ensinando.
        this.trackLaneX = 0;
        this.trackZ = 0;
        // Apagada pelo aviso: invisível, não coletável (nem
        // ímã), não conta como perdida. suppressed = o grão já
        // passou dela apagada; não reaparece atrás/debaixo dele
        // quando o aviso acaba — recicla em silêncio.
        this.blackedOut = false;
        this.suppressed = false;
        scene.add(this.mesh);
    }

    activate(position, track = null) {
        this.mesh.position.copy(position);
        this.trackLaneX = track?.laneX ?? 0;
        this.trackZ = track?.z ?? position.z;
        this.blackedOut = false;
        this.suppressed = false;
        this.mesh.visible = true;
        // Fase do giro pela posição: moedas do caminho não
        // giram todas sincronizadas (lia como parede piscando).
        this._spinStep = Math.abs(Math.floor(position.z * 1.7)) % 8;
        this._spinTick = 0;
        this.magnetized = false;
        this.mesh.scale.set(0.54, 0.54, 1);
        this._updateAABB();
    }

    deactivate() {
        this.magnetized = false;
        this.blackedOut = false;
        this.suppressed = false;
        this.mesh.visible = false;
        this.mesh.scale.set(0.54, 0.54, 1);
    }

    update() {
        // 8 passos por volta: escala X em [1, 0.55, 0.18, 0.55].
        if (++this._spinTick >= 5) {
            this._spinTick = 0;
            this._spinStep = (this._spinStep + 1) % 8;
            const squash = [1, 0.55, 0.18, 0.55, 1, 0.55, 0.18, 0.55][this._spinStep];
            this.mesh.scale.x = 0.54 * squash;
        }
        this._updateAABB();
    }

    _updateAABB() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}
