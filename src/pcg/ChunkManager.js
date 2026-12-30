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
import { PowerUpPickup } from '../entities/PowerUpPickup.js';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { POWERUP_IDS } from '../sprites/powerups.js';
import { createObstacle } from '../entities/Biomes.js';
import { GameState } from '../core/GameManager.js';
import { trackToWorld, trackCenterX, trackElevationY } from '../world/TrackPath.js';
import { generateCoinPath } from './CoinPaths.js';

const ACTIVE_CHUNKS = 4;   // rolling window size
const SPAWN_BEHIND = 15;  // despawn when this many units behind player

export class ChunkManager {
    /**
     * @param {THREE.Scene}    scene
     * @param {ChunkLoader}    loader
     * @param {GameManager}    gm
     * @param {Effects}        [effects] — efeitos cartoon (coleta,
     *   quase-bateu, respingo de saliva). Só visual.
     */
    constructor(scene, loader, gm, effects = null) {
        this._scene = scene;
        this._loader = loader;
        this._gm = gm;
        this._effects = effects;

        /** @type {{ group: THREE.Group, endZ: number }[]} */
        this._active = [];
        this._tailZ = 0;     // Z where next chunk starts

        // Pool compartilhado de moedas; obstáculos têm um pool
        // por tipo (ver o comentário no topo do arquivo). 96
        // pré-alocadas com material único (Coin.js): 4 chunks
        // ativos × ~17 moedas do caminho + ímã coletando, sem
        // alocar no meio da corrida.
        this._coinPool = new ObjectPool(
            () => new Coin(scene),
            96
        );

        /** @type {Map<string, ObjectPool>} tipo de obstáculo → pool */
        this._obstaclePools = new Map();

        this._running = false;
        // Janela de segurança de transição: nenhum obstáculo
        // colide (nem nasce) antes deste z. Ver setSafeWindow.
        this._safeUntilZ = -Infinity;
        this._safeFromZ = -Infinity;
        // Janela de abertura da passagem: nenhum obstáculo ALTO
        // ou pendurado nos metros finais antes da fronteira, para
        // o destino ficar visível e livre através do esfíncter
        // (auditoria 2026-12-18: dobra pendurada lia como pilar
        // bloqueando o centro da abertura). Ver setGateClearWindow.
        this._gateClearFromZ = -Infinity;
        this._gateClearUntilZ = -Infinity;

        this._spawnPos = new THREE.Vector3(); // reutilizado no spawn

        // Power-ups (2026-12-19): pool de pickups, spawn procedural
        // por chunk (ver _maybeSpawnPowerUp) e coleta pela mesma
        // arquitetura AABB das moedas. Callbacks ligados no main:
        //   powerups          — PowerUpManager (estado/efeitos)
        //   onPowerUpCollect  — (type, pos) coleta confirmada
        //   onObstacleHit     — () → true se o golpe foi absorvido
        //                       (escudo/armadura/vida), false = morte
        //   groundQuery       — (laneX, z) → { y, reachable } altura
        //                       lógica do pickup (plataforma do
        //                       Estômago, perfil do Delgado, chão)
        this._powerUpPool = new ObjectPool(
            () => new PowerUpPickup(scene), 6);
        this.powerups = null;
        // Coleta de moeda dos chunks confirmada (main liga o som;
        // antes esta coleta era MUDA — só Estômago/Delgado
        // tocavam, relato do Gilmar 2026-12-27).
        this.onCoinCollect = null;
        // Apagamento de moedas na faixa ocupada pelo alimento
        // por trás (2026-12-28): provider ligado no main devolve
        // o estado do IncomingFood (null fora do aviso).
        this.coinBlackoutProvider = null;
        this.onPowerUpCollect = null;
        this.onObstacleHit = null;
        this.groundQuery = null;
        this.hazardQuery = null;
        this._hazardPlatforms = new Set();
        this._lastPowerUpZ = -Infinity;
        this._puWorldPos = new THREE.Vector3();
    }

    /**
     * Janela de segurança na entrada de uma fase: obstáculos com
     * z em [fromZ - 2, fromZ + length] são removidos (invisíveis,
     * sem colisão) e nenhum novo nasce dentro da janela. É o que
     * impede a troca de fase de matar por surpresa — o jogador
     * pode cruzar a fronteira no ar, deslizando ou trocando de
     * faixa e pousar sem um hazard inevitável na cara. Chamado
     * ANTES da fronteira (com o z estimado dela), então os
     * obstáculos removidos ainda estão longe e o sumiço não é
     * percebido; chamado de novo na fronteira real por garantia.
     */
    setSafeWindow(fromZ, length = 30) {
        this._safeUntilZ = Math.max(this._safeUntilZ, fromZ + length);
        this._safeFromZ = fromZ - 2;
        this._obstaclePools.forEach(pool => {
            pool.forEachActive(obs => {
                const z = obs.mesh.position.z;
                if (z >= this._safeFromZ && z < this._safeUntilZ) {
                    obs._safeCleared = true;
                    obs.mesh.visible = false;
                }
            });
        });
    }

    /** Fim (z) da janela de segurança atual — sonda de verificação. */
    get safeUntilZ() { return this._safeUntilZ; }

    /**
     * Abertura da passagem livre: nos últimos `before` metros
     * antes da fronteira, obstáculos altos/pendurados (dobra,
     * dente, parede, vilosidade, gêiser, detrito caindo, gás)
     * são removidos e nenhum novo nasce — o jogador vê o destino
     * através do esfíncter sem um pilar no centro da abertura.
     * Obstáculos baixos (onda, poça, barreira, bactéria) e
     * moedas continuam: não é um trecho vazio, é só a vista
     * desobstruída. Chamado no preparo da transição (~34 m
     * antes), quando os removidos ainda estão longe.
     */
    setGateClearWindow(boundaryZ, before = 16) {
        this._gateClearFromZ = boundaryZ - before;
        this._gateClearUntilZ = boundaryZ;
        this._obstaclePools.forEach(pool => {
            pool.forEachActive(obs => {
                const z = obs.mesh.position.z;
                if (ChunkManager.TALL_TYPES.has(obs._chunkType)
                    && z >= this._gateClearFromZ
                    && z < this._gateClearUntilZ) {
                    obs._safeCleared = true;
                    obs.mesh.visible = false;
                }
            });
        });
    }

    /** Tipos altos/pendurados que bloqueiam a vista da passagem. */
    static TALL_TYPES = new Set([
        'tooth', 'wall', 'villus', 'acidJet', 'foodDebris', 'gasBurst',
    ]);

    /** Janela de abertura atual — sonda de verificação. */
    get gateClearWindow() {
        return { fromZ: this._gateClearFromZ, untilZ: this._gateClearUntilZ };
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
        this._powerUpPool.releaseAll();
        this._running = true;
        // Início de corrida também é entrada de fase: respiro
        // inicial sem obstáculo (a janela das transições seguintes
        // é marcada em setSafeWindow a cada fronteira).
        this._safeFromZ = startZ - 2;
        this._safeUntilZ = startZ + 18;
        this._gateClearFromZ = -Infinity;
        this._gateClearUntilZ = -Infinity;
        this._hazardPlatforms.clear();
        // Primeiro power-up só depois do respiro inicial.
        this._lastPowerUpZ = startZ + 10;

        // Pre-spawn initial chunks
        for (let i = 0; i < ACTIVE_CHUNKS; i++) {
            this._spawnNext();
        }
    }

    stop() {
        this._running = false;
        this._coinPool.releaseAll();
        this._releaseAllObstacles();
        this._powerUpPool.releaseAll();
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

        // Estômago: moedas e obstáculos são do módulo do bioma
        // (plataformas/moedas do caminho seguro/gêiseres remapeados).
        // Moedas dos chunks somem aqui (não indicam o caminho sobre
        // o ácido) e obstáculos de outros biomas (dente, onda,
        // parede, língua) nunca vazam para a câmara — só os tipos
        // do Estômago (acidJet/foodDebris/barrier) ficam ativos.
        const inEstomago = this._gm.biome === 'estomago';
        const ESTOMAGO_TYPES = ['acidJet', 'foodDebris', 'barrier'];
        // Intestino Delgado: aglomerados de vilosidades, detritos
        // caindo e moedas são do módulo do bioma (layout com
        // pousos de queda garantidos) — obstáculos/moedas dos
        // chunks somem aqui, como no Estômago. E já na pré-
        // ativação da transição, nada de chunk aparece além da
        // fronteira (gêiser do Estômago vazando pela passagem).
        const inDelgado = this._gm.biome === 'intestino_delgado';
        // Só na aproximação (ainda no Estômago): depois da saída
        // do Delgado a fronteira de entrada ficou para trás e não
        // pode esconder os obstáculos do bioma seguinte.
        const delgadoBoundary = context.delgado?.active && inEstomago
            ? context.delgado.boundaryZ : Infinity;

        // Apagamento do aviso de alimento por trás: moeda do
        // caminho E pickup de power-up na faixa ocupada, na
        // janela legível ao redor do grão, encolhem e somem —
        // o caminho continua nas faixas seguras e nada brilhante
        // puxa o jogador para a faixa que a seta manda abandonar
        // (moedas 2026-12-28; pickup isca 2026-12-29).
        const blackout = this.coinBlackoutProvider
            ? this.coinBlackoutProvider() : null;
        const LANES_X = [-2, 0, 2];
        const isBlackedAt = (laneX, z) => !!blackout
            && z >= playerZ - blackout.behindMeters
            && z <= playerZ + blackout.aheadMeters
            && blackout.lanes.some(l =>
                Math.abs(laneX - LANES_X[l])
                    <= blackout.laneReach);
        const isBlacked = (coin) =>
            isBlackedAt(coin.trackLaneX, coin.trackZ);

        // Coin / obstacle update + collision
        this._coinPool.forEachActive(coin => {
            const moduleCoinZone = inEstomago || inDelgado
                || coin.mesh.position.z >= delgadoBoundary;
            if (moduleCoinZone) {
                coin.mesh.visible = false;
                // Recicla sem contar como perdida (não era coletável).
                if (coin.mesh.position.z < playerZ - 3) {
                    this._coinPool.release(coin);
                    coin.deactivate();
                }
                return;
            }
            const blacked = isBlacked(coin);
            if (blacked) {
                coin.blackedOut = true;
                coin.magnetized = false; // ímã não pega apagada
                // O grão já passou dela apagada: não reaparece
                // atrás/debaixo dele quando o aviso acabar.
                if (coin.trackZ <= playerZ + 0.3) {
                    coin.suppressed = true;
                }
            } else if (coin.blackedOut && !coin.suppressed) {
                // Aviso acabou e ela ainda está à frente: volta
                // ao tamanho normal (o giro retoma no update).
                coin.blackedOut = false;
                coin.mesh.scale.set(0.54, 0.54, 1);
            }
            if (blacked || coin.suppressed) {
                // Encolhe rápido no começo do aviso (fade por
                // distância) e some; suprimida já é invisível.
                const shrink = coin.suppressed
                    ? 0 : Math.max(0, 1 - (blackout?.fade ?? 1));
                coin.mesh.visible = shrink > 0.02;
                if (coin.mesh.visible) {
                    coin.mesh.scale.set(
                        0.54 * shrink, 0.54 * shrink, 1);
                }
                // Recicla em silêncio atrás: moeda apagada NÃO
                // conta como perdida (missCoin puniria o jogador
                // por obedecer à seta).
                if (coin.mesh.position.z < playerZ - 3
                    && coin.trackZ < playerZ - 3) {
                    this._coinPool.release(coin);
                    coin.deactivate();
                }
                return;
            }
            coin.mesh.visible = true;
            coin.update();
            // Ímã de Moedas: moeda dentro do raio voa até a posição
            // ATUAL do grão (sem trocar de faixa), com movimento
            // suave acelerando; coleta ao encostar, uma vez só
            // (release+deactivate imediatos). Magnetizada não conta
            // como perdida ao cruzar o plano do jogador.
            const pu = this.powerups;
            if (pu?.magnetActive) {
                const dx = player.position.x - coin.mesh.position.x;
                const dy = player.position.y - coin.mesh.position.y;
                const dz = player.position.z - coin.mesh.position.z;
                const dist = Math.hypot(dx, dy, dz);
                if (dist < pu.magnetRadius && dz > -3) {
                    coin.magnetized = true;
                }
                if (coin.magnetized && dist > 0.001) {
                    const step = Math.min(
                        dist, (9 + (pu.magnetRadius - dist) * 3)
                            * (context.dt || 0.016));
                    coin.mesh.position.x += (dx / dist) * step;
                    coin.mesh.position.y += (dy / dist) * step;
                    coin.mesh.position.z += (dz / dist) * step;
                    coin.aabb.x = coin.mesh.position.x;
                    coin.aabb.y = coin.mesh.position.y;
                    coin.aabb.z = coin.mesh.position.z;
                }
            } else if (coin.magnetized) {
                coin.magnetized = false; // ímã acabou: volta ao normal
            }
            if (player.collidesAABB(coin.aabb)
                || (coin.magnetized
                    && coin.mesh.position.distanceTo(player.position) < 0.85)) {
                const value = pu?.coinMultiplier ?? 1;
                // Coletada pelo ímã: ele DESLOCOU a moeda até o
                // grão (de outra faixa, de trás, ou adiantando a
                // da própria faixa). Vale igual, mas no DDA não
                // conta como coletada e conta como perdida — sem
                // ímã, a maioria passaria, e é essa conta que
                // impedia o tier de saltar 1→5 com ímã cedo
                // (2026-12-29). Moeda que o grão alcança antes
                // de o ímã movê-la conta normal. Deslocamento
                // medido em coordenadas de pista contra o spawn,
                // como Estômago/Delgado.
                const lateralDisp = Math.abs(
                    (coin.mesh.position.x
                        - trackCenterX(coin.mesh.position.z))
                    - coin.trackLaneX);
                const viaMagnet = coin.magnetized
                    && (lateralDisp > 0.25
                        || Math.abs(coin.mesh.position.z
                            - coin.trackZ) > 0.25);
                this._gm.vars.addCoin(value, viaMagnet);
                if (viaMagnet) this._gm.vars.missCoin();
                this.onCoinCollect?.(value);
                // Sparkle + "+1"/"+2" cartoon onde a moeda estava.
                this._effects?.coinCollect(coin.mesh.position, value);
                this._coinPool.release(coin);
                coin.deactivate();
            } else if (!coin.magnetized
                && coin.mesh.position.z < playerZ - 3) {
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
                if (obs._safeCleared) {
                    // Removido pela janela de segurança da transição:
                    // invisível, sem colisão, recicla atrás.
                    obs.mesh.visible = false;
                    if (obs.mesh.position.z < playerZ - SPAWN_BEHIND) {
                        pool.release(obs);
                        obs.deactivate();
                    }
                    return;
                }
                if (inDelgado
                    || obs.mesh.position.z >= delgadoBoundary) {
                    // Delgado: hazards são do módulo; resíduo de
                    // chunk invisível e sem colisão (recicla atrás).
                    obs.mesh.visible = false;
                    if (obs.mesh.position.z < playerZ - SPAWN_BEHIND) {
                        pool.release(obs);
                        obs.deactivate();
                    }
                    return;
                }
                if (inEstomago && !ESTOMAGO_TYPES.includes(obs._chunkType)) {
                    // Resíduo de outro bioma: invisível e sem colisão
                    // dentro do Estômago (recicla normalmente abaixo
                    // quando ficar para trás — ver _spawnNext).
                    obs.mesh.visible = false;
                    if (obs.mesh.position.z < playerZ - SPAWN_BEHIND) {
                        pool.release(obs);
                        obs.deactivate();
                    }
                    return;
                }
                if (obs.mesh.visible === false && obs._chunkType) {
                    obs.mesh.visible = true;
                }
                obs.update?.(context);
                if (!obs._passedThrough && player.collidesAABB(obs.aabb)) {
                    // Power-ups: escudo/armadura/vida extra podem
                    // absorver o golpe (onObstacleHit no main). Se
                    // absorveu, este obstáculo vira atravessável —
                    // a colisão continua detectando os próximos,
                    // mas o mesmo não quebra a armadura e mata no
                    // frame seguinte. Sem absorção: morte de sempre.
                    const absorbed = this.onObstacleHit
                        ? this.onObstacleHit(obs) : false;
                    if (absorbed) {
                        obs._passedThrough = true;
                    } else {
                        this._gm.onPlayerDead();
                    }
                    return;
                }
                // Efeitos de passagem (só visual, sem mudar regra):
                // quando o obstáculo cruza o plano do jogador sem
                // colidir, ou foi raspado (faixa vizinha / pulado por
                // cima) ou é poça de saliva/onda de água respingando.
                if (this._effects && !obs._fxPassed
                    && obs.mesh.position.z < playerZ) {
                    obs._fxPassed = true;
                    const dx = obs.mesh.position.x - player.position.x;
                    const dy = player.position.y - obs.mesh.position.y;
                    const isSaliva = obs.variant === 'salivaPuddle'
                        || obs.variant === 'waterWave';
                    if (isSaliva && Math.abs(dx) < 2.6) {
                        this._effects.splash(obs.mesh.position, 'drop', 9, 1);
                    }
                    const grazed = (Math.abs(dx) > 0.7 && Math.abs(dx) < 1.9)
                        || (Math.abs(dx) <= 0.7 && dy > 0.55);
                    if (grazed) {
                        this._effects.nearMiss(
                            player.position, dx >= 0 ? 1 : -1);
                    }
                }
                // Well behind player — recycle
                if (obs.mesh.position.z < playerZ - SPAWN_BEHIND) {
                    pool.release(obs);
                    obs.deactivate();
                }
            });
        });

        // Power-ups no mundo: reprojeta (traçado + apoio do bioma),
        // coleta por AABB e recicla atrás. Valem em TODOS os
        // biomas — inclusive Estômago/Delgado, onde moedas e
        // obstáculos são dos módulos: o groundQuery garante altura
        // alcançável (sobre plataforma/perfil) ou esconde o pickup
        // que ficou sobre o ácido.
        this._powerUpPool.forEachActive(pickup => {
            const ground = this.groundQuery
                ? this.groundQuery(pickup.laneX, pickup.z)
                : { y: 0.95, reachable: true };
            pickup.y = ground.y;
            pickup.reachable = ground.reachable;
            // Pickup isca (2026-12-29): na faixa ocupada durante
            // o aviso, apaga igual às moedas — mesma janela, mesmo
            // encolhimento por distância. Apagado não é coletável;
            // o grão passando dele apaga de vez (suppressed, não
            // reaparece atrás); ainda à frente depois do
            // cruzamento, volta ao tamanho normal.
            const blacked = isBlackedAt(pickup.laneX, pickup.z);
            if (blacked) {
                pickup.blackedOut = true;
                if (pickup.z <= playerZ + 0.3) {
                    pickup.suppressed = true;
                }
            } else if (pickup.blackedOut && !pickup.suppressed) {
                pickup.blackedOut = false;
            }
            pickup.blackoutScale = pickup.suppressed
                ? 0
                : blacked
                    ? Math.max(0, 1 - (blackout?.fade ?? 1))
                    : 1;
            this._puWorldPos.set(
                trackCenterX(pickup.z) + pickup.laneX,
                trackElevationY(pickup.z) + pickup.y,
                pickup.z,
            );
            pickup.update(context.time || 0, this._puWorldPos);
            if (pickup.reachable && !pickup.blackedOut
                && !pickup.suppressed
                && player.collidesAABB(pickup.aabb)) {
                const type = pickup.type;
                const pos = this._puWorldPos.clone();
                this._powerUpPool.release(pickup);
                pickup.deactivate();
                this.onPowerUpCollect?.(type, pos);
                return;
            }
            if (pickup.z < playerZ - SPAWN_BEHIND) {
                this._powerUpPool.release(pickup);
                pickup.deactivate();
            }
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

        // Spawn coins — CAMINHO gerado dos obstáculos do chunk
        // (CoinPaths.js, 2026-12-27): linha na faixa livre, arco
        // sobre o que se pula, linha baixa sob o que se abaixa,
        // curvas ligando a rota. Coordenadas de pista (laneX
        // contínuo + altura) transformadas pelo traçado: o
        // caminho segue curva e morro. As moedas soltas dos
        // JSONs não são mais usadas (ficam como legado nos
        // arquivos; os chunks continuam 42).
        for (const c of generateCoinPath(chunk, chunk.biome || biome)) {
            const coin = this._coinPool.acquire();
            coin.activate(trackToWorld(
                c.laneX, c.y, startZ + c.z, this._spawnPos,
            ), { laneX: c.laneX, z: startZ + c.z });
        }

        // Spawn obstacles — cada um do seu tipo (pool por tipo).
        // pos.y = elevação + 0,6: cada obstáculo deriva o chão da
        // pista (groundY = pos.y - 0,6) e soma sua altura lógica.
        for (const o of (chunk.obstacles || [])) {
            // Janela de segurança da transição: nada nasce dentro
            // dela (moedas continuam — indicam o caminho).
            const oz = startZ + o.z;
            if (oz >= this._safeFromZ && oz < this._safeUntilZ) continue;
            // Abertura da passagem: obstáculo alto não nasce nos
            // metros finais antes da fronteira (ver
            // setGateClearWindow); baixos e moedas continuam.
            if (ChunkManager.TALL_TYPES.has(o.type || 'generic')
                && oz >= this._gateClearFromZ
                && oz < this._gateClearUntilZ) continue;
            // Estômago: obstáculo só nasce em ponto seguro do
            // layout de plataformas (hazardQuery do main consulta
            // o módulo). Sem isso, gêiser/detrito/pilha podiam
            // fechar a faixa da plataforma ou o arco do pulo
            // sobre o vão — morte sem alternativa (relato do
            // usuário, 2026-12-19).
            if (biome === 'estomago' && this.hazardQuery) {
                const platformId = this.hazardQuery(this._laneX(o.lane), oz);
                if (platformId === null
                    || this._hazardPlatforms.has(platformId)) continue;
                this._hazardPlatforms.add(platformId);
            }
            const obs = this._obstaclePoolFor(o.type || 'generic').acquire();
            obs._chunkType = o.type || 'generic';
            obs._safeCleared = false;
            obs._fxPassed = false; // efeito de passagem ainda não disparou
            obs._passedThrough = false; // golpe absorvido por power-up
            obs.activate(
                trackToWorld(this._laneX(o.lane), 0.6, startZ + o.z, this._spawnPos),
                { biome },
            );
        }

        this._scene.add(group);
        // chunk/startZ guardados: a transição Boca→Esôfago
        // regenera o caminho de moedas dos chunks já nascidos
        // além da fronteira com a leitura do bioma novo (ver
        // regenerateCoinPathForBiome).
        this._active.push({ group, endZ, startZ, chunk });
        this._tailZ = endZ;
        this._maybeSpawnPowerUp(chunk, startZ, biome);
    }

    /**
     * Spawn procedural de power-up por chunk: chance configurável
     * (GameConfig.powerups.spawn, com multiplicador por bioma),
     * distância mínima entre spawns, faixa alcançável e nunca
     * sobreposto a obstáculo perigoso do chunk (nem colado nele:
     * ≥ 4 m do obstáculo da mesma faixa). No Estômago o candidato
     * precisa de plataforma embaixo (groundQuery); sem apoio, tenta
     * outras faixas/posições e desiste do chunk se nenhuma servir.
     * Segunda Vida não spawna com uma já guardada (sem empilhar).
     */
    _maybeSpawnPowerUp(chunk, startZ, biome) {
        const cfg = GAME_CONFIG.powerups.spawn;
        const chance = cfg.chancePerChunk
            * (cfg.biomeChance[biome] ?? 1);
        if (Math.random() >= chance) return;
        const type = this._pickPowerUpType();
        if (!type) return;
        for (let attempt = 0; attempt < 8; attempt++) {
            const lane = Math.floor(Math.random() * 3);
            const z = startZ + 8
                + Math.random() * Math.max(4, chunk.length - 14);
            if (z - this._lastPowerUpZ < cfg.minGapMeters) return;
            const laneX = this._laneX(lane);
            const nearObstacle = (chunk.obstacles || []).some(o =>
                o.lane === lane && Math.abs(startZ + o.z - z) < 4);
            if (nearObstacle) continue;
            const ground = this.groundQuery
                ? this.groundQuery(laneX, z)
                : { y: 0.95, reachable: true };
            if (!ground.reachable) continue;
            this.spawnPowerUpAt(type, laneX, z, ground.y);
            return;
        }
    }

    /** Sorteio ponderado pelos weights do GameConfig. */
    _pickPowerUpType() {
        let total = 0;
        const entries = [];
        for (const id of POWERUP_IDS) {
            if (id === 'extraLife' && this.powerups?.hasExtraLife) continue;
            const w = GAME_CONFIG.powerups[id].weight;
            entries.push([id, w]);
            total += w;
        }
        let roll = Math.random() * total;
        for (const [id, w] of entries) {
            roll -= w;
            if (roll <= 0) return id;
        }
        return entries[entries.length - 1]?.[0] ?? null;
    }

    /**
     * Coloca um pickup no mundo (spawn procedural e provas).
     * @returns {PowerUpPickup|null}
     */
    spawnPowerUpAt(type, laneX, z, y = 0.95) {
        const pickup = this._powerUpPool.acquire();
        if (!pickup) return null;
        pickup.activate(type, laneX, z, y);
        this._lastPowerUpZ = Math.max(this._lastPowerUpZ, z);
        return pickup;
    }

    /** Pickups ativos — sonda de verificação. */
    get activePowerUps() {
        const list = [];
        this._powerUpPool.forEachActive(p => list.push({
            type: p.type, laneX: p.laneX, z: p.z,
            visible: p.group.visible,
            blackedOut: p.blackedOut,
            suppressed: p.suppressed,
            scale: p.blackoutScale,
        }));
        return list;
    }

    /**
     * Obstáculos fixos ativos em coordenadas de pista — leitura
     * para o planejamento justo dos alimentos por trás
     * (IncomingFood): o evento só nasce se houver faixa segura
     * livre de obstáculo fixo ao redor do cruzamento. Obstáculos
     * removidos pela janela de segurança não contam (não colidem).
     * knownUntilZ é até onde os chunks já nasceram: além disso o
     * futuro ainda não é conhecido e nada é planejado lá.
     */
    obstacleSnapshot() {
        const obstacles = [];
        this._obstaclePools.forEach(pool => {
            pool.forEachActive(obs => {
                if (obs._safeCleared) return;
                const z = obs.aabb.z;
                const laneX = obs.aabb.x - trackCenterX(z);
                const laneIdx = Math.min(2, Math.max(0,
                    Math.round((laneX + 2) / 2)));
                obstacles.push({
                    type: obs._chunkType, variant: obs.variant,
                    laneIdx, laneX, z,
                });
            });
        });
        return { obstacles, knownUntilZ: this._tailZ };
    }

    /** Moedas ativas em coordenadas de pista — sonda da prova
     *  do apagamento (visível/apagada/suprimida por faixa). */
    coinSnapshot() {
        const list = [];
        this._coinPool.forEachActive(coin => list.push({
            laneX: coin.trackLaneX, z: coin.trackZ,
            y: coin.mesh.position.y - trackElevationY(coin.trackZ),
            visible: coin.mesh.visible,
            blackedOut: coin.blackedOut,
            suppressed: coin.suppressed,
            magnetized: coin.magnetized,
            scale: coin.mesh.scale.y,
        }));
        return list;
    }

    /**
     * Transição Boca→Esôfago (2026-12-30): chunks nascem até
     * ~4 chunks à frente, ainda como Boca, mas os obstáculos
     * além da fronteira viram leitura do Esôfago ao cruzar
     * (muscleWave: onda de abaixar → crista de pular; tooth:
     * dente de desviar → dobra de deitar). As moedas deles
     * nasciam com a leitura da Boca e ensinavam abaixar sob a
     * crista (deslizar passa com só 0,05 m). Aqui o caminho
     * além de fromZ é regenerado com a classificação do bioma
     * onde o obstáculo realmente está: moedas antigas além da
     * fronteira são recicladas e o caminho novo nasce dos
     * mesmos obstáculos, sem tocar colisão nem desenho.
     * Chamado no preparo da transição (fronteira estimada) e
     * de novo ao cruzar (fronteira real, cobre chunks nascidos
     * entre o preparo e a travessia); moeda magnetizada não é
     * reciclada nem duplicada.
     */
    regenerateCoinPathForBiome(biome, fromZ) {
        const kept = [];
        this._coinPool.forEachActive(coin => {
            if (coin.trackZ >= fromZ && !coin.magnetized) {
                this._coinPool.release(coin);
                coin.deactivate();
            } else {
                kept.push(coin);
            }
        });
        let spawned = 0;
        for (const entry of this._active) {
            if (!entry.chunk || entry.endZ < fromZ) continue;
            for (const c of generateCoinPath(entry.chunk, biome)) {
                const z = entry.startZ + c.z;
                if (z < fromZ) continue;
                const dup = kept.some(k =>
                    Math.abs(k.trackZ - z) < 1.35
                    && Math.abs(k.trackLaneX - c.laneX) < 0.9);
                if (dup) continue;
                const coin = this._coinPool.acquire();
                if (!coin) break;
                coin.activate(trackToWorld(
                    c.laneX, c.y, z, this._spawnPos,
                ), { laneX: c.laneX, z });
                kept.push(coin);
                spawned++;
            }
        }
        return spawned;
    }

    /**
     * Hazards do Estômago ativos (gêiser/detrito/pilha de chunk)
     * em coordenadas de pista — leitura para o EstomagoModule
     * apagar as moedas da faixa do hazard (2026-12-30, mesmo
     * espírito do apagamento do alimento por trás). Removido
     * pela janela de segurança não conta (não ameaça).
     */
    estomagoHazardSnapshot() {
        const hazards = [];
        for (const type of ['acidJet', 'foodDebris', 'barrier']) {
            const pool = this._obstaclePools.get(type);
            if (!pool) continue;
            pool.forEachActive(obs => {
                if (obs._safeCleared) return;
                const z = obs.aabb.z;
                hazards.push({
                    type, z,
                    laneX: obs.aabb.x - trackCenterX(z),
                });
            });
        }
        return hazards;
    }

    /** Moedas ativas no pool — sonda de custo da prova. */
    get activeCoinCount() { return this._coinPool.activeCount; }

    _laneX(lane) {
        const LANES = [-2, 0, 2];
        return LANES[Math.min(2, Math.max(0, lane))] ?? 0;
    }
}
