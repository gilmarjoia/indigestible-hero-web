/**
 * index.js — Fábrica de texturas pixel art (dados em TEXTO → THREE / canvas 2D)
 *
 * MIGRAÇÃO PIXEL ART (2026-12-07): os sprites deixaram de ser desenhados
 * com rects em runtime (o antigo PixelArt.js) e passaram a ser DADOS de
 * pixel art em texto (src/sprites/*.js: mapas de strings + paletas).
 * Este módulo resolve os mapas em texturas: canvas + ImageData +
 * NearestFilter, com cache por combinação (skin + acessório + frame).
 *
 * Nada aqui faz fetch de PNG: o jogo não depende de nenhum arquivo de
 * imagem em runtime. Os PNGs exportados por tools/export-sprites.mjs
 * servem só para organização/divulgação (ver CHANGES.md).
 */
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/GameConfig.js';
import { mapToRGBA } from './pixelData.js';
import { composeCorn, CORN_FRAMES } from './cornComposer.js';
import { CORN_W, CORN_H } from './corn.js';
import { OBSTACLES, OBSTACLE_PALETTE, COIN_MAP } from './obstacles.js';
import { FLOOR_TILE, WALL_TILE, BOCA_FLOOR_TILE, BOCA_WALL_TILE, BIOME_TILE_PALETTES, TILE_W, TILE_H } from './tiles.js';
import { BOCA_SCENE_MAPS, BOCA_SCENE_REPEAT } from './bocaScene.js';
import { ESOFAGO_SCENE_MAPS, ESOFAGO_SCENE_REPEAT } from './esofagoScene.js';
import { ESTOMAGO_SCENE_MAPS, ESTOMAGO_SCENE_REPEAT } from './estomagoScene.js';
import { DELGADO_SCENE_MAPS, DELGADO_SCENE_REPEAT } from './delgadoScene.js';
import { POWERUP_MAPS } from './powerups.js';

export const PIXEL_W = CORN_W;
export const PIXEL_H = CORN_H;
export { CORN_FRAMES };

/** Converte um mapa de pixels numa CanvasTexture (NearestFilter). */
function _textureFromMap(mapDef, { repeat = false } = {}) {
    const { w, h, data } = mapToRGBA(mapDef);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    if (repeat) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
    }
    return tex;
}

// ─── Personagem ─────────────────────────────────────────────
const _cornTexCache = new Map();

/**
 * Texturas frente/costas do milho para uma combinação
 * (skin + acessório + frame de animação).
 * @returns {{ front: THREE.CanvasTexture, back: THREE.CanvasTexture }}
 */
export function getCornTextures(characterId, accessoryId, frame = 'run0') {
    const key = `${characterId}|${accessoryId ?? 'none'}|${frame}`;
    if (!_cornTexCache.has(key)) {
        _cornTexCache.set(key, {
            front: _textureFromMap(composeCorn(characterId, accessoryId, 'front', frame)),
            back: _textureFromMap(composeCorn(characterId, accessoryId, 'back', frame)),
        });
    }
    return _cornTexCache.get(key);
}

// ─── Obstáculos e moeda ─────────────────────────────────────
const _obstacleTexCache = new Map();

/** Textura do sprite de um obstáculo (cache por tipo). */
export function getObstacleTexture(type) {
    if (!_obstacleTexCache.has(type)) {
        const def = OBSTACLES[type] ?? OBSTACLES.generic;
        _obstacleTexCache.set(type, _textureFromMap({
            w: def.w, h: def.h, rows: def.rows, palette: OBSTACLE_PALETTE,
        }));
    }
    return _obstacleTexCache.get(type);
}

/** Definição do obstáculo (dimensões do sprite no mundo). */
export function getObstacleDef(type) {
    return OBSTACLES[type] ?? OBSTACLES.generic;
}

let _coinTex = null;
/** Textura da moeda. */
export function getCoinTexture() {
    if (!_coinTex) {
        _coinTex = _textureFromMap({
            w: COIN_MAP.w, h: COIN_MAP.h, rows: COIN_MAP.rows, palette: OBSTACLE_PALETTE,
        });
    }
    return _coinTex;
}

// ─── Tiles do cenário ───────────────────────────────────────
const _tileTexCache = new Map();

/**
 * Textura repetível do tile de um bioma ('floor' ou 'wall').
 * A cor vem da paleta do bioma — mesmo padrão, cores trocadas.
 */
export function getTileTexture(biome, kind) {
    const key = `${biome}|${kind}`;
    if (!_tileTexCache.has(key)) {
        const palettes = BIOME_TILE_PALETTES[biome] ?? BIOME_TILE_PALETTES.boca;
        // Boca cartoon (2026-12-12): tiles próprios, lisos e saturados.
        const rows = biome === 'boca'
            ? (kind === 'wall' ? BOCA_WALL_TILE : BOCA_FLOOR_TILE)
            : (kind === 'wall' ? WALL_TILE : FLOOR_TILE);
        _tileTexCache.set(key, _textureFromMap({
            w: TILE_W, h: TILE_H, rows, palette: palettes[kind] ?? palettes.floor,
        }, { repeat: true }));
    }
    return _tileTexCache.get(key);
}

// ─── Cenário da Boca (correção visual 2026-12-15) ───────────
const _bocaSceneTexCache = new Map();

/**
 * Textura de um elemento do cenário da Boca (língua, molar, dente
 * superior, parede, céu da boca, garganta, arco — ver bocaScene.js).
 * Mapas gerados em dados de texto, NearestFilter como todo o resto.
 */
export function getBocaSceneTexture(name) {
    if (!_bocaSceneTexCache.has(name)) {
        const def = BOCA_SCENE_MAPS[name];
        _bocaSceneTexCache.set(name, _textureFromMap(def, {
            repeat: !!BOCA_SCENE_REPEAT[name],
        }));
    }
    return _bocaSceneTexCache.get(name);
}

// ─── Cenário do Esôfago (bioma 02, 2026-12-17) ──────────────
const _esofagoSceneTexCache = new Map();

/**
 * Textura de um elemento do cenário do Esôfago (parede do túnel
 * muscular, pista de tecido, abertura profunda, muco, comida,
 * obstáculos de tecido — ver esofagoScene.js). Mapas gerados em
 * dados de texto, NearestFilter como todo o resto.
 */
export function getEsofagoSceneTexture(name) {
    if (!_esofagoSceneTexCache.has(name)) {
        const def = ESOFAGO_SCENE_MAPS[name];
        _esofagoSceneTexCache.set(name, _textureFromMap(def, {
            repeat: !!ESOFAGO_SCENE_REPEAT[name],
        }));
    }
    return _esofagoSceneTexCache.get(name);
}

// ─── Cenário do Estômago (bioma 03, 2026-12-17) ─────────────
const _estomagoSceneTexCache = new Map();

/**
 * Textura de um elemento do cenário do Estômago (parede da câmara,
 * lago de ácido, plataformas, gêiser, detritos — ver
 * estomagoScene.js). Mapas gerados em dados de texto, NearestFilter.
 */
export function getEstomagoSceneTexture(name) {
    if (!_estomagoSceneTexCache.has(name)) {
        const def = ESTOMAGO_SCENE_MAPS[name];
        _estomagoSceneTexCache.set(name, _textureFromMap(def, {
            repeat: !!ESTOMAGO_SCENE_REPEAT[name],
        }));
    }
    return _estomagoSceneTexCache.get(name);
}

// ─── Cenário do Intestino Delgado (bioma 04, 2026-12-19) ────
const _delgadoSceneTexCache = new Map();

/**
 * Textura de um elemento do cenário do Intestino Delgado (parede
 * do cânion de vilosidades, pista orgânica, aglomerados de
 * vilosidades-obstáculo, setas de descida, vírus decorativo —
 * ver delgadoScene.js). Mapas gerados em dados de texto,
 * NearestFilter como todo o resto.
 */
export function getDelgadoSceneTexture(name) {
    if (!_delgadoSceneTexCache.has(name)) {
        const def = DELGADO_SCENE_MAPS[name];
        _delgadoSceneTexCache.set(name, _textureFromMap(def, {
            repeat: !!DELGADO_SCENE_REPEAT[name],
        }));
    }
    return _delgadoSceneTexCache.get(name);
}

// ─── Power-ups (2026-12-19) ─────────────────────────────────
const _powerUpTexCache = new Map();

/**
 * Textura de um ícone de power-up (ou 'glowRing'/'popcornOverlay').
 * Mapas em dados de texto (powerups.js), NearestFilter.
 */
export function getPowerUpTexture(name) {
    if (!_powerUpTexCache.has(name)) {
        _powerUpTexCache.set(name, _textureFromMap(POWERUP_MAPS[name]));
    }
    return _powerUpTexCache.get(name);
}

export { POWERUP_MAPS };

// ─── Sprites THREE ──────────────────────────────────────────

/**
 * Cria um THREE.Sprite billboard a partir de um mapa de pixels.
 * @param {{ w: number, h: number, rows: string[], palette: object }} mapDef
 * @param {number} width — largura no mundo (m)
 * @param {number} height — altura no mundo (m)
 */
export function makeSprite(mapDef, width, height) {
    const tex = _textureFromMap(mapDef);
    const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.5,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(width, height, 1);
    sprite.center.set(0.5, 0.5);
    return sprite;
}

// ─── Prévias em canvas 2D (menu, HUD, game over) ────────────

/** Desenha um mapa de pixels num canvas 2D, ampliado sem suavização. */
export function drawMapToCanvas(canvas, mapDef) {
    const { w, h, data } = mapToRGBA(mapDef);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    tmp.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(tmp, 0, 0, canvas.width, canvas.height);
}

/**
 * Desenha o milho de frente num canvas 2D (prévia da loja no menu).
 * O canvas é escalado com imageSmoothing desligado para os pixels
 * ficarem grandes e nítidos.
 */
export function drawCornPreview(canvas, characterId, accessoryId, frame = 'idle0') {
    drawMapToCanvas(canvas, composeCorn(characterId, accessoryId, 'front', frame));
}

/**
 * Desenha o milho completo num contexto 2D (grid 64×64) — compatibilidade
 * com a API antiga do PixelArt.js.
 */
export function drawCorn(ctx, character, accessoryId, view) {
    const characterId = typeof character === 'string' ? character : character?.id;
    const mapDef = composeCorn(characterId, accessoryId, view === 'front' ? 'front' : 'back', 'idle0');
    const { w, h, data } = mapToRGBA(mapDef);
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    tmp.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(tmp, 0, 0);
}
