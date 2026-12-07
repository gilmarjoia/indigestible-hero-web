/**
 * PixelArt.js — SHIM de compatibilidade (migração pixel art, 2026-12-07)
 *
 * A arte do milho deixou de ser desenhada com rects em runtime e passou
 * a ser DADOS de pixel art em texto (src/sprites/*.js: mapas de strings
 * + paletas). A API pública continua a mesma — este arquivo só
 * re-exporta a nova implementação (src/sprites/index.js) para não
 * quebrar os imports existentes (PlayerController, SkinManager, MainMenu).
 */
export { getCornTextures, drawCornPreview, drawCorn, PIXEL_W, PIXEL_H, CORN_FRAMES } from '../sprites/index.js';
