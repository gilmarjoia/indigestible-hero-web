/**
 * IncomingFood.js — Alimentos que vêm POR TRÁS (2026-12-24)
 *
 * Ideia do Gilmar: a pessoa continua comendo enquanto o grão
 * corre; de vez em quando um alimento sólido ou um gole de
 * líquido vem por trás, ultrapassa o grão pela pista e o
 * jogador desvia. Mora na Boca e no Esôfago, onde a comida de
 * verdade desceria; do Estômago em diante não acontece.
 *
 * AVISO É O CORAÇÃO DA MECÂNICA: 1,8 s de UMA seta piscando por
 * faixa ocupada (pedido do Gilmar em 2026-12-27: sem faixa/tira
 * no chão, só a seta na faixa por onde o alimento vai passar,
 * apontando para a frente) mais som de mastigada/gole ANTES de
 * o alimento entrar em cena.
 * O jogador sabe para onde NÃO deve ir sem adivinhar. Depois do
 * aviso o alimento entra por trás (3,4 m atrás do grão, em
 * primeiro plano) a 6 m/s relativos e cruza o plano do grão
 * 0,57 s depois: reação total de 2,37 s do aviso ao cruzamento,
 * em qualquer velocidade da fase.
 *
 * Leitura por tipo (silhueta, altura e cor do aviso):
 *   sólido  — alto (1,95 m; o pé do pulo chega a 1,88 m, não
 *             pula por cima), aviso vermelho: DESVIAR de faixa.
 *   líquido — onda baixa (0,55 m), aviso azul: PULAR ou desviar.
 * Ocupa uma faixa (duas só em tier alto do DDA); nunca as três.
 *
 * JUSTIÇA (sem exceção, provada na suíte):
 *   - nunca fecha as três faixas;
 *   - nenhum obstáculo fixo a menos de 3 m do cruzamento, em
 *     faixa nenhuma (sem decisão simultânea nem sobreposição);
 *   - existe faixa segura sem obstáculo fixo a menos de 12 m do
 *     cruzamento (a saída fica livre antes e depois);
 *   - o cruzamento só é planejado onde os chunks já nasceram
 *     (futuro conhecido), longe da fronteira de fase;
 *   - movimento determinístico por DISTÂNCIA percorrida pelo
 *     grão desde o aviso (nunca por frame/FPS);
 *   - colisão = desenho: sprite ocupa exatamente o AABB por
 *     faixa (1,64 m de largura; alturas acima), em coordenadas
 *     de pista como todo o resto (curva/morro não mudam a regra).
 *
 * MOEDAS APAGADAS NA FAIXA OCUPADA (decisão do Gilmar,
 * 2026-12-28): auditoria achou o caminho de moedas guiando
 * para a faixa que a seta manda abandonar. Durante o aviso e
 * até o alimento cruzar, as moedas da(s) faixa(s) ocupada(s)
 * apagam (encolhem rápido e somem) numa janela à frente do
 * grão; o caminho continua visível nas faixas seguras. Moeda
 * apagada não é coletável nem pelo ímã e não conta como
 * perdida; depois do cruzamento as moedas seguintes voltam.
 * O planejador NÃO muda: o alimento continua podendo vir em
 * qualquer faixa justa — quem some é a moeda, não o evento.
 * PICKUP APAGA IGUAL (2026-12-29): power-up brilhante na
 * faixa ocupada é isca mais forte que moeda (Segunda Vida,
 * invencibilidade) — mesma janela, mesmo encolhimento, não
 * coletável apagado, volta à frente depois do cruzamento.
 *
 * Power-ups: o golpe usa o mesmo caminho dos obstáculos fixos
 * (onHit no main → handleFatalHit): invencibilidade e armadura
 * de pipoca absorvem, Segunda Vida salva renascendo em posição
 * segura. Frequência contida e DDA respeitado (intervalo menor
 * em tier maior, com piso — evento, não spam).
 */
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { GameState } from '../core/GameManager.js';
import {
    trackCenterX, trackElevationY, trackHeading, trackSlopeY,
} from '../world/TrackPath.js';
import {
    getIncomingFoodTexture, getWarningArrowTexture,
} from '../sprites/index.js';
import {
    INCOMING_FOOD_MAPS, SOLID_VARIANTS, LIQUID_VARIANTS,
} from '../sprites/incomingFood.js';

const CFG = GAME_CONFIG.incomingFood;
const LANES_X = [-2, 0, 2];

export const INCOMING = Object.freeze({
    warningSeconds: CFG.warningSeconds,
    relativeSpeed: CFG.relativeSpeed,
    startBehindMeters: CFG.startBehindMeters,
    // Tempo do alimento entrar em cena até cruzar o grão.
    approachSeconds: CFG.startBehindMeters / CFG.relativeSpeed,
    // Reação total: aviso + aproximação.
    reactionSeconds: CFG.warningSeconds
        + CFG.startBehindMeters / CFG.relativeSpeed,
    laneHalfWidth: 0.82,
    solidTop: 1.95,
    liquidTop: 0.55,
    depthHalf: 0.45,
    // Janelas de justiça ao redor do cruzamento (m).
    clearAnyLaneMeters: 3,
    clearSafeLaneMeters: 12,
    // Janela de moedas apagadas na faixa ocupada: de 3 m atrás
    // do grão até 48 m à frente (horizonte legível do caminho;
    // além disso a moeda é pontinho no fog e, quando entra no
    // horizonte durante o aviso, apaga antes de virar guia).
    // Moeda de curva a até 1,01 m do centro da faixa ocupada
    // também apaga: seguir a curva até o meio do caminho entre
    // faixas ainda colide com o alimento (meia-largura 0,82 +
    // raio do grão). O apagamento encolhe em ~0,18 s de corrida
    // (por distância desde o aviso, nunca por frame) e dura até
    // o alimento passar 1,2 m do grão, como a seta.
    coinBlackoutBehindMeters: 3,
    coinBlackoutAheadMeters: 48,
    coinBlackoutLaneReach: 1.01,
    coinBlackoutFadeSeconds: 0.18,
    coinBlackoutUntilRel: 1.2,
});

/** Números de reação numa velocidade do grão (para prova/suíte). */
export function incomingReaction(speed) {
    return {
        warningSeconds: INCOMING.warningSeconds,
        approachSeconds: INCOMING.approachSeconds,
        reactionSeconds: INCOMING.reactionSeconds,
        warningDistance: speed * INCOMING.warningSeconds,
        approachDistance: speed * INCOMING.approachSeconds,
        totalDistance: speed * INCOMING.reactionSeconds,
    };
}

/**
 * O cruzamento planejado é justo contra os obstáculos fixos?
 * obstacles: [{ laneIdx, z }] em coordenadas de pista.
 * knownUntilZ: até onde os chunks já nasceram (futuro conhecido).
 */
export function isCrossingFair({ crossZ, lanes, obstacles, knownUntilZ = Infinity }) {
    if (!lanes || lanes.length < 1 || lanes.length > 2) return false;
    const safeLanes = [0, 1, 2].filter(l => !lanes.includes(l));
    if (safeLanes.length < 1) return false;
    if (crossZ + INCOMING.clearSafeLaneMeters > knownUntilZ) return false;
    for (const obs of obstacles) {
        if (Math.abs(obs.z - crossZ) < INCOMING.clearAnyLaneMeters) {
            return false; // decisão simultânea com obstáculo fixo
        }
    }
    return safeLanes.some(lane => !obstacles.some(obs =>
        obs.laneIdx === lane
        && Math.abs(obs.z - crossZ) < INCOMING.clearSafeLaneMeters));
}

/** RNG determinístico (mesma sequência por corrida/seed). */
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const smooth = (x) => {
    const t = Math.max(0, Math.min(1, x));
    return t * t * (3 - 2 * t);
};

export class IncomingFood {
    /**
     * Callbacks ligados no main:
     *   obstacleProvider — () → { obstacles, knownUntilZ }
     *   onWarning(kind, first) — aviso começou (som + dica)
     *   onApproach(kind) — alimento entrou por trás (som)
     *   onPass(kind) — cruzou sem bater (som)
     *   onHit(kind) → true se absorvido por power-up
     */
    constructor(scene, gm, effects = null) {
        this._scene = scene;
        this._gm = gm;
        this._effects = effects;
        this.obstacleProvider = null;
        this.onWarning = null;
        this.onApproach = null;
        this.onPass = null;
        this.onHit = null;

        this._phase = 'idle'; // idle | warning | approach
        this._kind = null;
        this._lanes = [];
        this._variant = null;
        this._eventCount = 0;
        this._runCount = 0;
        this._rng = mulberry32(20261224);
        this._nextWarningZ = CFG.firstWarningZ;
        this._biomeStartZ = 0;
        this._forced = null;
        this._speedAtWarn = 10;
        this._warnStartZ = 0;
        this._approachStartZ = 0;
        this._rel = -CFG.startBehindMeters;
        this._passed = false;
        this._passedThrough = false;
        this._crossZ = Infinity;
        this._lastPlayerZ = 0;

        this._buildVisuals(scene);
    }

    // ─── Visuais ───────────────────────────────────────────────
    _buildVisuals(scene) {
        // Seta de aviso por faixa ocupada (até 2): sprite pixel
        // art flutuando sobre a faixa, à frente do grão,
        // piscando. Sem tira/faixa no chão (2026-12-27).
        this._arrowSlots = [];
        for (let slot = 0; slot < 2; slot++) {
            const arrow = new THREE.Sprite(new THREE.SpriteMaterial({
                map: getWarningArrowTexture('solid'),
                transparent: true, alphaTest: 0.02, opacity: 0,
                depthWrite: false,
            }));
            arrow.center.set(0.5, 0.5);
            arrow.visible = false;
            arrow.renderOrder = 4;
            scene.add(arrow);
            this._arrowSlots.push(arrow);
        }

        // Alimento por faixa ocupada (sprite pixel art + sombra).
        this._foodSlots = [];
        for (let slot = 0; slot < 2; slot++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
                map: getIncomingFoodTexture('meat'),
                transparent: true, alphaTest: 0.02, opacity: 1,
            }));
            sprite.center.set(0.5, 0.5);
            sprite.visible = false;
            const shadow = new THREE.Mesh(
                new THREE.CircleGeometry(0.72, 16),
                new THREE.MeshBasicMaterial({
                    color: 0x2A050B, transparent: true, opacity: 0,
                    depthWrite: false,
                }),
            );
            shadow.rotation.x = -Math.PI / 2;
            shadow.visible = false;
            scene.add(sprite, shadow);
            this._foodSlots.push({
                sprite, shadow,
                aabb: {
                    x: 0, y: 0, z: 0,
                    hw: INCOMING.laneHalfWidth, hh: 0.975,
                    hd: INCOMING.depthHalf,
                },
            });
        }
    }

    _hideVisuals() {
        for (const arrow of this._arrowSlots) arrow.visible = false;
        for (const { sprite, shadow } of this._foodSlots) {
            sprite.visible = shadow.visible = false;
        }
    }

    // ─── Ciclo de vida ─────────────────────────────────────────
    startRun() {
        this._runCount++;
        this._rng = mulberry32(20261224 + this._runCount * 7919);
        this._eventCount = 0;
        this._nextWarningZ = CFG.firstWarningZ;
        this._biomeStartZ = 0;
        this._forced = null;
        this.cancel();
    }

    /** Cancela evento em curso e esconde tudo (morte, troca de fase). */
    cancel() {
        this._phase = 'idle';
        this._kind = null;
        this._lanes = [];
        this._hideVisuals();
    }

    onBiomeChange(biome, playerZ) {
        this._biomeStartZ = playerZ;
        if (!CFG.biomes.includes(biome)) {
            this.cancel();
            return;
        }
        // Respiro na entrada da fase: nada colado na transição.
        if (this._phase === 'idle'
            && this._nextWarningZ < playerZ + 55) {
            this._nextWarningZ = playerZ + 55 + this._rng() * 30;
        }
    }

    /**
     * Força o próximo evento (provas/capturas): kind, lanes,
     * variant opcionais. Sem isso, o sorteio justo decide.
     */
    forceNext(spec, playerZ) {
        this._forced = spec;
        this._nextWarningZ = playerZ;
        this._biomeStartZ = Math.min(this._biomeStartZ, playerZ - 30);
    }

    /** Estado para sondas/capturas. */
    get snapshot() {
        return {
            phase: this._phase, kind: this._kind,
            lanes: [...this._lanes], variant: this._variant,
            rel: this._rel, crossZ: this._crossZ,
            nextWarningZ: this._nextWarningZ,
            eventCount: this._eventCount,
            coinBlackout: this.coinBlackout,
            arrows: this._arrowSlots.map(a => ({
                visible: a.visible, opacity: a.material.opacity,
                x: a.position.x, y: a.position.y, z: a.position.z,
                scale: a.scale.x,
            })),
        };
    }

    /**
     * Estado do apagamento de moedas para o ChunkManager:
     * ativo do início do aviso até o alimento passar do grão.
     * fade 0→1 por distância desde o aviso (~0,18 s na
     * velocidade do aviso): a moeda encolhe e some, legível
     * como "não vá por ali", não como falha de renderização.
     */
    get coinBlackout() {
        const active = this._phase === 'warning'
            || (this._phase === 'approach'
                && this._rel <= INCOMING.coinBlackoutUntilRel);
        if (!active) return null;
        const travelled = Math.max(0,
            (this._lastPlayerZ ?? this._warnStartZ) - this._warnStartZ);
        const fadeDist = Math.max(1, this._speedAtWarn)
            * INCOMING.coinBlackoutFadeSeconds;
        return {
            lanes: [...this._lanes],
            kind: this._kind,
            behindMeters: INCOMING.coinBlackoutBehindMeters,
            aheadMeters: INCOMING.coinBlackoutAheadMeters,
            laneReach: INCOMING.coinBlackoutLaneReach,
            fade: Math.min(1, travelled / fadeDist),
        };
    }

    // ─── Planejamento justo ────────────────────────────────────
    _candidate(tier) {
        // Primeiro evento: sólido de uma faixa (ensina a mecânica
        // com a leitura mais simples: sair da faixa marcada).
        if (this._eventCount === 0) {
            return {
                kind: 'solid', count: 1,
                variant: SOLID_VARIANTS[
                    Math.floor(this._rng() * SOLID_VARIANTS.length)],
            };
        }
        const kind = this._rng() < CFG.solidChance ? 'solid' : 'liquid';
        // Duas faixas só com DDA mais alto; nunca as três.
        const twoChance = kind === 'solid'
            ? (tier >= 3 ? 0.3 : 0)
            : (tier >= 2 ? 0.35 : 0);
        const two = this._rng() < twoChance;
        const variants = kind === 'solid' ? SOLID_VARIANTS : LIQUID_VARIANTS;
        return {
            kind, count: two ? 2 : 1,
            variant: variants[Math.floor(this._rng() * variants.length)],
        };
    }

    _tryStartWarning(player, speed) {
        const playerZ = player.position.z;
        const reaction = incomingReaction(speed);
        // Longe da fronteira: o evento inteiro + recuperação
        // cabem na fase atual (sem surpresa na troca).
        if (this._gm.phaseTimeRemaining
            < INCOMING.reactionSeconds + 3.2) {
            this._nextWarningZ = playerZ + 40;
            return;
        }
        let candidate = this._forced;
        if (!candidate) candidate = this._candidate(this._gm.vars.difficultyTier);
        const { obstacles, knownUntilZ } = this.obstacleProvider
            ? this.obstacleProvider()
            : { obstacles: [], knownUntilZ: Infinity };
        // Procura um cruzamento justo adiando o aviso em passos
        // e testando as combinações de faixa do tamanho sorteado
        // (ordem embaralhada pelo RNG): adiar/trocar de faixa é
        // sempre preferível a fechar a saída do jogador.
        const laneOptions = candidate.lanes
            ? [candidate.lanes]
            : (candidate.count === 2 ? [[0, 1], [1, 2]] : [[0], [1], [2]])
                .sort(() => this._rng() - 0.5);
        for (let delay = 0; delay <= 48; delay += 4) {
            // O evento inteiro + recuperação cabem na fase.
            if (this._gm.phaseTimeRemaining
                < delay / speed + INCOMING.reactionSeconds + 3.2) break;
            const crossZ = playerZ + delay + reaction.totalDistance;
            for (const lanes of laneOptions) {
                if (this._forced || isCrossingFair({
                    crossZ, lanes, obstacles, knownUntilZ,
                })) {
                    if (delay > 0) {
                        this._nextWarningZ = playerZ + delay;
                        return;
                    }
                    this._beginWarning(
                        { ...candidate, lanes }, player, speed, crossZ);
                    return;
                }
            }
        }
        this._nextWarningZ = playerZ + 16;
    }

    _beginWarning(candidate, player, speed, crossZ) {
        this._forced = null;
        this._phase = 'warning';
        this._kind = candidate.kind;
        this._lanes = candidate.lanes;
        this._variant = candidate.variant
            || (candidate.kind === 'solid' ? 'meat' : 'juice');
        this._speedAtWarn = speed;
        this._warnStartZ = player.position.z;
        this._lastPlayerZ = player.position.z;
        this._crossZ = crossZ;
        this._passed = false;
        this._passedThrough = false;
        this._rel = -CFG.startBehindMeters;
        const first = this._eventCount === 0;
        this._eventCount++;
        // Seta por tipo: sólido laranja com "!", líquido azul
        // com gota — contraste nos dois chãos (língua rosa da
        // Boca e túnel vermelho do Esôfago).
        for (const arrow of this._arrowSlots) {
            arrow.material.map = getWarningArrowTexture(this._kind);
            arrow.material.needsUpdate = true;
        }
        this._updateWarningVisuals(player, 0);
        this.onWarning?.(this._kind, first);
    }

    _beginApproach(player) {
        this._phase = 'approach';
        this._approachStartZ = player.position.z;
        const def = INCOMING_FOOD_MAPS[this._variant];
        this._lanes.forEach((laneIdx, slot) => {
            const { sprite, shadow, aabb } = this._foodSlots[slot];
            sprite.material.map = getIncomingFoodTexture(this._variant);
            sprite.material.opacity = 1;
            sprite.scale.set(def.spriteW, def.spriteH, 1);
            sprite.visible = true;
            shadow.visible = true;
            aabb.hh = def.spriteH / 2;
            aabb.hw = INCOMING.laneHalfWidth;
        });
        this.onApproach?.(this._kind);
    }

    _finish(player) {
        const tier = this._gm.vars.difficultyTier;
        const gap = CFG.baseGapMeters - tier * CFG.gapPerTierMeters
            + this._rng() * CFG.gapJitterMeters;
        this._nextWarningZ = player.position.z + gap;
        this.cancel();
    }

    // ─── Update (só em PLAYING; pausa congela, como o resto) ───
    update(dt, player) {
        if (this._gm.state !== GameState.PLAYING) return;
        const playerZ = player.position.z;
        this._lastPlayerZ = playerZ;
        const speed = this._gm.vars.effectiveSpeed;

        if (this._phase === 'idle') {
            if (CFG.biomes.includes(this._gm.biome)
                && playerZ >= this._nextWarningZ
                && playerZ >= this._biomeStartZ + 30) {
                this._tryStartWarning(player, speed);
            }
            return;
        }

        if (this._phase === 'warning') {
            const progress = playerZ - this._warnStartZ;
            const warnDist = this._speedAtWarn * INCOMING.warningSeconds;
            this._updateWarningVisuals(player, progress / warnDist);
            if (progress >= warnDist) this._beginApproach(player);
            return;
        }

        // approach: posição relativa por DISTÂNCIA do grão desde
        // a entrada — mesmo cruzamento em 20 ou 120 FPS.
        const travelled = playerZ - this._approachStartZ;
        this._rel = -CFG.startBehindMeters
            + travelled * (CFG.relativeSpeed / this._speedAtWarn);
        this._updateWarningVisuals(player, 1);
        this._updateFoodVisuals(player);

        // Colisão em coordenadas de pista (player.collidesAABB),
        // igual aos obstáculos fixos: curva/morro não mudam a regra.
        if (!this._passedThrough
            && Math.abs(this._rel) < 0.4 + INCOMING.depthHalf) {
            for (let slot = 0; slot < this._lanes.length; slot++) {
                if (player.collidesAABB(this._foodSlots[slot].aabb)) {
                    const absorbed = this.onHit
                        ? this.onHit(this._kind) : false;
                    if (absorbed) {
                        this._passedThrough = true;
                    } else {
                        this.cancel();
                    }
                    return;
                }
            }
        }
        if (!this._passed && this._rel >= 0) {
            this._passed = true;
            this.onPass?.(this._kind);
            if (this._effects) {
                const pos = this._foodSlots[0].sprite.position;
                if (this._kind === 'liquid') {
                    this._effects.splash(pos, 'drop', 10, 1.1);
                }
            }
        }
        if (this._rel > 16) this._finish(player);
    }

    _updateWarningVisuals(player, warnFrac) {
        // Piscada determinística por DISTÂNCIA desde o aviso
        // (nunca por frame): ciclo de ~0,45 s na velocidade do
        // aviso, acesa a maior parte do ciclo e apagando breve,
        // mais urgente conforme o alimento se aproxima. A seta
        // flutua sobre a faixa ocupada, ~3,0 m à frente do grão, sobre a faixa,
        // apontando para a frente — sentido em que o alimento
        // vem de trás ultrapassando; perto o bastante para ler
        // a faixa, sem esconder o grão nem o caminho, sobe e
        // desce de leve no mesmo ciclo e some quando o alimento
        // já cruzou (aí quem avisa é o próprio alimento à frente).
        const travelled = player.position.z - this._warnStartZ;
        const cycle = (travelled / Math.max(1, this._speedAtWarn)) / 0.45;
        const phase = cycle - Math.floor(cycle);
        // Acesa 65% do ciclo, apaga suave nos 35% restantes.
        const blink = phase < 0.65
            ? 1 : Math.max(0.12, 1 - (phase - 0.65) / 0.35 * 1.6);
        const urgency = 0.85 + 0.15 * Math.min(1, warnFrac);
        const bob = Math.sin(cycle * Math.PI * 2) * 0.08;
        const crossed = this._phase === 'approach' && this._rel > 1.2;
        this._arrowSlots.forEach((arrow, slot) => {
            const laneIdx = this._lanes[slot];
            if (laneIdx === undefined || crossed) {
                arrow.visible = false;
                return;
            }
            const z = player.position.z + 3.0;
            const x = trackCenterX(z) + LANES_X[laneIdx];
            const y = trackElevationY(z) + 1.95 + bob;
            arrow.visible = true;
            arrow.position.set(x, y, z);
            const scale = (1.22 + 0.14 * blink) * urgency;
            arrow.scale.set(scale * 0.82, scale, 1);
            arrow.material.opacity = blink;
        });
    }

    _updateFoodVisuals(player) {
        const foodZ = player.position.z + this._rel;
        const def = INCOMING_FOOD_MAPS[this._variant];
        // Entrada em primeiro plano: cresce até o tamanho de
        // colisão antes de chegar ao grão (nunca maior que o
        // AABB no cruzamento, nunca cortina no plano da câmera).
        const entry = 0.55 + 0.45 * smooth(
            (this._rel + CFG.startBehindMeters) / 2.6);
        this._lanes.forEach((laneIdx, slot) => {
            const { sprite, shadow, aabb } = this._foodSlots[slot];
            const x = trackCenterX(foodZ) + LANES_X[laneIdx];
            const groundY = trackElevationY(foodZ);
            const centerY = def.spriteH / 2;
            sprite.position.set(x, groundY + centerY, foodZ);
            sprite.scale.set(
                def.spriteW * entry, def.spriteH * entry, 1);
            // Balanço de rolagem contido: topo/fundo desenhados
            // continuam os da colisão no cruzamento.
            sprite.material.rotation = this._kind === 'solid'
                ? Math.sin(this._rel * 1.6) * 0.06 : 0;
            sprite.material.opacity = 0.92;
            shadow.position.set(x, groundY + 0.06, foodZ);
            shadow.rotation.x = -Math.PI / 2
                - Math.atan(trackSlopeY(foodZ));
            shadow.scale.set(entry, entry * 0.55, 1);
            shadow.material.opacity = 0.34 * entry;
            aabb.x = x;
            aabb.y = groundY + centerY;
            aabb.z = foodZ;
        });
    }
}
