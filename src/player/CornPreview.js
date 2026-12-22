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
 * pose: 'idle' | 'dead' | 'run' | 'fall' | 'land' | 'pose'
 * A abertura da tela principal (pedido do Gilmar, 2026-12-22):
 * nada de corrida nem de costas no menu — o grão CAI do alto
 * ('fall', braços para cima, expressão de surpresa), POUSA na
 * língua ('land', time = progresso 0..1 do pouso, squash e
 * recuperação) e termina DE FRENTE em pose heroica ('pose',
 * mãos na cintura, peito aberto) seguindo em idle vivo.
 * time: relógio da animação (em 'land', o progresso do pouso).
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
    const model = entry.model;
    const state = pose === 'dead' ? AnimState.DEAD
        : pose === 'run' ? AnimState.RUNNING
            : pose === 'fall' ? AnimState.FALLING
                : AnimState.IDLE;
    poseModel(model, state, pose === 'dead' ? 1.0 : time,
        { speed: 12, runPhase: time * 13 });
    model.face.rotation.y = 0;
    if (pose === 'fall') {
        // De frente para o jogador, balançando de leve na queda.
        model.root.rotation.y = Math.sin(time * 7) * 0.14;
        model.root.rotation.z = Math.sin(time * 9) * 0.06;
    } else if (pose === 'land') {
        model.root.rotation.set(0, 0, 0);
        _applyLanding(model, Math.min(1, Math.max(0, time)));
    } else if (pose === 'pose') {
        // De frente, balanço mínimo: a pose é o assunto.
        model.root.rotation.set(0, Math.sin(time * 0.9) * 0.07, 0);
        _applyHeroPose(model, time);
    } else {
        model.root.rotation.z = 0;
        // Leve giro 3/4 no idle para ler o volume do modelo.
        model.root.rotation.y = pose === 'idle'
            ? Math.sin(time * 0.9) * 0.28 : 0;
    }
    _scene.add(model.root);
    _renderer.render(_scene, _camera);
    _scene.remove(model.root);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(_renderer.domElement, 0, 0, canvas.width, canvas.height);
}

/** Piscada do idle (mesma cadência do CharacterAnimator). */
function _blink(t) {
    const ph = t % 3.1;
    return ph > 2.92 ? Math.max(0.06, Math.abs(ph - 3.01) / 0.09) : 1;
}

/**
 * Pouso na língua: impacto achatado (squash), recuperação com
 * leve overshoot e assentamento já a caminho da pose heroica —
 * braços abrem para equilibrar e voltam para a cintura.
 */
function _applyLanding(model, p) {
    const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
    // Squash: 0.74 no impacto → 1.07 no overshoot → 1 assentado.
    let squashY;
    if (p < 0.45) squashY = 0.74 + smooth(p / 0.45) * 0.33;
    else squashY = 1.07 - smooth((p - 0.45) / 0.55) * 0.07;
    const squashXZ = 1 + (1 - squashY) * 0.55;
    model.rig.scale.set(squashXZ, squashY, squashXZ);
    model.rig.position.y = (1 - squashY) * 0.55;
    model.rig.rotation.x = (1 - smooth(p)) * 0.10;
    // Braços: abertos no impacto, fechando para a cintura.
    const settle = smooth((p - 0.25) / 0.75);
    for (const arm of model.arms) {
        const out = 1.15 - settle * 0.13;
        arm.shoulder.rotation.set(0.10, 0, arm.side * out);
        arm.elbow.rotation.set(-0.18, 0, -arm.side * (0.25 + settle * 1.03));
    }
    for (const leg of model.legs) {
        leg.hip.rotation.set(0, 0, leg.side * (0.34 - settle * 0.06));
        leg.knee.rotation.x = 0.55 - settle * 0.40;
    }
    model.body.rotation.x = -0.04 * settle;
    model.applyFace({
        brow: 0.25 + settle * 0.55,
        mouthOpen: 0.55 * (1 - smooth(p * 1.6)),
        smile: 1.1, eyeOpen: 1, pupilX: 0, pupilY: -0.3 + settle * 0.3,
    });
}

/**
 * Pose heroica de frente: mãos na cintura, pernas afastadas,
 * peito aberto, sobrancelha determinada e sorriso confiante,
 * sobre o idle vivo (respiração/piscada do estado IDLE).
 */
function _applyHeroPose(model, t) {
    const sway = Math.sin(t * 2.2) * 0.03;
    for (const arm of model.arms) {
        arm.shoulder.rotation.set(-0.08 + sway, 0, arm.side * 1.02);
        arm.elbow.rotation.set(-0.18, 0, -arm.side * 1.28);
    }
    for (const leg of model.legs) {
        leg.hip.rotation.set(0, 0, leg.side * 0.28);
        leg.knee.rotation.x = 0.15;
        leg.shoe.rotation.x = 0;
    }
    model.body.rotation.x = -0.05;
    model.applyFace({
        brow: 0.8, mouthOpen: 0, smile: 1.18,
        eyeOpen: _blink(t), pupilX: Math.sin(t * 0.7) * 0.25, pupilY: 0.1,
    });
}
