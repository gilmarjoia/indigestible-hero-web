/**
 * pixelData.js — Utilitários PUROS para mapas de pixel art (sem DOM, sem three)
 *
 * Um mapa é { w, h, rows, palette }: rows são strings (1 char = 1 pixel,
 * '.' = transparente) e palette mapeia cada caractere para uma cor '#RRGGBB'.
 * Este módulo é usado tanto pelo jogo (src/sprites/index.js) quanto pelo
 * exportador de PNGs (tools/export-sprites.mjs), para não duplicar lógica.
 */

/** '#RRGGBB' → [r, g, b] (0–255). */
export function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/**
 * Converte um mapa de pixels em RGBA.
 * @param {{ w: number, h: number, rows: string[], palette: object }} mapDef
 * @param {object} [paletteOverride] — cores que substituem as do mapa
 * @returns {{ w: number, h: number, data: Uint8ClampedArray }}
 */
export function mapToRGBA(mapDef, paletteOverride = {}) {
    const { w, h, rows } = mapDef;
    const palette = { ...(mapDef.palette || {}), ...paletteOverride };
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
        const row = rows[y] || '';
        for (let x = 0; x < w; x++) {
            const ch = row[x];
            if (!ch || ch === '.') continue;
            const hex = palette[ch];
            if (!hex) continue; // caractere sem cor → transparente
            const [r, g, b] = hexToRgb(hex);
            const i = (y * w + x) * 4;
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = 255;
        }
    }
    return { w, h, data };
}

/**
 * Valida um mapa: todas as linhas têm o comprimento declarado e todos os
 * caracteres não transparentes existem na paleta.
 * @returns {string[]} lista de problemas (vazia = ok)
 */
export function validateMap(mapDef, name = 'map') {
    const problems = [];
    const { w, h, rows, palette = {} } = mapDef;
    if (rows.length !== h) problems.push(`${name}: ${rows.length} linhas, esperado ${h}`);
    rows.forEach((row, i) => {
        if (row.length !== w) problems.push(`${name} linha ${i}: ${row.length} px, esperado ${w}`);
        for (const ch of row) {
            if (ch !== '.' && !(ch in palette)) problems.push(`${name} linha ${i}: caractere '${ch}' sem cor na paleta`);
        }
    });
    return problems;
}
