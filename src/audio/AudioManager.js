/**
 * AudioManager.js — Web Audio API wrapper with synthetic oscillator SFX
 *
 * Real .ogg/.mp3 assets can be dropped into assets/audio/ later.
 * For now, all SFX are procedurally generated oscillator sounds.
 */
export class AudioManager {
    constructor() {
        this._ctx = null;
        this._gainMain = null;
        this._bgmNode = null;
        this._enabled = true;
        this._sfxPool = [];
    }

    /** Must be called after a user gesture (browser autoplay policy). */
    init() {
        if (this._ctx) return;
        this._ctx = new (window.AudioContext || window.webkitAudioContext)();
        this._gainMain = this._ctx.createGain();
        this._gainMain.gain.value = 0.6;
        this._gainMain.connect(this._ctx.destination);
    }

    /** Procedural background music — simple harmonic oscillators. */
    playBGM() {
        this._stopBGM();
        if (!this._ctx) return;

        const now = this._ctx.currentTime;
        const gainBGM = this._ctx.createGain();
        gainBGM.gain.value = 0.12;
        gainBGM.connect(this._gainMain);

        // Bass drone
        const bass = this._ctx.createOscillator();
        bass.type = 'sawtooth';
        bass.frequency.value = 55;
        bass.connect(gainBGM);
        bass.start(now);

        // Mid rhythm
        const mid = this._ctx.createOscillator();
        mid.type = 'square';
        mid.frequency.value = 110;
        const midGain = this._ctx.createGain();
        midGain.gain.setValueAtTime(0.05, now);
        mid.connect(midGain);
        midGain.connect(gainBGM);
        mid.start(now);

        this._bgmNode = { bass, mid, gainBGM };
    }

    _stopBGM() {
        if (!this._bgmNode) return;
        try {
            this._bgmNode.bass.stop();
            this._bgmNode.mid.stop();
        } catch (_) { }
        this._bgmNode = null;
    }

    stopAll() {
        this._stopBGM();
    }

    /** Play a named SFX as a short oscillator burst. */
    playSFX(id) {
        if (!this._ctx || !this._enabled) return;
        const now = this._ctx.currentTime;

        const configs = {
            jump: { freq: 440, dur: 0.12, type: 'sine', gain: 0.3 },
            coin: { freq: 880, dur: 0.08, type: 'sine', gain: 0.4 },
            land: { freq: 220, dur: 0.1, type: 'triangle', gain: 0.25 },
            hit: { freq: 80, dur: 0.3, type: 'sawtooth', gain: 0.5 },
            death: { freq: 120, dur: 0.5, type: 'square', gain: 0.4 },
            biome: { freq: 330, dur: 0.4, type: 'sine', gain: 0.2 },
            win: { freq: 660, dur: 0.6, type: 'sine', gain: 0.35 },
        };

        const cfg = configs[id] || { freq: 300, dur: 0.1, type: 'sine', gain: 0.2 };

        const osc = this._ctx.createOscillator();
        const gain = this._ctx.createGain();
        osc.type = cfg.type;
        osc.frequency.value = cfg.freq;
        gain.gain.setValueAtTime(cfg.gain, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + cfg.dur);
        osc.connect(gain);
        gain.connect(this._gainMain);
        osc.start(now);
        osc.stop(now + cfg.dur + 0.01);
    }
}
