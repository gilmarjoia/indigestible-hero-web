/**
 * IncomingFood.js — Alimentos que vêm POR TRÁS (2026-12-24)
 *
 * Ideia do Gilmar: a pessoa continua comendo enquanto o grão
 * corre; de vez em quando um alimento sólido ou um gole de
 * líquido vem por trás, ultrapassa o grão pela pista e o
 * jogador desvia. Mora na Boca e no Esôfago, onde a comida de
 * verdade desceria; do Estômago em diante não acontece.
 *
 * AVISO É O CORAÇÃO DA MECÂNICA: 1,8 s de faixa(s) destacada(s)
 * no chão (tira + setas apontando para a frente, na cor do tipo)
 * mais som de mastigada/gole ANTES de o alimento entrar em cena.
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
import { getIncomingFoodTexture } from '../sprites/index.js';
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

        this._buildVisuals(scene);
    }

    // ─── Visuais ───────────────────────────────────────────────
    _buildVisuals(scene) {
        // Tiras de aviso por faixa ocupada (até 2): segmentos de
        // chão seguindo o traçado + setas apontando para a frente.
        this._stripGeo = new THREE.PlaneGeometry(1.64, 2.3);
        this._stripGeo.rotateX(-Math.PI / 2);
        const chev = new THREE.BufferGeometry();
        chev.setAttribute('position', new THREE.BufferAttribute(
            new Float32Array([
                -0.4, 0, -0.45, 0.4, 0, -0.45, 0, 0, 0.5,
            ]), 3));
        chev.computeVertexNormals();
        this._chevronGeo = chev;

        this._warningSlots = [];
        for (let slot = 0; slot < 2; slot++) {
            const segments = [];
            for (let i = 0; i < 9; i++) {
                const strip = new THREE.Mesh(this._stripGeo,
                    new THREE.MeshBasicMaterial({
                        color: 0xFF2E4C, transparent: true, opacity: 0,
                        depthWrite: false, side: THREE.DoubleSide,
                    }));
                const arrow = new THREE.Mesh(this._chevronGeo,
                    new THREE.MeshBasicMaterial({
                        color: 0xFFF3B0, transparent: true, opacity: 0,
                        depthWrite: false, side: THREE.DoubleSide,
                    }));
                strip.visible = arrow.visible = false;
                strip.renderOrder = 2;
                arrow.renderOrder = 3;
                scene.add(strip, arrow);
                segments.push({ strip, arrow });
            }
            this._warningSlots.push(segments);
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
        for (const segments of this._warningSlots) {
            for (const { strip, arrow } of segments) {
                strip.visible = arrow.visible = false;
            }
        }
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
        this._crossZ = crossZ;
        this._passed = false;
        this._passedThrough = false;
        this._rel = -CFG.startBehindMeters;
        const first = this._eventCount === 0;
        this._eventCount++;
        // Cor do aviso por tipo, com contraste nos dois chãos:
        // sólido laranja com seta vinho (vermelho sumia na
        // língua rosa da Boca), líquido azul com seta branca.
        const stripColor = this._kind === 'solid' ? 0xFF8A00 : 0x1E9BE0;
        const arrowColor = this._kind === 'solid' ? 0x7A0C1E : 0xFFFFFF;
        for (const segments of this._warningSlots) {
            for (const { strip, arrow } of segments) {
                strip.material.color.setHex(stripColor);
                arrow.material.color.setHex(arrowColor);
            }
        }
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
        // Pulso por distância percorrida (determinístico), mais
        // forte conforme o alimento se aproxima.
        const pulse = 0.5 + 0.5 * Math.sin(
            (player.position.z - this._warnStartZ) * 1.35);
        const stripOpacity = 0.36 + 0.24 * pulse + 0.14 * warnFrac;
        const arrowOpacity = 0.55 + 0.40 * pulse;
        this._warningSlots.forEach((segments, slot) => {
            const laneIdx = this._lanes[slot];
            segments.forEach(({ strip, arrow }, i) => {
                if (laneIdx === undefined) {
                    strip.visible = arrow.visible = false;
                    return;
                }
                const z = player.position.z - 3 + i * 2.25;
                const x = trackCenterX(z) + LANES_X[laneIdx];
                const y = trackElevationY(z);
                const yaw = trackHeading(z);
                const pitch = -Math.atan(trackSlopeY(z));
                strip.visible = arrow.visible = true;
                strip.position.set(x, y + 0.07, z);
                strip.rotation.set(pitch, yaw, 0, 'YXZ');
                strip.material.opacity = stripOpacity;
                arrow.position.set(x, y + 0.09, z);
                arrow.rotation.set(pitch, yaw, 0, 'YXZ');
                arrow.material.opacity = arrowOpacity;
            });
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
