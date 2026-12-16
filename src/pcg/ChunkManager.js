/**
 * ChunkManager.js — Rolling window of 4 active chunks
 *
 * Each chunk is a THREE.Group positioned in world Z.
 * When the player crosses SPAWN_AHEAD distance from the tail,
 * the oldest chunk is recycled and a new one spawned ahead.
 *
 * Obstáculos: UM POOL POR TIPO (corrigido 2026-12-05). Antes havia um
 * único pool de obstáculos 'generic' e o `o.type` do chunk era passado
 * para activate() — que o ignorava. Resultado: TODOS os obstáculos do
 * jogo eram caixas marrons genéricas, e as classes de Biomes.js (dente,
 * língua, ácido, etc.) nunca apareciam. Agora cada tipo tem seu pool
 * e o chunk gera o obstáculo certo, com a cor e a forma certas.
 */
import * as THREE from 'three';
import { ObjectPool } from './ObjectPool.js';
import { Coin } from '../entities/Coin.js';
import { createObstacle } from '../entities/Biomes.js';
import { GameState } from '../core/GameManager.js';
import { trackToWorld } from '../world/TrackPath.js';

const ACTIVE_CHUNKS = 4;   // rolling window size
const SPAWN_BEHIND = 15;  // despawn when this many units behind player

export class ChunkManager {
    /**
     * @param {THREE.Scene}    scene
     * @param {ChunkLoader}    loader
     * @param {GameManager}    gm
     */
    constructor(scene, loader, gm) {
        this._scene = scene;
        this._loader = loader;
        this._gm = gm;

        /** @type {{ group: THREE.Group, endZ: number }[]} */
        this._active = [];
        this._tailZ = 0;     // Z where next chunk starts

        // Shared pool for coins; obstáculos têm um pool por tipo
        // (ver o comentário no topo do arquivo).
        this._coinPool = new ObjectPool(
            () => new Coin(scene),
            40
        );

        /** @type {Map<string, ObjectPool>} tipo de obstáculo → pool */
        this._obstaclePools = new Map();

        this._running = false;

        // Sparkles de coleta (pegada Subway Surfers): pool de sprites
        // estrela que explodem onde a moeda foi coletada. Só visual.
        this._sparkles = [];
        const sparkTex = this._makeSparkTexture();
        for (let i = 0; i < 14; i++) {
            const sp = new THREE.Sprite(new THREE.SpriteMaterial({
                map: sparkTex, transparent: true, opacity: 0,
                depthWrite: false,
            }));
            sp.visible = false;
            sp.userData.t = 1; // 1 = livre
            sp.userData.vx = 0; sp.userData.vy = 0;
            scene.add(sp);
            this._sparkles.push(sp);
        }
        this._sparkIdx = 0;
        this._spawnPos = new THREE.Vector3(); // reutilizado no spawn
    }

    _makeSparkTexture() {
        const c = document.createElement('canvas');
        c.width = c.height = 32;
        const g = c.getContext('2d');
        g.fillStyle = '#FFE27A';
        // Estrela de 4 pontas em blocos (pixel art, sem gradiente).
        g.fillRect(14, 2, 4, 28); g.fillRect(2, 14, 28, 4);
        g.fillRect(10, 10, 12, 12);
        g.fillStyle = '#FFFFFF';
        g.fillRect(14, 10, 4, 12); g.fillRect(10, 14, 12, 4);
        const tex = new THREE.CanvasTexture(c);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        return tex;
    }

    _burstSparkles(pos) {
        for (let k = 0; k < 5; k++) {
            const sp = this._sparkles[this._sparkIdx++ % this._sparkles.length];
            const ang = (k / 5) * Math.PI * 2 + Math.random() * 0.6;
            sp.position.copy(pos);
            sp.userData.t = 0;
            sp.userData.vx = Math.cos(ang) * 1.6;
            sp.userData.vy = 1.2 + Math.sin(ang) * 1.4;
            sp.visible = true;
        }
    }

    _updateSparkles(dt) {
        for (const sp of this._sparkles) {
            if (sp.userData.t >= 1) continue;
            sp.userData.t = Math.min(1, sp.userData.t + dt * 2.4);
            const t = sp.userData.t;
            sp.position.x += sp.userData.vx * dt;
            sp.position.y += sp.userData.vy * dt;
            sp.userData.vy -= 3.5 * dt;
            const sc = 0.55 * (1 - t * 0.6);
            sp.scale.set(sc, sc, 1);
            sp.material.opacity = 1 - t;
            sp.material.rotation += dt * 6;
            if (t >= 1) sp.visible = false;
        }
    }

    /** Pool do tipo (criado sob demanda, 8 instâncias pré-alocadas). */
    _obstaclePoolFor(type) {
        let pool = this._obstaclePools.get(type);
        if (!pool) {
            pool = new ObjectPool(() => createObstacle(this._scene, type), 8);
            this._obstaclePools.set(type, pool);
        }
        return pool;
    }

    _releaseAllObstacles() {
        for (const pool of this._obstaclePools.values()) pool.releaseAll();
    }

    start(startZ = 0) {
        this._tailZ = startZ;
        this._active = [];
        this._coinPool.releaseAll();
        this._releaseAllObstacles();
        this._running = true;

        // Pre-spawn initial chunks
        for (let i = 0; i < ACTIVE_CHUNKS; i++) {
            this._spawnNext();
        }
    }

    stop() {
        this._running = false;
        this._coinPool.releaseAll();
        this._releaseAllObstacles();
        for (const { group } of this._active) {
            this._scene.remove(group);
        }
        this._active = [];
    }

    /**
     * @param {number} playerZ
     * @param {PlayerController} player
     * @param {object} [context] — { dt, time, biome, chew } para os
     *   obstáculos dinâmicos da Boca (dente que desce na mastigação).
     *   Arquitetura e regras intactas: só um contexto de leitura.
     */
    update(playerZ, player, context = {}) {
        if (!this._running) return;
        // Depois da morte não há mais coleta nem contagem de perdidas:
        // sem isso, moedas atrás do jogador continuariam somando missCoin.
        if (this._gm.state !== GameState.PLAYING) return;

        this._updateSparkles(context.dt ?? 1 / 60);

        // Coin / obstacle update + collision
        this._coinPool.forEachActive(coin => {
            coin.update();
            if (player.collidesAABB(coin.aabb)) {
                this._gm.vars.addCoin();
                this._burstSparkles(coin.mesh.position);
                this._coinPool.release(coin);
                coin.deactivate();
            } else if (coin.mesh.position.z < playerZ - 3) {
                // Missed if coin passes behind player — só conta se a
                // moeda NÃO foi coletada (o else acima impede a contagem
                // dupla: antes, a moeda coletada ainda caía neste teste
                // e somava missCoin() na mesma frame).
                this._gm.vars.missCoin();
                this._coinPool.release(coin);
                coin.deactivate();
            }
        });

        this._obstaclePools.forEach(pool => {
            pool.forEachActive(obs => {
                obs.update?.(context);
                if (player.collidesAABB(obs.aabb)) {
                    this._gm.onPlayerDead();
                    // onPlayerDead só age uma vez (estado deixa de ser
                    // PLAYING); o obstáculo continua sendo reciclado abaixo
                    // sem chamar a morte de novo.
                    return;
                }
                // Well behind player — recycle
                if (obs.mesh.position.z < playerZ - SPAWN_BEHIND) {
                    pool.release(obs);
                    obs.deactivate();
                }
            });
        });

        // Recycle chunks that are behind the player
        while (
            this._active.length > 0 &&
            this._active[0].endZ < playerZ - SPAWN_BEHIND
        ) {
            const old = this._active.shift();
            this._scene.remove(old.group);
            this._spawnNext();
        }
    }

    _spawnNext() {
        const tier = this._gm.vars.difficultyTier;
        const biome = this._gm.biome;
        const chunk = this._loader.pickRandom(biome, tier);
        if (!chunk) return;

        const group = new THREE.Group();
        const startZ = this._tailZ;
        const endZ = startZ + chunk.length;

        // Spawn coins — coordenadas de pista (lane + z do chunk)
        // transformadas pelo traçado: fileiras de moedas seguem a
        // curva e o morro. A lógica/AABB não muda (ver TrackPath).
        for (const c of (chunk.coins || [])) {
            const coin = this._coinPool.acquire();
            coin.activate(trackToWorld(
                this._laneX(c.lane), 0.8, startZ + c.z, this._spawnPos,
            ));
        }

        // Spawn obstacles — cada um do seu tipo (pool por tipo).
        // pos.y = elevação + 0,6: cada obstáculo deriva o chão da
        // pista (groundY = pos.y - 0,6) e soma sua altura lógica.
        for (const o of (chunk.obstacles || [])) {
            const obs = this._obstaclePoolFor(o.type || 'generic').acquire();
            obs.activate(
                trackToWorld(this._laneX(o.lane), 0.6, startZ + o.z, this._spawnPos),
                { biome },
            );
        }

        this._scene.add(group);
        this._active.push({ group, endZ });
        this._tailZ = endZ;
    }

    _laneX(lane) {
        const LANES = [-2, 0, 2];
        return LANES[Math.min(2, Math.max(0, lane))] ?? 0;
    }
}
