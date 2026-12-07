/**
 * ToonMaterial.js — Cel shading com MeshToonMaterial (Three.js)
 *
 * REESCRITO 2026-12-05 (reformulação visual): o ShaderMaterial
 * customizado antigo foi removido. Motivos:
 *  • Ele não aplicava fog (ShaderMaterial sem chunks de fog), então o
 *    túnel renderizava uma cor chapada, sem profundidade.
 *  • Ele não recebia as luzes da cena (luz própria fixa), então
 *    qualquer erro de cor virava preto chapado.
 *  • Combinado ao OutlinePass, era a causa das "manchas pretas" da
 *    captura do usuário: cada faceta de geometria de poucos segmentos
 *    virava borda preta.
 *
 * Agora tudo usa THREE.MeshToonMaterial com um gradientMap compartilhado
 * de 4 degraus (0.35 / 0.6 / 0.85 / 1.0): os objetos recebem luz
 * ambiente, hemisférica e direcional de verdade, respeitam o fog do
 * bioma e nunca ficam pretos — a luz hemisférica garante preenchimento
 * mínimo em qualquer bioma. O visual continua cel-shaded (degraus
 * duros de luz), mas com cor, volume e sombra legíveis no celular.
 */
import * as THREE from 'three';

// GradientMap de 4 degraus, compartilhado por todos os materiais toon.
// NearestFilter = degraus duros, sem interpolação (o "toon" de verdade).
let _gradientMap = null;
export function getToonGradientMap() {
    if (_gradientMap) return _gradientMap;
    const steps = new Uint8Array([90, 153, 217, 255]);
    const tex = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    _gradientMap = tex;
    return _gradientMap;
}

/**
 * Cria um material toon (MeshToonMaterial) com o gradientMap de 4
 * degraus. `opts` aceita emissive / emissiveIntensity / transparent /
 * opacity — repassados ao material.
 *
 * @param {number} color — cor base do objeto
 * @param {object} [opts]
 */
export function createToonMaterial(color = 0xff9944, opts = {}) {
    return new THREE.MeshToonMaterial({
        color,
        gradientMap: getToonGradientMap(),
        emissive: opts.emissive ?? 0x000000,
        emissiveIntensity: opts.emissiveIntensity ?? 0,
        transparent: opts.transparent ?? false,
        opacity: opts.opacity ?? 1,
    });
}

/**
 * Cria um material molhado/orgânico (MeshPhysicalMaterial): clearcoat
 * alto e roughness baixo dão o brilho de muco/saliva/ácido. Usado no
 * chão (língua/tecido), nas paredes do túnel, nos dentes (esmalte),
 * na língua e no ácido — tudo que precisa parecer vivo e úmido, não
 * chapado. Respeita luzes e fog como qualquer material padrão.
 *
 * RETRÔ (2026-12-07): o brilho foi CONTIDO (clearcoat 0.6, roughness
 * 0.45) — o brilho molhado exagerado brigava com o pixel art, que
 * pede cores mais planas estilo SNES. O túnel e o chão continuam
 * úmidos, mas sem o reflexo forte de antes.
 *
 * @param {number} color — cor base do objeto
 * @param {object} [opts] — roughness / clearcoat / clearcoatRoughness /
 *   emissive / emissiveIntensity / transparent / opacity
 */
export function createWetMaterial(color = 0xff99aa, opts = {}) {
    return new THREE.MeshPhysicalMaterial({
        color,
        roughness: opts.roughness ?? 0.45,
        metalness: 0,
        clearcoat: opts.clearcoat ?? 0.6,
        clearcoatRoughness: opts.clearcoatRoughness ?? 0.4,
        emissive: opts.emissive ?? 0x000000,
        emissiveIntensity: opts.emissiveIntensity ?? 0,
        transparent: opts.transparent ?? false,
        opacity: opts.opacity ?? 1,
    });
}

/**
 * Compatibilidade: o material antigo tinha um uniform uAmbient. O novo
 * MeshToonMaterial usa as luzes da cena, então não há nada para
 * atualizar aqui — a função existe só para não quebrar chamadas antigas.
 */
export function setToonAmbient() {
    // Intencionalmente vazio: a luz ambiente agora vem de
    // SceneManager (AmbientLight + HemisphereLight).
}
