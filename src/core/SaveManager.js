/**
 * SaveManager.js — Save / recorde persistente com localStorage
 *
 * Chaves com prefixo "ih_". Tudo com try/catch: se o localStorage estiver
 * indisponível (navegador privado, bloqueio, etc.), o jogo nunca trava —
 * os valores ficam só em memória nessa sessão.
 */
const PREFIX = 'ih_';

const KEYS = {
    bestDistance: `${PREFIX}bestDistance`,
    bestScore: `${PREFIX}bestScore`,
    bestCoins: `${PREFIX}bestCoins`,
    totalCoins: `${PREFIX}totalCoins`,
    totalRuns: `${PREFIX}totalRuns`,
    ownedSkins: `${PREFIX}ownedSkins`,
    ownedAccessories: `${PREFIX}ownedAccessories`,
    selectedCharacterId: `${PREFIX}selectedCharacterId`,
    selectedAccessoryId: `${PREFIX}selectedAccessoryId`,
};

function _readInt(key, fallback = 0) {
    try {
        const v = window.localStorage.getItem(key);
        const n = v === null ? NaN : parseInt(v, 10);
        return Number.isFinite(n) ? n : fallback;
    } catch {
        return fallback;
    }
}

/** Lê uma lista JSON salva (ex.: skins compradas); [] se não existir. */
function _readList(key) {
    try {
        const v = window.localStorage.getItem(key);
        const arr = v === null ? [] : JSON.parse(v);
        return Array.isArray(arr) ? arr.filter(x => typeof x === 'string') : [];
    } catch {
        return [];
    }
}

function _writeList(key, list) {
    try {
        window.localStorage.setItem(key, JSON.stringify(list));
    } catch {
        // localStorage indisponível — ignora silenciosamente.
    }
}

function _readStr(key, fallback = '') {
    try {
        const v = window.localStorage.getItem(key);
        return typeof v === 'string' && v !== '' ? v : fallback;
    } catch {
        return fallback;
    }
}

function _writeStr(key, value) {
    try {
        if (value === null || value === undefined || value === '') {
            window.localStorage.removeItem(key);
        } else {
            window.localStorage.setItem(key, String(value));
        }
    } catch {
        // localStorage indisponível — ignora silenciosamente.
    }
}

function _writeInt(key, value) {
    try {
        window.localStorage.setItem(key, String(Math.max(0, Math.floor(value))));
    } catch {
        // localStorage indisponível — ignora silenciosamente.
    }
}

export class SaveManager {
    /** Carrega o progresso salvo (ou zeros, se não houver nada salvo). */
    static load() {
        const ownedSkins = _readList(KEYS.ownedSkins);
        // O milho padrão é sempre do jogador.
        if (!ownedSkins.includes('corn')) ownedSkins.unshift('corn');
        return {
            bestDistance: _readInt(KEYS.bestDistance),
            bestScore: _readInt(KEYS.bestScore),
            bestCoins: _readInt(KEYS.bestCoins),
            totalCoins: _readInt(KEYS.totalCoins),
            totalRuns: _readInt(KEYS.totalRuns),
            ownedSkins,
            ownedAccessories: _readList(KEYS.ownedAccessories),
            selectedCharacterId: _readStr(KEYS.selectedCharacterId, 'corn'),
            selectedAccessoryId: _readStr(KEYS.selectedAccessoryId, '') || null,
        };
    }

    /**
     * Compra uma skin com moedas (totalCoins). Não deixa comprar sem
     * moedas suficientes nem comprar duas vezes.
     * @returns {{ ok: boolean, reason?: string, save: object }}
     */
    static buySkin(characterId, cost) {
        const save = SaveManager.load();
        if (save.ownedSkins.includes(characterId)) {
            return { ok: false, reason: 'already-owned', save };
        }
        if (save.totalCoins < cost) {
            return { ok: false, reason: 'not-enough-coins', save };
        }
        save.totalCoins -= cost;
        save.ownedSkins.push(characterId);
        _writeInt(KEYS.totalCoins, save.totalCoins);
        _writeList(KEYS.ownedSkins, save.ownedSkins);
        return { ok: true, save };
    }

    /** Compra um acessório com moedas (mesma regra da skin). */
    static buyAccessory(accessoryId, cost) {
        const save = SaveManager.load();
        if (save.ownedAccessories.includes(accessoryId)) {
            return { ok: false, reason: 'already-owned', save };
        }
        if (save.totalCoins < cost) {
            return { ok: false, reason: 'not-enough-coins', save };
        }
        save.totalCoins -= cost;
        save.ownedAccessories.push(accessoryId);
        _writeInt(KEYS.totalCoins, save.totalCoins);
        _writeList(KEYS.ownedAccessories, save.ownedAccessories);
        return { ok: true, save };
    }

    /** Equipa uma skin já comprada (persiste a seleção). */
    static selectCharacter(characterId) {
        const save = SaveManager.load();
        if (!save.ownedSkins.includes(characterId)) return save;
        _writeStr(KEYS.selectedCharacterId, characterId);
        save.selectedCharacterId = characterId;
        return save;
    }

    /** Equipa um acessório já comprado (null = nenhum). */
    static selectAccessory(accessoryId) {
        const save = SaveManager.load();
        if (accessoryId !== null && !save.ownedAccessories.includes(accessoryId)) return save;
        _writeStr(KEYS.selectedAccessoryId, accessoryId);
        save.selectedAccessoryId = accessoryId;
        return save;
    }

    /**
     * Registra o fim de uma partida: atualiza recordes e totais.
     * @param {{ distance: number, coins: number, score: number }} run
     * @returns {{ isNewBestDistance: boolean, isNewBestScore: boolean,
     *            bestDistance: number, bestScore: number, bestCoins: number,
     *            totalCoins: number, totalRuns: number }}
     */
    static recordRun({ distance = 0, coins = 0, score = 0 } = {}) {
        const prev = SaveManager.load();

        const isNewBestDistance = distance > prev.bestDistance;
        const isNewBestScore = score > prev.bestScore;

        const next = {
            bestDistance: Math.max(prev.bestDistance, Math.floor(distance)),
            bestScore: Math.max(prev.bestScore, Math.floor(score)),
            bestCoins: Math.max(prev.bestCoins, Math.floor(coins)),
            totalCoins: prev.totalCoins + Math.max(0, Math.floor(coins)),
            totalRuns: prev.totalRuns + 1,
        };

        _writeInt(KEYS.bestDistance, next.bestDistance);
        _writeInt(KEYS.bestScore, next.bestScore);
        _writeInt(KEYS.bestCoins, next.bestCoins);
        _writeInt(KEYS.totalCoins, next.totalCoins);
        _writeInt(KEYS.totalRuns, next.totalRuns);

        return { isNewBestDistance, isNewBestScore, ...next };
    }

    /** Apaga todo o progresso salvo. */
    static reset() {
        try {
            Object.values(KEYS).forEach(k => window.localStorage.removeItem(k));
        } catch {
            // Ignora — nada a fazer se o storage não existe.
        }
        return SaveManager.load();
    }
}
