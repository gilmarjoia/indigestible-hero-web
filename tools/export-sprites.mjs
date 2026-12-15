/**
 * export-sprites.mjs — Exporta os mapas de pixel art como PNGs
 *
 * Uso: node tools/export-sprites.mjs
 * Saída: public/sprites/{characters,accessories,obstacles,biomes,ui}/
 *
 * Node PURO, sem dependências nativas: codificador PNG mínimo em JS
 * (node:zlib + CRC32). Os PNGs servem para organização dos assets e
 * para divulgação/itch.io — o jogo NÃO faz fetch deles em runtime
 * (as texturas são geradas a partir dos mesmos mapas em texto, ver
 * src/sprites/). Por isso public/sprites/ está no .gitignore: o push
 * para o GitHub não aceita arquivos binários.
 */
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { GAME_CONFIG } from '../src/config/GameConfig.js';
import { mapToRGBA, validateMap } from '../src/sprites/pixelData.js';
import { composeCorn, CORN_FRAMES } from '../src/sprites/cornComposer.js';
import { ACCESSORIES, ACCESSORY_PALETTE } from '../src/sprites/accessories.js';
import { OBSTACLES, OBSTACLE_PALETTE, COIN_MAP } from '../src/sprites/obstacles.js';
import { FLOOR_TILE, WALL_TILE, BIOME_TILE_PALETTES } from '../src/sprites/tiles.js';
import { BOCA_SCENE_MAPS } from '../src/sprites/bocaScene.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'sprites');

// ─── Codificador PNG mínimo (RGBA, 8 bits, sem interlace) ────
const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function pngChunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
}

/** @param {{ w: number, h: number, data: Uint8ClampedArray }} rgba */
function encodePNG({ w, h, data }) {
    const raw = Buffer.alloc(h * (1 + w * 4));
    for (let y = 0; y < h; y++) {
        raw[y * (1 + w * 4)] = 0; // filtro: nenhum
        Buffer.from(data.buffer, data.byteOffset + y * w * 4, w * 4)
            .copy(raw, y * (1 + w * 4) + 1);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // color type RGBA
    ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
        pngChunk('IHDR', ihdr),
        pngChunk('IDAT', deflateSync(raw, { level: 9 })),
        pngChunk('IEND', Buffer.alloc(0)),
    ]);
}

function writePNG(relPath, mapDef) {
    const problems = validateMap(mapDef, relPath);
    if (problems.length) throw new Error(problems.join('\n'));
    const full = join(OUT, relPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, encodePNG(mapToRGBA(mapDef)));
    return full;
}

/** Repete um mapa N×N (prévia do tile). */
function tileRepeat(mapDef, n) {
    const rows = [];
    for (let ty = 0; ty < n; ty++)
        for (const row of mapDef.rows)
            rows.push(row.repeat(n));
    return { w: mapDef.w * n, h: mapDef.h * n, rows, palette: mapDef.palette };
}

// ─── Exportação ──────────────────────────────────────────────
let count = 0;
const sizes = [];
function track(relPath, mapDef) {
    const full = writePNG(relPath, mapDef);
    const { size } = statSync(full);
    sizes.push({ relPath, size });
    count++;
}

// Personagens: 6 skins × 7 frames × 2 vistas (com o acessório da skin).
for (const ch of GAME_CONFIG.characters) {
    for (const frame of CORN_FRAMES) {
        for (const view of ['front', 'back']) {
            track(`characters/${ch.id}/${view}_${frame}.png`,
                composeCorn(ch.id, null, view, frame));
        }
    }
}

// Acessórios: o overlay sozinho + a prévia no milho padrão (frente).
for (const [id, views] of Object.entries(ACCESSORIES)) {
    for (const view of ['front', 'back']) {
        const ov = views[view];
        if (!ov) continue;
        track(`accessories/${id}_${view}.png`,
            { w: ov.rows[0].length, h: ov.rows.length, rows: ov.rows, palette: ACCESSORY_PALETTE });
    }
    track(`accessories/on_corn/${id}_front.png`,
        composeCorn('corn', id, 'front', 'run0'));
}

// Obstáculos + moeda.
for (const [id, def] of Object.entries(OBSTACLES)) {
    track(`obstacles/${id}.png`,
        { w: def.w, h: def.h, rows: def.rows, palette: OBSTACLE_PALETTE });
}
track('obstacles/coin.png',
    { w: COIN_MAP.w, h: COIN_MAP.h, rows: COIN_MAP.rows, palette: OBSTACLE_PALETTE });

// Biomas: tile 32×32 + prévia 4×4 (128×128).
for (const [biome, pals] of Object.entries(BIOME_TILE_PALETTES)) {
    for (const [kind, rows] of [['floor', FLOOR_TILE], ['wall', WALL_TILE]]) {
        const mapDef = { w: 32, h: 32, rows, palette: pals[kind] };
        track(`biomes/${biome}_${kind}.png`, mapDef);
        track(`biomes/${biome}_${kind}_preview.png`, tileRepeat(mapDef, 4));
    }
}

// Cenário da Boca (correção visual 2026-12-15): língua, dentes,
// parede, céu da boca, garganta e arco.
for (const [name, def] of Object.entries(BOCA_SCENE_MAPS)) {
    track(`biomes/boca_scene_${name}.png`, def);
}

// UI: moeda + rosto/costas do milho padrão (ícones do HUD/menu).
track('ui/coin.png',
    { w: COIN_MAP.w, h: COIN_MAP.h, rows: COIN_MAP.rows, palette: OBSTACLE_PALETTE });
track('ui/corn_face.png', composeCorn('corn', null, 'front', 'run0'));
track('ui/corn_back.png', composeCorn('corn', null, 'back', 'run0'));

const totalBytes = sizes.reduce((s, x) => s + x.size, 0);
console.log(`export-sprites: ${count} PNGs em ${OUT}`);
console.log(`total: ${(totalBytes / 1024).toFixed(1)} KB`);
console.log('amostra:', sizes.slice(0, 3).map(s => `${s.relPath} (${s.size} B)`).join(', '));
