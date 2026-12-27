/**
 * AudioManager.js — música épica procedural + efeitos arcade (WebAudio)
 *
 * Sem arquivos de áudio: tudo é sintetizado. São DOIS temas:
 *
 * - Gameplay: loop épico de 8 compassos em Ré menor heroico
 *   (Dm – Bb – F – C – Dm – Bb – F – A), a 144 BPM, com camadas
 *   que entram conforme a intensidade (pad de cordas, baixo
 *   pulsante, bateria, acordes de força, melodia "metais" e
 *   arpejo cintilante).
 * - Menu (2026-12-22, pedido do Gilmar): composição própria,
 *   diferente da de dentro do jogo — Fá maior ensolarado
 *   (F – C – Dm – Bb – F – C – Gm – C), 104 BPM, clima de
 *   abertura/convite: melodia saltitante em marimba de triângulo
 *   com eco, baixo dançante raiz–quinta, acordes curtos no
 *   contratempo, chocalho suave e brilhos. Loop de 8 compassos
 *   que resolve de volta ao início sem corte perceptível.
 *
 * Mixagem: barramentos separados de música e efeitos, compressor no
 * master para não clipar, música abaixo dos efeitos importantes e
 * preferência de som liga/desliga persistente (localStorage).
 *
 * Autoplay: tentamos ligar o tema do menu assim que a página abre
 * (tryAutoplayMenu). Navegadores bloqueiam som antes de qualquer
 * interação — regra da plataforma, não escolha nossa. Correção
 * 2026-12-22 (relato do Gilmar: precisava apertar off e depois on
 * para ouvir): música NÃO é considerada iniciada com o contexto
 * suspenso — o sequenciador nem começa. No primeiro gesto
 * qualquer, aguardamos o resume() resolver, ressincronizamos o
 * sequenciador do passo zero e só então o tema entra, sem exigir
 * o botão de som. Mudo salvo é respeitado: nem tentamos.
 *
 * Correção 2026-12-23 (relato do Gilmar: no aparelho dele o som
 * ainda só aparecia ao apertar o botão, apesar das sondas
 * headless passarem): o contexto era CRIADO e tinha resume()
 * chamado fora de qualquer gesto, no carregamento — em
 * navegadores móveis isso pode deixar o contexto num estado
 * ('suspended'/'interrupted') que os gestos seguintes nem
 * sempre recuperam, e nenhum som era iniciado dentro do gesto.
 * Agora: contexto criado fora de gesto que nasce suspenso é
 * DESCARTADO (fechado) e recriado dentro do primeiro gesto,
 * onde também iniciamos um buffer silencioso sincronamente
 * (o desbloqueio clássico do WebAudio móvel) junto do resume().
 * Um onstatechange inicia o tema pendente assim que o relógio
 * andar, mesmo se a promessa do resume() resolver antes da
 * troca de estado. Qualquer primeiro gesto basta.
 *
 * Opções (2026-12-23): música e efeitos têm liga/desliga e
 * volume próprios (src/settings.js), aplicados ao vivo nos
 * barramentos. O botão SOM do topo saiu; o mudo salvo antigo
 * migra para os dois desligados. Com som ligado, quem libera
 * o áudio é o portão "toque para começar" antes da intro —
 * a intro inteira já roda com som sincronizado.
 */

import { getSettings, updateSettings, onSettingsChange, anySoundOn }
    from '../settings.js';

const mf = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// Notas nomeadas para os efeitos (MIDI).
const N = {
    C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59,
    C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71,
    C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, B5: 83,
    C6: 84, D6: 86, E6: 88, G6: 91, A6: 93,
};

/**
 * Compassos da progressão heroica. root = baixo, chord = tríade,
 * lead = melodia em 16 passos (0 = silêncio). O motivo principal
 * (Ré–Fá–Lá) abre a frase, sobe no meio e resolve na dominante
 * do último compasso, puxando o loop de volta ao início.
 */
const BARS = [
    { root: 38, chord: [50, 53, 57], lead: [74,0,0,77, 81,0,79,77, 74,0,0,72, 74,0,0,0] }, // Dm
    { root: 38, chord: [50, 53, 57], lead: [74,0,77,0, 81,0,0,84, 81,0,79,77, 76,0,74,0] }, // Dm
    { root: 34, chord: [46, 50, 53], lead: [70,0,0,74, 77,0,74,70, 74,0,0,72, 70,0,0,0] }, // Bb
    { root: 41, chord: [53, 57, 60], lead: [72,0,0,77, 81,0,79,77, 76,0,74,72, 74,0,0,0] }, // F
    { root: 36, chord: [48, 52, 55], lead: [72,0,76,0, 79,0,0,76, 74,0,72,71, 72,0,0,0] }, // C
    { root: 38, chord: [50, 53, 57], lead: [74,0,0,77, 81,0,84,81, 79,0,77,76, 77,0,0,0] }, // Dm
    { root: 34, chord: [46, 50, 53], lead: [82,0,81,79, 77,0,74,70, 74,0,77,0, 81,0,79,77] }, // Bb
    { root: 33, chord: [45, 49, 52], lead: [76,0,0,73, 69,0,73,76, 81,0,0,0, 0,0,73,0] }, // A (dominante)
];
const STEPS_PER_BAR = 16;
const TOTAL_STEPS = BARS.length * STEPS_PER_BAR;

/**
 * Tema do MENU — composição própria, não é o tema do jogo.
 * Fá maior, 104 BPM, frase saltitante de convite: a melodia
 * sobe em arpejo, responde descendo e o último compasso
 * (Gm – C, ii–V) puxa o loop de volta ao Fá inicial.
 * bass = notas do baixo dançante por colcheia (raiz/quinta/oitava).
 */
const MENU_BPM = 104;
const GAME_BPM = 144;
const MENU_BARS = [
    { root: 41, chord: [53, 57, 60], lead: [77,0,81,0, 84,0,81,77, 81,0,0,79, 77,0,0,0] }, // F
    { root: 36, chord: [48, 52, 55], lead: [76,0,79,0, 84,0,79,76, 79,0,0,74, 72,0,0,0] }, // C
    { root: 38, chord: [50, 53, 57], lead: [74,0,77,0, 81,0,77,74, 79,0,77,0, 76,0,0,0] }, // Dm
    { root: 34, chord: [46, 50, 53], lead: [70,0,74,0, 77,0,82,0, 81,0,77,74, 77,0,0,0] }, // Bb
    { root: 41, chord: [53, 57, 60], lead: [77,0,81,0, 84,0,86,84, 81,0,79,77, 81,0,0,0] }, // F
    { root: 36, chord: [48, 52, 55], lead: [79,0,76,0, 72,0,76,79, 84,0,0,79, 76,0,0,0] }, // C
    { root: 43, chord: [55, 58, 62], lead: [74,0,79,0, 82,0,79,74, 77,0,74,0, 70,0,0,0] }, // Gm
    { root: 36, chord: [48, 52, 55], lead: [72,0,76,0, 79,0,84,0, 79,0,76,74, 72,0,0,0] }, // C → volta ao F
];
const MENU_TOTAL_STEPS = MENU_BARS.length * STEPS_PER_BAR;

export class AudioManager {
    constructor() {
        this._ctx = null;
        this._master = null;
        this._musicBus = null;
        this._sfxBus = null;
        this._delay = null;
        this._bgmTimer = null;
        this._bgmStep = 0;
        this._bgmNextTime = 0;
        this._mode = 'game'; // 'menu' | 'game'
        this._intensity = 0.55; // 0..1 — camadas da trilha
        this._paused = false;
        this._settings = getSettings();
        // Opções aplicadas ao vivo: ganhos dos barramentos e
        // liga/desliga da música sem recarregar nem recriar ctx.
        onSettingsChange((settings) => this._applySettings(settings));
        // 'not-attempted' | 'running' | 'blocked' | 'muted'
        this._autoplayState = 'not-attempted';
        // Tema esperando o contexto liberar ('menu' | 'game' | null).
        // Enquanto suspenso, NADA é agendado: o sequenciador só
        // nasce com o relógio andando, ressincronizado do zero.
        this._pendingMode = null;
        this._unlocking = null; // Promise da retomada em andamento
        // Sequência de moedas (2026-12-27): coletas rápidas sobem
        // de altura em degraus pentatônicos, como arcade clássico,
        // com ganho recuando para a chuva do ímã não estourar.
        this._coinStreak = 0;
        this._lastCoinAt = -Infinity;
        this._coinSfxCount = 0; // sonda da prova/suíte
    }

    /** Algum som ligado (música ou efeitos)? */
    get enabled() { return anySoundOn(this._settings); }
    get musicOn() { return !!this._settings.musicOn; }
    get sfxOn() { return !!this._settings.sfxOn; }
    /** Sondas: ganho atual dos barramentos (volume das opções). */
    get musicGain() { return this._musicBus?.gain.value ?? null; }
    get sfxGain() { return this._sfxBus?.gain.value ?? null; }
    /** Sonda: quantos sons de moeda já tocaram / degrau atual. */
    get coinSfx() {
        return { count: this._coinSfxCount, streak: this._coinStreak };
    }

    _musicGainTarget() {
        return this.musicOn ? 0.52 * this._settings.musicVolume : 0;
    }

    _sfxGainTarget() {
        return this.sfxOn ? 0.95 * this._settings.sfxVolume : 0;
    }

    /**
     * Opções mudaram: ajusta os barramentos na hora. Desligar a
     * música para o sequenciador; religar com o contexto já
     * rodando retoma o tema do modo atual. Criar contexto novo
     * continua sendo papel do gesto (unlock), nunca daqui.
     */
    _applySettings(settings) {
        this._settings = settings;
        if (this._ctx && this._musicBus && this._sfxBus) {
            const t = this._ctx.currentTime;
            this._musicBus.gain.cancelScheduledValues(t);
            this._musicBus.gain.setTargetAtTime(this._musicGainTarget(), t, 0.03);
            this._sfxBus.gain.cancelScheduledValues(t);
            this._sfxBus.gain.setTargetAtTime(this._sfxGainTarget(), t, 0.03);
        }
        if (!this.musicOn) {
            this._pendingMode = null;
            this._stopBGM();
        } else if (this._ctx?.state === 'running' && !this._paused
            && !this._bgmTimer) {
            this._pendingMode = this._mode;
            this._startPending();
        }
    }

    /** true só com o contexto RODANDO (criado suspenso não conta). */
    get ready() { return this._ctx?.state === 'running'; }
    get unlocked() { return this.ready; }

    /** Sondas (captura/teste): tema atual e estado do sequenciador. */
    get mode() { return this._mode; }
    get pendingMode() { return this._pendingMode; }
    /** Tocando de verdade: sequenciador ativo E relógio andando. */
    get bgmPlaying() {
        return !!this._bgmTimer && this._ctx?.state === 'running';
    }
    get ctxState() { return this._ctx ? this._ctx.state : 'none'; }
    get autoplayState() { return this._autoplayState; }

    /** Os dois temas lado a lado — menu ≠ jogo, em números. */
    get themeInfo() {
        const leads = bars => bars.flatMap(b => b.lead.filter(n => n > 0));
        return {
            menu: { bpm: MENU_BPM, key: 'F maior', bars: MENU_BARS.length, leadNotes: leads(MENU_BARS) },
            game: { bpm: GAME_BPM, key: 'Dm', bars: BARS.length, leadNotes: leads(BARS) },
        };
    }

    /** Liga/desliga todo o som (música + efeitos) nas opções. */
    setEnabled(on) {
        updateSettings({ musicOn: !!on, sfxOn: !!on });
        return this.enabled;
    }

    toggleEnabled() { return this.setEnabled(!this.enabled); }

    /**
     * Tenta ligar o tema do menu assim que a página abre.
     * Se o navegador permitir (contexto já nasce 'running'),
     * a música toca de imediato. Se bloquear ('suspended'),
     * o sequenciador fica armado e o primeiro gesto qualquer
     * retoma o contexto — a música entra aí, sem botão de som.
     * Mudo salvo: nem tenta, a preferência manda.
     */
    tryAutoplayMenu() {
        if (!this.enabled) {
            this._autoplayState = 'muted';
            return this._autoplayState;
        }
        this._pendingMode = this.musicOn ? 'menu' : null;
        this._mode = 'menu';
        this.init();
        if (this._ctx?.state === 'running') {
            this._autoplayState = 'running';
            this._startPending();
        } else {
            // Bloqueado: NÃO inicia sequenciador nenhum e NÃO
            // chama resume() fora de gesto. Contexto criado fora
            // de gesto que nasce suspenso/interrompido é
            // descartado: em navegador móvel ele pode nunca
            // recuperar nos gestos seguintes (era o "só no
            // botão" do aparelho do Gilmar). O contexto de
            // verdade nasce dentro do primeiro gesto (unlock),
            // com buffer silencioso iniciado no próprio gesto.
            this._autoplayState = 'blocked';
            this._discardSuspendedContext();
        }
        return this._autoplayState;
    }

    /**
     * Primeiro gesto do usuário: aguarda a retomada do contexto
     * e só então inicia o tema pedido, ressincronizado do passo
     * zero. Chamadas repetidas compartilham a mesma retomada.
     * Retorna true se o som ficou tocando.
     */
    unlock(mode = this._pendingMode || 'menu') {
        if (!this.enabled) return Promise.resolve(false);
        // Sem música ligada o gesto ainda libera os efeitos;
        // só não há tema pendente para iniciar.
        this._pendingMode = this.musicOn ? mode : null;
        this._mode = mode;
        // Contexto nasce aqui, dentro do gesto, se ainda não
        // existe (o criado no carregamento e suspenso foi
        // descartado no tryAutoplayMenu).
        this.init();
        if (!this._ctx) return Promise.resolve(false);
        if (this._ctx.state === 'running') {
            this._autoplayState = 'running';
            this._startPending();
            return Promise.resolve(true);
        }
        // Desbloqueio clássico do WebAudio móvel, tudo
        // sincronamente dentro do gesto: iniciar uma fonte
        // (buffer silencioso de 1 amostra) e chamar resume().
        // Só resume() fora/antes disso não bastava no aparelho.
        this._playSilentBuffer();
        // resume() é chamado sincronamente dentro de CADA gesto
        // (é isso que o navegador exige) e AGUARDADO aqui. Sem
        // guardar promessa pendente: se um gesto não liberou
        // (resume nunca resolve), o próximo gesto tenta de novo
        // em vez de esperar uma promessa morta para sempre. Se o
        // estado virar 'running' depois da promessa, o
        // onstatechange (init) inicia o tema pendente.
        const resumePromise = this._ctx.resume();
        this._unlocking = Promise.resolve(resumePromise)
            .catch(() => {})
            .then(() => {
                if (this._ctx?.state === 'running' && this.enabled) {
                    this._autoplayState = 'running';
                    this._startPending();
                    return true;
                }
                this._autoplayState = 'blocked';
                return false;
            });
        return this._unlocking;
    }

    /**
     * Fecha e esquece um contexto que nasceu fora de gesto e
     * ficou suspenso/interrompido. O próximo unlock() cria um
     * contexto novo dentro do gesto — caminho que os
     * navegadores móveis sempre aceitam.
     */
    _discardSuspendedContext() {
        if (!this._ctx || this._ctx.state === 'running') return;
        const ctx = this._ctx;
        this._ctx = null;
        this._master = null;
        this._musicBus = null;
        this._sfxBus = null;
        this._delay = null;
        this._stopBGM();
        try { ctx.onstatechange = null; } catch { /* sem suporte */ }
        try { ctx.close?.().catch(() => {}); } catch { /* já fechado */ }
    }

    /** Fonte silenciosa iniciada dentro do gesto (desbloqueio móvel). */
    _playSilentBuffer() {
        if (!this._ctx) return;
        try {
            const buffer = this._ctx.createBuffer(1, 1, this._ctx.sampleRate);
            const src = this._ctx.createBufferSource();
            src.buffer = buffer;
            src.connect(this._ctx.destination);
            src.start(0);
        } catch { /* contexto fechando: próximo gesto tenta de novo */ }
    }

    /** Inicia o tema pendente do zero, com o relógio andando. */
    _startPending() {
        if (!this._pendingMode || this._ctx?.state !== 'running') return;
        const mode = this._pendingMode;
        this._pendingMode = null;
        this._mode = mode;
        this._bgmStep = 0;
        this._paused = false;
        this._startBGM();
        // Avisa a interface (ex.: esconder o "toque para ouvir")
        // mesmo quando quem liberou foi o onstatechange tardio.
        try { window.dispatchEvent(new Event('ih-audio-running')); }
        catch { /* ambiente sem window (testes) */ }
    }

    /**
     * Cria/retoma o contexto. Chamado no autoplay e a partir de
     * gestos do usuário (toque/clique/tecla), que é quando o
     * navegador libera o som de fato.
     */
    init() {
        if (!this._ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            this._ctx = new AC();
            // Se o relógio só começar a andar depois de a
            // promessa do resume() resolver (acontece em
            // navegador móvel), o tema pendente entra aqui, sem
            // esperar outro gesto do usuário.
            this._ctx.onstatechange = () => {
                if (this._ctx?.state === 'running' && this.enabled
                    && this._pendingMode && !this._paused) {
                    this._autoplayState = 'running';
                    this._startPending();
                }
            };

            // Compressor no master: segura picos de bateria+efeitos
            // simultâneos sem achatar a música.
            const comp = this._ctx.createDynamicsCompressor();
            comp.threshold.value = -18;
            comp.knee.value = 18;
            comp.ratio.value = 6;
            comp.attack.value = 0.003;
            comp.release.value = 0.18;
            comp.connect(this._ctx.destination);

            this._master = this._ctx.createGain();
            this._master.gain.value = 0.85;
            this._master.connect(comp);

            this._musicBus = this._ctx.createGain();
            // Música abaixo dos efeitos × volume das opções.
            this._musicBus.gain.value = this._musicGainTarget();
            this._musicBus.connect(this._master);

            this._sfxBus = this._ctx.createGain();
            this._sfxBus.gain.value = this._sfxGainTarget();
            this._sfxBus.connect(this._master);

            // Eco curto e discreto para a melodia ganhar espaço épico.
            this._delay = this._ctx.createDelay(1);
            this._delay.delayTime.value = 60 / 144 * 0.75; // colcheia pontuada
            const feedback = this._ctx.createGain();
            feedback.gain.value = 0.24;
            const delayFilter = this._ctx.createBiquadFilter();
            delayFilter.type = 'lowpass';
            delayFilter.frequency.value = 2600;
            const delayOut = this._ctx.createGain();
            delayOut.gain.value = 0.16;
            this._delay.connect(delayFilter);
            delayFilter.connect(feedback);
            feedback.connect(this._delay);
            delayFilter.connect(delayOut);
            delayOut.connect(this._musicBus);
        }
        // Sem resume() aqui: retomar é papel do unlock(), que
        // aguarda e ressincroniza. Resume solto era o que deixava
        // o sequenciador "iniciado" sobre um relógio congelado.
    }

    /** Intensidade da trilha (0..1): mais camadas conforme avança. */
    setIntensity(v) {
        this._intensity = Math.max(0, Math.min(1, v));
    }

    /**
     * Tema do menu: composição própria em Fá maior (ver MENU_BARS),
     * diferente da música de dentro do jogo. Um sequenciador só:
     * trocar de tema para o anterior e mergulha o barramento por
     * um instante, então menu e gameplay nunca tocam sobrepostos.
     */
    playMenuBGM() {
        if (!this.musicOn) return;
        if (this._mode === 'menu' && this.bgmPlaying) return;
        const switching = this.bgmPlaying;
        this._pendingMode = 'menu';
        this._mode = 'menu';
        this._paused = false;
        if (switching) this._duckMusic();
        // Se o contexto ainda está suspenso, unlock() aguarda a
        // retomada e inicia ressincronizado; se já roda, entra já.
        this.unlock('menu');
    }

    /** Tema de gameplay: loop épico em Ré menor, do início. */
    playBGM() {
        if (!this.musicOn) return;
        const switching = this.bgmPlaying && this._mode !== 'game';
        this._pendingMode = 'game';
        this._mode = 'game';
        this._paused = false;
        if (switching) this._duckMusic();
        this.unlock('game');
    }

    /** Mergulho rápido do barramento na troca de tema (sem sobrepor). */
    _duckMusic() {
        if (!this._musicBus || !this._ctx) return;
        const t = this._ctx.currentTime;
        const g = this._musicBus.gain;
        g.cancelScheduledValues(t);
        g.setTargetAtTime(0.06, t, 0.03);
        g.setTargetAtTime(this._musicGainTarget(), t + 0.22, 0.09);
    }

    /** Pausa música e efeitos congelando o relógio de áudio. */
    pauseBGM() {
        this._paused = true;
        this._stopBGM();
        if (this._ctx?.state === 'running') this._ctx.suspend().catch(() => {});
    }

    /** Retoma do passo em que pausou, sem reiniciar a música. */
    resumeBGM() {
        this._paused = false;
        if (!this._ctx || !this.musicOn) return;
        const restart = () => {
            if (this._ctx?.state === 'running' && !this._bgmTimer) {
                // Ressincroniza o próximo passo com o relógio
                // retomado (o passo em si é o de onde pausou).
                this._startBGM();
            }
        };
        if (this._ctx.state === 'suspended') {
            this._ctx.resume().then(restart).catch(() => {});
        } else {
            restart();
        }
    }

    _startBGM() {
        this._stopBGM();
        // Nunca agenda sobre relógio congelado.
        if (!this._ctx || this._ctx.state !== 'running') return;
        this._bgmNextTime = this._ctx.currentTime + 0.06;
        this._bgmTimer = setInterval(() => {
            if (!this._ctx || this._paused) return;
            const total = this._mode === 'menu' ? MENU_TOTAL_STEPS : TOTAL_STEPS;
            while (this._bgmNextTime < this._ctx.currentTime + 0.14) {
                this._scheduleStep(this._bgmStep % total, this._bgmNextTime);
                this._bgmStep++;
                this._bgmNextTime += this._stepSeconds();
            }
        }, 40);
    }

    _stopBGM() {
        if (this._bgmTimer) {
            clearInterval(this._bgmTimer);
            this._bgmTimer = null;
        }
    }

    stopAll() {
        this._pendingMode = null;
        this._stopBGM();
    }

    _stepSeconds() {
        const bpm = this._mode === 'menu' ? MENU_BPM : GAME_BPM;
        return 60 / bpm / 4; // semicolcheias
    }

    /** Agenda um passo: menu tem sequenciador próprio. */
    _scheduleStep(step, when) {
        if (this._mode === 'menu') {
            this._scheduleMenuStep(step, when);
            return;
        }
        this._scheduleGameStep(step, when);
    }

    /**
     * Um passo do tema do menu (Fá maior, 104 BPM): marimba
     * saltitante, baixo dançante raiz–quinta–oitava, acordes
     * curtos no contratempo, chocalho e brilhos. Energia de
     * convite, sem a bateria pesada nem os metais do gameplay.
     */
    _scheduleMenuStep(step, when) {
        const bar = MENU_BARS[Math.floor(step / STEPS_PER_BAR)];
        const s = step % STEPS_PER_BAR;
        const stepDur = this._stepSeconds();

        // Almofada macia do acorde, só no início do compasso.
        if (s === 0) {
            for (const midi of bar.chord) {
                this._tone(mf(midi + 12), when, stepDur * 16, {
                    type: 'triangle', gain: 0.016,
                    attack: stepDur * 4, filterFreq: 1800, bus: this._musicBus,
                });
            }
        }

        // Baixo dançante: raiz, quinta, oitava, quinta (colcheias).
        if (s % 2 === 0) {
            const jump = [0, 7, 12, 7][Math.floor(s / 2) % 4];
            this._tone(mf(bar.root + 12 + jump), when, stepDur * 1.7, {
                type: 'triangle', gain: 0.085, filterFreq: 1000, bus: this._musicBus,
            });
        }

        // Pulso leve: bumbo macio nos tempos 1 e 3, chocalho nas
        // semicolcheias ímpares, palma discreta no contratempo.
        if (s === 0 || s === 8) this._kick(when, 0.07);
        if (s % 2 === 1) {
            this._noise(when, 0.035, {
                gain: s % 4 === 3 ? 0.020 : 0.012,
                filterType: 'highpass', freq: 8200, bus: this._musicBus,
            });
        }
        if (s === 4 || s === 12) {
            this._noise(when, 0.07, {
                gain: 0.028, filterType: 'bandpass', freq: 1900, q: 1.1,
                bus: this._musicBus,
            });
        }

        // Acordes curtos no contratempo (o "tchac" do convite).
        if (s === 6 || s === 14) {
            for (const midi of bar.chord) {
                this._tone(mf(midi + 12), when, stepDur * 1.4, {
                    type: 'square', gain: 0.014, filterFreq: 2600, bus: this._musicBus,
                });
            }
        }

        // Melodia marimba: triângulo com ataque rápido e eco,
        // dobrada uma oitava acima bem baixinho para cintilar.
        const lead = bar.lead[s];
        if (lead) {
            this._tone(mf(lead), when, stepDur * 3.2, {
                type: 'triangle', gain: 0.075, attack: 0.004,
                filterFreq: 4200, bus: this._musicBus, echo: true,
            });
            this._tone(mf(lead + 12), when, stepDur * 1.8, {
                type: 'sine', gain: 0.018, filterFreq: 6000,
                bus: this._musicBus, echo: true,
            });
        }

        // Brilhos de sino no fim de cada dois compassos.
        const barIdx = Math.floor(step / STEPS_PER_BAR);
        if (barIdx % 2 === 1 && (s === 10 || s === 13)) {
            const notes = [...bar.chord.map(m => m + 24), bar.chord[0] + 36];
            const midi = notes[s === 10 ? 2 : 3];
            this._tone(mf(midi), when, stepDur * 2.4, {
                type: 'sine', gain: 0.026, filterFreq: 6400,
                bus: this._musicBus, echo: true,
            });
        }
    }

    /** Agenda todas as camadas de um passo do tema do jogo. */
    _scheduleGameStep(step, when) {
        const bar = BARS[Math.floor(step / STEPS_PER_BAR)];
        const s = step % STEPS_PER_BAR;
        const stepDur = this._stepSeconds();
        const menu = this._mode === 'menu';
        const inten = menu ? 0.25 : this._intensity;

        // Pad de cordas: acorde inteiro no início de cada compasso.
        if (s === 0) {
            for (const midi of bar.chord) {
                this._tone(mf(midi + 12), when, stepDur * 16, {
                    type: 'sawtooth', gain: menu ? 0.020 : 0.026,
                    attack: stepDur * 3, filterFreq: 1500, bus: this._musicBus,
                });
                this._tone(mf(midi + 12) * 1.003, when, stepDur * 16, {
                    type: 'sawtooth', gain: menu ? 0.014 : 0.018,
                    attack: stepDur * 3, filterFreq: 1200, bus: this._musicBus,
                });
            }
        }

        // Baixo pulsante: colcheias com oitava no contratempo.
        if (s % 2 === 0) {
            const octave = s % 8 === 6 ? 12 : 0;
            this._tone(mf(bar.root + 12 + octave), when, stepDur * 1.8, {
                type: 'triangle', gain: menu ? 0.055 : 0.105,
                filterFreq: 900, bus: this._musicBus,
            });
            if (!menu) {
                this._tone(mf(bar.root + 12 + octave), when, stepDur * 1.2, {
                    type: 'sawtooth', gain: 0.028, filterFreq: 700, bus: this._musicBus,
                });
            }
        }

        // Bateria: bumbo/snare/chimbal; no menu só o pulso suave.
        if (!menu || s === 0 || s === 8) {
            if (s === 0 || s === 8 || (!menu && s === 10)) this._kick(when, menu ? 0.10 : 0.20);
        }
        if (!menu) {
            if (s === 4 || s === 12) this._snare(when, 0.11);
            if (s % 2 === 0) this._hat(when, s % 4 === 2 ? 0.045 : 0.028, false);
            if (s === 14 && inten > 0.65) this._hat(when, 0.05, true);
            // Virada de tambores no fim do loop, puxando a volta.
            if (step >= TOTAL_STEPS - 4 && inten > 0.5) {
                this._tom(when, 180 - (step - (TOTAL_STEPS - 4)) * 22, 0.10);
            }
        }

        // Acordes de força (power chords) nos tempos fortes.
        if (!menu && inten > 0.35 && (s === 0 || s === 8 || (inten > 0.7 && s === 11))) {
            for (const midi of [bar.root + 24, bar.root + 31, bar.root + 36]) {
                this._tone(mf(midi), when, stepDur * (s === 11 ? 2.5 : 4.5), {
                    type: 'sawtooth', gain: 0.030, filterFreq: 2200, bus: this._musicBus,
                });
            }
        }

        // Melodia principal: dois osciladores (quadrada + serra uma
        // oitava abaixo) para ler como "metais" de jogo retrô.
        const lead = bar.lead[s];
        if (lead) {
            const dur = stepDur * (menu ? 3.4 : 2.6);
            this._tone(mf(lead), when, dur, {
                type: 'square', gain: menu ? 0.040 : 0.052,
                filterFreq: 3800, bus: this._musicBus, echo: true,
            });
            this._tone(mf(lead - 12), when, dur, {
                type: 'sawtooth', gain: menu ? 0.016 : 0.024,
                filterFreq: 2000, bus: this._musicBus,
            });
        }

        // Arpejo cintilante nas camadas altas / segundo ciclo do menu.
        const arpOn = menu ? step >= TOTAL_STEPS / 2 : inten > 0.62;
        if (arpOn && s % 2 === 1) {
            const notes = [...bar.chord.map(m => m + 24), bar.chord[0] + 36];
            const midi = notes[Math.floor(s / 2) % notes.length];
            this._tone(mf(midi), when, stepDur * 1.6, {
                type: 'triangle', gain: menu ? 0.020 : 0.030,
                filterFreq: 5200, bus: this._musicBus, echo: true,
            });
        }
    }

    // ─── Síntese básica ─────────────────────────────────────────

    _tone(freq, when, dur, {
        type = 'square', gain = 0.2, attack = 0.005,
        filterFreq = 8000, bus = null, echo = false, slideTo = null,
    } = {}) {
        if (!this._ctx) return;
        const osc = this._ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, when);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, when + dur);
        const g = this._ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), when + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        const filter = this._ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = filterFreq;
        osc.connect(filter);
        filter.connect(g);
        g.connect(bus || this._sfxBus);
        if (echo && this._delay) g.connect(this._delay);
        osc.start(when);
        osc.stop(when + dur + 0.03);
    }

    _noise(when, dur, { gain = 0.15, filterType = 'bandpass', freq = 1800, q = 0.9, bus = null } = {}) {
        if (!this._ctx) return;
        const len = Math.max(1, Math.floor(this._ctx.sampleRate * dur));
        const buffer = this._ctx.createBuffer(1, len, this._ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = this._ctx.createBufferSource();
        src.buffer = buffer;
        const filter = this._ctx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.value = freq;
        filter.Q.value = q;
        const g = this._ctx.createGain();
        g.gain.setValueAtTime(gain, when);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        src.connect(filter);
        filter.connect(g);
        g.connect(bus || this._sfxBus);
        src.start(when);
    }

    _kick(when, gain) {
        this._tone(150, when, 0.16, {
            type: 'sine', gain, slideTo: 42, filterFreq: 500, bus: this._musicBus,
        });
    }

    _snare(when, gain) {
        this._noise(when, 0.13, { gain, filterType: 'highpass', freq: 1400, bus: this._musicBus });
        this._tone(190, when, 0.07, { type: 'triangle', gain: gain * 0.5, bus: this._musicBus });
    }

    _hat(when, gain, open) {
        this._noise(when, open ? 0.22 : 0.045, {
            gain, filterType: 'highpass', freq: 7500, bus: this._musicBus,
        });
    }

    _tom(when, freq, gain) {
        this._tone(freq, when, 0.18, {
            type: 'sine', gain, slideTo: freq * 0.62, filterFreq: 900, bus: this._musicBus,
        });
    }

    /** Sequência de notas para efeitos (MIDI, 0 = pausa). */
    _jingle(notes, noteDur = 0.07, type = 'square', gain = 0.22) {
        if (!this._ctx) return;
        const now = this._ctx.currentTime;
        notes.forEach((midi, i) => {
            if (midi) {
                this._tone(mf(midi), now + i * noteDur, noteDur * 1.7, {
                    type, gain, filterFreq: 5200,
                });
            }
        });
    }

    /** Pipoca estourando: estouros curtos em sequência irregular. */
    _popcorn(pops = 7) {
        if (!this._ctx) return;
        const now = this._ctx.currentTime;
        for (let i = 0; i < pops; i++) {
            this._noise(now + i * 0.055 + Math.random() * 0.03, 0.05, {
                gain: 0.20, freq: 1400 + Math.random() * 1400,
            });
        }
    }

    /** Efeitos sonoros nomeados, curtos e arcade. */
    playSFX(id) {
        if (!this._ctx || !this.sfxOn || this._paused) return;
        if (this._ctx.state !== 'running') return;
        const now = this._ctx.currentTime;
        switch (id) {
            case 'click':
                this._tone(mf(N.E5), now, 0.07, { type: 'triangle', gain: 0.20 });
                this._tone(mf(N.B5), now + 0.035, 0.08, { type: 'triangle', gain: 0.14 });
                break;
            case 'start': // fanfarra curta de largada no motivo do tema
                this._jingle([N.D4, N.F4, N.A4, N.D5], 0.075, 'square', 0.24);
                this._noise(now, 0.25, { gain: 0.05, filterType: 'highpass', freq: 5000 });
                break;
            case 'coin': {
                // Sino de duas notas com brilho, subindo em degraus
                // pentatônicos quando as moedas vêm em sequência
                // (caminho/ímã): cada moeda toca, a altura conta a
                // sequência e o ganho recua para não virar ruído.
                // Pausa > 0,45 s zera a sequência. Volume de
                // efeitos das opções continua mandando (sfxBus).
                const gap = now - this._lastCoinAt;
                this._coinStreak = gap < 0.45
                    ? Math.min(this._coinStreak + 1, 14) : 0;
                this._lastCoinAt = now;
                this._coinSfxCount++;
                const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21,
                    24, 26, 28, 31, 33];
                const lift = steps[this._coinStreak];
                const g = 1 / (1 + this._coinStreak * 0.07);
                this._tone(mf(N.E5 + lift), now, 0.09, {
                    type: 'square', gain: 0.20 * g, filterFreq: 6000,
                });
                this._tone(mf(N.B5 + lift), now + 0.055, 0.20, {
                    type: 'square', gain: 0.18 * g, filterFreq: 6500,
                });
                this._tone(mf(N.E6 + lift), now + 0.055, 0.14, {
                    type: 'triangle', gain: 0.08 * g,
                });
                break;
            }
            case 'jump': // subida com varredura, sem soar como alarme
                this._tone(mf(N.C4), now, 0.20, {
                    type: 'square', gain: 0.16, slideTo: mf(N.G5), filterFreq: 3200,
                });
                break;
            case 'land': // baque macio + poeira
                this._tone(120, now, 0.13, { type: 'sine', gain: 0.26, slideTo: 55, filterFreq: 600 });
                this._noise(now, 0.08, { gain: 0.06, filterType: 'lowpass', freq: 900 });
                break;
            case 'slide': // arrasto de tecido
                this._noise(now, 0.28, { gain: 0.10, filterType: 'bandpass', freq: 1100, q: 0.6 });
                this._tone(mf(N.G3), now, 0.18, { type: 'triangle', gain: 0.07, slideTo: mf(N.D3) });
                break;
            case 'lane': // whoosh curto da troca de faixa
                this._noise(now, 0.14, { gain: 0.09, filterType: 'bandpass', freq: 2400, q: 1.4 });
                break;
            case 'hit': // pancada grave com ruído
                this._tone(mf(N.G3), now, 0.16, { type: 'square', gain: 0.24, slideTo: mf(N.E3) });
                this._noise(now, 0.12, { gain: 0.14, filterType: 'lowpass', freq: 1400 });
                break;
            case 'death': // queda cartoon + descida menor
                this._tone(mf(N.A4), now, 0.42, {
                    type: 'square', gain: 0.18, slideTo: mf(N.D3), filterFreq: 2800,
                });
                this._jingle([0, 0, N.F4, N.D4, N.B3, N.G3], 0.11, 'triangle', 0.20);
                break;
            case 'gameover':
                this._jingle([N.D4, N.F4, N.E4, N.D4], 0.16, 'triangle', 0.22);
                break;
            case 'biome': // anúncio heroico de fase nova
                this._jingle([N.D4, N.A4, N.D5, N.F5], 0.085, 'square', 0.18);
                this._tone(mf(N.D3), now, 0.34, { type: 'triangle', gain: 0.16 });
                break;
            case 'win': // fanfarra completa no tema
                this._jingle([N.D4, N.F4, N.A4, N.D5, N.F5, N.A5, N.D6], 0.11, 'square', 0.22);
                [N.D4, N.F4, N.A4, N.D5].forEach(midi =>
                    this._tone(mf(midi), now + 0.72, 0.65, { type: 'triangle', gain: 0.12 }));
                break;
            case 'pause':
                this._jingle([N.A4, N.E4], 0.07, 'triangle', 0.14);
                break;
            case 'resume':
                this._jingle([N.E4, N.A4], 0.07, 'triangle', 0.14);
                break;

            // ─── Power-ups ───
            case 'puDouble':
                this._jingle([N.E5, N.B5, N.E6, N.B5, N.G6], 0.055, 'square', 0.20);
                break;
            case 'puMagnet': // zumbido magnético subindo com tremolo de ruído
                this._tone(mf(N.C4), now, 0.34, {
                    type: 'triangle', gain: 0.24, slideTo: mf(N.G5), filterFreq: 2400,
                });
                this._noise(now, 0.3, { gain: 0.05, freq: 3200, q: 3 });
                break;
            case 'puShield': // acorde protetor brilhante
                [N.D4, N.F4, N.A4, N.D5].forEach((midi, i) =>
                    this._tone(mf(midi + 12), now + i * 0.045, 0.42, {
                        type: 'triangle', gain: 0.13, filterFreq: 4600,
                    }));
                break;
            case 'puSpeed': // aceleração com vento
                this._tone(mf(N.D4), now, 0.38, {
                    type: 'sawtooth', gain: 0.13, slideTo: mf(N.A5), filterFreq: 3000,
                });
                this._noise(now, 0.38, { gain: 0.08, filterType: 'bandpass', freq: 2800, q: 0.7 });
                break;
            case 'puPopcorn':
                this._popcorn(9);
                this._jingle([N.D5, N.F5], 0.07, 'triangle', 0.12);
                break;
            case 'puPopBreak':
                this._popcorn(13);
                this._tone(mf(N.G3), now, 0.18, { type: 'square', gain: 0.18, slideTo: mf(N.E3) });
                break;
            case 'puLife':
                this._jingle([N.F4, N.A4, N.D5, N.F5], 0.09, 'triangle', 0.22);
                break;
            case 'puRevive': // renascimento: subida heroica + brilho
                this._jingle([N.D4, N.F4, N.A4, N.D5, N.F5, N.A5, N.D6], 0.075, 'square', 0.20);
                this._noise(now + 0.3, 0.35, { gain: 0.05, filterType: 'highpass', freq: 6000 });
                break;
            case 'puExpire':
                this._jingle([N.A5, N.F5], 0.07, 'triangle', 0.12);
                break;
            // ─── Introdução cinematográfica do menu ───
            case 'mouthOpen': // boca despertando: pop úmido engraçado
                this._tone(220, now, 0.34, {
                    type: 'sine', gain: 0.22, slideTo: 520, filterFreq: 1400,
                });
                this._noise(now + 0.05, 0.22, {
                    gain: 0.045, filterType: 'lowpass', freq: 1100,
                });
                this._tone(mf(N.C5), now + 0.3, 0.1, {
                    type: 'triangle', gain: 0.1, slideTo: mf(N.G5),
                });
                break;
            case 'heroLand': // pouso na língua: baque macio + squeak
                this._tone(130, now, 0.16, {
                    type: 'sine', gain: 0.28, slideTo: 58, filterFreq: 650,
                });
                this._noise(now, 0.09, {
                    gain: 0.07, filterType: 'lowpass', freq: 1000,
                });
                this._tone(mf(N.G5), now + 0.04, 0.12, {
                    type: 'triangle', gain: 0.09, slideTo: mf(N.C6),
                });
                break;
            case 'heroBounce': // quique cartoon curto
                this._tone(mf(N.E5), now, 0.16, {
                    type: 'triangle', gain: 0.14, slideTo: mf(N.B5),
                });
                break;
            case 'titleReveal': // cascata dourada do título (Fá maior)
                this._jingle([N.F4, N.A4, N.C5, N.F5], 0.09, 'triangle', 0.2);
                this._tone(mf(N.F3), now + 0.36, 0.3, {
                    type: 'triangle', gain: 0.16,
                });
                this._noise(now + 0.36, 0.18, {
                    gain: 0.04, filterType: 'highpass', freq: 6200,
                });
                break;
            case 'coinSparkle': // brilho quando o mundo acorda
                this._tone(mf(N.C6), now, 0.12, {
                    type: 'sine', gain: 0.12, filterFreq: 6800,
                });
                this._tone(mf(N.G6), now + 0.07, 0.16, {
                    type: 'sine', gain: 0.1, filterFreq: 7200,
                });
                this._tone(mf(N.E6), now + 0.15, 0.2, {
                    type: 'triangle', gain: 0.08,
                });
                break;
            // ─── Abertura do milharal ───
            case 'fieldRustle': // mão entrando nas folhas
                this._noise(now, 0.42, {
                    gain: 0.085, filterType: 'bandpass', freq: 2600, q: 0.55,
                });
                this._noise(now + 0.16, 0.3, {
                    gain: 0.055, filterType: 'highpass', freq: 4200,
                });
                break;
            case 'fieldGrab': // pegada na espiga: pop + rangido curto
                this._tone(240, now, 0.16, {
                    type: 'sine', gain: 0.2, slideTo: 130, filterFreq: 900,
                });
                this._noise(now, 0.12, {
                    gain: 0.07, filterType: 'bandpass', freq: 1500, q: 1.1,
                });
                break;
            case 'fieldBite': // mordida crocante na espiga
                this._noise(now, 0.1, {
                    gain: 0.24, filterType: 'bandpass', freq: 1900, q: 0.8,
                });
                this._noise(now + 0.07, 0.16, {
                    gain: 0.17, filterType: 'bandpass', freq: 1200, q: 0.7,
                });
                this._tone(150, now, 0.14, {
                    type: 'sine', gain: 0.18, slideTo: 75, filterFreq: 700,
                });
                this._jingle([N.G5, N.E5], 0.06, 'triangle', 0.08);
                break;
            case 'fieldFall': // grão solto caindo para a boca
                this._tone(880, now, 0.42, {
                    type: 'sine', gain: 0.13, slideTo: 300, filterFreq: 2400,
                });
                this._noise(now, 0.4, {
                    gain: 0.06, filterType: 'bandpass', freq: 1400, q: 0.8,
                });
                break;
            // ─── Alimentos que vêm por trás ───
            case 'incomingWarnSolid': // mastigada de aviso (sólido)
                this._noise(now, 0.1, {
                    gain: 0.22, filterType: 'bandpass', freq: 1700, q: 0.8,
                });
                this._noise(now + 0.22, 0.12, {
                    gain: 0.2, filterType: 'bandpass', freq: 1250, q: 0.7,
                });
                this._noise(now + 0.48, 0.14, {
                    gain: 0.18, filterType: 'bandpass', freq: 950, q: 0.7,
                });
                this._tone(150, now + 0.48, 0.16, {
                    type: 'sine', gain: 0.14, slideTo: 80, filterFreq: 700,
                });
                break;
            case 'incomingWarnLiquid': // gole de aviso (líquido)
                this._tone(520, now, 0.28, {
                    type: 'sine', gain: 0.2, slideTo: 180, filterFreq: 1300,
                });
                this._tone(640, now + 0.34, 0.32, {
                    type: 'sine', gain: 0.18, slideTo: 210, filterFreq: 1300,
                });
                this._noise(now + 0.34, 0.2, {
                    gain: 0.05, filterType: 'lowpass', freq: 1200,
                });
                break;
            case 'incomingPassSolid': // sólido ultrapassando rolando
                this._noise(now, 0.42, {
                    gain: 0.13, filterType: 'bandpass', freq: 800, q: 0.7,
                });
                this._tone(110, now, 0.3, {
                    type: 'sine', gain: 0.16, slideTo: 65, filterFreq: 600,
                });
                break;
            case 'incomingPassLiquid': // gole ultrapassando com respingo
                this._noise(now, 0.4, {
                    gain: 0.12, filterType: 'bandpass', freq: 1500, q: 0.7,
                });
                this._tone(700, now, 0.3, {
                    type: 'sine', gain: 0.12, slideTo: 260, filterFreq: 1600,
                });
                break;
            case 'transition': // whoosh + gulp entrando na boca
                this._noise(now, 0.55, {
                    gain: 0.13, filterType: 'bandpass', freq: 900, q: 0.8,
                });
                this._tone(480, now + 0.12, 0.5, {
                    type: 'sine', gain: 0.18, slideTo: 120, filterFreq: 1200,
                });
                this._tone(mf(N.F4), now + 0.42, 0.22, {
                    type: 'triangle', gain: 0.12, slideTo: mf(N.C4),
                });
                break;
            default:
                this._tone(mf(N.C4), now, 0.1, { type: 'square', gain: 0.14 });
                break;
        }
    }
}
