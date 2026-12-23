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
    // Sem antialias e 224px (o herói exibe a ~202px): a prévia
    // é redesenhada a 15 FPS no menu e não pode pesar.
    _renderer = new THREE.WebGLRenderer({
        antialias: false, alpha: true, preserveDrawingBuffer: true,
    });
    _renderer.setSize(224, 224);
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
    } else if (pose === 'leap') {
        // Transição ao gameplay: pula em direção à câmera,
        // braços abertos para cima, pernas recolhidas, de frente.
        model.root.rotation.set(0, Math.sin(time * 6) * 0.08, 0);
        _applyLeap(model, time);
    } else if (pose === 'pose') {
        // De frente o tempo todo, mas vivo: balanço de corpo
        // inteiro acompanhando o idle (nada de costas/corrida).
        model.root.rotation.set(
            0, Math.sin(time * 0.9) * 0.10, Math.sin(time * 1.7) * 0.025);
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
 * Pose heroica de frente, VIVA (2026-12-22: abertura estava
 * estática demais). Base: mãos na cintura, pernas afastadas,
 * peito aberto, sobre o idle (respiração/piscada). Por cima,
 * em ciclos desencontrados para não virar ritmo mecânico:
 * - olhar passeando (pupilas varrem e param, como quem espera);
 * - aceno ocasional com um braço (~1 s a cada ~6,4 s);
 * - pulinho ocasional no lugar (~0,55 s a cada ~8,7 s),
 *   com squash na saída e no pouso, sem sair da língua;
 * - sobrancelha/sorriso respirando junto.
 * Sempre de frente; nada de corrida nem de costas no menu.
 */
function _applyHeroPose(model, t) {
    const sway = Math.sin(t * 2.2) * 0.045;

    // Aceno: envelope sobe e desce dentro da janela do ciclo.
    const waveCycle = t % 6.4;
    const waveP = (waveCycle - 4.7) / 1.1;
    const waveEnv = (waveP > 0 && waveP < 1) ? Math.sin(waveP * Math.PI) : 0;
    const waveFlap = Math.sin(t * 11) * 0.38 * waveEnv;

    // Pulinho: arco curto com squash nas pontas.
    const hopCycle = (t + 2.3) % 8.7;
    const hopP = hopCycle / 0.55;
    const hopping = hopP < 1;
    const hopY = hopping ? Math.sin(hopP * Math.PI) * 0.17 : 0;
    const hopSquash = hopping
        ? 1 - Math.sin(Math.min(1, hopP * 3) * Math.PI) * 0.10
            - Math.sin(Math.max(0, (hopP - 0.72) / 0.28) * Math.PI) * 0.12
        : 1;
    if (hopping || waveEnv > 0) {
        model.rig.position.y += hopY;
        model.rig.scale.y *= hopSquash;
        model.rig.scale.x *= 1 + (1 - hopSquash) * 0.6;
        model.rig.scale.z *= 1 + (1 - hopSquash) * 0.6;
    }

    for (const arm of model.arms) {
        // Braço do aceno é o da direita da tela (side > 0).
        const waving = arm.side > 0 ? waveEnv : 0;
        const out = 1.02 + waving * 1.62;
        arm.shoulder.rotation.set(
            -0.08 + sway - waving * 0.25, 0, arm.side * out);
        arm.elbow.rotation.set(
            -0.18, 0,
            -arm.side * (1.28 * (1 - waving) + 0.18 * waving)
                + (arm.side > 0 ? waveFlap : 0));
    }
    for (const leg of model.legs) {
        const tuck = hopping ? Math.sin(hopP * Math.PI) : 0;
        leg.hip.rotation.set(-0.38 * tuck, 0, leg.side * (0.28 - tuck * 0.08));
        leg.knee.rotation.x = 0.15 + tuck * 0.55;
        leg.shoe.rotation.x = tuck * 0.3;
    }
    model.body.rotation.x = -0.05 + Math.sin(t * 2.2) * 0.015;
    model.body.rotation.z = Math.sin(t * 1.7) * 0.03;

    // Olhar: varre para um lado, segura, volta — sem metrônomo.
    const gaze = Math.sin(t * 0.55) + Math.sin(t * 0.23 + 1.7) * 0.6;
    const pupilX = Math.max(-0.85, Math.min(0.85, gaze * 0.62))
        + waveEnv * 0.35;
    model.applyFace({
        brow: 0.8 + Math.sin(t * 1.3) * 0.12 + waveEnv * 0.25,
        mouthOpen: waveEnv * 0.35 + (hopping ? 0.3 : 0),
        smile: 1.18 + Math.sin(t * 0.9) * 0.08,
        eyeOpen: _blink(t),
        pupilX,
        pupilY: 0.1 + Math.sin(t * 0.8 + 0.6) * 0.22 - waveEnv * 0.15,
    });
}

/** Pulo em direção à câmera (transição menu → gameplay). */
function _applyLeap(model, t) {
    const stretch = 1 + Math.min(1, t * 2.4) * 0.14;
    model.rig.scale.set(2 - stretch, stretch, 2 - stretch);
    for (const arm of model.arms) {
        arm.shoulder.rotation.set(-0.35, 0, arm.side * 2.35);
        arm.elbow.rotation.set(-0.25, 0, -arm.side * 0.3);
    }
    for (const leg of model.legs) {
        leg.hip.rotation.set(-0.55, 0, leg.side * 0.3);
        leg.knee.rotation.x = 0.85;
        leg.shoe.rotation.x = 0.35;
    }
    model.body.rotation.x = -0.1;
    model.applyFace({
        brow: 0.95, mouthOpen: 0.45, smile: 1.25,
        eyeOpen: 1, pupilX: 0, pupilY: 0.25,
    });
}
