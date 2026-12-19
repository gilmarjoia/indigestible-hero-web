/**
 * AudioManager.js — Web Audio API wrapper com som CHIptune 8-bit
 *
 * REESCRITO 2026-12-07 (reformulação retrô SNES): a música procedural
 * virou um sequenciador de passos estilo chiptune — melodia em onda
 * quadrada, baixo em onda triangular, em loop de 32 passos a ~132 BPM,
 * com volume baixo para não irritar. Os efeitos (moeda, pulo, morte)
 * são blips quadrados clássicos de 8 bits: moeda = 2 notas agudas,
 * pulo = subida rápida, morte = descida, vitória = fanfarra.
 *
 * Real .ogg/.mp3 assets can be dropped into assets/audio/ later.
 * For now, all SFX are procedurally generated oscillator sounds.
 */

// Frequências das notas (Hz) — nomes em inglês, oitavas 3-5.
const N = {
    C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
    C6: 1046.50, E6: 1318.51, G6: 1567.98,
};

// Melodia principal (32 passos, 16ªs): alegre, em Dó maior, com
// repetições que grudam — loop curto e suave.
const LEAD = [
    N.E5, 0, N.G5, 0, N.A5, 0, N.G5, 0,
    N.E5, 0, N.C5, 0, N.D5, 0, N.E5, 0,
    N.F5, 0, N.A5, 0, N.G5, 0, N.E5, 0,
    N.D5, 0, N.C5, 0, N.D5, 0, 0, 0,
];
// Baixo (32 passos): tônica por compasso, em triangular.
const BASS = [
    N.C3, 0, 0, 0, N.G3, 0, 0, 0,
    N.A3, 0, 0, 0, N.G3, 0, 0, 0,
    N.F3, 0, 0, 0, N.C3, 0, 0, 0,
    N.G3, 0, 0, 0, N.C3, 0, 0, 0,
];
const STEP_SECONDS = 60 / 132 / 4; // 132 BPM, 16ªs

export class AudioManager {
    constructor() {
        this._ctx = null;
        this._gainMain = null;
        this._bgmTimer = null;
        this._bgmStep = 0;
        this._bgmNextTime = 0;
        this._enabled = true;
    }

    /** Must be called after a user gesture (browser autoplay policy). */
    init() {
        if (this._ctx) return;
        this._ctx = new (window.AudioContext || window.webkitAudioContext)();
        this._gainMain = this._ctx.createGain();
        this._gainMain.gain.value = 0.6;
        this._gainMain.connect(this._ctx.destination);
    }

    /** Música de fundo chiptune — sequenciador de 32 passos. */
    playBGM() {
        this._bgmStep = 0;
        this._startBGM();
    }

    /** Pausa a BGM mantendo o passo atual (retomada continua dele). */
    pauseBGM() {
        this._stopBGM();
    }

    /** Retoma a BGM do passo em que pausou, sem reiniciar a música. */
    resumeBGM() {
        if (!this._ctx || this._bgmTimer) return;
        this._startBGM();
    }

    _startBGM() {
        this._stopBGM();
        if (!this._ctx) return;

        this._bgmNextTime = this._ctx.currentTime + 0.05;
        // Agenda os passos com lookahead de 0,12 s.
        this._bgmTimer = setInterval(() => {
            if (!this._ctx) return;
            while (this._bgmNextTime < this._ctx.currentTime + 0.12) {
                const i = this._bgmStep % LEAD.length;
                const lead = LEAD[i];
                const bass = BASS[i];
                if (lead) this._blip(lead, this._bgmNextTime, STEP_SECONDS * 0.95, 'square', 0.045);
                if (bass) this._blip(bass, this._bgmNextTime, STEP_SECONDS * 1.8, 'triangle', 0.09);
                this._bgmStep++;
                this._bgmNextTime += STEP_SECONDS;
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
        this._stopBGM();
    }

    /** Uma nota curta de oscilador, agendada num instante exato. */
    _blip(freq, when, dur, type, gain) {
        const osc = this._ctx.createOscillator();
        const g = this._ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        g.gain.setValueAtTime(gain, when);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        osc.connect(g);
        g.connect(this._gainMain);
        osc.start(when);
        osc.stop(when + dur + 0.01);
    }

    /** Sequência de notas (blips quadrados) para os efeitos. */
    _jingle(notes, noteDur = 0.07, type = 'square', gain = 0.25) {
        if (!this._ctx) return;
        const now = this._ctx.currentTime;
        notes.forEach((freq, i) => {
            if (freq) this._blip(freq, now + i * noteDur, noteDur * 0.95, type, gain);
        });
    }


    /** Ruído curto filtrado (pipoca estourando). */
    _noiseBurst(when, dur = 0.06, gain = 0.22, freq = 1800) {
        const len = Math.max(1, Math.floor(this._ctx.sampleRate * dur));
        const buffer = this._ctx.createBuffer(1, len, this._ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        }
        const src = this._ctx.createBufferSource();
        src.buffer = buffer;
        const filter = this._ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = freq;
        const g = this._ctx.createGain();
        g.gain.setValueAtTime(gain, when);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        src.connect(filter); filter.connect(g); g.connect(this._gainMain);
        src.start(when);
    }

    /** Pipoca estourando: estouros curtos em sequência irregular. */
    _popcorn(pops = 7) {
        if (!this._ctx) return;
        const now = this._ctx.currentTime;
        for (let i = 0; i < pops; i++) {
            this._noiseBurst(
                now + i * 0.055 + Math.random() * 0.03,
                0.05, 0.2, 1400 + Math.random() * 1400);
        }
    }

    /** Play a named SFX as 8-bit blips. */
    playSFX(id) {
        if (!this._ctx || !this._enabled) return;
        switch (id) {
            case 'coin': // clássico: 2 notas agudas (E5 → B5)
                this._jingle([N.E5, N.B5], 0.07, 'square', 0.3);
                break;
            case 'jump': // subida rápida
                this._jingle([N.C4, N.E4, N.G4, N.C5], 0.045, 'square', 0.22);
                break;
            case 'land': // baque grave curto
                this._jingle([N.C3], 0.08, 'triangle', 0.3);
                break;
            case 'hit': // pancada grave
                this._jingle([N.G3, N.E3], 0.09, 'square', 0.3);
                break;
            case 'death': // descida (game over)
                this._jingle([N.A4, N.F4, N.D4, N.B3, N.G3], 0.12, 'square', 0.28);
                break;
            case 'biome': // jingle de troca de fase
                this._jingle([N.C5, N.E5, N.G5], 0.08, 'square', 0.18);
                break;
            case 'win': // fanfarra
                this._jingle([N.C5, N.E5, N.G5, N.C6, N.E6, N.G6], 0.1, 'square', 0.25);
                break;

            // ─── Power-ups (2026-12-19) ───
            case 'puDouble': // sino de moeda dobrado
                this._jingle([N.E5, N.B5, N.E6, N.B5], 0.06, 'square', 0.28);
                break;
            case 'puMagnet': // zumbido magnético subindo
                this._jingle([N.C4, N.G4, N.C5, N.G5], 0.07, 'triangle', 0.3);
                break;
            case 'puShield': // energia protetora
                this._jingle([N.C5, N.E5, N.G5, N.C6], 0.09, 'triangle', 0.3);
                break;
            case 'puSpeed': // aceleração
                this._jingle([N.C4, N.D4, N.E4, N.G4, N.A4, N.C5, N.E5], 0.04, 'square', 0.24);
                break;
            case 'puPopcorn': // pipoca estourando
                this._popcorn(8);
                break;
            case 'puPopBreak': // armadura quebrando
                this._popcorn(12);
                this._jingle([N.G3, N.E3], 0.09, 'square', 0.25);
                break;
            case 'puLife': // coração guardado
                this._jingle([N.E5, N.G5, N.C6], 0.1, 'triangle', 0.3);
                break;
            case 'puRevive': // renascimento dramático
                this._jingle([N.C4, N.E4, N.G4, N.C5, N.E5, N.G5, N.C6], 0.08, 'square', 0.28);
                break;
            case 'puExpire': // efeito acabando (descida curta)
                this._jingle([N.G5, N.E5], 0.07, 'triangle', 0.16);
                break;
            default:
                this._jingle([N.C4], 0.1, 'square', 0.2);
                break;
        }
    }
}
