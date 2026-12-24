/**
 * MainMenuAnimationController.js — introdução cinematográfica
 * do menu principal (spec do Gilmar, 2026-12-23).
 *
 * Um único controlador coordena, por uma timeline com delta
 * time e easing (sem cadeias de setTimeout, sem loops
 * competindo):
 *
 *   0,0–1,0 s  a boca desperta (escuro revela, mandíbulas
 *              abrem, push-in suave)
 *   1,0–2,0 s  o herói cai, pousa com squash, quica e fica
 *              de frente em pose heroica
 *   2,0–3,5 s  título em cascata de letras, impacto com
 *              shake curto e partículas douradas
 *   3,5–5,0 s  o mundo vive (moedas, saliva, partículas,
 *              power-ups, selos, língua, parallax leve)
 *   5,0–6,0 s  menu revelado em cascata (estatísticas ou
 *              rota, ME ENGULA!, PERSONAGENS, COMO JOGAR)
 *   depois     idle sutil infinito + reflexo ocasional no
 *              título; ME ENGULA! dispara a transição de
 *              ~0,95 s para dentro da boca.
 *
 * Performance (relato de abertura travada, 2026-12-22): o
 * controlador roda em requestAnimationFrame, mas só escreve
 * transform/opacity nos elementos do estágio ativo e só pede
 * o redesenho da prévia 3D a 15 FPS — a cena do jogo continua
 * sem renderizar atrás do menu e a loja continua preguiçosa.
 * Nenhum material novo por frame, nenhuma alocação no loop
 * quente além de strings de transform dos elementos ativos.
 */

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, p) => a + (b - a) * p;
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const easeInOut = (p) => p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
const easeOutBack = (p) => {
    const c = 1.70158;
    const q = p - 1;
    return 1 + (c + 1) * q * q * q + c * q * q;
};
// Progresso normalizado de uma janela [start, end] da timeline.
const win = (t, start, end) => clamp01((t - start) / (end - start));

import { drawHeroEar3D } from '../player/FieldProps3D.js';

export const INTRO_DURATION = 6.0;
// Abertura do milharal (2026-12-24): ~2,6 s de campo até a
// queda, e a intro da boca encurta (escala de tempo) para o
// total ficar em ~6,1 s — história sem virar filme longo.
export const FIELD_DURATION = 2.6;
export const FIELD_BOCA_TIME_SCALE = 1.55;
export const FIELD_BOCA_START_AT = 0.55;
export const TRANSITION_DURATION = 0.95;

// Partículas douradas do impacto do título: posições fixas e
// determinísticas (sem Math.random por frame), contadas.
const PARTICLES = [
    [-120, -34, 7], [-88, -58, 5], [-52, -26, 6], [-24, -66, 5],
    [8, -48, 7], [38, -70, 5], [72, -34, 6], [108, -56, 5],
    [-102, 18, 5], [-64, 34, 6], [-18, 26, 5], [26, 38, 6],
    [66, 22, 5], [104, 36, 7],
];

export class MainMenuAnimationController {
    /**
     * @param {object} opts
     * @param {HTMLElement} opts.root — #main-menu
     * @param {boolean} opts.reducedMotion
     * @param {(id: string) => void} [opts.onEvent] — sons sincronizados
     * @param {(pose: string, time: number) => void} opts.drawHero
     *        — redesenha a prévia 3D visível (15 FPS)
     */
    constructor({ root, reducedMotion = false, onEvent = null, drawHero }) {
        this._root = root;
        this._reduced = reducedMotion;
        this._onEvent = onEvent;
        this._drawHero = drawHero;

        const q = (sel) => root.querySelector(sel);
        const qa = (sel) => [...root.querySelectorAll(sel)];
        this._scene = q('.menu-scene');
        this._darkness = q('.cine-darkness');
        this._teethTop = q('.menu-teeth-top');
        this._teethBottom = q('.menu-teeth-bottom');
        this._logo = q('#logo');
        this._the = q('.logo-the');
        this._letters = qa('.logo-letter');
        this._tagline = q('.tagline');
        this._stage = q('.hero-stage');
        this._heroCanvas = q('#logo-corn');
        this._stats = [q('#menu-journey'), q('#menu-records')].filter(Boolean);
        this._play = q('#btn-start');
        this._actions = qa('.menu-actions .btn-menu');
        this._particles = qa('.cine-particle');
        this._wipe = q('.mouth-wipe');
        // Abertura do milharal: mundo, espiga, mão, boca e o
        // grão protagonista sobreposto à espiga.
        this._gate = q('#tap-gate');
        this._fieldWorld = q('.field-world');
        this._fieldEarWrap = q('.field-ear-wrap');
        this._fieldEar = q('.field-ear');
        this._fieldHand = q('.field-hand');
        this._fieldHandOpen = q('.field-hand-open');
        this._fieldMouth = q('.field-mouth');
        this._fieldMouthClosed = q('.field-mouth-closed');
        this._fieldBits = qa('.field-bit');
        this._gateCorn = q('#gate-corn');
        this._gateTitle = q('.gate-title');
        this._gateInvite = q('.gate-invite');
        this._fieldBitten = false;
        this._introTimeScale = 1;
        this._introStartAt = 0;

        this._mode = 'idle'; // 'field-wait' | 'field' | 'intro' | 'idle' | 'transition' | 'hidden'
        this._t = 0;
        this._last = 0;
        this._raf = 0;
        this._previewAcc = 1; // desenha já no primeiro frame
        this._fired = new Set();
        this._introCount = 0;
        this._shineAt = 9; // primeiro reflexo ~9 s depois do idle
        this._shineUntil = 0;
        this._transition = null;
        this._boundLoop = (now) => this._loop(now);
    }

    /** Sonda para captura/teste. */
    get state() {
        return {
            mode: this._mode,
            stage: this._root.dataset.cineStage || 'idle',
            t: Number(this._t.toFixed(3)),
            loops: this._raf ? 1 : 0,
            introCount: this._introCount,
            introActive: this._mode === 'intro',
            fieldActive: this._mode === 'field',
            fieldWaiting: this._mode === 'field-wait',
            fieldT: this._mode.startsWith('field')
                ? Number(this._t.toFixed(3)) : 0,
            introT: this._mode === 'intro'
                ? Number((this._introStartAt
                    + this._t * this._introTimeScale).toFixed(3)) : 0,
        };
    }

    get introActive() { return this._mode === 'intro'; }
    get fieldActive() { return this._mode === 'field'; }
    get fieldWaiting() { return this._mode === 'field-wait'; }
    get transitioning() { return this._mode === 'transition'; }

    /**
     * Milharal esperando o toque: campo vivo, grão acenando na
     * espiga, convite visível. O toque libera o som e chama
     * startFieldSequence — a história só anda com som.
     */
    startFieldGate() {
        if (this._reduced) { this._showSettled(); this._ensureLoop(); return; }
        this._mode = 'field-wait';
        this._t = 0;
        this._fired.clear();
        this._resetField();
        this._root.dataset.cineStage = 'field-wait';
        this._applyFieldWait(0);
        this._ensureLoop();
    }

    /** Toque dado (ou som desligado): a cena do milharal roda. */
    startFieldSequence() {
        if (this._reduced) {
            this._onEvent?.('fieldDone');
            return;
        }
        this._mode = 'field';
        this._t = 0;
        this._fired.clear();
        this._introCount++;
        this._resetField();
        this._root.dataset.cineStage = 'field-zoom';
        this._applyField(0);
        this._ensureLoop();
    }

    /** Toque durante a cena: pula direto ao menu completo. */
    skipField() {
        if (this._mode !== 'field') return false;
        this._finishIntro();
        this._onEvent?.('fieldSkipped');
        return true;
    }

    _resetField() {
        // Só redesenha a espiga 3D se ela estava mordida: no
        // caminho normal ela já foi renderizada uma vez e a
        // timeline só move o canvas (custo zero por frame).
        if (this._fieldBitten && this._fieldEar) {
            drawHeroEar3D(this._fieldEar, false);
        }
        this._fieldBitten = false;
        if (this._gate) {
            this._gate.style.opacity = '';
            this._gate.classList.remove('gate-out');
        }
    }

    /**
     * Começa a intro da boca. Depois do milharal ela entra
     * encurtada (timeScale/startAt) para o total não passar
     * de ~6 s; sozinha, continua a spec de ~6 s.
     */
    startIntro({ timeScale = 1, startAt = 0 } = {}) {
        this._introTimeScale = timeScale;
        this._introStartAt = startAt;
        if (this._reduced) {
            this._showSettled();
            this._ensureLoop();
            return;
        }
        this._mode = 'intro';
        this._t = 0;
        this._fired.clear();
        this._introCount++;
        this._root.classList.remove('cine-boot', 'cine-done');
        this._root.classList.add('cine-intro');
        this._root.dataset.cineStage = 'mouth';
        this._applyIntro(startAt);
        this._ensureLoop();
    }

    /** Toque fora dos botões: salta para o menu completo. */
    skipIntro() {
        if (this._mode !== 'intro') return false;
        this._finishIntro();
        return true;
    }

    /** Voltou ao menu: sem repetir a intro, sem loop duplicado. */
    showReturning() {
        this._transition = null;
        this._showSettled();
        this._ensureLoop();
    }

    /** Menu saiu da tela: para o loop (nada renderiza escondido). */
    hide() {
        this._mode = 'hidden';
        this._transition = null;
        if (this._raf) cancelAnimationFrame(this._raf);
        this._raf = 0;
    }

    /**
     * Transição ao gameplay (~0,95 s): o grão pula em direção à
     * câmera, a cena entra na boca e o wipe orgânico fecha;
     * onMidpoint carrega/começa a primeira fase, onDone esconde
     * o menu revelando o jogo.
     */
    startTransition(onMidpoint, onDone) {
        if (this._mode === 'transition') return;
        if (this._mode === 'intro') this._finishIntro();
        this._mode = 'transition';
        this._t = 0;
        this._root.dataset.cineStage = 'transition';
        this._root.classList.add('cine-transition');
        this._transition = {
            duration: this._reduced ? 0.3 : TRANSITION_DURATION,
            midpointDone: false,
            onMidpoint, onDone,
        };
        this._fire('transition');
        this._ensureLoop();
    }

    // ─── Loop único ─────────────────────────────────────────

    _ensureLoop() {
        if (this._raf) return;
        this._last = performance.now();
        this._raf = requestAnimationFrame(this._boundLoop);
    }

    _loop(now) {
        this._raf = 0;
        if (this._mode === 'hidden') return;
        // Clamp generoso: aparelho lento não vira câmera lenta,
        // e aba escondida pausa pelo document.hidden acima.
        const dt = Math.min(0.1, Math.max(0, (now - this._last) / 1000));
        this._last = now;
        if (!document.hidden) {
            this._t += dt;
            if (this._mode === 'field-wait') {
                this._applyFieldWait(this._t);
            } else if (this._mode === 'field') {
                this._applyField(this._t);
                if (this._t >= FIELD_DURATION) {
                    this._mode = 'idle';
                    this._onEvent?.('fieldDone');
                }
            } else if (this._mode === 'intro') {
                const introT = this._introStartAt
                    + this._t * this._introTimeScale;
                this._applyIntro(introT);
                if (introT >= INTRO_DURATION) this._finishIntro();
            } else if (this._mode === 'transition') {
                this._applyTransition(this._t);
            } else {
                this._applyIdle(this._t);
            }
            // Prévia 3D a 15 FPS: o movimento fino do grão vem
            // do transform do palco, não de redesenhar o modelo.
            this._previewAcc += dt;
            if (this._previewAcc >= 1 / 15) {
                this._previewAcc = 0;
                this._drawPreview();
            }
        }
        if (this._mode !== 'hidden') {
            this._raf = requestAnimationFrame(this._boundLoop);
        }
    }

    _drawPreview() {
        if (this._mode === 'field-wait') {
            // Na espiga, de frente e vivo: acena/olha (pose).
            this._drawHero('field-pose', performance.now() / 1000);
        } else if (this._mode === 'field') {
            const t = this._t;
            if (t < 1.85) this._drawHero('field-pose', performance.now() / 1000);
            else this._drawHero('field-fall', Math.max(0, t - 1.85));
        } else if (this._mode === 'intro') {
            const t = this._introStartAt + this._t * this._introTimeScale;
            if (t < 1.0) return; // herói ainda não chegou
            if (t < 1.62) this._drawHero('fall', t - 1.0);
            else if (t < 2.05) this._drawHero('land', (t - 1.62) / 0.43);
            else this._drawHero('pose', performance.now() / 1000);
        } else if (this._mode === 'transition') {
            this._drawHero('leap', this._t);
        } else if (this._mode === 'idle') {
            this._drawHero('pose', performance.now() / 1000);
        }
    }

    _fire(id) {
        if (this._fired.has(id)) return;
        this._fired.add(id);
        this._onEvent?.(id);
    }

    // ─── Timeline da intro ──────────────────────────────────

    // ─── Timeline do milharal ───────────────────────────────
    // Antes do toque: campo vivo com respiro de câmera, espiga
    // balançando de leve e o grão protagonista se destacando
    // nela (sparkles + modelo 3D de frente). Nada anda na
    // história até o toque liberar o som.
    _applyFieldWait(t) {
        const sway = Math.sin(t * 0.55);
        if (this._fieldWorld) {
            this._fieldWorld.style.transform =
                `scale(${(1.03 + sway * 0.012).toFixed(4)})`
                + ` translateX(${(sway * 4).toFixed(1)}px)`;
        }
        if (this._fieldEarWrap) {
            this._fieldEarWrap.style.transform =
                'translate(-50%, -50%)'
                + ` rotate(${(Math.sin(t * 0.9) * 1.6).toFixed(2)}deg)`;
        }
        this._applyFieldHero(0, Math.sin(t * 2.1) * 3, 1, Math.sin(t * 1.3) * 3);
        [this._fieldHand, this._fieldHandOpen].forEach((el) => {
            if (!el) return;
            el.style.transform = 'translate(135%, -50%) rotate(8deg)';
            el.style.opacity = '0';
        });
        [this._fieldMouth, this._fieldMouthClosed].forEach((el) => {
            if (!el) return;
            el.style.transform = 'translate(24%, -72%) rotate(4deg)';
            el.style.opacity = '0';
        });
        this._fieldBits.forEach((el) => { el.style.opacity = '0'; });
        if (this._gateTitle) this._gateTitle.style.opacity = '1';
        if (this._gateInvite) this._gateInvite.style.opacity = '1';
        if (this._gate) this._gate.style.opacity = '1';
    }

    _applyFieldHero(x, y, scale, rotate) {
        if (!this._gateCorn) return;
        this._gateCorn.style.transform =
            'translate(-50%, -50%)'
            + ` translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
            + ` scale(${scale.toFixed(3)}) rotate(${rotate.toFixed(2)}deg)`;
        this._gateCorn.style.opacity = '1';
    }

    /**
     * Cena depois do toque (~2,6 s), história sem texto:
     *   0,00–0,75  câmera aproxima da espiga (zoom no grão)
     *   0,75–1,30  mão entra e pega a espiga (farfalhar)
     *   1,30–1,85  espiga sobe até a boca cartoon que entra
     *   1,85–2,15  mordida: dentes fecham, topo comido, bits
     *   2,15–2,60  grão se solta e cai para a boca/menu
     */
    _applyField(t) {
        const stage = t < 0.75 ? 'field-zoom' : t < 1.3 ? 'field-grab'
            : t < 1.85 ? 'field-mouth' : t < 2.15 ? 'field-bite'
            : 'field-fall';
        if (this._root.dataset.cineStage !== stage) {
            this._root.dataset.cineStage = stage;
        }
        if (t >= 0.82) this._fire('fieldRustle');
        if (t >= 1.24) this._fire('fieldGrab');
        if (t >= 1.94) this._fire('fieldBite');
        if (t >= 2.18) this._fire('fieldFall');

        const zoom = easeInOut(win(t, 0, 0.75));
        const grab = easeInOut(win(t, 0.75, 1.3));
        const toMouth = easeInOut(win(t, 1.3, 1.85));
        const bite = win(t, 1.85, 2.15);
        const fall = win(t, 2.15, 2.6);

        // Título e convite saem logo: a cena assume a tela.
        const chrome = 1 - easeOut(win(t, 0.05, 0.4));
        if (this._gateTitle) this._gateTitle.style.opacity = String(chrome);
        if (this._gateInvite) this._gateInvite.style.opacity = String(chrome);

        // Câmera: push-in até a espiga e um resto de avanço
        // enquanto a mão trabalha; na queda o campo fica para
        // trás (fade do portão inteiro no fim).
        const worldScale = lerp(1.03, 1.52, zoom) + toMouth * 0.06;
        if (this._fieldWorld) {
            this._fieldWorld.style.transform =
                `scale(${worldScale.toFixed(4)})`
                + ` translateY(${lerp(0, 26, zoom).toFixed(1)}px)`;
        }

        // Espiga: balança, é agarrada (inclina), sobe à boca,
        // treme na mordida e sai de cena com a mão.
        const earX = grab * 14 + toMouth * 62 + fall * 150;
        const earY = -toMouth * 98 - fall * 90;
        const earRot = grab * -7 + toMouth * -16
            + (bite > 0 && bite < 1 ? Math.sin(bite * Math.PI * 6) * 2.4 : 0);
        if (this._fieldEarWrap) {
            this._fieldEarWrap.style.transform =
                'translate(-50%, -50%)'
                + ` translate(${earX.toFixed(1)}px, ${earY.toFixed(1)}px)`
                + ` rotate(${earRot.toFixed(2)}deg)`
                + ` scale(${lerp(1, 1.14, zoom).toFixed(3)})`;
        }
        if (t >= 1.96 && !this._fieldBitten) {
            this._fieldBitten = true;
            if (this._fieldEar) drawHeroEar3D(this._fieldEar, true);
        }

        // Mão: entra aberta pela direita, FECHA na espiga
        // (crossfade aberta→fechada com leve aperto) e
        // acompanha o mesmo caminho dela até sair de cena.
        const handIn = easeOut(win(t, 0.75, 1.22));
        const grip = easeInOut(win(t, 1.13, 1.27));
        const handX = lerp(135, 4, handIn) + toMouth * 18 + fall * 46;
        const handY = -toMouth * 58 - fall * 26;
        const handRot = lerp(10, -6, grab);
        const handScale = 1 - Math.sin(grip * Math.PI) * 0.03;
        const handTransform =
            `translate(${handX.toFixed(1)}%, calc(-50% + ${handY.toFixed(1)}px))`
            + ` rotate(${handRot.toFixed(2)}deg) scale(${handScale.toFixed(3)})`;
        if (this._fieldHandOpen) {
            this._fieldHandOpen.style.opacity =
                String(clamp01(handIn * 1.6) * (1 - grip));
            this._fieldHandOpen.style.transform = handTransform;
        }
        if (this._fieldHand) {
            this._fieldHand.style.opacity =
                String(clamp01(handIn * 1.6) * grip);
            this._fieldHand.style.transform = handTransform;
        }

        // Rosto cartoon: desce pelo topo da tela, cortado pela
        // borda, inclinado sobre a espiga; boca aberta espera,
        // fecha mordendo (crossfade para a pose fechada com
        // mergulho do rosto) e reabre quando o grão se solta.
        const faceIn = easeOut(win(t, 1.3, 1.80));
        const biteClose = bite < 0.45
            ? easeInOut(bite / 0.45)
            : 1 - easeOut((bite - 0.45) / 0.55) * 0.8;
        const faceDip = Math.sin(Math.min(1, bite) * Math.PI) * 10;
        const faceTransform =
            `translate(${lerp(26, 0, faceIn).toFixed(1)}%,`
            + ` calc(${lerp(-74, 0, faceIn).toFixed(1)}% + ${faceDip.toFixed(1)}px))`
            + ` rotate(${lerp(5, -3, faceIn).toFixed(2)}deg)`;
        // Troca de pose rápida no fechamento (crossfade longo
        // do rosto inteiro fantasmava dentes e pele).
        const poseMix = clamp01((biteClose - 0.42) / 0.16);
        if (this._fieldMouth) {
            this._fieldMouth.style.opacity =
                String(clamp01(faceIn * 1.5) * (1 - poseMix));
            this._fieldMouth.style.transform = faceTransform;
        }
        if (this._fieldMouthClosed) {
            this._fieldMouthClosed.style.opacity =
                String(clamp01(faceIn * 1.5) * poseMix);
            this._fieldMouthClosed.style.transform = faceTransform;
        }

        // Grão protagonista: cresce com o zoom, acompanha a
        // espiga até a mordida, pula solto e cai para a boca.
        let hx = earX * 0.92;
        let hy = earY * 0.92 + Math.sin(Math.min(t, 1.85) * 2.1) * 2;
        let hScale = lerp(1, 1.34, zoom);
        let hRot = Math.sin(Math.min(t, 1.85) * 1.3) * 3 + earRot * 0.55;
        if (bite > 0) {
            const pop = Math.sin(Math.min(1, bite) * Math.PI);
            hx -= pop * 16;
            hy -= pop * 22;
            hScale += pop * 0.12;
            hRot -= pop * 14;
        }
        if (fall > 0) {
            const f = fall * fall;
            hx = lerp(hx, -6, easeInOut(fall));
            hy = lerp(hy, 300, f);
            hScale = lerp(hScale, 1.72, fall);
            hRot = lerp(hRot, 16, fall);
        }
        this._applyFieldHero(hx, hy, hScale, hRot);

        // Grãozinhos voando na mordida.
        this._fieldBits.forEach((el, i) => {
            if (bite <= 0 || bite >= 1) { el.style.opacity = '0'; return; }
            const dir = [-1, -0.4, 0.45, 1][i % 4];
            const x = 76 + dir * bite * 54;
            const y = -188 - Math.sin(bite * Math.PI) * 20 + bite * bite * 84;
            el.style.opacity = String(Math.sin(bite * Math.PI));
            el.style.transform =
                `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
                + ` rotate(${(bite * 220 * (i % 2 ? 1 : -1)).toFixed(0)}deg)`;
        });

        // Portão dissolve no fim da queda, revelando a boca.
        if (this._gate) {
            this._gate.style.opacity =
                String(1 - easeInOut(win(t, 2.34, 2.6)));
        }
    }


    _applyIntro(t) {
        const stage = t < 1 ? 'mouth' : t < 2 ? 'hero'
            : t < 3.5 ? 'title' : t < 5 ? 'world' : 'menu';
        if (this._root.dataset.cineStage !== stage) {
            this._root.dataset.cineStage = stage;
        }
        if (t >= 0.12) this._fire('mouthOpen');
        if (t >= 1.62) this._fire('heroLand');
        if (t >= 1.84) this._fire('heroBounce');
        if (t >= 2.05) this._fire('titleReveal');
        if (t >= 3.55) this._fire('coinSparkle');

        // Estágio 1 — a boca desperta: escuro sai, mandíbulas
        // abrem de leve, push-in suave da cena.
        const reveal = easeInOut(win(t, 0.08, 1.0));
        if (this._darkness) {
            this._darkness.style.opacity = String(1 - reveal);
        }
        const push = t < 1 ? lerp(0.97, 1.035, easeOut(win(t, 0, 1)))
            : lerp(1.035, 1, easeInOut(win(t, 1, 2.6)));
        if (this._scene) {
            this._scene.style.transform = `scale(${push.toFixed(4)})`;
        }
        // Mandíbulas: quase fechadas no escuro, abrem no
        // estágio 1 e assentam na posição do idle.
        const jawOpen = easeInOut(win(t, 0.15, 1.0));
        const jawSettle = easeInOut(win(t, 1.4, 2.4));
        const jawTop = lerp(lerp(12, -9, jawOpen), 0, jawSettle);
        const jawBottom = lerp(lerp(-10, 8, jawOpen), 0, jawSettle);
        if (this._teethTop) {
            this._teethTop.style.transform =
                `translateY(${jawTop.toFixed(1)}px)`;
        }
        if (this._teethBottom) {
            this._teethBottom.style.transform =
                `translateY(${jawBottom.toFixed(1)}px)`;
        }

        // Estágio 2 — o herói cai, pousa, quica, pose de frente.
        this._applyHero(t);

        // Estágio 3 — THE, letras em cascata, impacto, partículas.
        const theP = easeOutBack(win(t, 2.0, 2.38));
        if (this._the) {
            this._the.style.opacity = String(clamp01(theP));
            this._the.style.transform =
                `translateY(${lerp(-22, 0, theP).toFixed(1)}px)`;
        }
        const n = this._letters.length;
        for (let i = 0; i < n; i++) {
            const start = 2.16 + i * 0.055;
            const p = easeOutBack(win(t, start, start + 0.4));
            const el = this._letters[i];
            el.style.opacity = String(clamp01(p));
            el.style.transform = `translateY(${lerp(-36, 0, p).toFixed(1)}px)`
                + ` scale(${lerp(0.68, 1, p).toFixed(3)})`
                + ` rotate(${lerp(i % 2 ? 5 : -5, 0, p).toFixed(2)}deg)`;
        }
        // Shake curto no impacto da última letra (~3,3 s).
        if (this._logo) {
            const shakeP = win(t, 3.28, 3.52);
            const amp = shakeP > 0 && shakeP < 1
                ? Math.sin(shakeP * Math.PI * 5) * (1 - shakeP) * 3.2 : 0;
            this._logo.style.transform = amp
                ? `translate(${amp.toFixed(2)}px, ${(amp * 0.45).toFixed(2)}px)` : '';
        }
        this._applyParticles(t);
        const tagP = easeOutBack(win(t, 3.22, 3.62));
        if (this._tagline) {
            this._tagline.style.opacity = String(clamp01(tagP));
            this._tagline.style.transform =
                `translateY(${lerp(14, 0, tagP).toFixed(1)}px)`
                + ` scale(${lerp(0.86, 1, tagP).toFixed(3)})`;
        }

        // Estágio 4 — o mundo vive (classe liga opacidade e as
        // animações idle já existentes dos elementos leves).
        this._root.classList.toggle('cine-world-on', t >= 3.5);

        // Estágio 5 — menu em cascata, ME ENGULA! em foco.
        this._applyReveal(this._stats, win(t, 5.0, 5.45));
        this._applyReveal([this._play], win(t, 5.16, 5.62), true);
        this._applyReveal([this._actions[0]], win(t, 5.34, 5.78));
        this._applyReveal([this._actions[1]], win(t, 5.46, 5.9));
        // OPÇÕES (2026-12-23) entra por último na cascata.
        if (this._actions[2]) {
            this._applyReveal([this._actions[2]], win(t, 5.58, 6.0));
        }

    }

    _applyHero(t) {
        if (!this._stage) return;
        const vh = window.innerHeight || 740;
        let dropPx, shadow, splash, opacity = 1;
        if (t < 1.0) {
            // Ainda fora de cena, acima da boca.
            dropPx = -Math.round(vh * 0.52);
            shadow = 0.25; splash = 1; opacity = 0;
        } else if (t < 1.62) {
            const p = (t - 1.0) / 0.62;
            dropPx = -Math.round(vh * 0.46 * (1 - Math.pow(p, 1.7)));
            shadow = 0.3 + p * 0.7; splash = 1;
        } else if (t < 2.05) {
            // Pouso + um quique curto antes de assentar na pose.
            const p = (t - 1.62) / 0.43;
            const bounce = p > 0.38 && p < 0.92
                ? Math.sin(((p - 0.38) / 0.54) * Math.PI) * 20 : 0;
            dropPx = -Math.round(bounce);
            shadow = 1 - bounce / 90;
            splash = Math.min(1, p / 0.55);
        } else {
            dropPx = 0; shadow = 1; splash = 1;
        }
        this._stage.style.setProperty('--entry-drop', `${dropPx}px`);
        this._stage.style.setProperty('--entry-shadow', shadow.toFixed(3));
        this._stage.style.setProperty('--entry-splash', splash.toFixed(3));
        this._stage.dataset.entryPhase = t < 1 ? 'waiting'
            : t < 1.62 ? 'fall' : t < 2.05 ? 'land' : 'pose';
        if (this._heroCanvas) this._heroCanvas.style.opacity = String(opacity);
    }

    _applyParticles(t) {
        const p = win(t, 3.28, 4.05);
        for (let i = 0; i < this._particles.length; i++) {
            const el = this._particles[i];
            if (p <= 0 || p >= 1) {
                if (el.style.opacity !== '0') el.style.opacity = '0';
                continue;
            }
            const [dx, dy] = PARTICLES[i % PARTICLES.length];
            const e = easeOut(p);
            const x = dx * e;
            const y = dy * e + p * p * 46; // gravidade leve
            el.style.opacity = String(Math.sin(p * Math.PI) * 0.95);
            el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
                + ` rotate(${(p * 160 * (i % 2 ? 1 : -1)).toFixed(0)}deg)`
                + ` scale(${(1 - p * 0.45).toFixed(2)})`;
        }
    }

    _applyReveal(els, rawP, focus = false) {
        const p = easeOutBack(rawP);
        for (const el of els) {
            if (!el) continue;
            el.style.opacity = String(clamp01(rawP * 1.15));
            el.style.transform = `translateY(${lerp(20, 0, p).toFixed(1)}px)`
                + ` scale(${lerp(focus ? 0.88 : 0.9, 1, p).toFixed(3)})`;
        }
    }

    _finishIntro() {
        this._mode = 'idle';
        this._t = 0;
        this._shineAt = 7;
        this._showSettled();
        // O aviso único (pular + música) é do MainMenu: ele
        // precisa saber que a intro acabou para atualizar o
        // texto — depois do modo virar idle, senão lê intro ativa.
        this._onEvent?.('introDone');
    }

    /** Menu completo e interativo, idle ligado, sem resíduo inline. */
    _showSettled() {
        this._mode = 'idle';
        this._root.classList.remove('cine-boot', 'cine-intro', 'cine-transition');
        this._root.classList.add('cine-done');
        this._root.classList.add('cine-world-on');
        this._root.dataset.cineStage = 'idle';
        const clear = (el) => {
            if (!el) return;
            el.style.opacity = '';
            el.style.transform = '';
        };
        clear(this._the); clear(this._tagline); clear(this._logo);
        clear(this._play);
        this._letters.forEach(clear);
        this._stats.forEach(clear);
        this._actions.forEach(clear);
        this._particles.forEach(clear);
        if (this._darkness) this._darkness.style.opacity = '0';
        if (this._scene) this._scene.style.transform = '';
        if (this._teethTop) this._teethTop.style.transform = '';
        if (this._teethBottom) this._teethBottom.style.transform = '';
        if (this._wipe) {
            this._wipe.style.opacity = '0';
            this._wipe.style.removeProperty('--wipe-rx');
            this._wipe.style.removeProperty('--wipe-ry');
        }
        if (this._stage) {
            this._stage.dataset.entryPhase = 'pose';
            this._stage.style.setProperty('--entry-drop', '0px');
            this._stage.style.setProperty('--entry-shadow', '1');
            this._stage.style.setProperty('--entry-splash', '1');
            this._stage.style.setProperty('--cine-hero-scale', '1');
        }
        if (this._heroCanvas) this._heroCanvas.style.opacity = '';
        if (this._gate) this._gate.style.opacity = '';
        this._previewAcc = 1;
    }

    // ─── Idle depois da intro ───────────────────────────────

    _applyIdle(t) {
        if (this._reduced) return;
        // Reflexo de luz ocasional no título: a animação de
        // background-position só roda durante o brilho (0,9 s a
        // cada ~7 s), não repinta o título o tempo todo.
        if (t >= this._shineAt && t >= this._shineUntil) {
            this._shineUntil = t + 0.95;
            this._shineAt = t + 7.3;
            this._root.classList.add('cine-title-shine');
        } else if (t >= this._shineUntil
            && this._root.classList.contains('cine-title-shine')) {
            this._root.classList.remove('cine-title-shine');
        }
    }

    // ─── Transição ao gameplay ──────────────────────────────

    _applyTransition(t) {
        const tr = this._transition;
        if (!tr) return;
        const p = clamp01(t / tr.duration);
        // Grão pula em direção à câmera (cresce e sobe), cena
        // entra na boca (zoom) e o wipe orgânico fecha nas
        // bordas como uma mandíbula.
        const leap = this._reduced ? p * 0.2 : Math.sin(Math.min(1, p * 1.15) * Math.PI * 0.62);
        if (this._stage) {
            this._stage.style.setProperty('--entry-drop',
                `${Math.round(-leap * 64)}px`);
            this._stage.style.setProperty('--cine-hero-scale',
                (1 + leap * 0.85).toFixed(3));
            this._stage.style.setProperty('--entry-shadow',
                (1 - leap * 0.55).toFixed(3));
            this._stage.dataset.entryPhase = 'leap';
        }
        const zoom = 1 + easeInOut(p) * 0.16;
        if (this._scene) {
            this._scene.style.transform = `scale(${zoom.toFixed(4)})`;
        }
        if (this._wipe) {
            // Buraco elíptico transparente encolhendo: as bordas
            // escuras da boca fecham sobre a cena.
            const rx = lerp(84, 10, easeInOut(p));
            const ry = lerp(68, 8, easeInOut(p));
            this._wipe.style.opacity = String(clamp01(p * 1.6));
            this._wipe.style.setProperty('--wipe-rx', `${rx.toFixed(1)}%`);
            this._wipe.style.setProperty('--wipe-ry', `${ry.toFixed(1)}%`);
        }
        if (p >= 0.48 && !tr.midpointDone) {
            tr.midpointDone = true;
            tr.onMidpoint?.();
        }
        if (p >= 1) {
            const done = tr.onDone;
            this._transition = null;
            this.hide();
            done?.();
        }
    }
}
