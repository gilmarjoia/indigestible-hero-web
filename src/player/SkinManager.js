/**
 * SkinManager.js — Skins e acessórios em PIXEL ART (estilo SNES)
 *
 * MIGRAÇÃO PIXEL ART (2026-12-07): o jogador é um THREE.Sprite com
 * textura gerada a partir de MAPAS DE PIXEL ART em texto (src/sprites/:
 * 1 char = 1 pixel + paleta). Cada skin é um PALETTE SWAP clássico de
 * 16 bits: a mesma arte, cores trocadas (GAME_CONFIG.characters[].palette),
 * mais o acessório da skin em pixels. O acessório do slot (loja) também
 * é desenhado NA TEXTURA (não é sprite separado): o que é de cabeça
 * aparece nas duas vistas, o que é de rosto só na frente, e o que é
 * de costas (mochila, capa, asas) só atrás.
 *
 * applySkin() só troca as texturas do sprite (o PlayerController
 * decide se mostra a vista de costas ou de frente e qual frame de
 * animação, conforme o estado do jogo). As texturas são cacheadas por
 * (skin, acessório, frame) em src/sprites/index.js, então trocar de
 * skin/acessório/frame nunca redesenha nem duplica nada.
 */
import { GAME_CONFIG, getSelectedAccessory, getSelectedCharacter } from '../config/GameConfig.js';
import { getCornTextures } from '../sprites/index.js';

/**
 * Aplica skin + acessório ao jogador: troca as texturas pixel do sprite.
 * @param {THREE.Group} mesh — grupo do jogador (userData.playerSprite)
 * @param {string} [characterId] — id da skin (padrão: a selecionada)
 * @param {string|null} [accessoryId] — id do acessório (padrão: o selecionado)
 * @param {string} [frame='run0'] — frame de animação atual
 */
export function applySkin(mesh, characterId, accessoryId, frame = 'run0') {
    if (!mesh) return;
    const character = GAME_CONFIG.characters.find(c => c.id === characterId)
        || getSelectedCharacter();
    const accessory = accessoryId === undefined
        ? getSelectedAccessory()
        : (GAME_CONFIG.accessories.find(a => a.id === accessoryId) || null);
    const accessoryKey = accessory ? accessory.id : null;

    const tex = getCornTextures(character.id, accessoryKey, frame);
    mesh.userData.textures = tex;
    mesh.userData.characterId = character.id;
    mesh.userData.accessoryId = accessoryKey;
    mesh.userData.frame = frame;

    // Mostra a vista atual (o PlayerController corrige para frente/
    // costas no próximo update, conforme o estado do jogo).
    const mat = mesh.userData.spriteMaterial;
    if (mat) {
        mat.map = tex.back;
        mat.needsUpdate = true;
    }
}
