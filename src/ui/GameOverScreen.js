/**
 * GameOverScreen.js — Comic death screen with slapstick messages
 */
import { SaveManager } from '../core/SaveManager.js';

const DEATH_MSGS = [
    { emoji: '💥', text: 'YOU WERE DIGESTED!' },
    { emoji: '🧪', text: 'ACID WINS AGAIN!' },
    { emoji: '🦠', text: 'BACTERIA GOT YA!' },
    { emoji: '💨', text: 'BLOWN AWAY BY GAS!' },
    { emoji: '🫀', text: 'PERISTALTISM PREVAILS!' },
    { emoji: '😵', text: 'CRUSHED BY VILLI!' },
    { emoji: '🌽', text: 'THE CORN HAS FALLEN!' },
];

// Tela de vitória reaproveita a mesma tela de game over (mesmo elemento,
// mesmos recordes) — só muda emoji, mensagem e o texto do botão.
const WIN_MSGS = [
    { emoji: '🏆', text: 'VOCÊ ESCAPOU!' },
    { emoji: '🌽', text: 'O MILHO VENCEU!' },
    { emoji: '🎉', text: 'JORNADA COMPLETA!' },
];

export class GameOverScreen {
    constructor(gm) {
        this._el = document.getElementById('game-over');
        this._emoji = document.getElementById('death-emoji');
        this._msg = document.getElementById('death-msg');
        this._goDistance = document.getElementById('go-distance');
        this._goCoins = document.getElementById('go-coins');
        this._goScore = document.getElementById('go-score');
        this._goBestDistance = document.getElementById('go-best-distance');
        this._goBestScore = document.getElementById('go-best-score');
        this._goTotalCoins = document.getElementById('go-total-coins');
        this._goNewRecord = document.getElementById('go-new-record');
        this._btnRestart = document.getElementById('btn-restart');

        this._btnRestart.addEventListener('click', () => {
            this.hide();
            gm.restartGame();
        });

        gm.on('playerDead', ({ score, coins, distance }) => {
            // Único lugar onde a partida é registrada no save: uma vez
            // por morte, sem duplicar (main.js não registra nada).
            const save = SaveManager.recordRun({ distance, coins, score });
            this._populate(score, coins, distance, save, 'dead');
            this.show();
        });

        gm.on('playerWon', ({ score, coins, distance }) => {
            // Vitória também registra a partida (mesmo save, um só lugar
            // por fim de jogo — morte OU vitória, nunca os dois).
            const save = SaveManager.recordRun({ distance, coins, score });
            this._populate(score, coins, distance, save, 'won');
            this.show();
        });
    }

    _populate(score, coins, distance, save, mode = 'dead') {
        const msgs = mode === 'won' ? WIN_MSGS : DEATH_MSGS;
        const pick = msgs[Math.floor(Math.random() * msgs.length)];
        this._emoji.textContent = pick.emoji;
        this._msg.textContent = pick.text;
        // Título verde na vitória, vermelho na morte (ver style.css).
        this._msg.classList.toggle('win', mode === 'won');
        // Na vitória o botão convida a jogar de novo, não a "tentar de novo".
        if (this._btnRestart) {
            this._btnRestart.textContent = mode === 'won' ? 'JOGAR NOVAMENTE!' : 'TRY AGAIN!';
        }
        this._goDistance.textContent = `${distance}m`;
        this._goCoins.textContent = coins;
        this._goScore.textContent = score;

        if (save) {
            if (this._goBestDistance) this._goBestDistance.textContent = `${save.bestDistance}m`;
            if (this._goBestScore) this._goBestScore.textContent = `${save.bestScore}`;
            if (this._goTotalCoins) this._goTotalCoins.textContent = `${save.totalCoins}`;
            const isRecord = save.isNewBestDistance || save.isNewBestScore;
            if (this._goNewRecord) this._goNewRecord.classList.toggle('hidden', !isRecord);
        }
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
