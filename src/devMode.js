/**
 * devMode.js — Modo teste do desenvolvedor (2026-12-30).
 *
 * Pedido do Gilmar: uma flag só para ele não morrer e testar
 * todos os ambientes, inclusive fases avançadas difíceis de
 * alcançar jogando. Nada disto aparece para o jogador comum:
 * sem botão, sem texto nas opções, sem mudar a corrida de quem
 * não ativou.
 *
 * Como liga/desliga (só ele sabe):
 * - URL: ?teste=1 liga (e persiste neste aparelho);
 *        ?teste=0 desliga (e apaga a persistência).
 * - Fase direta: ?teste=1&fase=estomago (ou fase=3). Nomes:
 *   boca, esofago, estomago, delgado, grosso, saida — ou 1–6.
 *   A fase vale para a corrida iniciada com esse endereço;
 *   reiniciar repete a mesma fase enquanto a flag estiver ligada.
 * - Sem URL: 7 toques rápidos no título do menu alternam
 *   liga/desliga (persistindo igual).
 *
 * Com a flag ligada o grão atravessa qualquer golpe que
 * mataria (obstáculo, alimento por trás, ácido) sem game over
 * e sem consumir Segunda Vida/armadura; um selo discreto
 * "TESTE" fica no canto e pisca a cada golpe atravessado.
 * Corrida de teste NÃO grava recorde, moedas nem total de
 * corridas no save (ver GameOverScreen).
 */
import { GAME_CONFIG } from './config/GameConfig.js';

export const DEV_STORAGE_KEY = 'ih_devTest';

const PHASE_ALIASES = {
    boca: 'boca',
    esofago: 'esofago',
    estomago: 'estomago',
    delgado: 'intestino_delgado',
    intestino_delgado: 'intestino_delgado',
    grosso: 'intestino_grosso',
    intestino_grosso: 'intestino_grosso',
    saida: 'saida',
};

/** Índice da fase pedida (nome, apelido ou 1–6), ou null. */
export function devPhaseIndex(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const seq = GAME_CONFIG.biomeSequence;
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 1 && n <= seq.length) return n - 1;
    const biome = PHASE_ALIASES[String(raw).toLowerCase()];
    const idx = biome ? seq.indexOf(biome) : -1;
    return idx >= 0 ? idx : null;
}

/**
 * Lê a flag da URL + persistência. Puro e sondável:
 * - teste=1/sim/on liga; teste=0/nao/off desliga (vence tudo);
 * - fase=<...> válida também liga (ele só usa para testar);
 * - sem parâmetro, vale o que estiver persistido ('1').
 * Retorna { enabled, phaseIndex, persist } onde persist é
 * '1' para gravar, null para apagar, undefined para não mexer.
 */
export function parseDevMode(search = '', stored = null) {
    const params = new URLSearchParams(
        String(search).replace(/^\?/, ''));
    const phaseIndex = devPhaseIndex(params.get('fase'));
    const raw = params.get('teste');
    if (raw !== null) {
        const v = raw.toLowerCase();
        if (['1', 'sim', 'on', 'true'].includes(v)) {
            return { enabled: true, phaseIndex, persist: '1' };
        }
        if (['0', 'nao', 'não', 'off', 'false'].includes(v)) {
            return { enabled: false, phaseIndex: null, persist: null };
        }
    }
    if (phaseIndex !== null) {
        return { enabled: true, phaseIndex, persist: '1' };
    }
    return { enabled: stored === '1', phaseIndex: null, persist: undefined };
}

/** Resolve no navegador, aplicando a persistência pedida. */
export function resolveDevMode(win = globalThis.window) {
    let stored = null;
    try { stored = win?.localStorage?.getItem(DEV_STORAGE_KEY); }
    catch { /* storage indisponível: só a URL vale */ }
    const parsed = parseDevMode(win?.location?.search ?? '', stored);
    try {
        if (parsed.persist === '1') {
            win.localStorage.setItem(DEV_STORAGE_KEY, '1');
        } else if (parsed.persist === null) {
            win.localStorage.removeItem(DEV_STORAGE_KEY);
        }
    } catch { /* idem */ }
    return {
        enabled: parsed.enabled,
        phaseIndex: parsed.phaseIndex,
        /** Golpes que matariam, atravessados nesta sessão. */
        hits: 0,
        lastKind: null,
    };
}

/** Persiste liga/desliga (sequência de toques no título). */
export function persistDevMode(enabled, win = globalThis.window) {
    try {
        if (enabled) win.localStorage.setItem(DEV_STORAGE_KEY, '1');
        else win.localStorage.removeItem(DEV_STORAGE_KEY);
    } catch { /* storage indisponível: vale só a sessão */ }
}
