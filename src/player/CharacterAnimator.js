/**
 * CharacterAnimator.js — Animação procedural contínua do grão 3D
 *
 * Pedido do usuário (2026-12-19): personagem reformulado em 3D para
 * ter MOVIMENTAÇÃO FLUIDA. Nada de frames discretos: cada estado é
 * uma pose calculada por funções contínuas do tempo (senos, fases
 * do arco do salto, progresso do deslize) e as transições entre
 * estados fazem blend suave da pose inteira — sem tranco, sem
 * troca seca.
 *
 * O PlayerController informa o estado real (chão/ar/deslize/morte/
 * menu) + contexto (velocidade, vy, tempo no ar, pouso, inclinação
 * de troca de faixa); este controlador posa o rig do CornModel3D.
 * Física/hitbox não leem nada daqui.
 */
import * as THREE from 'three';

export const AnimState = Object.freeze({
    IDLE: 'IDLE',
    RUNNING: 'RUNNING',
    JUMPING: 'JUMPING',
    FALLING: 'FALLING',
    SLIDING: 'SLIDING',
    DAMAGED: 'DAMAGED',
    DEAD: 'DEAD',
});

// Compatibilidade com código/testes antigos que liam fps/frame.
export const ANIM_FPS = Object.freeze({
    idle: 7, run: 14, jump: 14, fall: 12, slide: 12, hurt: 12, dead: 12,
});

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Pose neutra (todos os canais). Reusada sem alocação por frame. */
function neutralPose() {
    return {
        rigY: 0, rigPitch: 0, rigRoll: 0, rigYaw: 0,
        squashY: 1, squashXZ: 1,
        bodyPitch: 0, bodyRoll: 0, bodyYaw: 0,
        armSwingL: 0, armSwingR: 0, armOutL: 0.12, armOutR: 0.12,
        elbowL: -0.25, elbowR: -0.25,
        legSwingL: 0, legSwingR: 0, kneeL: 0.08, kneeR: 0.08,
        legOutL: 0, legOutR: 0,
        shoeL: 0, shoeR: 0,
        brow: 0, browY: 0, mouthOpen: 0, smile: 1, eyeOpen: 1,
        pupilX: 0, pupilY: 0,
    };
}
const POSE_KEYS = Object.keys(neutralPose());

function blendPose(a, b, t, out) {
    for (const k of POSE_KEYS) out[k] = lerp(a[k], b[k], t);
    return out;
}

/**
 * Tobogã do Esôfago (2026-12-24): o mesmo estado real de
 * movimento ganha leitura sentada — corrida vira descida sentado
 * com pernas para frente e braços equilibrando, pulo vira
 * pulinho de rampa, deslize vira deitar. É só pose: física,
 * hitbox e tempos não leem nada daqui. O fator ctx.toboggan
 * (0 fora do Esôfago, 1 dentro) mistura as poses na entrada e
 * na saída, e a fase do balanço é a DISTÂNCIA percorrida
 * (ctx.tobogganPhase = z), nunca o relógio/frame.
 */
function applyTobogganPose(p, state, ctx) {
    const k = clamp(ctx.toboggan ?? 0, 0, 1);
    if (k <= 0 || state === AnimState.IDLE
        || state === AnimState.DAMAGED || state === AnimState.DEAD) return p;
    const z = ctx.tobogganPhase ?? 0;
    const sway = Math.sin(z * 0.55);
    // Inclinação real da pista (2026-12-27, descida íngreme):
    // slope negativo = descendo. O corpo reclina CONTRA a
    // descida (costas apoiadas no tobogã), pernas mais para
    // frente e braços mais abertos quanto mais íngreme —
    // quem olha a foto vê o ângulo da ladeira no corpo.
    const slope = clamp(ctx.tobogganSlope ?? 0, -0.55, 0.15);
    const steep = clamp(-slope / 0.44, 0, 1);
    const bounce = Math.sin(z * 1.7) * (0.018 + steep * 0.016);
    const seated = { ...p };
    if (state === AnimState.SLIDING) {
        // Deitar: corpo reclinado, pernas esticadas, braços
        // abertos atrás — o vão sob a ponta continua o mesmo
        // (centro e hitbox do deslize intactos).
        seated.rigY = -0.03;
        seated.rigPitch = -0.98 + slope * 0.40;
        seated.squashY = 0.92;
        seated.squashXZ = 1.05;
        seated.legSwingL = -1.48;
        seated.legSwingR = -1.34;
        seated.kneeL = 0.06;
        seated.kneeR = 0.16;
        seated.legOutL = seated.legOutR = 0.42;
        seated.shoeL = seated.shoeR = -0.55;
        seated.armSwingL = seated.armSwingR = 0.95;
        seated.armOutL = seated.armOutR = 0.72;
        seated.elbowL = seated.elbowR = -0.10;
        seated.brow = 0.65;
        seated.mouthOpen = 0.40;
        seated.pupilY = 0.55;
    } else if (state === AnimState.JUMPING || state === AnimState.FALLING) {
        // Pulinho de rampa: sai sentado, pernas para frente,
        // braços para cima equilibrando, pronto para pousar
        // sentado de novo.
        const vy = ctx.vy ?? 0;
        seated.rigPitch = -0.30 + slope * 0.45 - clamp(vy / 8, -1, 1) * 0.08;
        seated.legSwingL = -1.18;
        seated.legSwingR = -0.98;
        seated.kneeL = 0.28;
        seated.kneeR = 0.42;
        seated.legOutL = seated.legOutR = 0.45;
        seated.shoeL = seated.shoeR = -0.35;
        seated.armSwingL = -2.35 + sway * 0.18;
        seated.armSwingR = -2.35 - sway * 0.18;
        seated.armOutL = seated.armOutR = 0.58;
        seated.elbowL = seated.elbowR = -0.20;
        seated.brow = 0.55;
        seated.mouthOpen = 0.55;
        seated.pupilY = clamp(vy * 0.08, -0.6, 0.8);
    } else {
        // Descida sentado: base no chão (centro desce 0,22 e o
        // topo fica ~1,07 m, junto ao topo da hitbox de 1,10 m),
        // pernas para frente, braços abertos balançando com a
        // distância, tronco reclinado de tobogã.
        seated.rigY = -0.22 + bounce;
        seated.rigPitch = -0.34 + slope * 0.58;
        seated.rigRoll = sway * (0.045 + steep * 0.03);
        seated.squashY = 0.97 + Math.sin(z * 1.7 + 1.2) * 0.015;
        seated.squashXZ = 1.02;
        seated.bodyYaw = sway * 0.05;
        seated.legSwingL = -1.08 - steep * 0.14 + Math.sin(z * 1.7) * 0.05;
        seated.legSwingR = -0.94 - steep * 0.14 - Math.sin(z * 1.7) * 0.05;
        seated.kneeL = 0.42 - steep * 0.10;
        seated.kneeR = 0.55 - steep * 0.10;
        seated.legOutL = seated.legOutR = 0.52 + steep * 0.08;
        seated.shoeL = seated.shoeR = -0.38;
        seated.armSwingL = -0.55 - steep * 0.22 + sway * (0.38 + steep * 0.14);
        seated.armSwingR = -0.55 - steep * 0.22 - sway * (0.38 + steep * 0.14);
        seated.armOutL = seated.armOutR = 0.88 + steep * 0.14;
        seated.elbowL = -0.28 + sway * 0.12;
        seated.elbowR = -0.28 - sway * 0.12;
        seated.brow = 0.70;
        seated.mouthOpen = 0.42;
        seated.smile = 1.0;
        seated.pupilY = 0.25;
        if (ctx.landTimer > 0) {
            const land = smooth(ctx.landTimer / 0.14);
            seated.rigY -= 0.05 * land;
            seated.squashY = lerp(seated.squashY, 0.84, land);
            seated.squashXZ = lerp(seated.squashXZ, 1.12, land);
            seated.armOutL = seated.armOutR = lerp(0.88 + steep * 0.14, 1.05 + steep * 0.14, land);
        }
    }
    return blendPose(p, seated, smooth(k), p);
}

/**
 * Calcula a pose de um estado no instante t.
 * ctx: { speed, vy, airTime, landTimer, lean, slideP, runPhase,
 *        toboggan, tobogganPhase }
 */
export function computePose(state, t, ctx, out) {
    const p = Object.assign(out, neutralPose());
    const speed = ctx.speed ?? 12;
    switch (state) {
        case AnimState.IDLE: {
            const breath = Math.sin(t * 2.2);
            p.rigY = breath * 0.012;
            p.squashY = 1 + breath * 0.018;
            p.squashXZ = 1 - breath * 0.012;
            p.bodyRoll = Math.sin(t * 1.1) * 0.03;
            p.armSwingL = Math.sin(t * 2.2) * 0.06;
            p.armSwingR = -Math.sin(t * 2.2) * 0.06;
            p.armOutL = p.armOutR = 0.16;
            p.elbowL = p.elbowR = -0.35;
            p.brow = 0.15;
            p.smile = 1.05;
            // Piscar a cada ~3 s.
            const blinkPhase = t % 3.1;
            p.eyeOpen = blinkPhase > 2.92 ? Math.max(0.06, Math.abs(blinkPhase - 3.01) / 0.09) : 1;
            p.pupilX = Math.sin(t * 0.7) * 0.5;
            break;
        }
        case AnimState.RUNNING: {
            const ph = ctx.runPhase ?? t * 14;
            const s = Math.sin(ph);
            const c = Math.cos(ph);
            const intensity = clamp(0.75 + speed * 0.02, 0.8, 1.25);
            // Pernas alternando, joelho dobra na recuperação.
            p.legSwingL = -s * 0.95 * intensity;
            p.legSwingR = s * 0.95 * intensity;
            p.kneeL = 0.15 + Math.max(0, Math.sin(ph - 1.9)) * 1.15 * intensity;
            p.kneeR = 0.15 + Math.max(0, Math.sin(ph + Math.PI - 1.9)) * 1.15 * intensity;
            p.shoeL = s * 0.35;
            p.shoeR = -s * 0.35;
            // Braços em oposição às pernas, cotovelos dobrados.
            p.armSwingL = s * 0.85 * intensity;
            p.armSwingR = -s * 0.85 * intensity;
            p.elbowL = -0.85 - Math.max(0, c) * 0.35;
            p.elbowR = -0.85 - Math.max(0, -c) * 0.35;
            p.armOutL = p.armOutR = 0.22;
            // Bounce + squash contínuo + inclinação para frente.
            p.rigY = Math.abs(Math.cos(ph)) * 0.075 * intensity - 0.02;
            const sq = Math.sin(ph * 2);
            p.squashY = 1 + sq * 0.045;
            p.squashXZ = 1 - sq * 0.03;
            p.rigPitch = 0.16 + speed * 0.004;
            p.bodyYaw = s * 0.14;
            p.bodyRoll = c * 0.05;
            p.brow = 0.75;
            p.mouthOpen = 0.28;
            p.smile = 0.9;
            p.pupilY = 0.2;
            // Recuperação de pouso: agacha e volta (squash forte).
            if (ctx.landTimer > 0) {
                const k = smooth(ctx.landTimer / 0.14);
                p.squashY = lerp(p.squashY, 0.78, k);
                p.squashXZ = lerp(p.squashXZ, 1.16, k);
                p.rigY -= 0.07 * k;
                p.armOutL = p.armOutR = lerp(0.22, 0.55, k);
                p.mouthOpen = lerp(p.mouthOpen, 0.05, k);
            }
            break;
        }
        case AnimState.JUMPING: {
            const vy = ctx.vy ?? 0;
            const air = ctx.airTime ?? t;
            // Antecipação/impulso: agacha rapidinho e estica.
            const takeoff = air < 0.09 ? Math.sin((air / 0.09) * Math.PI) : 0;
            const stretch = clamp(vy / 8, -1, 1);
            p.squashY = 1 - takeoff * 0.16 + Math.max(0, stretch) * 0.13;
            p.squashXZ = 1 + takeoff * 0.10 - Math.max(0, stretch) * 0.07;
            p.rigPitch = -0.06 - stretch * 0.10;
            // Braços sobem na subida, abrem no ápice, preparam o pouso.
            const up = clamp(0.5 + vy * 0.09, 0, 1);
            p.armSwingL = p.armSwingR = lerp(0.5, -2.5, up);
            p.armOutL = p.armOutR = lerp(0.65, 0.30, up);
            p.elbowL = p.elbowR = lerp(-0.3, -0.15, up);
            // Pernas recolhidas subindo, estendendo para pousar.
            const tuck = clamp(0.45 + vy * 0.07, 0, 1);
            p.legSwingL = lerp(-0.25, -0.75, tuck);
            p.legSwingR = lerp(0.35, -0.35, tuck);
            p.kneeL = lerp(0.25, 1.25, tuck);
            p.kneeR = lerp(0.55, 0.85, tuck);
            p.shoeL = p.shoeR = 0.3;
            p.brow = 0.55;
            p.browY = 0.02;
            p.mouthOpen = vy > 1 ? 0.45 : 0.25;
            p.pupilY = clamp(vy * 0.08, -0.6, 0.8);
            break;
        }
        case AnimState.FALLING: {
            const flail = Math.sin(t * 16);
            p.rigPitch = -0.14;
            p.squashY = 1.06;
            p.squashXZ = 0.96;
            // Braços para cima, debatendo.
            p.armSwingL = -2.85 + flail * 0.30;
            p.armSwingR = -2.85 - flail * 0.30;
            p.armOutL = p.armOutR = 0.55;
            p.elbowL = -0.25 + flail * 0.2;
            p.elbowR = -0.25 - flail * 0.2;
            // Pernas pedalando no ar.
            p.legSwingL = Math.sin(t * 13) * 0.55;
            p.legSwingR = -Math.sin(t * 13) * 0.55;
            p.kneeL = 0.7 + Math.cos(t * 13) * 0.4;
            p.kneeR = 0.7 - Math.cos(t * 13) * 0.4;
            p.brow = -0.4;
            p.browY = 0.045;
            p.mouthOpen = 0.85;
            p.eyeOpen = 1.15;
            p.pupilY = -0.7;
            break;
        }
        case AnimState.SLIDING: {
            const prog = clamp(ctx.slideP ?? t / 0.6, 0, 1);
            // Entra inclinando, sustenta baixo, sai levantando.
            const depth = Math.sin(Math.min(1, prog * 1.15) * Math.PI * 0.5)
                * (prog > 0.82 ? 1 - (prog - 0.82) / 0.18 * 0.55 : 1);
            p.rigY = -0.04 * depth; // centro já desce 0,3 no deslize
            p.rigPitch = -0.68 * depth;
            p.squashY = 1 - 0.10 * depth;
            p.squashXZ = 1 + 0.06 * depth;
            // Pernas estendidas para frente, braços para trás apoiando.
            p.legSwingL = -1.35 * depth;
            p.legSwingR = -1.15 * depth;
            p.kneeL = 0.12;
            p.kneeR = 0.35;
            p.shoeL = p.shoeR = -0.5 * depth;
            p.armSwingL = p.armSwingR = 0.85 * depth;
            p.armOutL = p.armOutR = 0.45;
            p.elbowL = p.elbowR = -0.15;
            p.brow = 0.6;
            p.mouthOpen = 0.35;
            p.pupilY = 0.5;
            break;
        }
        case AnimState.DAMAGED: {
            const recoil = Math.sin(Math.min(1, t / 0.22) * Math.PI);
            const shake = Math.sin(t * 55) * 0.05 * (1 - Math.min(1, t / 0.4));
            p.rigY = recoil * 0.10;
            p.rigPitch = -0.45 * recoil;
            p.rigRoll = shake;
            p.squashY = 1 - recoil * 0.12;
            p.squashXZ = 1 + recoil * 0.09;
            p.armSwingL = p.armSwingR = -2.4 * recoil;
            p.armOutL = p.armOutR = 0.8;
            p.legSwingL = -0.5 * recoil;
            p.legSwingR = 0.4 * recoil;
            p.kneeL = p.kneeR = 0.5;
            p.brow = -0.5;
            p.browY = 0.04;
            p.mouthOpen = 0.95;
            p.eyeOpen = 0.25;
            break;
        }
        case AnimState.DEAD: {
            // Derrota cartoon: sobe, gira, cai e achata.
            const spin = smooth((t - 0.05) / 0.5);
            const flat = smooth((t - 0.55) / 0.25);
            p.rigYaw = spin * Math.PI * 2;
            p.rigY = Math.sin(Math.min(1, t / 0.6) * Math.PI) * 0.22 - flat * 0.38;
            p.rigPitch = -0.3 * (1 - flat);
            p.squashY = lerp(1.08, 0.48, flat);
            p.squashXZ = lerp(0.95, 1.35, flat);
            p.armSwingL = p.armSwingR = lerp(-2.6, 0.4, flat);
            p.armOutL = p.armOutR = lerp(0.7, 1.15, flat);
            p.legSwingL = lerp(-0.6, -1.2, flat);
            p.legSwingR = lerp(0.5, -0.9, flat);
            p.kneeL = p.kneeR = lerp(0.6, 0.1, flat);
            p.brow = -0.3;
            p.mouthOpen = lerp(0.9, 0.35, flat);
            p.eyeOpen = lerp(1, 0.08, flat);
            break;
        }
        default:
            break;
    }
    // Tobogã do Esôfago mistura a leitura sentada por cima do
    // estado real; a inclinação de faixa entra depois, inteira.
    applyTobogganPose(p, state, ctx);
    // Inclinação lateral da troca de faixa (todos os estados de jogo).
    if (ctx.lean) p.rigRoll += ctx.lean;
    return p;
}

/** Aplica uma pose calculada ao rig do modelo. */
export function applyPose(model, p) {
    const rig = model.rig;
    rig.position.y = p.rigY + (1 - p.squashY) * 0.55;
    rig.rotation.set(p.rigPitch, p.rigYaw, p.rigRoll);
    rig.scale.set(p.squashXZ, p.squashY, p.squashXZ);
    model.body.rotation.set(p.bodyPitch, p.bodyYaw, p.bodyRoll);
    const [armL, armR] = model.arms;
    armL.shoulder.rotation.set(p.armSwingL, 0, -p.armOutL);
    armR.shoulder.rotation.set(p.armSwingR, 0, p.armOutR);
    armL.elbow.rotation.x = p.elbowL;
    armR.elbow.rotation.x = p.elbowR;
    const [legL, legR] = model.legs;
    legL.hip.rotation.x = p.legSwingL;
    legR.hip.rotation.x = p.legSwingR;
    // Abertura lateral (pernas em V do tobogã, tênis visíveis).
    legL.hip.rotation.z = legL.side * (p.legOutL || 0);
    legR.hip.rotation.z = legR.side * (p.legOutR || 0);
    legL.knee.rotation.x = p.kneeL;
    legR.knee.rotation.x = p.kneeR;
    legL.shoe.rotation.x = p.shoeL;
    legR.shoe.rotation.x = p.shoeR;
    model.applyFace(p);
}

/** Pose avulsa para prévias (menu/loja/game over renderizam o 3D). */
const _previewPose = neutralPose();
export function poseModel(model, state, t = 0, ctx = {}) {
    computePose(state, t, ctx, _previewPose);
    applyPose(model, _previewPose);
}

export class CharacterAnimator {
    constructor(model) {
        this.model = model;
        this.state = AnimState.IDLE;
        this.frame = 'idle'; // compat: nome do estado atual
        this._time = 0;        // tempo no estado atual
        this._prevState = AnimState.IDLE;
        this._prevTime = 0;
        this._blend = 1;       // 0→1 durante a transição de estado
        this._runPhase = 0;
        this._slideTotal = 0.6;
        this._poseA = neutralPose();
        this._poseB = neutralPose();
        this._pose = neutralPose();
    }

    /** Entra num estado com blend suave a partir da pose anterior. */
    setState(state, opts = {}) {
        if (opts.slideTotal) this._slideTotal = opts.slideTotal;
        if (state === this.state && !opts.force) return;
        this._prevState = this.state;
        this._prevTime = this._time;
        this.state = state;
        this.frame = state.toLowerCase();
        this._time = 0;
        this._blend = 0;
    }

    /** Renova o deslize sem voltar à pose de entrada. */
    renewSlide(slideTotal) {
        this._slideTotal = slideTotal || this._slideTotal;
        this._time = Math.min(this._time, this._slideTotal * 0.55);
    }

    /**
     * Avança a animação contínua e posa o modelo.
     * ctx: { speed, vy, airTime, landTimer, lean, slideP }
     */
    update(dt, ctx = {}) {
        this._time += dt;
        this._prevTime += dt;
        if (this._blend < 1) this._blend = Math.min(1, this._blend + dt / 0.18);
        // Ciclo de corrida acompanha a velocidade (boost = mais intenso).
        const speed = ctx.speed ?? 12;
        this._runPhase += dt * Math.PI * 2 * (1.30 + speed * 0.085);
        const fullCtx = { ...ctx, runPhase: this._runPhase };
        computePose(this.state, this._time, fullCtx, this._poseB);
        if (this._blend < 1) {
            computePose(this._prevState, this._prevTime, fullCtx, this._poseA);
            blendPose(this._poseA, this._poseB, smooth(this._blend), this._pose);
        } else {
            Object.assign(this._pose, this._poseB);
        }
        if (this.model) {
            applyPose(this.model, this._pose);
            const speedFactor = clamp((speed - 8) / 16, 0, 1);
            this.model.updateAccessories(this._time + this._runPhase * 0.1, speedFactor);
        }
        return this.frame;
    }

    reset() {
        this.state = AnimState.RUNNING;
        this._prevState = AnimState.RUNNING;
        this.frame = 'running';
        this._time = 0;
        this._prevTime = 0;
        this._blend = 1;
        this._runPhase = 0;
        if (this.model) {
            computePose(AnimState.RUNNING, 0, { speed: 12, runPhase: 0 }, this._pose);
            applyPose(this.model, this._pose);
        }
    }
}
