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
import { MainMenuAnimationController } from './MainMenuAnimationController.js';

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
        this._btnSound = document.getElementById('btn-sound');
        this._soundLabel = document.getElementById('sound-label');
        this._soundHint = document.getElementById('sound-hint');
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

        // Música do menu ao entrar: tentamos o autoplay; se o
        // navegador bloquear, o tema NÃO é dado como iniciado e
        // entra no primeiríssimo gesto qualquer, com a retomada
        // aguardada e o sequenciador ressincronizado (unlock).
        // O botão de som fica FORA do desbloqueio genérico: uma
        // pressão nele nunca liga e desliga ao mesmo tempo (era
        // o "apertar off e depois on" relatado pelo Gilmar).
        this._audio?.tryAutoplayMenu();
        const onFirstGesture = (event) => {
            if (this._el.style.display === 'none') return;
            if (event.target?.closest?.('#btn-sound')) return;
            const onButton = !!event.target?.closest?.('button');
            const onStart = !!event.target?.closest?.('#btn-start');
            if (this._anim?.introActive && !onButton) {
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
        const onReturn = () => {
            if (document.hidden || this._el.style.display === 'none') return;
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

        this._btnSound?.addEventListener('click', async () => {
            if (!this._audio) return;
            if (!this._audio.enabled) {
                // Estava mudo (salvo ou não): liga e toca o menu.
                this._audio.setEnabled(true);
                this._refreshSoundButton();
                await this._audio.unlock('menu');
                this._audio.playSFX('click');
            } else if (!this._audio.unlocked) {
                // Som ligado mas bloqueado pelo navegador: esta
                // pressão só libera e toca — não desliga nada.
                await this._audio.unlock('menu');
                this._refreshSoundButton();
                this._audio.playSFX('click');
            } else {
                this._audio.toggleEnabled();
                this._refreshSoundButton();
            }
        });
        this._refreshSoundButton();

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
                if (this._audio?.unlocked) this._audio.playSFX(id);
            },
            drawHero: (pose, time) => this._drawHeroFrame(pose, time),
        });
        this._anim.startIntro();
        this._refreshSoundHint();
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
        this._refreshRecords();
        this._syncSelection();
        if (this._shopBuilt) this._buildShop(true);
        this._refreshSoundButton();
        this._anim?.showReturning();
        this._refreshSoundHint();
        // Voltando ao menu, o tema do menu retoma (o do jogo para
        // na troca: um sequenciador só, sem sobreposição).
        if (this._audio?.enabled) this._audio.playMenuBGM();
    }

    _clickSound() {
        if (!this._audio?.enabled) return;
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
        const show = intro || blocked;
        this._soundHint.textContent = intro && blocked
            ? '♪ Toque para pular e ouvir a música'
            : intro
                ? 'Toque para pular'
                : '♪ Toque em qualquer lugar para ouvir a música';
        this._soundHint.classList.toggle('hidden', !show);
    }

    _refreshSoundButton() {
        const on = this._audio ? this._audio.enabled : true;
        if (this._soundLabel) this._soundLabel.textContent = on ? 'SOM' : 'MUDO';
        if (this._btnSound) {
            this._btnSound.classList.toggle('sound-off', !on);
            this._btnSound.setAttribute('aria-pressed', String(on));
            this._btnSound.setAttribute('aria-label', on ? 'Desligar som' : 'Ligar som');
        }
        this._refreshSoundHint();
    }

    /** Boca pixel art da entrada: os mesmos assets do bioma Boca. */
    _drawMenuScene() {
        document.querySelectorAll('[data-boca]').forEach(canvas => {
            const map = BOCA_SCENE_MAPS[canvas.dataset.boca];
            if (map) drawMapToCanvas(canvas, map);
        });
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
                    name: ch.name,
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
                name: 'Nenhum',
                owned: true,
                selected: save.selectedAccessoryId === null,
                cost: 0,
                canAfford: true,
                onClick: () => this._onAccessoryClick(null),
            }));
            for (const acc of GAME_CONFIG.accessories) {
                this._accessoryGrid.appendChild(this._makeItemButton({
                    preview: { characterId: save.selectedCharacterId, accessoryId: acc.id },
                    name: acc.name,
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
        const state = selected ? 'EQUIPADO ✓' : owned ? 'EQUIPAR' : `COMPRAR • ${cost}`;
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
            this._showShopMsg(`${ch.name} comprado e equipado!`);
            this._refreshRecords();
            this._buildShop(true);
            this._onSelectionChange?.();
        } else if (res.reason === 'not-enough-coins') {
            this._showShopMsg(`Moedas insuficientes! ${ch.name} custa ${ch.cost} moedas — jogue para ganhar mais.`);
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
            this._showShopMsg(`${acc.name} comprado e equipado!`);
            this._refreshRecords();
            this._buildShop(true);
            this._onSelectionChange?.();
        } else if (res.reason === 'not-enough-coins') {
            this._showShopMsg(`Moedas insuficientes! ${acc.name} custa ${acc.cost} moedas — jogue para ganhar mais.`);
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
        if (!sel || document.hidden) return;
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
