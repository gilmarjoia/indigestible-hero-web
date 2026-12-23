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
        this._btnCharacters = document.getElementById('btn-characters');
        this._btnHowto = document.getElementById('btn-howto');
        this._howtoPanel = document.getElementById('howto-panel');
        this._customize = document.getElementById('customize');
        this._menuRecords = document.getElementById('menu-records');
        this._menuJourney = document.getElementById('menu-journey');
        this._btnBackTop = document.getElementById('btn-back-top');
        this._msgTimer = null;
        this._idleTimer = null;
        this._idleSelection = null;
        // Performance da abertura (2026-12-22): a loja (19
        // prévias 3D) só é construída quando acessada, e só o
        // grão visível é renderizado, a 15 FPS. Antes eram duas
        // prévias a 30 FPS + a cena do jogo atrás do menu.
        this._shopBuilt = false;
        this._shopVisible = false;
        this._previewQueue = [];
        this._previewToken = 0;
        // Intro curta + queda na tela inicial (2026-12-22): a
        // intro (~2,8 s) mostra o grão caindo em direção à boca,
        // sendo engolido e o título surgindo; depois transiciona
        // para o menu, onde ele pousa de frente em pose. Toque
        // em qualquer lugar pula a intro (e libera o som); o
        // ME ENGULA! funciona sem esperar. Movimento reduzido
        // vai direto ao menu, já na pose.
        this._heroStage = this._el.querySelector('.hero-stage');
        this._introEl = document.getElementById('intro');
        this._introCorn = document.getElementById('intro-corn');
        this._introActive = false;
        this._introTimer = null;
        this._introToken = 0;
        this._introStart = 0;
        this._entryStart = performance.now();
        this._reducedMotion = window.matchMedia
            ?.('(prefers-reduced-motion: reduce)').matches ?? false;

        const start = () => {
            if (this._starting) return;
            this._starting = true;
            this._finishIntro();
            // O clique é o gesto que libera o áudio: aguarda a
            // retomada e já pede o tema do jogo (sem sobrepor o
            // do menu — um sequenciador só).
            this._audio?.unlock('game')
                .then(() => this._audio?.playSFX('start'));
            this._hide(() => gm.startGame());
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
            const onStart = !!event.target?.closest?.('#btn-start');
            if (this._introActive && !onStart) {
                // Toque pula a intro e não aciona o botão debaixo.
                this._finishIntro();
                this._suppressNextClick = true;
            }
            if (this._audio?.enabled && !this._audio.unlocked) {
                this._audio.unlock(onStart ? 'game' : 'menu');
            }
        };
        window.addEventListener('pointerdown', onFirstGesture, true);
        window.addEventListener('touchstart', onFirstGesture,
            { passive: true, capture: true });
        // touchend/click também: em alguns aparelhos é só neles
        // que o navegador reconhece a ativação para o áudio.
        window.addEventListener('touchend', onFirstGesture,
            { passive: true, capture: true });
        window.addEventListener('click', onFirstGesture, true);
        window.addEventListener('keydown', onFirstGesture, true);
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
            this._clickSound();
            this._buildShop();
            this._customize?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        this._btnBackTop?.addEventListener('click', () => {
            this._clickSound();
            this._el.querySelector('.menu-content')?.scrollTo({ top: 0, behavior: 'smooth' });
        });
        this._btnHowto?.addEventListener('click', () => {
            this._clickSound();
            const open = this._howtoPanel?.classList.toggle('hidden') === false;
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
        this._startIntro();
        this._startIdle();
    }

    show() {
        this._starting = false;
        // Voltou ao menu: sem repetir a intro; só a queda curta
        // até a pose (e o botão de jogar nunca espera).
        this._entryStart = performance.now();
        this._el.classList.remove('fade-out');
        this._el.style.display = '';
        this._refreshRecords();
        this._syncSelection();
        if (this._shopBuilt) this._buildShop(true);
        this._refreshSoundButton();
        this._startIdle();
        // Voltando ao menu, o tema do menu retoma (o do jogo para
        // na troca: um sequenciador só, sem sobreposição).
        if (this._audio?.enabled) this._audio.playMenuBGM();
    }

    /** Intro de ~2,8 s; movimento reduzido pula direto ao menu. */
    _startIntro() {
        if (this._reducedMotion || !this._introEl) {
            this._entryStart = performance.now() - 2000; // já na pose
            return;
        }
        this._introActive = true;
        this._introStart = performance.now();
        // A queda no menu começa quando o overlay começa a sair.
        this._entryStart = this._introStart + 2350;
        this._introEl.classList.remove('hidden', 'intro-out');
        this._introEl.dataset.introPhase = 'fall';
        this._introTimer = setTimeout(() => this._finishIntro(), 2800);
    }

    _finishIntro() {
        if (!this._introActive) return;
        this._introActive = false;
        clearTimeout(this._introTimer);
        this._introTimer = null;
        if (this._introEl) {
            this._introEl.dataset.introPhase = 'done';
            this._introEl.classList.add('intro-out');
            const token = ++this._introToken;
            setTimeout(() => {
                if (token === this._introToken && !this._introActive) {
                    this._introEl?.classList.add('hidden');
                }
            }, 240);
        }
        // Se pulou no meio, a queda até a pose começa agora.
        if (performance.now() < this._entryStart) {
            this._entryStart = performance.now();
        }
    }

    _clickSound() {
        if (!this._audio?.enabled) return;
        this._audio.unlock('menu')
            .then(() => this._audio?.playSFX('click'));
    }

    _refreshSoundButton() {
        const on = this._audio ? this._audio.enabled : true;
        if (this._soundLabel) this._soundLabel.textContent = on ? 'SOM' : 'MUDO';
        if (this._btnSound) {
            this._btnSound.classList.toggle('sound-off', !on);
            this._btnSound.setAttribute('aria-pressed', String(on));
            this._btnSound.setAttribute('aria-label', on ? 'Desligar som' : 'Ligar som');
        }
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
     * Idle do menu a 15 FPS, SÓ o grão visível: o da intro
     * durante a intro, o da loja com a loja na tela, senão o
     * herói da entrada. Antes eram dois a 30 FPS sempre.
     */
    _drawIdle() {
        const sel = this._idleSelection;
        if (!sel || document.hidden) return;
        const t = performance.now() / 1000;
        if (this._introActive && this._introCorn) {
            const elapsed = (performance.now() - this._introStart) / 1000;
            if (this._introEl) {
                this._introEl.dataset.introPhase = elapsed < 0.9
                    ? 'fall' : elapsed < 1.55 ? 'swallow' : 'title';
            }
            drawCorn3DPreview(this._introCorn,
                sel.characterId, sel.accessoryId, 'fall', elapsed);
        } else if (this._shopVisible && this._skinPreview) {
            drawCorn3DPreview(this._skinPreview,
                sel.characterId, sel.accessoryId, 'idle', t);
        } else if (this._logoCorn) {
            this._drawEntryHero(sel, t);
        }
    }

    /**
     * Abertura: queda do alto (0–0,62 s, acelerando), pouso na
     * língua com squash e splash (0,62–1,0 s) e pose heroica
     * de frente em idle vivo daí em diante. A posição vertical
     * e a sombra vão por variáveis CSS no palco; o atributo
     * data-entry-phase expõe a fase para sondas de captura.
     * Movimento reduzido: entra direto na pose, sem queda.
     */
    _drawEntryHero(sel, t) {
        const stage = this._heroStage;
        const elapsed = this._reducedMotion
            ? 99 : (performance.now() - this._entryStart) / 1000;
        const FALL = 0.62, LAND = 0.38;
        let phase, pose, poseTime, dropPx = 0, shadow = 1, splash = 1;
        if (elapsed < FALL) {
            phase = 'fall'; pose = 'fall'; poseTime = elapsed;
            const p = elapsed / FALL;
            // Cai acelerando, do alto da tela até a língua.
            dropPx = -Math.round(window.innerHeight * 0.46 * (1 - Math.pow(p, 1.7)));
            shadow = 0.30 + p * 0.70;
        } else if (elapsed < FALL + LAND) {
            phase = 'land'; pose = 'land';
            poseTime = (elapsed - FALL) / LAND;
            splash = Math.min(1, poseTime / 0.55);
        } else {
            phase = 'pose'; pose = 'pose'; poseTime = t;
            splash = 1;
        }
        if (stage) {
            stage.dataset.entryPhase = phase;
            stage.style.setProperty('--entry-drop', `${dropPx}px`);
            stage.style.setProperty('--entry-shadow', shadow.toFixed(3));
            stage.style.setProperty('--entry-splash', splash.toFixed(3));
        }
        drawCorn3DPreview(this._logoCorn, sel.characterId, sel.accessoryId, pose, poseTime);
    }

    _startIdle() {
        if (this._idleTimer) return;
        this._drawIdle();
        this._idleTimer = setInterval(() => {
            if (this._el.style.display === 'none') return;
            this._drawIdle();
        }, 1000 / 15);
    }

    _hide(cb) {
        this._finishIntro();
        if (this._idleTimer) { clearInterval(this._idleTimer); this._idleTimer = null; }
        this._el.classList.add('fade-out');
        setTimeout(() => {
            this._el.style.display = 'none';
            cb?.();
        }, 500);
    }
}
