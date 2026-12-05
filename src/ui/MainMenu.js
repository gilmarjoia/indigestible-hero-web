/**
 * MainMenu.js — Title screen with tap-to-start
 */
import { SaveManager } from '../core/SaveManager.js';

export class MainMenu {
    constructor(gm) {
        this._el = document.getElementById('main-menu');
        this._btnStart = document.getElementById('btn-start');
        this._bestDistance = document.getElementById('best-distance');
        this._bestScore = document.getElementById('best-score');

        this._btnStart.addEventListener('click', () => {
            this._hide(() => gm.startGame());
        });
        this._btnStart.addEventListener('touchend', e => {
            e.preventDefault();
            this._hide(() => gm.startGame());
        });

        this._refreshRecords();
    }

    show() {
        this._el.classList.remove('fade-out');
        this._el.style.display = '';
        this._refreshRecords();
    }

    /** Mostra o recorde salvo (0m / 0 quando ainda não há partida). */
    _refreshRecords() {
        const save = SaveManager.load();
        if (this._bestDistance) this._bestDistance.textContent = `${save.bestDistance}m`;
        if (this._bestScore) this._bestScore.textContent = `${save.bestScore}`;
    }

    _hide(cb) {
        this._el.classList.add('fade-out');
        setTimeout(() => {
            this._el.style.display = 'none';
            cb?.();
        }, 500);
    }
}
