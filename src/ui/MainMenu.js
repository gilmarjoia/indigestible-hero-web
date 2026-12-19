/**
 * MainMenu.js — Title screen with tap-to-start + seleção de skins/acessórios
 *
 * Abaixo do botão de jogar ficam duas grades: PERSONAGENS (6 skins) e
 * ACESSÓRIOS (12 itens + "Nenhum"). Cada botão mostra a PRÉVIA EM PIXEL
 * ART do milho com aquela skin/acessório (sprite do jogo, não emoji),
 * nome e preço; comprar gasta as moedas salvas (SaveManager.totalCoins)
 * e equipar persiste a seleção. Sem moedas suficientes o botão fica
 * desativado e aparece uma mensagem. onSelectionChange (passado por
 * main.js) faz o PlayerController reaplicar a skin no mesh.
 */
import { SaveManager } from '../core/SaveManager.js';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { drawCornPreview } from '../sprites/index.js';

export class MainMenu {
    /**
     * @param {GameManager} gm
     * @param {() => void} [onSelectionChange] — chamado ao trocar/comprar
     */
    constructor(gm, onSelectionChange) {
        this._onSelectionChange = onSelectionChange || null;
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
        this._msgTimer = null;
        this._idleTimer = null; // idle animado (6 frames, 7 FPS)
        this._idleFrame = 0;
        this._idleSelection = null;

        this._btnStart.addEventListener('click', () => {
            this._hide(() => gm.startGame());
        });
        this._btnStart.addEventListener('touchend', e => {
            e.preventDefault();
            this._hide(() => gm.startGame());
        });

        this._refreshRecords();
        this._buildSelection();
    }

    show() {
        this._el.classList.remove('fade-out');
        this._el.style.display = '';
        this._refreshRecords();
        this._buildSelection();
    }

    /** Mostra o recorde salvo (0m / 0 quando ainda não há partida). */
    _refreshRecords() {
        const save = SaveManager.load();
        if (this._bestDistance) this._bestDistance.textContent = `${save.bestDistance}m`;
        if (this._bestScore) this._bestScore.textContent = `${save.bestScore}`;
        if (this._menuCoins) this._menuCoins.textContent = `${save.totalCoins}`;
    }

    /** (Re)constrói as grades de skins e acessórios com o estado salvo. */
    _buildSelection() {
        const save = SaveManager.load();
        // Sincroniza a seleção salva com o GameConfig (o PlayerController
        // lê daqui ao montar/aplicar a skin).
        GAME_CONFIG.selectedCharacterId = save.selectedCharacterId;
        GAME_CONFIG.selectedAccessoryId = save.selectedAccessoryId;

        // Prévia do personagem selecionado em pixel art (frente) +
        // logo do menu (o milho selecionado, em pixel art).
        this._idleSelection = {
            characterId: save.selectedCharacterId,
            accessoryId: save.selectedAccessoryId,
        };
        this._drawIdle();
        this._startIdle();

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
    }

    _makeItemButton({ preview, name, color, owned, selected, cost, canAfford, onClick }) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'select-item' + (selected ? ' selected' : '') + (owned ? '' : ' locked');
        const state = selected ? 'EQUIPADO ✓' : owned ? 'EQUIPAR' : `COMPRAR • ${cost}`;
        // Prévia em pixel art do milho com a skin/acessório (não emoji).
        if (preview) {
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            canvas.className = 'select-preview';
            drawCornPreview(canvas, preview.characterId, preview.accessoryId);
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
        const save = SaveManager.load();
        if (save.ownedSkins.includes(ch.id)) {
            SaveManager.selectCharacter(ch.id);
            GAME_CONFIG.selectedCharacterId = ch.id;
            this._buildSelection();
            this._onSelectionChange?.();
            return;
        }
        const res = SaveManager.buySkin(ch.id, ch.cost);
        if (res.ok) {
            SaveManager.selectCharacter(ch.id);
            GAME_CONFIG.selectedCharacterId = ch.id;
            this._showShopMsg(`${ch.name} comprado e equipado!`);
            this._refreshRecords();
            this._buildSelection();
            this._onSelectionChange?.();
        } else if (res.reason === 'not-enough-coins') {
            this._showShopMsg(`Moedas insuficientes! ${ch.name} custa ${ch.cost} moedas — jogue para ganhar mais.`);
        }
    }

    _onAccessoryClick(acc) {
        if (acc === null) {
            SaveManager.selectAccessory(null);
            GAME_CONFIG.selectedAccessoryId = null;
            this._buildSelection();
            this._onSelectionChange?.();
            return;
        }
        const save = SaveManager.load();
        if (save.ownedAccessories.includes(acc.id)) {
            SaveManager.selectAccessory(acc.id);
            GAME_CONFIG.selectedAccessoryId = acc.id;
            this._buildSelection();
            this._onSelectionChange?.();
            return;
        }
        const res = SaveManager.buyAccessory(acc.id, acc.cost);
        if (res.ok) {
            SaveManager.selectAccessory(acc.id);
            GAME_CONFIG.selectedAccessoryId = acc.id;
            this._showShopMsg(`${acc.name} comprado e equipado!`);
            this._refreshRecords();
            this._buildSelection();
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

    /** Idle do menu: respiração + piscar (idle0–idle5 a 7 FPS). */
    _drawIdle() {
        const sel = this._idleSelection;
        if (!sel) return;
        const frame = `idle${this._idleFrame % 6}`;
        if (this._skinPreview) {
            drawCornPreview(this._skinPreview, sel.characterId, sel.accessoryId, frame);
        }
        if (this._logoCorn) {
            drawCornPreview(this._logoCorn, sel.characterId, sel.accessoryId, frame);
        }
    }

    _startIdle() {
        if (this._idleTimer) return;
        this._idleTimer = setInterval(() => {
            if (this._el.style.display === 'none') return;
            this._idleFrame++;
            this._drawIdle();
        }, 1000 / 7);
    }

    _hide(cb) {
        if (this._idleTimer) { clearInterval(this._idleTimer); this._idleTimer = null; }
        this._el.classList.add('fade-out');
        setTimeout(() => {
            this._el.style.display = 'none';
            cb?.();
        }, 500);
    }
}
