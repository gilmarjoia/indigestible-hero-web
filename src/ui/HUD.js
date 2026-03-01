/**
 * HUD.js — DOM-based heads-up display
 * Never touches the render loop — only updates on game events.
 */
import { GameState } from '../core/GameManager.js';

export class HUD {
    constructor(gm) {
        this.gm = gm;
        this._hud = document.getElementById('hud');
        this._coins = document.getElementById('coin-count');
        this._distance = document.getElementById('distance-count');
        this._score = document.getElementById('score-count');
        this._phase = document.getElementById('phase-badge');

        gm.on('biomeChange', ({ label }) => {
            this._phase.textContent = label;
            this._phase.style.animation = 'none';
            void this._phase.offsetWidth; // force reflow
            this._phase.style.animation = '';
        });
    }

    show() { this._hud.classList.remove('hidden'); }
    hide() { this._hud.classList.add('hidden'); }

    /** Call once per game-tick (batched, no GC). */
    tick() {
        if (this.gm.state !== GameState.PLAYING) return;
        const v = this.gm.vars;
        this._coins.textContent = v.coinsCollected;
        this._distance.textContent = Math.floor(v.distanceTravelled);
        this._score.textContent = v.score;
    }
}
