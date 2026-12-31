/**
 * MainMenu.js — Title screen with tap-to-start + seleção de skins/acessórios
 *
 * Abaixo do botão de jogar ficam duas grades: PERSONAGENS (6 skins) e
 * ACESSÓRIOS (12 itens + "Nenhum"). Cada botão mostra a PRÉVIA 3D
 * do grão com aquela skin/acessório (o modelo do jogo, não emoji),
 * nome e preço; comprar gasta as moedas salvas (SaveManager.totalCoins)
 * e equipar persiste a seleção. Sem moedas suficientes o botão fica
 * desativado e aparece uma mensagem. onSelectionChange (passado por
 * main.js) faz o PlayerController reaplicar a skin no mesh.
 */
import { SaveManager } from '../core/SaveManager.js';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { drawCorn3DPreview } from '../player/CornPreview.js';
import { POWERUP_MAPS, drawMapToCanvas } from '../sprites/index.js';
import { BOCA_SCENE_MAPS } from '../sprites/bocaScene.js';
import {
    MainMenuAnimationController, FIELD_BOCA_TIME_SCALE,
    FIELD_BOCA_START_AT,
} from './MainMenuAnimationController.js';
import { drawCornfieldBackground } from '../sprites/cornfieldScene.js';
// Espiga, mão e boca da intro em 3D cartoon no estilo do herói
// (exceção do Gilmar, 2026-12-24); o milharal de fundo segue
// pixel art.
import {
    drawHeroEar3D, drawFieldHand3D, drawFieldMouth3D,
} from '../player/FieldProps3D.js';
import { getSettings, updateSettings, anySoundOn } from '../settings.js';
import { vibrateToggleOn } from '../haptics.js';
import { t, applyStaticTexts, onLanguageChange } from '../i18n.js';

export class MainMenu {
    /**
     * @param {GameManager} gm
     * @param {() => void} [onSelectionChange] — chamado ao trocar/comprar
     */
    constructor(gm, onSelectionChange, audio = null) {
        this._onSelectionChange = onSelectionChange || null;
        this._audio = audio;
        this._starting = false;
        this._el = document.getElementById('main-menu');
        this._btnStart = document.getElementById('btn-start');
        this._bestDistance = document.getElementById('best-distance');
        this._bestScore = document.getElementById('best-score');
        this._menuCoins = document.getElementById('menu-coins');
        this._skinGrid = document.getElementById('skin-grid');
        this._accessoryGrid = document.getElementById('accessory-grid');
        this._skinPreview = document.getElementById('skin-preview');
        this._logoCorn = document.getElementById('logo-corn');
        this._shopMsg = document.getElementById('shop-msg');
        this._soundHint = document.getElementById('sound-hint');
        this._btnOptions = document.getElementById('btn-options');
        this._optionsPanel = document.getElementById('options-panel');
        this._tapGate = document.getElementById('tap-gate');
        this._gateCorn = document.getElementById('gate-corn');
        this._gatePending = false;
        this._btnCharacters = document.getElementById('btn-characters');
        this._btnHowto = document.getElementById('btn-howto');
        this._howtoPanel = document.getElementById('howto-panel');
        this._customize = document.getElementById('customize');
        this._menuRecords = document.getElementById('menu-records');
        this._menuJourney = document.getElementById('menu-journey');
        this._btnBackTop = document.getElementById('btn-back-top');
        this._msgTimer = null;
        this._idleSelection = null;
        this._anim = null; // MainMenuAnimationController
        // Performance da abertura (2026-12-22): a loja (19
        // prévias 3D) só é construída quando acessada, e só o
        // grão visível é renderizado, a 15 FPS. Antes eram duas
        // prévias a 30 FPS + a cena do jogo atrás do menu.
        this._shopBuilt = false;
        this._shopVisible = false;
        this._previewQueue = [];
        this._previewToken = 0;
        // Introdução cinematográfica (2026-12-23): timeline de
        // ~6 s em 5 estágios coordenada pelo
        // MainMenuAnimationController. Toque fora dos botões
        // pula (e libera o som); botões funcionam durante a
        // intro; movimento reduzido vai direto ao menu.
        this._heroStage = this._el.querySelector('.hero-stage');
        this._reducedMotion = window.matchMedia
            ?.('(prefers-reduced-motion: reduce)').matches ?? false;

        applyStaticTexts();
        onLanguageChange(() => {
            applyStaticTexts();
            this._refreshSoundHint();
            this._refreshOptions();
            if (this._shopBuilt) this._buildShop(true);
        });

        const start = () => {
            if (this._starting) return;
            this._starting = true;
            // O clique é o gesto que libera o áudio: aguarda a
            // retomada e já pede o tema do jogo (sem sobrepor o
            // do menu — um sequenciador só).
            this._audio?.unlock('game')
                .then(() => this._audio?.playSFX('start'));
            // Transição de ~0,95 s: grão pula em direção à
            // câmera, wipe orgânico fecha e a primeira fase
            // começa no meio da transição (chunks já carregados
            // no boot — nada bloqueia esperando asset).
            this._anim.startTransition(
                () => {
                    this._el.classList.add('fade-out');
                    gm.startGame();
                },
                () => { this._el.style.display = 'none'; },
            );
        };
        this._btnStart.addEventListener('click', start);

        // Som da abertura (2026-12-23): com som ligado, o portão
        // "toque para começar" libera o áudio ANTES da intro —
        // ela roda inteira já com som. Depois do portão, o
        // primeiro gesto qualquer continua servindo de rede de
        // segurança (ex.: som religado nas opções).
        const onFirstGesture = (event) => {
            if (this._el.style.display === 'none') return;
            if (this._gatePending) return; // o portão trata o toque
            const onButton = !!event.target?.closest?.('button');
            const onStart = !!event.target?.closest?.('#btn-start');
            if (this._anim?.fieldActive && !onButton) {
                // Toque durante a cena do milharal pula ao menu.
                this._anim.skipField();
                this._suppressNextClick = true;
            } else if (this._anim?.introActive && !onButton) {
                // Toque fora dos botões pula a intro e não
                // aciona o que estiver debaixo.
                this._anim.skipIntro();
                this._suppressNextClick = true;
            }
            if (this._audio?.enabled && !this._audio.unlocked) {
                this._audio.unlock(onStart ? 'game' : 'menu')
                    .then(() => this._refreshSoundHint());
            }
            this._refreshSoundHint();
        };
        // Todos os gestos que navegadores móveis aceitam como
        // ativação para áudio, em captura na janela: nenhum
        // overlay/intro bloqueia, e se um tipo de evento não
        // liberar no aparelho, o seguinte do mesmo toque tenta
        // de novo (pointerdown → touchend → pointerup → click).
        for (const type of ['pointerdown', 'pointerup', 'mousedown',
            'mouseup', 'touchstart', 'touchend', 'click', 'keydown']) {
            window.addEventListener(type, onFirstGesture,
                { passive: true, capture: true });
        }
        // Voltou para a página já tendo interagido (ex.: toque
        // que só deu foco): tenta de novo sem exigir outro toque.
        // Com o portão pendente, não: a intro espera o toque nele.
        const onReturn = () => {
            if (document.hidden || this._el.style.display === 'none') return;
            if (this._gatePending) return;
            if (navigator.userActivation?.hasBeenActive
                && this._audio?.enabled && !this._audio.unlocked) {
                this._audio.unlock('menu')
                    .then(() => this._refreshSoundHint());
            }
        };
        window.addEventListener('pageshow', onReturn);
        window.addEventListener('focus', onReturn);
        document.addEventListener('visibilitychange', onReturn);
        window.addEventListener('ih-audio-running',
            () => this._refreshSoundHint());
        window.addEventListener('click', (event) => {
            if (this._suppressNextClick) {
                this._suppressNextClick = false;
                event.preventDefault();
                event.stopPropagation();
            }
        }, true);

        this._wireOptions();
        this._wireGate();

        this._btnCharacters?.addEventListener('click', () => {
            this._anim?.skipIntro();
            this._bounceButton(this._btnCharacters);
            this._clickSound();
            this._buildShop();
            this._customize?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        this._btnBackTop?.addEventListener('click', () => {
            this._clickSound();
            this._el.querySelector('.menu-content')?.scrollTo({ top: 0, behavior: 'smooth' });
        });
        this._btnHowto?.addEventListener('click', () => {
            this._anim?.skipIntro();
            this._bounceButton(this._btnHowto);
            this._clickSound();
            // Painel deslizante (CSS), mesma identidade visual.
            this._howtoPanel?.classList.remove('hidden');
            const open = this._howtoPanel?.classList.toggle('open') ?? false;
            this._btnHowto.setAttribute('aria-expanded', String(open));
            if (open) {
                this._howtoPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        });
        this._drawMenuScene();
        this._drawFieldScene();
        this._drawPowerUpIcons();

        this._refreshRecords();
        this._syncSelection();
        // Loja preguiçosa: constrói (19 prévias) só quando a
        // seção entra na tela ou PERSONAGENS é tocado.
        if (this._customize && 'IntersectionObserver' in window) {
            this._shopObserver = new IntersectionObserver((entries) => {
                this._shopVisible = entries.some(e => e.isIntersecting);
                if (this._shopVisible) this._buildShop();
            }, { threshold: 0.04 });
            this._shopObserver.observe(this._customize);
        }
        // Controlador único da apresentação: intro, idle e
        // transição. Sons dos estágios só tocam com o áudio já
        // liberado (autoplay permitido ou gesto anterior).
        this._anim = new MainMenuAnimationController({
            root: this._el,
            reducedMotion: this._reducedMotion,
            onEvent: (id) => {
                if (id === 'introDone') { this._refreshSoundHint(); return; }
                if (id === 'fieldDone') {
                    // Queda desemboca na intro da boca encurtada:
                    // milharal + boca ≈ 6,1 s no total.
                    this._tapGate?.classList.add('hidden');
                    this._anim.startIntro({
                        timeScale: FIELD_BOCA_TIME_SCALE,
                        startAt: FIELD_BOCA_START_AT,
                    });
                    this._refreshSoundHint();
                    return;
                }
                if (id === 'fieldSkipped') {
                    this._tapGate?.classList.add('hidden');
                    this._refreshSoundHint();
                    return;
                }
                if (this._audio?.unlocked) this._audio.playSFX(id);
            },
            drawHero: (pose, time) => this._drawHeroFrame(pose, time),
        });
        // Portão "toque para começar": o navegador bloqueia som
        // antes de qualquer gesto, então intro automática ao
        // abrir nunca teria som na web. Com som ligado, a intro
        // espera o toque no portão e já nasce com música e sons
        // sincronizados desde o estágio 1. Som desligado nas
        // opções: sem portão, intro direta em silêncio.
        if (this._reducedMotion) {
            this._tapGate?.classList.add('hidden');
            this._anim.startIntro();
        } else if (anySoundOn() && !this._audio?.unlocked) {
            // Milharal vivo esperando: o toque libera o som e
            // dispara mão → mordida → queda já com som.
            this._gatePending = true;
            this._tapGate?.classList.remove('hidden', 'field-silent');
            this._anim.startFieldGate();
        } else {
            // Som desligado (ou já liberado): sem portão, a cena
            // do milharal roda direto, sem convite de toque.
            this._tapGate?.classList.remove('hidden');
            this._tapGate?.classList.add('field-silent');
            this._anim.startFieldSequence();
        }
        this._refreshSoundHint();
    }

    /** Sondas (captura/teste): portão e opções. */
    get gatePending() { return this._gatePending; }
    get optionsOpen() {
        return !!this._optionsPanel
            && !this._optionsPanel.classList.contains('hidden');
    }

    /**
     * Toque no portão: libera o áudio dentro do gesto, aguarda
     * o relógio andar (teto curto para não travar a abertura)
     * e só então a intro começa — com som desde o estágio 1.
     */
    _wireGate() {
        const open = async () => {
            if (!this._gatePending) return;
            this._gatePending = false;
            if (this._audio) {
                await Promise.race([
                    this._audio.unlock('menu'),
                    new Promise(r => setTimeout(r, 400)),
                ]);
            }
            // A cena assume: convite sai, mão entra, mordida e
            // queda com som; o portão só some no fim da queda.
            this._anim?.startFieldSequence();
            this._refreshSoundHint();
        };
        this._tapGate?.addEventListener('click', open);
        this._tapGate?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                open();
            }
        });
    }

    /**
     * Painel de opções: gráficos, sons e idioma, aplicados e
     * salvos na hora (settings.js). Religar som aqui é gesto do
     * usuário, então também libera o áudio se ainda faltava.
     */
    _wireOptions() {
        const panel = this._optionsPanel;
        if (!panel) return;
        const open = () => {
            this._anim?.skipIntro();
            this._bounceButton(this._btnOptions);
            this._clickSound();
            this._refreshOptions();
            panel.classList.remove('hidden');
            // Camada de verdade: o menu some atrás da cortina
            // (nada de THE cortado nem botões vazando embaixo).
            this._el.classList.add('options-open');
            this._btnOptions?.setAttribute('aria-expanded', 'true');
        };
        const close = () => {
            this._clickSound();
            panel.classList.add('hidden');
            this._el.classList.remove('options-open');
            this._btnOptions?.setAttribute('aria-expanded', 'false');
        };
        this._btnOptions?.addEventListener('click', open);
        panel.querySelector('#btn-options-back')
            ?.addEventListener('click', close);
        panel.addEventListener('click', (e) => {
            if (e.target === panel) close();
        });

        panel.querySelectorAll('[data-graphics]').forEach((btn) => {
            btn.addEventListener('click', () => {
                updateSettings({ graphics: btn.dataset.graphics });
                this._clickSound();
                this._refreshOptions();
            });
        });
        panel.querySelectorAll('[data-language]').forEach((btn) => {
            btn.addEventListener('click', () => {
                updateSettings({ language: btn.dataset.language });
                this._clickSound();
                this._refreshOptions();
            });
        });

        const wireSound = (toggleId, volumeId, valueId, onKey, volKey) => {
            const toggle = panel.querySelector(toggleId);
            const slider = panel.querySelector(volumeId);
            const value = panel.querySelector(valueId);
            toggle?.addEventListener('click', () => {
                const on = !getSettings()[onKey];
                updateSettings({ [onKey]: on });
                if (on && this._audio && !this._audio.unlocked) {
                    this._audio.unlock('menu')
                        .then(() => this._refreshSoundHint());
                }
                this._clickSound();
                this._refreshOptions();
                this._refreshSoundHint();
            });
            slider?.addEventListener('input', () => {
                updateSettings({ [volKey]: Number(slider.value) / 100 });
                // Valor visível acompanha o dedo, na hora.
                if (value) value.textContent = `${slider.value}%`;
            });
            slider?.addEventListener('change', () => this._clickSound());
        };
        wireSound('#opt-music-toggle', '#opt-music-volume',
            '#opt-music-volume-value', 'musicOn', 'musicVolume');
        wireSound('#opt-sfx-toggle', '#opt-sfx-volume',
            '#opt-sfx-volume-value', 'sfxOn', 'sfxVolume');
        // Vibração ao morrer (2026-12-30), junto dos sons: liga/
        // desliga aplicado e salvo na hora. Ligar dá um toquezinho
        // de confirmação (30 ms) para ele sentir se o aparelho
        // vibra; desligar não vibra. Sem API (Safari/iPhone),
        // nada acontece e nenhum aviso aparece.
        panel.querySelector('#opt-vibration-toggle')
            ?.addEventListener('click', () => {
                const on = !getSettings().vibrationOn;
                updateSettings({ vibrationOn: on });
                if (on) vibrateToggleOn();
                this._clickSound();
                this._refreshOptions();
            });
        this._refreshOptions();
    }

    /** Reflete as opções salvas no painel (idioma atual). */
    _refreshOptions() {
        const panel = this._optionsPanel;
        if (!panel) return;
        const s = getSettings();
        panel.querySelectorAll('[data-graphics]').forEach((btn) => {
            const selected = btn.dataset.graphics === s.graphics;
            btn.classList.toggle('selected', selected);
            btn.setAttribute('aria-pressed', String(selected));
        });
        const desc = panel.querySelector('#opt-graphics-desc');
        if (desc) desc.textContent = t(`gfx.${s.graphics}Desc`);
        panel.querySelectorAll('[data-language]').forEach((btn) => {
            const selected = btn.dataset.language === s.language;
            btn.classList.toggle('selected', selected);
            btn.setAttribute('aria-pressed', String(selected));
        });
        const reflect = (toggleId, volumeId, valueId, on, volume) => {
            const toggle = panel.querySelector(toggleId);
            if (toggle) {
                toggle.textContent = t(on ? 'options.on' : 'options.off');
                toggle.classList.toggle('off', !on);
                toggle.setAttribute('aria-pressed', String(on));
            }
            const slider = panel.querySelector(volumeId);
            if (slider && document.activeElement !== slider) {
                slider.value = String(Math.round(volume * 100));
            }
            const value = panel.querySelector(valueId);
            if (value) {
                value.textContent = `${Math.round(volume * 100)}%`;
            }
        };
        reflect('#opt-music-toggle', '#opt-music-volume',
            '#opt-music-volume-value', s.musicOn, s.musicVolume);
        reflect('#opt-sfx-toggle', '#opt-sfx-volume',
            '#opt-sfx-volume-value', s.sfxOn, s.sfxVolume);
        const vibration = panel.querySelector('#opt-vibration-toggle');
        if (vibration) {
            vibration.textContent =
                t(s.vibrationOn ? 'options.on' : 'options.off');
            vibration.classList.toggle('off', !s.vibrationOn);
            vibration.setAttribute('aria-pressed', String(s.vibrationOn));
        }
    }

    /** Sonda da animação do menu (captura/teste). */
    get animationState() { return this._anim?.state; }

    _bounceButton(btn) {
        if (!btn || this._reducedMotion) return;
        btn.classList.remove('btn-bounce');
        void btn.offsetWidth; // reinicia a animação
        btn.classList.add('btn-bounce');
    }

    show() {
        this._starting = false;
        // Voltou ao menu: sem repetir a intro inteira e sem
        // duplicar loops — o controlador só retoma o idle.
        this._el.classList.remove('fade-out');
        this._el.style.display = '';
        this._gatePending = false;
        this._tapGate?.classList.add('hidden');
        this._refreshRecords();
        this._syncSelection();
        if (this._shopBuilt) this._buildShop(true);
        this._anim?.showReturning();
        this._refreshSoundHint();
        // Voltando ao menu, o tema do menu retoma (o do jogo para
        // na troca: um sequenciador só, sem sobreposição).
        if (this._audio?.enabled) this._audio.playMenuBGM();
    }

    _clickSound() {
        if (!this._audio?.sfxOn) return;
        this._audio.unlock('menu')
            .then(() => this._audio?.playSFX('click'));
    }

    /**
     * Aviso único da abertura (auditoria 2026-12-23: dois avisos
     * competiam, um sobre os dentes e outro ilegível embaixo).
     * Enquanto a intro roda, ele diz que um toque pula; se o
     * navegador ainda segura o som, diz também que o toque liga
     * a música — quem não tocou ainda precisa saber disso.
     * Depois da intro, só resta o aviso de som enquanto estiver
     * bloqueado; liberou ou está mudo, some.
     */
    _refreshSoundHint() {
        if (!this._soundHint) return;
        const blocked = !!this._audio?.enabled && !this._audio.unlocked;
        const intro = !!this._anim?.introActive;
        const field = !!this._anim?.fieldActive
            || !!this._anim?.fieldWaiting;
        const show = !this._gatePending && !field && (intro || blocked);
        this._soundHint.textContent = intro && blocked
            ? t('menu.hintSkipSound')
            : intro
                ? t('menu.hintSkip')
                : t('menu.hintSound');
        this._soundHint.classList.toggle('hidden', !show);
    }

    /** Boca pixel art da entrada: os mesmos assets do bioma Boca. */
    _drawMenuScene() {
        document.querySelectorAll('[data-boca]').forEach(canvas => {
            const map = BOCA_SCENE_MAPS[canvas.dataset.boca];
            if (map) drawMapToCanvas(canvas, map);
        });
    }

    /** Milharal da abertura: fundo liso, espiga, mão (aberta
     *  e fechada) e rosto (boca aberta e mordendo) cartoon. */
    _drawFieldScene() {
        const bg = this._el.querySelector('.field-bg');
        if (bg) drawCornfieldBackground(bg);
        const ear = this._el.querySelector('.field-ear');
        if (ear) drawHeroEar3D(ear, false);
        const handOpen = this._el.querySelector('.field-hand-open');
        if (handOpen) drawFieldHand3D(handOpen, 'open');
        const hand = this._el.querySelector('.field-hand');
        if (hand) drawFieldHand3D(hand, 'closed');
        const mouth = this._el.querySelector('.field-mouth');
        if (mouth) drawFieldMouth3D(mouth, false);
        const mouthClosed = this._el.querySelector('.field-mouth-closed');
        if (mouthClosed) drawFieldMouth3D(mouthClosed, true);
    }

    /** Ícones reais dos power-ups: painel "como jogar" e cena da entrada. */
    _drawPowerUpIcons() {
        document.querySelectorAll('[data-powerup]').forEach(canvas => {
            const map = POWERUP_MAPS[canvas.dataset.powerup];
            if (map) drawMapToCanvas(canvas, map);
        });
    }

    /**
     * Recordes só ocupam a entrada quando existe progresso real.
     * Jogador novo vê a rota da jornada, sem três zeros na faixa nobre.
     */
    _refreshRecords() {
        const save = SaveManager.load();
        const hasProgress = save.bestDistance > 0 || save.bestScore > 0 || save.totalCoins > 0;
        this._menuRecords?.classList.toggle('hidden', !hasProgress);
        this._menuJourney?.classList.toggle('hidden', hasProgress);
        if (this._bestDistance) this._bestDistance.textContent = `${save.bestDistance}m`;
        if (this._bestScore) this._bestScore.textContent = `${save.bestScore}`;
        if (this._menuCoins) this._menuCoins.textContent = `${save.totalCoins}`;
    }

    /** Sincroniza a seleção salva (barato; não constrói a loja). */
    _syncSelection() {
        const save = SaveManager.load();
        // Sincroniza a seleção salva com o GameConfig (o PlayerController
        // lê daqui ao montar/aplicar a skin).
        GAME_CONFIG.selectedCharacterId = save.selectedCharacterId;
        GAME_CONFIG.selectedAccessoryId = save.selectedAccessoryId;
        this._idleSelection = {
            characterId: save.selectedCharacterId,
            accessoryId: save.selectedAccessoryId,
        };
        return save;
    }

    /**
     * (Re)constrói as grades de skins e acessórios. Preguiçoso:
     * só quando a loja é acessada — as 19 prévias 3D não pesam
     * mais na abertura. Prévias entram em lotes por frame para
     * não engasgar a rolagem ao abrir a loja.
     */
    _buildShop(force = false) {
        if (this._shopBuilt && !force) return;
        this._shopBuilt = true;
        const save = this._syncSelection();
        this._previewQueue = [];
        this._previewToken++;

        if (this._skinGrid) {
            this._skinGrid.innerHTML = '';
            for (const ch of GAME_CONFIG.characters) {
                this._skinGrid.appendChild(this._makeItemButton({
                    preview: { characterId: ch.id, accessoryId: null },
                    name: t(`character.${ch.id}`),
                    color: ch.color,
                    owned: save.ownedSkins.includes(ch.id),
                    selected: save.selectedCharacterId === ch.id,
                    cost: ch.cost,
                    canAfford: save.totalCoins >= ch.cost,
                    onClick: () => this._onSkinClick(ch),
                }));
            }
        }

        if (this._accessoryGrid) {
            this._accessoryGrid.innerHTML = '';
            this._accessoryGrid.appendChild(this._makeItemButton({
                preview: { characterId: save.selectedCharacterId, accessoryId: null },
                name: t('shop.none'),
                owned: true,
                selected: save.selectedAccessoryId === null,
                cost: 0,
                canAfford: true,
                onClick: () => this._onAccessoryClick(null),
            }));
            for (const acc of GAME_CONFIG.accessories) {
                this._accessoryGrid.appendChild(this._makeItemButton({
                    preview: { characterId: save.selectedCharacterId, accessoryId: acc.id },
                    name: t(`accessory.${acc.id}`),
                    owned: save.ownedAccessories.includes(acc.id),
                    selected: save.selectedAccessoryId === acc.id,
                    cost: acc.cost,
                    canAfford: save.totalCoins >= acc.cost,
                    onClick: () => this._onAccessoryClick(acc),
                }));
            }
        }
        this._flushPreviewQueue(this._previewToken);
    }

    /** Desenha as prévias da loja em lotes de 4 por frame. */
    _flushPreviewQueue(token) {
        const batch = this._previewQueue.splice(0, 4);
        for (const job of batch) {
            drawCorn3DPreview(job.canvas, job.characterId,
                job.accessoryId, 'idle', 0.6);
        }
        if (this._previewQueue.length && token === this._previewToken) {
            requestAnimationFrame(() => this._flushPreviewQueue(token));
        }
    }

    _makeItemButton({ preview, name, color, owned, selected, cost, canAfford, onClick }) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'select-item' + (selected ? ' selected' : '') + (owned ? '' : ' locked');
        const state = selected ? t('shop.equipped')
            : owned ? t('shop.equip') : t('shop.buy', { cost });
        // Prévia 3D do grão com a skin/acessório (não emoji).
        if (preview) {
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            canvas.className = 'select-preview';
            this._previewQueue.push({ canvas, ...preview });
            btn.appendChild(canvas);
        }
        const nameEl = document.createElement('span');
        nameEl.className = 'select-name';
        nameEl.textContent = name;
        const stateEl = document.createElement('span');
        stateEl.className = 'select-state';
        stateEl.textContent = state;
        btn.append(nameEl, stateEl);
        // Amostra da cor da skin (só nas skins).
        if (color !== undefined) {
            const dot = document.createElement('span');
            dot.className = 'select-color';
            dot.style.background = `#${color.toString(16).padStart(6, '0')}`;
            btn.appendChild(dot);
        }
        if (!owned && !canAfford) btn.disabled = true;
        btn.addEventListener('click', onClick);
        return btn;
    }

    _onSkinClick(ch) {
        this._clickSound();
        const save = SaveManager.load();
        if (save.ownedSkins.includes(ch.id)) {
            SaveManager.selectCharacter(ch.id);
            GAME_CONFIG.selectedCharacterId = ch.id;
            this._buildShop(true);
            this._onSelectionChange?.();
            return;
        }
        const res = SaveManager.buySkin(ch.id, ch.cost);
        if (res.ok) {
            SaveManager.selectCharacter(ch.id);
            GAME_CONFIG.selectedCharacterId = ch.id;
            this._showShopMsg(t('shop.bought', { name: t(`character.${ch.id}`) }));
            this._refreshRecords();
            this._buildShop(true);
            this._onSelectionChange?.();
        } else if (res.reason === 'not-enough-coins') {
            this._showShopMsg(t('shop.notEnough', { name: t(`character.${ch.id}`), cost: ch.cost }));
        }
    }

    _onAccessoryClick(acc) {
        this._clickSound();
        if (acc === null) {
            SaveManager.selectAccessory(null);
            GAME_CONFIG.selectedAccessoryId = null;
            this._buildShop(true);
            this._onSelectionChange?.();
            return;
        }
        const save = SaveManager.load();
        if (save.ownedAccessories.includes(acc.id)) {
            SaveManager.selectAccessory(acc.id);
            GAME_CONFIG.selectedAccessoryId = acc.id;
            this._buildShop(true);
            this._onSelectionChange?.();
            return;
        }
        const res = SaveManager.buyAccessory(acc.id, acc.cost);
        if (res.ok) {
            SaveManager.selectAccessory(acc.id);
            GAME_CONFIG.selectedAccessoryId = acc.id;
            this._showShopMsg(t('shop.bought', { name: t(`accessory.${acc.id}`) }));
            this._refreshRecords();
            this._buildShop(true);
            this._onSelectionChange?.();
        } else if (res.reason === 'not-enough-coins') {
            this._showShopMsg(t('shop.notEnough', { name: t(`accessory.${acc.id}`), cost: acc.cost }));
        }
    }

    _showShopMsg(text) {
        if (!this._shopMsg) return;
        clearTimeout(this._msgTimer);
        this._shopMsg.textContent = text;
        this._shopMsg.classList.remove('hidden');
        this._msgTimer = setTimeout(() => this._shopMsg.classList.add('hidden'), 4000);
    }

    /**
     * Redesenho da prévia 3D pedido pelo controlador (15 FPS),
     * SÓ o grão visível: herói da entrada durante intro/idle/
     * transição, prévia da loja com a loja na tela no idle.
     * Antes eram dois a 30 FPS sempre + cena atrás do menu.
     */
    _drawHeroFrame(pose, time) {
        const sel = this._idleSelection;
        // Opções abertas: menu escondido atrás da cortina, sem
        // desenhar prévia que ninguém vê.
        if (!sel || document.hidden || this.optionsOpen) return;
        // Milharal: só o grão protagonista é redesenhado (15 FPS),
        // sobre a espiga; na mordida/queda vira pose de queda.
        if (pose === 'field-pose' || pose === 'field-fall') {
            if (this._gateCorn) {
                drawCorn3DPreview(this._gateCorn,
                    sel.characterId, sel.accessoryId,
                    pose === 'field-fall' ? 'fall' : 'pose', time);
            }
            return;
        }
        if (pose === 'pose' && this._shopVisible && this._skinPreview
            && !this._anim?.introActive && !this._anim?.transitioning) {
            drawCorn3DPreview(this._skinPreview,
                sel.characterId, sel.accessoryId, 'idle', time);
            return;
        }
        if (this._logoCorn) {
            drawCorn3DPreview(this._logoCorn,
                sel.characterId, sel.accessoryId, pose, time);
        }
    }
}
