/**
 * CharacterAnimator.js — Controlador de animação do grão (redesign 2026-12-19)
 *
 * Máquina de estados visual, separada da física: o PlayerController
 * informa o estado real (chão/ar/deslize/morte/menu) e este
 * controlador escolhe o frame da spritesheet (mapas 64×64 em
 * src/sprites/corn.js) por delta time, com FPS configurável por
 * animação. Sem interpolação: a fluidez vem dos frames desenhados
 * (corrida 12, salto 8, queda 4, deslize 6, dano 5, morte 8,
 * idle 6), amostrados com NearestFilter nas texturas.
 */
export const AnimState = Object.freeze({
    IDLE: 'IDLE',
    RUNNING: 'RUNNING',
    JUMPING: 'JUMPING',
    FALLING: 'FALLING',
    SLIDING: 'SLIDING',
    DAMAGED: 'DAMAGED',
    DEAD: 'DEAD',
});

export const ANIM_FPS = Object.freeze({
    idle: 7, run: 14, jump: 14, fall: 12, slide: 12, hurt: 12, dead: 12,
});

const COUNTS = { idle: 6, run: 12, jump: 8, fall: 4, slide: 6, hurt: 5, dead: 8 };

export class CharacterAnimator {
    constructor(onFrame) {
        this._onFrame = onFrame;
        this.state = AnimState.IDLE;
        this.frame = 'idle0';
        this._time = 0;       // tempo no estado atual
        this._slideTotal = 0.6;
    }

    /** Entra num estado (reinicia o relógio só quando muda). */
    setState(state, opts = {}) {
        if (state === this.state && !opts.force) return;
        this.state = state;
        this._time = 0;
        if (opts.slideTotal) this._slideTotal = opts.slideTotal;
    }

    /** Renova o deslize sem voltar ao frame de entrada. */
    renewSlide(slideTotal) {
        this._slideTotal = slideTotal || this._slideTotal;
        // Mantém no miolo da animação (frames 2–4) enquanto renova.
        this._time = Math.min(this._time, this._slideTotal * 0.55);
    }

    _emit(frame) {
        if (frame !== this.frame) {
            this.frame = frame;
            this._onFrame(frame);
        }
    }

    /**
     * Avança a animação.
     * @param {number} dt — delta time (s)
     * @param {object} ctx — { vy, airTime, jumped, landTimer, speed }
     */
    update(dt, ctx = {}) {
        this._time += dt;
        const t = this._time;
        let frame;
        switch (this.state) {
            case AnimState.IDLE:
                frame = `idle${Math.floor(t * ANIM_FPS.idle) % COUNTS.idle}`;
                break;
            case AnimState.RUNNING: {
                // 12–16 FPS conforme a velocidade da corrida.
                const fps = Math.min(16, Math.max(12, ANIM_FPS.run + ((ctx.speed || 12) - 12) * 0.25));
                frame = `run${Math.floor(t * fps) % COUNTS.run}`;
                break;
            }
            case AnimState.JUMPING: {
                // Os 8 frames mapeados nas fases reais do arco:
                // antecipação, impulso, subida, extensão, ápice,
                // descida, preparação de pouso (+ recuperação no pouso).
                const vy = ctx.vy ?? 0;
                const air = ctx.airTime ?? t;
                let idx;
                if (air < 0.045) idx = 0;
                else if (air < 0.13) idx = 1;
                else if (vy > 3) idx = 2;
                else if (vy > 0.6) idx = 3;
                else if (vy >= -0.6) idx = 4;
                else if (vy >= -4) idx = 5;
                else idx = 6;
                frame = `jump${idx}`;
                break;
            }
            case AnimState.FALLING:
                frame = `fall${Math.floor(t * ANIM_FPS.fall) % COUNTS.fall}`;
                break;
            case AnimState.SLIDING: {
                const p = Math.min(1, t / Math.max(0.1, this._slideTotal));
                frame = `slide${Math.min(COUNTS.slide - 1, Math.floor(p * COUNTS.slide))}`;
                break;
            }
            case AnimState.DAMAGED:
                frame = `hurt${Math.min(COUNTS.hurt - 1, Math.floor(t * ANIM_FPS.hurt))}`;
                break;
            case AnimState.DEAD:
                frame = `dead${Math.min(COUNTS.dead - 1, Math.floor(t * ANIM_FPS.dead))}`;
                break;
            default:
                frame = 'idle0';
        }
        // Recuperação de pouso (jump7) por um instante após aterrissar.
        if (ctx.landTimer > 0 && this.state === AnimState.RUNNING) {
            frame = 'jump7';
        }
        this._emit(frame);
        return frame;
    }

    reset() {
        this.state = AnimState.RUNNING;
        this._time = 0;
        this._emit('run0');
    }
}
