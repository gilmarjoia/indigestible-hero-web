/**
 * GameOverScreen.js — Tela de morte/vitória em pixel art
 *
 * O emoji de morte foi substituído pelo GRÃO 3D (canvas):
 * na morte, a pose achatada da animação de derrota; na vitória,
 * o grão sorrindo de frente. As mensagens
 * continuam sendo sorteadas (texto, sem emoji).
 */
import { SaveManager } from '../core/SaveManager.js';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { drawCorn3DPreview } from '../player/CornPreview.js';
import { t, tList, onLanguageChange } from '../i18n.js';

// Mensagens sorteadas de morte/vitória vivem no i18n
// (deathMsgs/winMsgs nos três idiomas).

export class GameOverScreen {
    constructor(gm) {
        this._el = document.getElementById('game-over');
        this._corn = document.getElementById('death-corn');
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

        gm.on('playerDead', ({ score, coins, distance, devTest }) => {
            // Único lugar onde a partida é registrada no save: uma vez
            // por morte, sem duplicar (main.js não registra nada).
            // Corrida de teste do desenvolvedor NÃO grava: recorde,
            // moedas e total de corridas ficam como estavam.
            const save = devTest
                ? { ...SaveManager.load(), isNewBestDistance: false, isNewBestScore: false }
                : SaveManager.recordRun({ distance, coins, score });
            this._populate(score, coins, distance, save, 'dead');
            this.show();
        });

        // Idioma trocado com a tela aberta: mesmos números e
        // mesma mensagem sorteada, texto no idioma novo.
        onLanguageChange(() => {
            if (this._last && !this._el.classList.contains('hidden')) {
                const { score, coins, distance, save, mode, msgIndex } = this._last;
                this._populate(score, coins, distance, save, mode, msgIndex);
            }
        });

        gm.on('playerWon', ({ score, coins, distance, devTest }) => {
            // Vitória também registra a partida (mesmo save, um só lugar
            // por fim de jogo — morte OU vitória, nunca os dois).
            // Vitória em modo teste idem: nada grava no save.
            const save = devTest
                ? { ...SaveManager.load(), isNewBestDistance: false, isNewBestScore: false }
                : SaveManager.recordRun({ distance, coins, score });
            this._populate(score, coins, distance, save, 'won');
            this.show();
        });
    }

    _populate(score, coins, distance, save, mode = 'dead', msgIndex = null) {
        const msgs = tList(mode === 'won' ? 'winMsgs' : 'deathMsgs');
        const idx = msgIndex ?? Math.floor(Math.random() * msgs.length);
        this._last = { score, coins, distance, save, mode, msgIndex: idx };
        this._msg.textContent = msgs[idx % msgs.length];
        // Grão 3D: achatado na derrota, sorrindo na vitória.
        if (this._corn) {
            drawCorn3DPreview(this._corn,
                GAME_CONFIG.selectedCharacterId, GAME_CONFIG.selectedAccessoryId,
                mode === 'won' ? 'idle' : 'dead', 0.6);
        }
        // Título verde na vitória, vermelho na morte (ver style.css).
        this._msg.classList.toggle('win', mode === 'won');
        // Na vitória o botão convida a jogar de novo, não a "tentar de novo".
        if (this._btnRestart) {
            this._btnRestart.textContent = t(mode === 'won' ? 'go.playAgain' : 'go.retry');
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
    }

    hide() {
        this._el.classList.add('hidden');
    }
}
