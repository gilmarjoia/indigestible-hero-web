/**
 * GameManager.js — Global game state machine and phase sequencing
 *
 * States:  MENU → PLAYING → DEAD → MENU
 * Phases:  ESOFAGO → ESTOMAGO → INTESTINO_DELGADO → INTESTINO_GROSSO
 *          (each phase lasts PHASE_DURATION seconds)
 */
import { VariableManager } from './VariableManager.js';

export const GameState = Object.freeze({
    MENU: 'MENU',
    PLAYING: 'PLAYING',
    DEAD: 'DEAD',
    PAUSED: 'PAUSED',
});

export const Biome = Object.freeze({
    ESOFAGO: 'esofago',
    ESTOMAGO: 'estomago',
    INTESTINO_DELGADO: 'intestino_delgado',
    INTESTINO_GROSSO: 'intestino_grosso',
});

const BIOME_SEQUENCE = [
    Biome.ESOFAGO,
    Biome.ESTOMAGO,
    Biome.INTESTINO_DELGADO,
    Biome.INTESTINO_GROSSO,
];

const BIOME_LABELS = {
    [Biome.ESOFAGO]: 'ESÔFAGO',
    [Biome.ESTOMAGO]: 'ESTÔMAGO',
    [Biome.INTESTINO_DELGADO]: 'INTESTINO DELGADO',
    [Biome.INTESTINO_GROSSO]: 'INTESTINO GROSSO',
};

// Fog / ambient colors per biome
export const BIOME_COLORS = {
    [Biome.ESOFAGO]: { fog: 0x8b2d2d, ambient: 0xff7043 },
    [Biome.ESTOMAGO]: { fog: 0x4a2020, ambient: 0xff5722 },
    [Biome.INTESTINO_DELGADO]: { fog: 0x1a3a2a, ambient: 0x66bb6a },
    [Biome.INTESTINO_GROSSO]: { fog: 0x2a1a0a, ambient: 0xa5d6a7 },
};

const PHASE_DURATION = 30; // seconds per biome

export class GameManager {
    constructor() {
        this.state = GameState.MENU;
        this.biome = Biome.ESOFAGO;
        this._biomeIdx = 0;
        this._phaseTimer = 0;
        this.vars = new VariableManager();
        this._listeners = {};
    }

    /** Simple event emitter */
    on(event, fn) {
        (this._listeners[event] = this._listeners[event] || []).push(fn);
    }
    _emit(event, data) {
        (this._listeners[event] || []).forEach(fn => fn(data));
    }

    startGame() {
        this.state = GameState.PLAYING;
        this._biomeIdx = 0;
        this._phaseTimer = 0;
        this.biome = BIOME_SEQUENCE[0];
        this.vars.reset();
        this._emit('stateChange', this.state);
        this._emit('biomeChange', { biome: this.biome, label: BIOME_LABELS[this.biome] });
    }

    onPlayerDead() {
        if (this.state !== GameState.PLAYING) return;
        this.state = GameState.DEAD;
        this._emit('stateChange', this.state);
        this._emit('playerDead', {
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
            this.state = GameState.PAUSED;
        } else if (this.state === GameState.PAUSED) {
            this.state = GameState.PLAYING;
        }
        this._emit('stateChange', this.state);
    }

    update(dt) {
        if (this.state !== GameState.PLAYING) return;

        this.vars.update(dt);

        // Phase / biome sequencing
        this._phaseTimer += dt;
        if (this._phaseTimer >= PHASE_DURATION) {
            this._phaseTimer = 0;
            this._advanceBiome();
        }
    }

    _advanceBiome() {
        if (this._biomeIdx < BIOME_SEQUENCE.length - 1) {
            this._biomeIdx++;
            this.biome = BIOME_SEQUENCE[this._biomeIdx];
            this._emit('biomeChange', { biome: this.biome, label: BIOME_LABELS[this.biome] });
        }
        // At last biome — keep running there indefinitely
    }

    getBiomeLabel() {
        return BIOME_LABELS[this.biome];
    }
}
