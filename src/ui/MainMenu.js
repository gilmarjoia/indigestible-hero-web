/**
 * MainMenu.js — Title screen with tap-to-start
 */
export class MainMenu {
    constructor(gm) {
        this._el = document.getElementById('main-menu');
        this._btnStart = document.getElementById('btn-start');

        this._btnStart.addEventListener('click', () => {
            this._hide(() => gm.startGame());
        });
        this._btnStart.addEventListener('touchend', e => {
            e.preventDefault();
            this._hide(() => gm.startGame());
        });
    }

    show() { this._el.classList.remove('fade-out'); }

    _hide(cb) {
        this._el.classList.add('fade-out');
        setTimeout(() => {
            this._el.style.display = 'none';
            cb?.();
        }, 500);
    }
}
