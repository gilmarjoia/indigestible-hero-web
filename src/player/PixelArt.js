/**
 * PixelArt.js — Sprites pixel art 16-bit desenhados proceduralmente
 *
 * Estilo SNES: o milho é um sprite desenhado pixel a pixel num canvas
 * pequeno (48×56) com imageSmoothing desligado e filtro Nearest, e
 * vira textura de um THREE.Sprite. Nada de modelo externo nem imagem
 * baixada — a arte é gerada em código, então cada skin é um PALETTE
 * SWAP clássico de 16 bits: a mesma arte, cores trocadas
 * (GAME_CONFIG.characters[].palette), mais o acessório da skin
 * desenhado em pixels por cima.
 *
 * Vistas: 'back' (costas — o que a câmera vê durante a corrida, com
 * grãos por todo o corpo e o tufo da espiga) e 'front' (rosto — olhos,
 * sorriso e bochecha; aparece no menu, game over e vitória, quando o
 * milho vira para a câmera). O acessório do slot (loja) também é
 * desenhado NA TEXTURA (não é sprite separado): o que é de cabeça
 * aparece nas duas vistas, o que é de rosto só na frente, e o que é
 * de costas (mochila, capa, asas) só atrás — sem z-fighting nem
 * sprite flutuando fora do corpo.
 */
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/GameConfig.js';

export const PIXEL_W = 48;
export const PIXEL_H = 56;

// Largura do corpo (meia-largura em px) por linha — o caroço é mais
// largo no meio e afunila em cima e embaixo. Linhas 0-7 são o tufo.
const BODY_HALF = [
    0, 0, 0, 0, 0, 0, 0, 0,       // 0-7: tufo (sem corpo)
    12, 13, 14, 15,               // 8-11
    16, 17, 18, 18,               // 12-15
    19, 19, 20, 20,               // 16-19
    21, 21, 21, 21,               // 20-23
    21, 21, 21, 21,               // 24-27
    21, 21, 21, 21,               // 28-31
    21, 21, 21, 21,               // 32-35
    20, 20, 20, 20,               // 36-39
    19, 19, 18, 18,               // 40-43
    17, 16, 15, 14,               // 44-47
    13, 12, 11, 9,                // 48-51
    7, 5, 3, 1,                   // 52-55
];

const CX = PIXEL_W / 2; // centro x = 24

/** Paleta padrão (milho amarelo) — skins trocam essas cores. */
const DEFAULT_PALETTE = {
    body: '#FFD93B',
    bodyLight: '#FFE98A',
    kernel: '#F5A623',
    kernelDark: '#D98E04',
    outline: '#7A5200',
    cheek: '#FF9EBB',
    leaf: '#66BB6A',
    leafDark: '#4E8A44',
};

function _pal(character) {
    return { ...DEFAULT_PALETTE, ...(character?.palette || {}) };
}

/** Preenche um retângulo em coordenadas de pixel do grid. */
function _px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Corpo do milho: fileiras de pixels com contorno escuro. */
function _drawBody(ctx, pal) {
    for (let y = 8; y < PIXEL_H; y++) {
        const hw = BODY_HALF[y];
        if (hw <= 0) continue;
        // Contorno (1 px de cada lado) + preenchimento.
        _px(ctx, CX - hw, y, hw * 2, 1, pal.outline);
        _px(ctx, CX - hw + 1, y, hw * 2 - 2, 1, pal.body);
    }
    // Luz da esquerda: coluna clara de 2 px.
    for (let y = 12; y < 44; y++) {
        const hw = BODY_HALF[y];
        if (hw > 14) _px(ctx, CX - hw + 2, y, 2, 1, pal.bodyLight);
    }
    // Sombra da direita: coluna escura de 2 px.
    for (let y = 12; y < 44; y++) {
        const hw = BODY_HALF[y];
        if (hw > 14) _px(ctx, CX + hw - 4, y, 2, 1, pal.kernelDark);
    }
}

/** Grãos: blocos 5×5 com 1 px de vão, em grade, pulando a área do rosto. */
function _drawKernels(ctx, pal, view) {
    const faceZone = view === 'front'
        ? { x0: 13, x1: 35, y0: 19, y1: 38 }
        : null;
    for (let gy = 12; gy <= 46; gy += 6) {
        for (let gx = 6; gx <= 38; gx += 6) {
            // Só desenha o grão se o centro estiver dentro do corpo.
            const cx = gx + 2, cy = gy + 2;
            const hw = BODY_HALF[cy] ?? 0;
            if (hw <= 0 || Math.abs(cx - CX) > hw - 3) continue;
            if (faceZone && cx > faceZone.x0 && cx < faceZone.x1 && cy > faceZone.y0 && cy < faceZone.y1) continue;
            const shade = ((gx / 6 + gy / 6) % 2 === 0) ? pal.kernel : pal.kernelDark;
            _px(ctx, gx, gy, 5, 5, shade);
            _px(ctx, gx, gy, 5, 1, pal.bodyLight); // brilho no topo do grão
        }
    }
}

/** Tufo de folhas verdes da espiga (topo, nas duas vistas). */
function _drawHusk(ctx, pal) {
    // Folha central (ereta) + duas laterais inclinadas.
    _px(ctx, 22, 0, 4, 10, pal.leaf);
    _px(ctx, 23, 0, 2, 10, pal.leafDark);
    _px(ctx, 15, 2, 4, 8, pal.leaf);
    _px(ctx, 16, 2, 2, 8, pal.leafDark);
    _px(ctx, 29, 2, 4, 8, pal.leaf);
    _px(ctx, 30, 2, 2, 8, pal.leafDark);
    _px(ctx, 22, 8, 4, 3, pal.leafDark); // caule
}

/** Rosto (só na vista frontal): olhos, pupilas, sorriso, bochechas. */
function _drawFace(ctx, pal) {
    for (const s of [-1, 1]) {
        const ex = CX + s * 9;
        // Olho branco 6×8 + pupila preta 3×5 + brilho 1×1.
        _px(ctx, ex - 3, 21, 6, 8, '#FFFFFF');
        _px(ctx, ex - 3, 21, 6, 1, '#D8D8D8');
        _px(ctx, ex - 1, 23, 3, 5, '#1A1A1A');
        _px(ctx, ex - 1, 23, 1, 1, '#FFFFFF');
        // Bochecha rosa 4×3.
        _px(ctx, ex + s * 4 - 2, 31, 4, 3, pal.cheek);
    }
    // Sorriso: arco de pixels (3 linhas).
    _px(ctx, 20, 33, 8, 1, '#5D4037');
    _px(ctx, 19, 32, 2, 1, '#5D4037');
    _px(ctx, 27, 32, 2, 1, '#5D4037');
    _px(ctx, 21, 34, 6, 1, '#5D4037');
}

/** Acessório embutido da skin, desenhado em pixels. */
function _drawSkinAccessory(ctx, accessory, view) {
    if (!accessory) return;
    if (accessory === 'sunglasses') {
        if (view !== 'front') { _px(ctx, 10, 20, 28, 2, '#111111'); return; }
        _px(ctx, 13, 20, 10, 6, '#111111');
        _px(ctx, 25, 20, 10, 6, '#111111');
        _px(ctx, 23, 22, 2, 2, '#111111');
        _px(ctx, 14, 21, 3, 1, '#555555');
        _px(ctx, 26, 21, 3, 1, '#555555');
    } else if (accessory === 'bandana_red') {
        _px(ctx, 8, 10, 32, 5, '#D32F2F');
        _px(ctx, 8, 10, 32, 1, '#FF6659');
        _px(ctx, 10, 15, 4, 2, '#D32F2F');
        if (view === 'back') {
            _px(ctx, 18, 15, 4, 6, '#D32F2F');
            _px(ctx, 26, 15, 4, 5, '#B71C1C');
        }
    } else if (accessory === 'pirate_hat') {
        // Tricórnio preto: aba larga + copa.
        _px(ctx, 6, 12, 36, 3, '#1A1A1A');
        _px(ctx, 12, 4, 24, 8, '#1A1A1A');
        _px(ctx, 12, 4, 24, 2, '#333333');
        _px(ctx, 22, 7, 4, 3, '#FFFFFF'); // caveirinha (2 olhos + boca)
        _px(ctx, 22, 7, 1, 1, '#1A1A1A');
        _px(ctx, 25, 7, 1, 1, '#1A1A1A');
        _px(ctx, 23, 9, 2, 1, '#1A1A1A');
        if (view === 'front') {
            // Tapa-olho no olho direito + tira.
            _px(ctx, 29, 21, 7, 7, '#111111');
            _px(ctx, 10, 19, 26, 1, '#111111');
        }
    } else if (accessory === 'robot_visor') {
        if (view === 'front') {
            _px(ctx, 11, 20, 26, 6, '#222831');
            _px(ctx, 22, 21, 4, 4, '#00E5FF');
            _px(ctx, 23, 22, 2, 2, '#FFFFFF');
        } else {
            _px(ctx, 6, 24, 4, 10, '#78909C');
            _px(ctx, 38, 24, 4, 10, '#78909C');
        }
    } else if (accessory === 'ninja_mask') {
        _px(ctx, 8, 10, 32, 4, '#D32F2F'); // faixa vermelha
        if (view === 'front') {
            _px(ctx, 12, 30, 24, 8, '#1A1A1A'); // máscara (boca coberta)
            _px(ctx, 12, 30, 24, 1, '#333333');
        } else {
            _px(ctx, 18, 14, 3, 7, '#D32F2F');
            _px(ctx, 27, 14, 3, 6, '#B71C1C');
        }
    }
}

/** Acessório do slot (loja), desenhado em pixels sobre a textura. */
function _drawSlotAccessory(ctx, accessoryId, view) {
    if (!accessoryId) return;
    switch (accessoryId) {
        case 'hat': // chapéu de caubói marrom
            _px(ctx, 5, 12, 38, 3, '#6D4C41');
            _px(ctx, 14, 3, 20, 9, '#6D4C41');
            _px(ctx, 14, 3, 20, 2, '#8D6E63');
            _px(ctx, 14, 9, 20, 2, '#4E342E');
            break;
        case 'cap': // boné vermelho + aba branca
            _px(ctx, 10, 6, 28, 7, '#E53935');
            _px(ctx, 10, 6, 28, 2, '#FF6659');
            _px(ctx, 10, 12, 28, 2, '#E53935');
            if (view === 'front') _px(ctx, 12, 13, 24, 3, '#FFFFFF');
            break;
        case 'crown': // coroa dourada
            _px(ctx, 11, 6, 26, 7, '#FFD700');
            _px(ctx, 11, 2, 4, 5, '#FFD700');
            _px(ctx, 18, 0, 4, 7, '#FFD700');
            _px(ctx, 26, 0, 4, 7, '#FFD700');
            _px(ctx, 33, 2, 4, 5, '#FFD700');
            _px(ctx, 18, 8, 4, 3, '#E53935');
            _px(ctx, 26, 8, 4, 3, '#1E88E5');
            break;
        case 'glasses':
            _drawSkinAccessory(ctx, 'sunglasses', view);
            break;
        case 'mask': // máscara vermelha de herói
            if (view === 'front') {
                _px(ctx, 11, 20, 26, 5, '#E53935');
                _px(ctx, 14, 21, 4, 3, '#FFFFFF');
                _px(ctx, 30, 21, 4, 3, '#FFFFFF');
            } else {
                _px(ctx, 8, 21, 4, 3, '#E53935');
                _px(ctx, 36, 21, 4, 3, '#E53935');
            }
            break;
        case 'bandana': // bandana azul
            _px(ctx, 8, 10, 32, 5, '#1E88E5');
            _px(ctx, 8, 10, 32, 1, '#64B5F6');
            if (view === 'back') {
                _px(ctx, 18, 15, 4, 6, '#1E88E5');
                _px(ctx, 26, 15, 4, 5, '#0D47A1');
            }
            break;
        case 'backpack': // mochila — só aparece por trás
            if (view === 'back') {
                _px(ctx, 4, 22, 14, 18, '#8D6E63');
                _px(ctx, 4, 22, 14, 3, '#6D4C41');
                _px(ctx, 8, 30, 6, 8, '#5D4037');
                _px(ctx, 4, 40, 14, 2, '#6D4C41');
            } else {
                _px(ctx, 4, 24, 3, 12, '#8D6E63');
                _px(ctx, 41, 24, 3, 12, '#8D6E63');
            }
            break;
        case 'cape': // capa vermelha — bordas aparecem dos lados/atrás
            _px(ctx, 2, 18, 5, 30, '#D32F2F');
            _px(ctx, 41, 18, 5, 30, '#D32F2F');
            if (view === 'back') {
                _px(ctx, 7, 20, 34, 28, '#C62828');
                _px(ctx, 7, 20, 34, 2, '#FF6659');
            }
            break;
        case 'chain': // corrente dourada no peito (frente)
            if (view === 'front') {
                _px(ctx, 14, 40, 20, 3, '#FFD700');
                _px(ctx, 16, 43, 16, 2, '#FFD700');
                _px(ctx, 22, 45, 4, 4, '#FFD700');
            } else {
                _px(ctx, 14, 40, 20, 2, '#B8860B');
            }
            break;
        case 'wings': // asas brancas nas laterais
            _px(ctx, 0, 20, 8, 12, '#FFFFFF');
            _px(ctx, 40, 20, 8, 12, '#FFFFFF');
            _px(ctx, 1, 22, 6, 2, '#E0E0E0');
            _px(ctx, 41, 22, 6, 2, '#E0E0E0');
            break;
        case 'horns': // chifres vermelhos
            _px(ctx, 10, 2, 5, 10, '#E53935');
            _px(ctx, 11, 2, 3, 4, '#FF6659');
            _px(ctx, 33, 2, 5, 10, '#E53935');
            _px(ctx, 34, 2, 3, 4, '#FF6659');
            break;
        case 'headphones': // fone preto
            _px(ctx, 8, 8, 32, 3, '#222222');
            _px(ctx, 5, 18, 6, 10, '#222222');
            _px(ctx, 37, 18, 6, 10, '#222222');
            _px(ctx, 6, 20, 4, 6, '#555555');
            _px(ctx, 38, 20, 4, 6, '#555555');
            break;
        default:
            break;
    }
}

/** Desenha o milho completo num contexto 2D (grid 48×56). */
export function drawCorn(ctx, character, accessoryId, view) {
    const pal = _pal(character);
    ctx.clearRect(0, 0, PIXEL_W, PIXEL_H);
    // Acessórios de costas primeiro (ficam atrás do corpo).
    if (accessoryId === 'cape' || accessoryId === 'wings' || accessoryId === 'backpack') {
        _drawSlotAccessory(ctx, accessoryId, view);
    }
    _drawBody(ctx, pal);
    _drawKernels(ctx, pal, view);
    _drawHusk(ctx, pal);
    if (view === 'front') _drawFace(ctx, pal);
    _drawSkinAccessory(ctx, character?.accessory, view);
    if (accessoryId && accessoryId !== 'cape' && accessoryId !== 'wings' && accessoryId !== 'backpack') {
        _drawSlotAccessory(ctx, accessoryId, view);
    }
}

// ─── Cache de texturas ────────────────────────────────────────
const _texCache = new Map();

function _makeTexture(character, accessoryId, view) {
    const canvas = document.createElement('canvas');
    canvas.width = PIXEL_W;
    canvas.height = PIXEL_H;
    const ctx = canvas.getContext('2d');
    drawCorn(ctx, character, accessoryId, view);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

/**
 * Texturas frente/costas do personagem, com palette swap + acessórios.
 * @returns {{ front: THREE.CanvasTexture, back: THREE.CanvasTexture }}
 */
export function getCornTextures(characterId, accessoryId) {
    const key = `${characterId}|${accessoryId ?? 'none'}`;
    if (!_texCache.has(key)) {
        const character = GAME_CONFIG.characters.find(c => c.id === characterId)
            || GAME_CONFIG.characters[0];
        _texCache.set(key, {
            front: _makeTexture(character, accessoryId, 'front'),
            back: _makeTexture(character, accessoryId, 'back'),
            canvasFront: null,
        });
    }
    return _texCache.get(key);
}

/**
 * Desenha o milho de frente num canvas 2D (prévia da loja no menu).
 * O canvas é escalado com imageSmoothing desligado para os pixels
 * ficarem grandes e nítidos.
 */
export function drawCornPreview(canvas, characterId, accessoryId) {
    const character = GAME_CONFIG.characters.find(c => c.id === characterId)
        || GAME_CONFIG.characters[0];
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Desenha num canvas temporário no grid e amplia.
    const tmp = document.createElement('canvas');
    tmp.width = PIXEL_W;
    tmp.height = PIXEL_H;
    drawCorn(tmp.getContext('2d'), character, accessoryId, 'front');
    ctx.drawImage(tmp, 0, 0, canvas.width, canvas.height);
}
