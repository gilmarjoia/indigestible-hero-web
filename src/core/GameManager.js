/**
 * GameManager.js — Global game state machine and phase sequencing
 *
 * States:  MENU → PLAYING → DEAD → MENU
 *          MENU → PLAYING → WON  → MENU   (vitória: completou a última fase)
 * Phases:  BOCA → ESOFAGO → ESTOMAGO → INTESTINO_DELGADO → INTESTINO_GROSSO
 *          → SAIDA (a 'saida' é a fase final: ao terminar o tempo dela, o
 *          jogador vence — antes o jogo ficava para sempre no último bioma).
 *
 * A sequência e a duração de cada fase vivem em GameConfig (biomeSequence
 * e biomes[].durationSeconds) — não há mais PHASE_DURATION fixo.
 * Vitória: novo estado GameState.WON + evento 'playerWon' (mesmo formato
 * de dados de 'playerDead': { score, coins, distance }). O GameOverScreen
 * escuta 'playerWon' e mostra a tela de vitória reaproveitando a mesma
 * tela de game over (modo 'won').
 */
import { VariableManager } from './VariableManager.js';
import { BIOME_COLORS, BIOME_LABELS, GAME_CONFIG, getBiomeConfig } from '../config/GameConfig.js';

// Re-export para compatibilidade: SceneManager importa BIOME_COLORS daqui.
export { BIOME_COLORS };

export const GameState = Object.freeze({
    MENU: 'MENU',
    PLAYING: 'PLAYING',
    DEAD: 'DEAD',
    PAUSED: 'PAUSED',
    WON: 'WON',
});

export const Biome = Object.freeze({
    BOCA: 'boca',
    ESOFAGO: 'esofago',
    ESTOMAGO: 'estomago',
    INTESTINO_DELGADO: 'intestino_delgado',
    INTESTINO_GROSSO: 'intestino_grosso',
    SAIDA: 'saida',
});

// Sequência e durações vivem em src/config/GameConfig.js — não duplicar.
const BIOME_SEQUENCE = GAME_CONFIG.biomeSequence;

export class GameManager {
    constructor() {
        this.state = GameState.MENU;
        this.biome = BIOME_SEQUENCE[0];
        this._biomeIdx = 0;
        this._phaseTimer = 0;
        this.vars = new VariableManager();
        this._listeners = {};
        // Modo teste do desenvolvedor (src/devMode.js): ligado
        // só pela flag escondida dele. devTest = flag atual;
        // runDevTest = a corrida em curso é de teste (gruda se
        // ele ligar no meio — recorde/moedas dela não gravam).
        this.devTest = false;
        this.devStartIndex = 0;
        this.runDevTest = false;
    }

    /** Simple event emitter */
    on(event, fn) {
        (this._listeners[event] = this._listeners[event] || []).push(fn);
    }
    _emit(event, data, extra) {
        (this._listeners[event] || []).forEach(fn => fn(data, extra));
    }

    /**
     * Troca de estado emitindo (novoEstado, estadoAnterior).
     * Quem escuta PRECISA do anterior para distinguir corrida NOVA
     * (MENU/DEAD/WON → PLAYING, com reset completo) de RETOMADA de
     * pausa (PAUSED → PLAYING, continua de onde parou, sem reset).
     */
    _setState(next) {
        const prev = this.state;
        this.state = next;
        this._emit('stateChange', next, prev);
        return prev;
    }

    /** Duração da fase atual, em segundos (lida do GameConfig). */
    getPhaseDuration() {
        return getBiomeConfig(this.biome)?.durationSeconds ?? 30;
    }

    /** Tempo restante da fase atual (s) — usado para PREPARAR a
     * transição (pré-ativar o próximo bioma à frente) antes da
     * fronteira, em vez de trocar o cenário de corte seco. */
    get phaseTimeRemaining() {
        return Math.max(0, this.getPhaseDuration() - this._phaseTimer);
    }

    /** Próximo bioma da sequência, ou null na última fase. */
    get nextBiome() {
        return BIOME_SEQUENCE[this._biomeIdx + 1] ?? null;
    }

    /** Progresso total da jornada, 0–1 (para a barra do HUD). */
    getJourneyFraction() {
        const total = BIOME_SEQUENCE.length;
        const phaseFrac = Math.min(1, this._phaseTimer / this.getPhaseDuration());
        return Math.min(1, Math.max(0, (this._biomeIdx + phaseFrac) / total));
    }

    /** Progresso da jornada: { index (0-based), total, label, description, nextLabel } */
    getJourneyProgress() {
        const total = BIOME_SEQUENCE.length;
        const next = BIOME_SEQUENCE[this._biomeIdx + 1];
        return {
            index: this._biomeIdx,
            total,
            label: BIOME_LABELS[this.biome],
            description: getBiomeConfig(this.biome)?.description ?? '',
            nextLabel: next ? BIOME_LABELS[next] : null,
        };
    }

    _emitBiomeChange(prevBiome = null) {
        this._emit('biomeChange', {
            biome: this.biome,
            prevBiome,
            label: BIOME_LABELS[this.biome],
            description: getBiomeConfig(this.biome)?.description ?? '',
            ...this.getJourneyProgress(),
        });
    }

    startGame() {
        // Modo teste pode começar direto numa fase avançada
        // (devStartIndex); fora dele é sempre a Boca, como antes.
        const startIdx = this.devTest
            ? Math.max(0, Math.min(BIOME_SEQUENCE.length - 1,
                this.devStartIndex | 0))
            : 0;
        this._biomeIdx = startIdx;
        this._phaseTimer = 0;
        this.biome = BIOME_SEQUENCE[startIdx];
        this.runDevTest = this.devTest;
        this.vars.reset();
        if (startIdx > 0) {
            // Velocidade da fase como se ele tivesse chegado lá
            // jogando: relógio da rampa adiantado pelas durações
            // anteriores. Distância/pontos da corrida começam do
            // zero (é teste de ambiente, não recorde).
            const elapsed = BIOME_SEQUENCE.slice(0, startIdx)
                .reduce((sum, b) =>
                    sum + (getBiomeConfig(b)?.durationSeconds ?? 30), 0);
            this.vars.timeSurvived = elapsed;
            this.vars.peristaticSpeed =
                Math.min(8 + (elapsed / 120) * 14, 22);
        }
        this._setState(GameState.PLAYING);
        this._emitBiomeChange();
    }

    onPlayerDead() {
        if (this.state !== GameState.PLAYING) return;
        this._setState(GameState.DEAD);
        this._emit('playerDead', {
            devTest: this.runDevTest,
            score: this.vars.score,
            coins: this.vars.coinsCollected,
            distance: Math.floor(this.vars.distanceTravelled),
        });
    }

    /** Vitória: o jogador completou a última fase (saida). */
    onPlayerWon() {
        if (this.state !== GameState.PLAYING) return;
        this._setState(GameState.WON);
        this._emit('playerWon', {
            devTest: this.runDevTest,
            score: this.vars.score,
            coins: this.vars.coinsCollected,
            distance: Math.floor(this.vars.distanceTravelled),
        });
    }

    restartGame() {
        this.startGame();
    }

    togglePause() {
        if (this.state === GameState.PLAYING) {
            this._setState(GameState.PAUSED);
        } else if (this.state === GameState.PAUSED) {
            // Retomada: emite (PLAYING, PAUSED) — NÃO é corrida nova,
            // nada de reset de jogador/distância/pontuação/fase aqui
            // nem em quem escuta.
            this._setState(GameState.PLAYING);
        }
        // Fora de PLAYING/PAUSED, pausar não faz nada (sem emitir).
    }

    update(dt) {
        if (this.state !== GameState.PLAYING) return;

        this.vars.update(dt);

        // Phase / biome sequencing — duração lida do GameConfig por fase.
        this._phaseTimer += dt;
        if (this._phaseTimer >= this.getPhaseDuration()) {
            this._phaseTimer = 0;
            this._advanceBiome();
        }
    }

    _advanceBiome() {
        if (this._biomeIdx < BIOME_SEQUENCE.length - 1) {
            const prevBiome = this.biome;
            this._biomeIdx++;
            this.biome = BIOME_SEQUENCE[this._biomeIdx];
            this._emitBiomeChange(prevBiome);
        } else {
            // Última fase concluída — vitória, em vez de ficar nela para sempre.
            this.onPlayerWon();
        }
    }

    getBiomeLabel() {
        return BIOME_LABELS[this.biome];
    }
}
