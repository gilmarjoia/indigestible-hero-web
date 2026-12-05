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
        return {
            bestDistance: _readInt(KEYS.bestDistance),
            bestScore: _readInt(KEYS.bestScore),
            bestCoins: _readInt(KEYS.bestCoins),
            totalCoins: _readInt(KEYS.totalCoins),
            totalRuns: _readInt(KEYS.totalRuns),
        };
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
