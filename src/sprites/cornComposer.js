/**
 * cornComposer.js — Monta o mapa do milho (dados em TEXTO, sem DOM/three)
 *
 * Compõe, em cima do mapa base (frente/costas):
 *  1. a tira inferior do frame de animação (linhas 44–55);
 *  2. os overlays da morte (estrelas de tontura; olhos X só na frente);
 *  3. o acessório embutido da skin + o acessório do slot (loja).
 * A paleta final é a paleta do milho com o palette swap da skin
 * (os 5 campos de GAME_CONFIG.characters[].palette) + as cores fixas
 * dos acessórios.
 *
 * Usado pelo jogo (src/sprites/index.js) e pelo exportador de PNGs
 * (tools/export-sprites.mjs) — a mesma composição nos dois lugares.
 */
import { GAME_CONFIG } from '../config/GameConfig.js';
import {
    CORN_W, CORN_H, CORN_PALETTE,
    CORN_BACK, CORN_FRONT, CORN_LOWER, CORN_LOWER_Y,
    DEAD_STARS, DEAD_EYES,
} from './corn.js';
import { ACCESSORIES, ACCESSORY_PALETTE } from './accessories.js';

/** Frames de animação do milho (a tira inferior de cada um vive em CORN_LOWER). */
export const CORN_FRAMES = ['run0', 'run1', 'run2', 'jump', 'fall', 'slide', 'hurt', 'dead'];

/**
 * Compõe o mapa completo do milho.
 * @param {string} characterId — id da skin
 * @param {string|null} accessoryId — id do acessório do slot (null = nenhum)
 * @param {'front'|'back'} view
 * @param {string} [frame='run0'] — um de CORN_FRAMES
 * @returns {{ w: number, h: number, palette: object, rows: string[] }}
 */
export function composeCorn(characterId, accessoryId, view, frame = 'run0') {
    const character = GAME_CONFIG.characters.find(c => c.id === characterId)
        || GAME_CONFIG.characters[0];
    const base = view === 'front' ? CORN_FRONT : CORN_BACK;

    // Grid mutável com a base.
    const grid = base.map(r => r.split(''));

    // 1. Tira inferior do frame (linhas 44–55). 'hurt' é o impacto
    // imediato (não há vidas): usa a pose achatada da morte.
    const lowerFrame = frame === 'hurt' ? 'dead' : frame;
    if (lowerFrame && CORN_LOWER[lowerFrame]) {
        const strip = CORN_LOWER[lowerFrame];
        for (let i = 0; i < strip.length; i++) {
            grid[CORN_LOWER_Y + i] = strip[i].split('');
        }
    }

    // 2. Overlays de dano/morte (estrelas; olhos X na frente).
    if (frame === 'dead' || frame === 'hurt') {
        for (const { x, y, ch } of DEAD_STARS) grid[y][x] = ch;
        if (view === 'front') {
            for (const { x, y, ch } of DEAD_EYES) grid[y][x] = ch;
        }
    }

    // 3. Acessórios por cima (skin primeiro, slot depois).
    const overlays = [];
    if (character.accessory) overlays.push(ACCESSORIES[character.accessory]?.[view]);
    if (accessoryId && ACCESSORIES[accessoryId]) overlays.push(ACCESSORIES[accessoryId][view]);
    for (const ov of overlays) {
        if (!ov) continue;
        for (let j = 0; j < ov.rows.length; j++) {
            const row = ov.rows[j];
            for (let i = 0; i < row.length; i++) {
                const ch = row[i];
                if (ch === '.') continue;
                const gx = ov.x + i, gy = ov.y + j;
                if (gx >= 0 && gx < CORN_W && gy >= 0 && gy < CORN_H) grid[gy][gx] = ch;
            }
        }
    }

    // Paleta: cores fixas dos acessórios + paleta do milho (a skin troca
    // Y/L/O/D/K por último, então o swap nunca é sobrescrito).
    const palette = { ...ACCESSORY_PALETTE, ...CORN_PALETTE };
    const p = character.palette || {};
    if (p.body) palette.Y = p.body;
    if (p.bodyLight) palette.L = p.bodyLight;
    if (p.kernel) palette.O = p.kernel;
    if (p.kernelDark) palette.D = p.kernelDark;
    if (p.outline) palette.K = p.outline;

    return { w: CORN_W, h: CORN_H, palette, rows: grid.map(r => r.join('')) };
}
