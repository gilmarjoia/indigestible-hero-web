/**
 * CornPreview.js — Prévias do grão 3D em canvas 2D (menu/loja/game over/HUD)
 *
 * O mesmo CornModel3D do gameplay, renderizado por um renderer
 * compartilhado fora da tela e copiado para o canvas da UI — o
 * personagem é o mesmo em todo lugar, sem sprite pixel antigo.
 * Modelos são cacheados por canvas + (skin, acessório); o idle do
 * menu re-renderiza a cada chamada com o tempo da animação.
 */
import * as THREE from 'three';
import { CornModel3D } from './CornModel3D.js';
import { AnimState, poseModel } from './CharacterAnimator.js';

let _renderer = null;
let _scene = null;
let _camera = null;
const _cache = new WeakMap(); // canvas -> { key, model }

function _ensureRenderer() {
    if (_renderer) return;
    _renderer = new THREE.WebGLRenderer({
        antialias: true, alpha: true, preserveDrawingBuffer: true,
    });
    _renderer.setSize(256, 256);
    _renderer.setClearColor(0x000000, 0);
    _scene = new THREE.Scene();
    _scene.add(new THREE.HemisphereLight(0xffffff, 0x8a5a7a, 1.15));
    const dir = new THREE.DirectionalLight(0xffffff, 1.6);
    dir.position.set(2, 4, 5);
    _scene.add(dir);
    _camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
    _camera.position.set(0, 0.12, 3.35);
    _camera.lookAt(0, 0.02, 0);
}

/**
 * Desenha o grão 3D no canvas.
 * pose: 'idle' | 'dead' | 'run' | 'hero' (estado do animador)
 * 'hero' é a pose da entrada: correndo em três quartos para
 * dentro da cena (rumo à garganta), olhando por cima do ombro
 * para o jogador — corpo e pés apontam para o fundo, rosto
 * continua visível. time: relógio da animação.
 */
export function drawCorn3DPreview(canvas, characterId, accessoryId, pose = 'idle', time = 0) {
    if (!canvas) return;
    _ensureRenderer();
    const key = `${characterId}|${accessoryId ?? 'none'}`;
    let entry = _cache.get(canvas);
    if (!entry) {
        entry = { key: null, model: new CornModel3D(characterId, accessoryId) };
        _cache.set(canvas, entry);
    }
    if (entry.key !== key) {
        entry.model.setSkin(characterId, accessoryId);
        entry.key = key;
    }
    const state = pose === 'dead' ? AnimState.DEAD
        : (pose === 'run' || pose === 'hero') ? AnimState.RUNNING
            : AnimState.IDLE;
    poseModel(entry.model, state, pose === 'dead' ? 1.0 : time,
        { speed: 12, runPhase: time * 13 });
    if (pose === 'hero') {
        // Três quartos de costas: a frente do grão aponta para o
        // fundo da cena (garganta), com balanço leve da corrida.
        // O rosto gira de volta por cima do ombro para o jogador.
        entry.model.root.rotation.y = Math.PI - 0.82
            + Math.sin(time * 13) * 0.05;
        entry.model.face.rotation.y = -1.3;
    } else {
        // Leve giro 3/4 no idle para ler o volume do modelo.
        entry.model.root.rotation.y = pose === 'idle'
            ? Math.sin(time * 0.9) * 0.28 : 0;
        entry.model.face.rotation.y = 0;
    }
    _scene.add(entry.model.root);
    _renderer.render(_scene, _camera);
    _scene.remove(entry.model.root);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(_renderer.domElement, 0, 0, canvas.width, canvas.height);
}
