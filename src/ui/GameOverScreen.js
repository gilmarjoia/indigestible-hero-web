/**
 * GameOverScreen.js — Comic death screen with slapstick messages
 */
const DEATH_MSGS = [
    { emoji: '💥', text: 'YOU WERE DIGESTED!' },
    { emoji: '🧪', text: 'ACID WINS AGAIN!' },
    { emoji: '🦠', text: 'BACTERIA GOT YA!' },
    { emoji: '💨', text: 'BLOWN AWAY BY GAS!' },
    { emoji: '🫀', text: 'PERISTALTISM PREVAILS!' },
    { emoji: '😵', text: 'CRUSHED BY VILLI!' },
    { emoji: '🌽', text: 'THE CORN HAS FALLEN!' },
];

export class GameOverScreen {
    constructor(gm) {
        this._el = document.getElementById('game-over');
        this._emoji = document.getElementById('death-emoji');
        this._msg = document.getElementById('death-msg');
        this._goDistance = document.getElementById('go-distance');
        this._goCoins = document.getElementById('go-coins');
        this._goScore = document.getElementById('go-score');
        this._btnRestart = document.getElementById('btn-restart');

        this._btnRestart.addEventListener('click', () => {
            this.hide();
            gm.restartGame();
        });

        gm.on('playerDead', ({ score, coins, distance }) => {
            this._populate(score, coins, distance);
            this.show();
        });
    }

    _populate(score, coins, distance) {
        const pick = DEATH_MSGS[Math.floor(Math.random() * DEATH_MSGS.length)];
        this._emoji.textContent = pick.emoji;
        this._msg.textContent = pick.text;
        this._goDistance.textContent = `${distance}m`;
        this._goCoins.textContent = coins;
        this._goScore.textContent = score;
    }

    show() {
        this._el.classList.remove('hidden');
        // Re-trigger death emoji animation
        this._emoji.style.animation = 'none';
        void this._emoji.offsetWidth;
        this._emoji.style.animation = '';
    }

    hide() {
        this._el.classList.add('hidden');
    }
}
