/**
 * cornComposer.js — Monta o mapa do grão de milho (dados em TEXTO)
 *
 * O personagem é um GRÃO único cartoon (ver corn.js): cada frame já é
 * um mapa completo 48×56 por vista (frente/costas), com a pose e o
 * squash & stretch desenhados. O compositor só aplica por cima:
 *  1. o acessório embutido da skin + o acessório do slot (loja);
 *  2. a paleta final (palette swap da skin nos caracteres Y/L/O/D/K
 *     + cores fixas do grão e dos acessórios).
 *
 * Usado pelo jogo (src/sprites/index.js) e pelo exportador de PNGs
 * (tools/export-sprites.mjs) — a mesma composição nos dois lugares.
 */
import { GAME_CONFIG } from '../config/GameConfig.js';
import {
    CORN_W, CORN_H, CORN_PALETTE, CORN_FRAME_MAPS,
} from './corn.js';
import { ACCESSORIES, ACCESSORY_PALETTE } from './accessories.js';

/** Frames de animação do grão (mapas completos em CORN_FRAME_MAPS). */
export const CORN_FRAMES = ['run0', 'run1', 'run2', 'jump', 'fall', 'slide', 'hurt', 'dead'];

/**
 * Compõe o mapa completo do grão.
 * @param {string} characterId — id da skin
 * @param {string|null} accessoryId — id do acessório do slot (null = nenhum)
 * @param {'front'|'back'} view
 * @param {string} [frame='run0'] — um de CORN_FRAMES
 * @returns {{ w: number, h: number, palette: object, rows: string[] }}
 */
export function composeCorn(characterId, accessoryId, view, frame = 'run0') {
    const character = GAME_CONFIG.characters.find(c => c.id === characterId)
        || GAME_CONFIG.characters[0];
    const viewMaps = CORN_FRAME_MAPS[view === 'front' ? 'front' : 'back'];
    const base = viewMaps[frame] || viewMaps.run0;

    // Grid mutável com o mapa completo do frame.
    const grid = base.map(r => r.split(''));

    // Acessórios por cima (skin primeiro, slot depois). As posições em
    // accessories.js foram ajustadas para o corpo do grão novo
    // (topo ~y12, olhos ~y24, corpo x10–38).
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

    // Paleta: cores fixas dos acessórios + paleta do grão (a skin troca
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
