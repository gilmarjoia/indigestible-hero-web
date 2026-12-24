/**
 * HUD.js — DOM-based heads-up display
 * Never touches the render loop — only updates on game events.
 *
 * Além de moedas/distância/pontuação, mostra o progresso da jornada:
 * 6 bolinhas (uma por fase) + o nome da fase atual e a próxima, e a
 * descrição da fase por alguns segundos a cada troca de bioma.
 */
import { GameState } from '../core/GameManager.js';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { drawMapToCanvas } from '../sprites/index.js';
import { drawCorn3DPreview } from '../player/CornPreview.js';
import { COIN_MAP, OBSTACLE_PALETTE } from '../sprites/obstacles.js';
import { POWERUP_MAPS, POWERUP_IDS } from '../sprites/powerups.js';
import { t, biomeName, biomeHint, onLanguageChange } from '../i18n.js';

export class HUD {
    constructor(gm) {
        this.gm = gm;
        this._hud = document.getElementById('hud');
        this._coins = document.getElementById('coin-count');
        this._distance = document.getElementById('distance-count');
        this._score = document.getElementById('score-count');
        this._phase = document.getElementById('phase-badge');
        this._phaseDesc = document.getElementById('phase-desc');
        this._journeyDots = document.getElementById('journey-dots');
        this._journeyLabel = document.getElementById('journey-label');
        this._journeyFill = document.getElementById('journey-fill');
        this._journeyCorn = document.getElementById('journey-corn');
        this._banner = document.getElementById('phase-banner');
        this._bannerText = document.getElementById('phase-banner-text');
        this._coinsPill = document.getElementById('hud-coins');
        // Timers do HUD (banner/dica) com tempo restante, para
        // congelarem na pausa: nome → { fn, remaining, startedAt, id }.
        this._timers = {};
        this._paused = false;
        this._lastCoins = 0;

        // Ícone da moeda no HUD: sprite pixel da moeda (não emoji).
        const coinIcon = document.getElementById('hud-coin-icon');
        if (coinIcon) {
            drawMapToCanvas(coinIcon, {
                w: COIN_MAP.w, h: COIN_MAP.h, rows: COIN_MAP.rows, palette: OBSTACLE_PALETTE,
            });
        }

        this._buildJourneyDots();
        this._buildPowerUpIndicators();
        this._powerups = null; // PowerUpManager (attachPowerUps)
        this._biome = GAME_CONFIG.biomeSequence[0];
        this._biomeIndex = 0;
        this._phase.textContent = biomeName(this._biome);
        this._updateJourney(0, GAME_CONFIG.biomeSequence.length);

        gm.on('biomeChange', (data) => {
            const { biome, index, total } = data;
            this._biome = biome;
            this._biomeIndex = index;
            const label = biomeName(biome);
            this._phase.textContent = label;
            this._phase.style.animation = 'none';
            void this._phase.offsetWidth; // force reflow
            this._phase.style.animation = '';
            this._updateJourney(index, total);
            this._updateJourneyBar();
            // Um anúncio por vez: primeiro o banner com o nome do
            // bioma; a dica só entra depois que ele sai de cena.
            this._showPhaseBanner(label);
            this._schedulePhaseDescription(biomeHint(biome));
        });

        // Troca de idioma no meio da corrida (opções são do
        // menu, mas a preferência vale na hora): badge, jornada
        // e títulos das bolinhas no idioma novo, sem repetir
        // banner nem dica.
        onLanguageChange(() => {
            this._phase.textContent = biomeName(this._biome);
            this._updateJourney(this._biomeIndex,
                GAME_CONFIG.biomeSequence.length);
            this._buildJourneyDots();
            this._updateJourney(this._biomeIndex,
                GAME_CONFIG.biomeSequence.length);
        });
    }

    /**
     * Indicadores de power-up: um chip por tipo (ícone pixel art
     * da arte conceito + barra de duração + segundos), criado uma
     * vez e só mostrado enquanto o efeito está ativo. Fica na
     * coluna esquerda, abaixo das moedas/distância — não cobre o
     * personagem nem o centro da pista no mobile.
     */
    _buildPowerUpIndicators() {
        this._puChips = {};
        const box = document.getElementById('powerup-indicators');
        if (!box) return;
        for (const id of POWERUP_IDS) {
            const chip = document.createElement('div');
            chip.className = 'pu-chip hidden';
            const icon = document.createElement('canvas');
            icon.width = 24; icon.height = 24;
            icon.className = 'pu-icon';
            drawMapToCanvas(icon, POWERUP_MAPS[id]);
            const barWrap = document.createElement('div');
            barWrap.className = 'pu-bar';
            const fill = document.createElement('div');
            fill.className = 'pu-fill';
            barWrap.appendChild(fill);
            const secs = document.createElement('span');
            secs.className = 'pu-secs';
            chip.append(icon, barWrap, secs);
            box.appendChild(chip);
            this._puChips[id] = { chip, fill, secs };
        }
        this._puToast = document.getElementById('powerup-toast');
        this._speedVignette = document.getElementById('speed-vignette');
    }

    /** Liga o HUD ao PowerUpManager (indicadores + vinheta). */
    attachPowerUps(manager) { this._powerups = manager; }

    /** Toast cartoon de ativação ("ÍMÃ DE MOEDAS!"), some sozinho. */
    showPowerUpToast(label, color) {
        if (!this._puToast) return;
        this._puToast.textContent = `${label}!`;
        this._puToast.style.background =
            `linear-gradient(${color} 55%, ${color} 55%)`;
        this._puToast.classList.remove('hidden', 'pu-toast-out');
        this._puToast.classList.remove('pu-toast-in');
        void this._puToast.offsetWidth;
        this._puToast.classList.add('pu-toast-in');
        this._schedule('puToast', () => {
            this._puToast.classList.add('pu-toast-out');
            this._schedule('puToast', () => {
                this._puToast.classList.add('hidden');
            }, 300);
        }, 1300);
    }

    /** Atualiza chips de duração e a vinheta de velocidade. */
    _updatePowerUps() {
        if (!this._powerups || !this._puChips) return;
        const active = new Map(
            this._powerups.activeList().map(e => [e.id, e]));
        for (const id of POWERUP_IDS) {
            const { chip, fill, secs } = this._puChips[id];
            const entry = active.get(id);
            chip.classList.toggle('hidden', !entry);
            if (!entry) continue;
            chip.style.borderColor = entry.color;
            if (entry.stored) {
                // Segunda Vida guardada: sem contagem, barra cheia.
                fill.style.width = '100%';
                fill.style.background = entry.color;
                secs.textContent = '1';
            } else {
                const frac = Math.max(0, Math.min(1,
                    entry.remaining / entry.duration));
                fill.style.width = `${(frac * 100).toFixed(1)}%`;
                fill.style.background = entry.color;
                secs.textContent = Math.ceil(entry.remaining);
                // Pisca nos últimos 2 s (efeito acabando).
                chip.classList.toggle('pu-ending', entry.remaining < 2);
            }
        }
        if (this._speedVignette) {
            this._speedVignette.classList.toggle('hidden',
                this._powerups.speedMultiplier <= 1);
        }
    }

    /** Uma bolinha por fase da jornada (ordem de GameConfig.biomeSequence). */
    _buildJourneyDots() {
        if (!this._journeyDots) return;
        this._journeyDots.innerHTML = '';
        GAME_CONFIG.biomeSequence.forEach((biomeId) => {
            const dot = document.createElement('span');
            dot.className = 'journey-dot';
            dot.title = biomeName(biomeId);
            this._journeyDots.appendChild(dot);
        });
    }

    /** Atualiza a barra de progresso da jornada (0–100% até a vitória). */
    _updateJourneyBar() {
        const frac = this.gm.getJourneyFraction?.() ?? 0;
        if (this._journeyFill) this._journeyFill.style.width = `${(frac * 100).toFixed(1)}%`;
        if (this._journeyCorn) this._journeyCorn.style.left = `${(frac * 100).toFixed(1)}%`;
    }

    /** Atualiza bolinhas e o texto "Fase X/6 / Próxima: ..." (idioma atual). */
    _updateJourney(index = 0, total = GAME_CONFIG.biomeSequence.length) {
        const nextId = GAME_CONFIG.biomeSequence[index + 1];
        const nextLabel = nextId ? biomeName(nextId) : null;
        if (this._journeyDots) {
            [...this._journeyDots.children].forEach((dot, i) => {
                dot.classList.toggle('done', i < index);
                dot.classList.toggle('current', i === index);
            });
        }
        if (this._journeyLabel) {
            this._journeyLabel.textContent = nextLabel
                ? `${t('hud.phase', { n: index + 1, total })}\n${t('hud.next', { name: nextLabel })}`
                : `${t('hud.phase', { n: index + 1, total })}\n${t('hud.lastPhase')}`;
        }
    }

    /**
     * Agenda um timer nomeado do HUD. Se estiver pausado, ele só
     * começa a contar na retomada; setPaused(true) congela o tempo
     * restante de todos os timers pendentes.
     */
    _schedule(name, fn, delay) {
        this._cancel(name);
        const t = { fn, remaining: delay, startedAt: 0, id: null };
        this._timers[name] = t;
        if (!this._paused) this._arm(name, t);
    }

    _arm(name, t) {
        t.startedAt = performance.now();
        t.id = setTimeout(() => {
            delete this._timers[name];
            t.fn();
        }, t.remaining);
    }

    _cancel(name) {
        const t = this._timers[name];
        if (t) {
            if (t.id) clearTimeout(t.id);
            delete this._timers[name];
        }
    }

    /** Congela/retoma timers e animações CSS do HUD junto com o jogo. */
    setPaused(paused) {
        if (paused === this._paused) return;
        this._paused = paused;
        const now = performance.now();
        for (const [name, t] of Object.entries(this._timers)) {
            if (paused) {
                if (t.id) {
                    clearTimeout(t.id);
                    t.id = null;
                    t.remaining = Math.max(0, t.remaining - (now - t.startedAt));
                }
            } else if (!t.id) {
                this._arm(name, t);
            }
        }
        const playState = paused ? 'paused' : '';
        for (const el of [this._banner, this._phaseDesc, this._coinsPill, this._phase]) {
            if (el) el.style.animationPlayState = playState;
        }
    }

    /**
     * Agenda a dica da fase para DEPOIS do banner do bioma
     * (1,4 s visível + 0,32 s de saída): um anúncio por vez,
     * sem banner, dica e badge competindo no início da fase.
     * A dica fica 3 s e some sozinha.
     */
    _schedulePhaseDescription(description) {
        if (!this._phaseDesc) return;
        this._cancel('desc');
        this._cancel('descDelay');
        this._phaseDesc.classList.add('hidden');
        if (!description) return;
        this._phaseDesc.textContent = description;
        this._schedule('descDelay', () => {
            this._phaseDesc.classList.remove('hidden');
            this._schedule('desc', () => {
                this._phaseDesc.classList.add('hidden');
            }, 3000);
        }, 1750);
    }

    /**
     * Faixa cartoon com o nome do bioma a cada troca de fase:
     * entra quicando, fica ~1,4 s e sai, sem travar o jogo
     * (pointer-events: none no CSS).
     */
    _showPhaseBanner(label) {
        if (!this._banner || !label) return;
        this._cancel('banner');
        this._bannerText.textContent = `${label}!`;
        this._banner.classList.remove('hidden', 'banner-out');
        this._banner.classList.remove('banner-in');
        void this._banner.offsetWidth; // reinicia a animação
        this._banner.classList.add('banner-in');
        this._schedule('banner', () => {
            this._banner.classList.add('banner-out');
            this._schedule('banner', () => {
                this._banner.classList.add('hidden');
            }, 320);
        }, 1400);
    }

    /**
     * Dica curta de mecânica (ex.: primeira vez que um alimento
     * vem por trás): reusa a faixa de dica da fase, um anúncio
     * por vez, congelando na pausa como os outros timers.
     */
    showHint(text, ms = 3200) {
        if (!this._phaseDesc || !text) return;
        this._cancel('desc');
        this._cancel('descDelay');
        this._phaseDesc.textContent = text;
        this._phaseDesc.classList.remove('hidden');
        this._schedule('desc', () => {
            this._phaseDesc.classList.add('hidden');
        }, ms);
    }

    show() {
        this._hud.classList.remove('hidden');
        this._lastCoins = this.gm.vars.coinsCollected;
        // O grão da barra da jornada é o personagem selecionado
        // (modelo 3D renderizado, não emoji).
        if (this._journeyCorn) {
            drawCorn3DPreview(this._journeyCorn,
                GAME_CONFIG.selectedCharacterId, GAME_CONFIG.selectedAccessoryId, 'run', 0.4);
        }
    }
    hide() { this._hud.classList.add('hidden'); }

    /** Call once per game-tick (batched, no GC). */
    tick() {
        if (this.gm.state !== GameState.PLAYING) return;
        const v = this.gm.vars;
        this._coins.textContent = v.coinsCollected;
        // Contador de moedas pula a cada coleta (micro-animação).
        if (v.coinsCollected !== this._lastCoins) {
            const gained = v.coinsCollected > this._lastCoins;
            this._lastCoins = v.coinsCollected;
            if (gained && this._coinsPill) {
                this._coinsPill.classList.remove('coin-pop');
                void this._coinsPill.offsetWidth; // reinicia a animação
                this._coinsPill.classList.add('coin-pop');
            }
        }
        this._distance.textContent = Math.floor(v.distanceTravelled);
        this._score.textContent = v.score;
        this._updateJourneyBar();
        this._updatePowerUps();
    }
}
