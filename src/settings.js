/**
 * settings.js — Opções do jogador (2026-12-23, pedido do Gilmar):
 * gráficos, sons, vibração e idioma, salvos em localStorage e
 * aplicados na hora, sem recarregar.
 *
 * Migração: quem já tinha o mudo salvo pelo botão antigo
 * (ih_soundEnabled = '0') continua mudo — música e efeitos
 * nascem desligados. A chave antiga continua espelhada
 * (ligada se qualquer som estiver ligado) para nenhuma
 * preferência se perder numa eventual volta de versão.
 *
 * Idioma na primeira abertura (sem preferência salva): o do
 * navegador, se for português, inglês ou espanhol; senão,
 * português, como sempre foi.
 */

export const SETTINGS_KEY = 'ih_settings';
export const LEGACY_SOUND_KEY = 'ih_soundEnabled';
export const LANGUAGES = ['pt', 'en', 'es'];
export const GRAPHICS_LEVELS = ['auto', 'high', 'medium', 'low'];

/**
 * Perfis gráficos reais e mensuráveis:
 * - dprCap: teto da resolução interna do canvas (× CSS).
 * - particleScale: fração das partículas dos efeitos cartoon.
 * Automática = comportamento atual seguro para celular
 * (teto 2×, partículas cheias). Alta libera o DPR do aparelho
 * e mais partículas; Média/Baixa aliviam aparelhos fracos.
 * Nada aqui toca gameplay, colisões ou lógica.
 */
export const GRAPHICS_PROFILES = {
    auto:   { dprCap: 2, particleScale: 1 },
    high:   { dprCap: 3, particleScale: 1.5 },
    medium: { dprCap: 1.5, particleScale: 0.6 },
    low:    { dprCap: 1, particleScale: 0.3 },
};

export const DEFAULT_SETTINGS = {
    graphics: 'auto',
    musicOn: true,
    musicVolume: 1,
    sfxOn: true,
    sfxVolume: 1,
    // Vibração ao morrer (2026-12-30): ligada por padrão, porque
    // foi feature pedida; desligar é um toque nas OPÇÕES. Onde o
    // navegador não vibra (Safari/iPhone), não acontece nada.
    vibrationOn: true,
    language: null, // null = ainda não escolheu (detecta)
};

/** Idioma do navegador, se for um dos três; senão português. */
export function detectLanguage(navLanguage) {
    const code = String(navLanguage || '').toLowerCase();
    if (code.startsWith('es')) return 'es';
    if (code.startsWith('en')) return 'en';
    return 'pt';
}

const clamp01 = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
};

/**
 * Monta as opções a partir do salvo + chave antiga de som.
 * Função pura (a suíte de regressão testa migração e padrões
 * sem aparelho). `raw` é o JSON já parseado de ih_settings,
 * `legacySound` é o valor cru de ih_soundEnabled.
 */
export function migrateSettings(raw, legacySound, navLanguage) {
    const s = { ...DEFAULT_SETTINGS };
    if (raw && typeof raw === 'object') {
        if (GRAPHICS_LEVELS.includes(raw.graphics)) s.graphics = raw.graphics;
        if (typeof raw.musicOn === 'boolean') s.musicOn = raw.musicOn;
        if (typeof raw.sfxOn === 'boolean') s.sfxOn = raw.sfxOn;
        if (typeof raw.vibrationOn === 'boolean') {
            s.vibrationOn = raw.vibrationOn;
        }
        s.musicVolume = clamp01(raw.musicVolume, 1);
        s.sfxVolume = clamp01(raw.sfxVolume, 1);
        if (LANGUAGES.includes(raw.language)) s.language = raw.language;
    } else if (legacySound === '0') {
        // Mudo salvo pelo botão antigo: continua mudo inteiro.
        s.musicOn = false;
        s.sfxOn = false;
    }
    if (!s.language) s.language = detectLanguage(navLanguage);
    return s;
}

/** Perfil gráfico resolvido para o DPR deste aparelho. */
export function resolveGraphics(level, deviceDpr = 1) {
    const profile = GRAPHICS_PROFILES[level] || GRAPHICS_PROFILES.auto;
    const dpr = Math.min(profile.dprCap, Math.max(1, deviceDpr || 1));
    return { level: GRAPHICS_PROFILES[level] ? level : 'auto', dpr, ...profile };
}

// ─── Estado vivo (singleton) ──────────────────────────────────

let _settings = null;
const _listeners = new Set();

function _storage() {
    try { return window.localStorage; } catch { return null; }
}

export function getSettings() {
    if (!_settings) {
        let raw = null;
        let legacy = null;
        try {
            const store = _storage();
            const text = store?.getItem(SETTINGS_KEY);
            if (text) raw = JSON.parse(text);
            legacy = store?.getItem(LEGACY_SOUND_KEY) ?? null;
        } catch { /* salvo corrompido: volta aos padrões */ }
        const nav = typeof navigator !== 'undefined' ? navigator.language : '';
        _settings = migrateSettings(raw, legacy, nav);
    }
    return _settings;
}

/** Algum som ligado? (portão da intro só existe com som ligado) */
export function anySoundOn(s = getSettings()) {
    return !!(s.musicOn || s.sfxOn);
}

export function onSettingsChange(cb) {
    _listeners.add(cb);
    return () => _listeners.delete(cb);
}

/** Aplica, salva e avisa quem escuta (áudio, renderer, textos). */
export function updateSettings(patch) {
    const s = { ...getSettings(), ...patch };
    if (!GRAPHICS_LEVELS.includes(s.graphics)) s.graphics = 'auto';
    if (!LANGUAGES.includes(s.language)) s.language = 'pt';
    s.musicVolume = clamp01(s.musicVolume, 1);
    s.sfxVolume = clamp01(s.sfxVolume, 1);
    s.musicOn = !!s.musicOn;
    s.sfxOn = !!s.sfxOn;
    s.vibrationOn = !!s.vibrationOn;
    _settings = s;
    try {
        const store = _storage();
        store?.setItem(SETTINGS_KEY, JSON.stringify(s));
        // Espelho da chave antiga: ligada se algum som estiver.
        store?.setItem(LEGACY_SOUND_KEY, anySoundOn(s) ? '1' : '0');
    } catch { /* localStorage indisponível: vale só na sessão */ }
    for (const cb of [..._listeners]) {
        try { cb(s); } catch { /* ouvinte quebrado não trava os outros */ }
    }
    return s;
}
