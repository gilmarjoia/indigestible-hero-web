/**
 * SkinManager.js — Skins e acessórios do grão 3D
 *
 * Desde a reformulação 3D (2026-12-19) a skin é a cor do corpo
 * (paleta do GameConfig) + acessório embutido em 3D, e o acessório
 * da loja é uma peça 3D presa ao rig (CornModel3D.setSkin). Este
 * módulo mantém a API antiga applySkin(mesh, ...) para quem chama.
 */
import { GAME_CONFIG, getSelectedAccessory, getSelectedCharacter } from '../config/GameConfig.js';

/**
 * Aplica skin + acessório ao modelo 3D do jogador.
 * @param {THREE.Group} mesh — grupo do jogador (userData.model)
 */
export function applySkin(mesh, characterId, accessoryId) {
    if (!mesh?.userData?.model) return;
    const character = GAME_CONFIG.characters.find(c => c.id === characterId)
        || getSelectedCharacter();
    const accessory = accessoryId === undefined
        ? getSelectedAccessory()
        : (GAME_CONFIG.accessories.find(a => a.id === accessoryId) || null);
    const accessoryKey = accessory ? accessory.id : null;
    mesh.userData.model.setSkin(character.id, accessoryKey);
    mesh.userData.characterId = character.id;
    mesh.userData.accessoryId = accessoryKey;
}
