/**
 * ChunkLoader.js — Fetches and caches all JSON chunk definitions on startup
 */
export class ChunkLoader {
    constructor() {
        /** @type {Map<string, ChunkData[]>} biome → array of chunk definitions */
        this._chunks = new Map();
    }

    /**
     * Load all chunks from the given biomes.
     * Aceita duas formas (a segunda é a usada por main.js):
     *   loadAll(['esofago', 'estomago'], 5)          — mesma contagem p/ todos
     *   loadAll({ boca: 5, esofago: 8, ... })         — contagem por bioma
     * @param {string[] | Record<string, number>} biomes
     * @param {number}   countPerBiome
     */
    async loadAll(biomes, countPerBiome = 5) {
        const entries = Array.isArray(biomes)
            ? biomes.map(b => [b, countPerBiome])
            : Object.entries(biomes);
        const fetches = [];
        for (const [biome, count] of entries) {
            for (let i = 1; i <= count; i++) {
                // Os JSONs ficam em public/chunks/ — o Vite copia public/
                // para dist/ na build, então o fetch funciona em dev e
                // em produção (antes era assets/chunks/, que não ia para dist/).
                fetches.push(
                    fetch(`chunks/${biome}_${i}.json`)
                        .then(r => {
                            if (!r.ok) throw new Error(`HTTP ${r.status}`);
                            return r.json();
                        })
                        .then(data => ({ biome, data }))
                        .catch((err) => {
                            console.warn(`[ChunkLoader] Falha ao carregar chunks/${biome}_${i}.json:`, err);
                            return null;
                        })
                );
            }
        }
        const results = await Promise.all(fetches);
        for (const result of results) {
            if (!result) continue;
            const { biome, data } = result;
            if (!this._chunks.has(biome)) this._chunks.set(biome, []);
            this._chunks.get(biome).push(data);
        }
    }

    /**
     * Get all chunks for a biome filtered by max difficulty tag.
     * @param {string} biome
     * @param {number} maxTier
     * @returns {ChunkData[]}
     */
    getEligible(biome, maxTier) {
        const all = this._chunks.get(biome) || [];
        return all.filter(c => c.difficultyTag <= maxTier);
    }

    /** Pick a random eligible chunk. */
    pickRandom(biome, maxTier) {
        const eligible = this.getEligible(biome, maxTier);
        if (eligible.length === 0) return this._chunks.get(biome)?.[0] ?? null;
        return eligible[Math.floor(Math.random() * eligible.length)];
    }
}
