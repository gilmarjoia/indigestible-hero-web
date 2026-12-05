/**
 * SkinManager.js — Skins de personagem e acessórios (primitivas 3D simples)
 *
 * O jogador é um milho (esfera achatada, raio ~0.5; frente = +Z, topo
 * y ≈ +0.5, costas = -Z, que é o lado que a câmera vê). Cada skin tem
 * uma cor de corpo (GameConfig.characters[].color) + um acessório
 * embutido; o slot de acessório (GameConfig.accessories) adiciona mais
 * um item por cima. Tudo é feito com caixas, cilindros, cones e esferas
 * — nenhum modelo externo.
 *
 * Os acessórios usam MeshBasicMaterial (sem iluminação) de propósito:
 * são detalhes pequenos e precisam continuar visíveis mesmo quando a
 * luz do bioma muda. applySkin() remove o grupo antigo e constrói o
 * novo, então trocar de skin/acessório nunca duplica malhas.
 */
import * as THREE from 'three';
import { GAME_CONFIG, getSelectedAccessory, getSelectedCharacter } from '../config/GameConfig.js';

// ─── Helpers de primitivas ──────────────────────────────────────
function _mat(color) {
    return new THREE.MeshBasicMaterial({ color });
}

function _box(w, h, d, color, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), _mat(color));
    m.position.set(x, y, z);
    return m;
}

function _cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 10) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), _mat(color));
    m.position.set(x, y, z);
    return m;
}

function _sphere(r, color, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 8), _mat(color));
    m.position.set(x, y, z);
    return m;
}

function _cone(r, h, color, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), _mat(color));
    m.position.set(x, y, z);
    return m;
}

// ─── Acessórios embutidos nas skins ─────────────────────────────
/** Acessório visual que cada skin já traz (id em characters[].accessory). */
const SKIN_ACCESSORIES = {
    // Óculos escuros na frente do rosto.
    sunglasses: () => [
        _box(0.2, 0.12, 0.04, 0x111111, -0.16, 0.16, 0.4),
        _box(0.2, 0.12, 0.04, 0x111111, 0.16, 0.16, 0.4),
        _box(0.14, 0.03, 0.03, 0x111111, 0, 0.16, 0.4),
    ],
    // Bandana vermelha de capitão + nó atrás.
    bandana_red: () => [
        _cyl(0.37, 0.37, 0.13, 0xD32F2F, 0, 0.3, 0, 12),
        _box(0.12, 0.12, 0.05, 0xD32F2F, 0, 0.3, -0.38),
    ],
    // Chapéu de pirata + tapa-olho no olho direito.
    pirate_hat: () => [
        _cyl(0.55, 0.55, 0.06, 0x1A1A1A, 0, 0.44, 0, 12),
        _cone(0.32, 0.3, 0x1A1A1A, 0, 0.6, 0),
        _box(0.14, 0.14, 0.03, 0x111111, 0.18, 0.16, 0.41),
        _box(0.4, 0.02, 0.02, 0x111111, 0, 0.22, 0.41),
    ],
    // Visor escuro com olho central brilhante (robô).
    robot_visor: () => [
        _box(0.55, 0.14, 0.05, 0x222831, 0, 0.16, 0.4),
        _sphere(0.06, 0x00E5FF, 0, 0.16, 0.43),
        _box(0.08, 0.3, 0.05, 0x78909C, -0.38, 0, 0),
        _box(0.08, 0.3, 0.05, 0x78909C, 0.38, 0, 0),
    ],
    // Máscara preta no rosto + faixa vermelha com fitas atrás (ninja).
    ninja_mask: () => [
        _box(0.5, 0.22, 0.05, 0x1A1A1A, 0, -0.08, 0.4),
        _cyl(0.37, 0.37, 0.1, 0xD32F2F, 0, 0.32, 0, 12),
        _box(0.06, 0.3, 0.02, 0xD32F2F, -0.1, 0.25, -0.4),
        _box(0.06, 0.24, 0.02, 0xD32F2F, 0.08, 0.22, -0.4),
    ],
};

// ─── Acessórios do slot (loja) ──────────────────────────────────
/** Um acessório equipável por vez (id em accessories[]). */
const SLOT_ACCESSORIES = {
    hat: () => [
        _cyl(0.55, 0.55, 0.06, 0x6D4C41, 0, 0.44, 0, 12),
        _cyl(0.3, 0.32, 0.26, 0x6D4C41, 0, 0.58, 0),
    ],
    cap: () => [
        (() => {
            const s = _sphere(0.38, 0xE53935, 0, 0.32, 0);
            s.scale.set(1, 0.6, 1);
            return s;
        })(),
        _box(0.34, 0.04, 0.22, 0xFFFFFF, 0, 0.3, 0.45),
    ],
    crown: () => {
        const parts = [_cyl(0.34, 0.36, 0.22, 0xFFD700, 0, 0.48, 0, 12)];
        for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2;
            parts.push(_cone(0.07, 0.16, 0xFFD700, Math.cos(a) * 0.3, 0.66, Math.sin(a) * 0.3));
        }
        return parts;
    },
    glasses: () => SKIN_ACCESSORIES.sunglasses(),
    mask: () => [
        _box(0.52, 0.13, 0.04, 0xE53935, 0, 0.16, 0.41),
        _box(0.1, 0.05, 0.02, 0xE53935, -0.28, 0.16, 0.4),
        _box(0.1, 0.05, 0.02, 0xE53935, 0.28, 0.16, 0.4),
    ],
    bandana: () => [
        _cyl(0.37, 0.37, 0.12, 0x1E88E5, 0, 0.3, 0, 12),
        _box(0.12, 0.12, 0.05, 0x1E88E5, 0, 0.3, -0.38),
    ],
    backpack: () => [
        _box(0.5, 0.6, 0.22, 0x8D6E63, 0, 0.05, -0.48),
        _box(0.52, 0.12, 0.24, 0x6D4C41, 0, 0.3, -0.48),
        _box(0.08, 0.5, 0.05, 0x5D4037, -0.18, 0.05, -0.36),
        _box(0.08, 0.5, 0.05, 0x5D4037, 0.18, 0.05, -0.36),
    ],
    cape: () => {
        const cape = _box(0.72, 0.95, 0.05, 0xD32F2F, 0, -0.12, -0.5);
        cape.rotation.x = 0.15;
        return [cape];
    },
    chain: () => {
        const chain = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 8, 16), _mat(0xFFD700));
        chain.position.set(0, -0.08, 0);
        chain.rotation.x = Math.PI / 2 - 0.35;
        return [chain];
    },
    wings: () => {
        const left = _box(0.1, 0.5, 0.3, 0xFFFFFF, -0.42, 0.15, -0.35);
        left.rotation.z = 0.5;
        const right = _box(0.1, 0.5, 0.3, 0xFFFFFF, 0.42, 0.15, -0.35);
        right.rotation.z = -0.5;
        return [left, right];
    },
    horns: () => [
        _cone(0.09, 0.28, 0xE53935, -0.26, 0.58, 0),
        _cone(0.09, 0.28, 0xE53935, 0.26, 0.58, 0),
    ],
    headphones: () => {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 8, 16, Math.PI), _mat(0x222222));
        band.position.set(0, 0.3, 0);
        return [
            band,
            _cyl(0.09, 0.09, 0.14, 0x222222, -0.38, 0.28, 0),
            _cyl(0.09, 0.09, 0.14, 0x222222, 0.38, 0.28, 0),
        ];
    },
};

// Acessório do slot que é igual ao da skin (não desenhar duas vezes).
const SLOT_EQUALS_SKIN = {
    glasses: 'sunglasses',
    bandana: 'bandana_red',
};

/**
 * Aplica skin + acessório ao mesh do jogador: troca a cor do corpo e
 * reconstrói os acessórios (remove o grupo anterior primeiro).
 * @param {THREE.Mesh} mesh — mesh do jogador (material toon)
 * @param {string} [characterId] — id da skin (padrão: a selecionada)
 * @param {string|null} [accessoryId] — id do acessório (padrão: o selecionado)
 */
export function applySkin(mesh, characterId, accessoryId) {
    if (!mesh) return;
    const character = GAME_CONFIG.characters.find(c => c.id === characterId)
        || getSelectedCharacter();
    const accessory = accessoryId === undefined
        ? getSelectedAccessory()
        : (GAME_CONFIG.accessories.find(a => a.id === accessoryId) || null);

    // Cor do corpo (material toon do milho).
    if (mesh.material?.uniforms?.uColor) {
        mesh.material.uniforms.uColor.value.setHex(character.color);
    }

    // Remove o grupo de acessórios anterior (nunca duplica).
    const old = mesh.userData.skinGroup;
    if (old) {
        mesh.remove(old);
        old.traverse(o => {
            if (o.isMesh) {
                o.geometry?.dispose?.();
                o.material?.dispose?.();
            }
        });
    }

    const group = new THREE.Group();
    group.name = 'skin-accessories';

    // Acessório embutido na skin.
    if (character.accessory && SKIN_ACCESSORIES[character.accessory]) {
        SKIN_ACCESSORIES[character.accessory]().forEach(m => group.add(m));
    }
    // Acessório do slot (um por vez), exceto se for igual ao da skin.
    if (accessory && SLOT_ACCESSORIES[accessory.id]) {
        if (SLOT_EQUALS_SKIN[accessory.id] !== character.accessory) {
            SLOT_ACCESSORIES[accessory.id]().forEach(m => group.add(m));
        }
    }

    mesh.add(group);
    mesh.userData.skinGroup = group;
}
