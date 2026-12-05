/**
 * GameConfig.js — Configuração central do jogo (personagens, fases, monetização)
 *
 * Este é o único lugar onde ficam os dados que as etapas de customização
 * mexem: personagens, fases (biomas) e monetização.
 *
 * FASES (biomas) — a jornada digestória completa, em ordem:
 *   boca → esofago → estomago → intestino_delgado → intestino_grosso → saida
 * Cada fase tem: label, fog, ambient, tunnelColor (cor do túnel no
 * SceneManager.setBiome), durationSeconds (quanto tempo a fase dura —
 * o GameManager lê daqui, não há mais PHASE_DURATION fixo), description
 * (frase curta mostrada na troca de fase) e obstacleTypes (tipos usados
 * nos chunks daquela fase — todos existem em OBSTACLE_MAP de Biomes.js).
 *
 * - characters: lista de personagens jogáveis. Hoje só existe o milho
 *   padrão ('corn', desbloqueado).
 * - monetization: flags DESLIGADAS. A monetização (anúncios, compras)
 *   será ligada na próxima etapa — não há nenhum código de anúncio
 *   ou de compra no jogo hoje.
 */

export const GAME_CONFIG = {
    characters: [
        {
            id: 'corn',
            name: 'Milho Herói',
            color: 0xFFD93B,
            unlocked: true,
            // Campos previstos para a próxima etapa (não usados ainda):
            // cost: 0,            // preço em moedas (0 = padrão, sempre livre)
            // description: 'O clássico caroço indigestível.',
        },
    ],

    // Personagem selecionado no momento (a próxima etapa salva a escolha).
    selectedCharacterId: 'corn',

    // Ordem da jornada. GameManager, ChunkLoader e HUD leem daqui.
    biomeSequence: [
        'boca',
        'esofago',
        'estomago',
        'intestino_delgado',
        'intestino_grosso',
        'saida',
    ],

    biomes: {
        boca: {
            label: 'BOCA',
            fog: 0x7a2436,
            ambient: 0xff8a80,
            tunnelColor: 0xa03a4a,
            durationSeconds: 20,
            description: 'Desvie dos dentes e da língua!',
            obstacleTypes: ['tooth', 'tongue', 'muscleWave'],
        },
        esofago: {
            label: 'ESÔFAGO',
            fog: 0x8b2d2d,
            ambient: 0xff7043,
            tunnelColor: 0x8b3a3a,
            durationSeconds: 30,
            description: 'Ondas peristálticas e muco!',
            obstacleTypes: ['tooth', 'muscleWave'],
        },
        estomago: {
            label: 'ESTÔMAGO',
            fog: 0x4a2020,
            ambient: 0xff5722,
            tunnelColor: 0x5a2a20,
            durationSeconds: 30,
            description: 'Cuidado com o ácido!',
            obstacleTypes: ['acidJet', 'foodDebris'],
        },
        intestino_delgado: {
            label: 'INTESTINO DELGADO',
            fog: 0x1a3a2a,
            ambient: 0x66bb6a,
            tunnelColor: 0x2a5a3a,
            durationSeconds: 35,
            description: 'Labirinto de vilosidades!',
            obstacleTypes: ['villus', 'foodDebris'],
        },
        intestino_grosso: {
            label: 'INTESTINO GROSSO',
            fog: 0x2a1a0a,
            ambient: 0xa5d6a7,
            tunnelColor: 0x4a3a1a,
            durationSeconds: 35,
            description: 'Bactérias e gases!',
            obstacleTypes: ['bacteria', 'gasBurst'],
        },
        saida: {
            label: 'SAÍDA',
            fog: 0x2a4a1a,
            ambient: 0x9dff6e,
            tunnelColor: 0x4a7a3a,
            durationSeconds: 20,
            description: 'Quase lá — colete tudo e escape!',
            obstacleTypes: ['gasBurst', 'bacteria'],
        },
    },

    monetization: {
        // Tudo desligado de propósito: a monetização será ligada na
        // próxima etapa (anúncios recompensados, remover anúncios, loja).
        adsEnabled: false,
        rewardedAds: false,
        removeAdsPrice: null,
    },
};

/** Personagem atualmente selecionado (hoje sempre o milho padrão). */
export function getSelectedCharacter() {
    return (
        GAME_CONFIG.characters.find(c => c.id === GAME_CONFIG.selectedCharacterId) ||
        GAME_CONFIG.characters[0]
    );
}

/** Configuração de uma fase (bioma) pelo id — undefined se não existir. */
export function getBiomeConfig(biomeId) {
    return GAME_CONFIG.biomes[biomeId];
}

/** Labels dos biomas, no formato que o GameManager já usava. */
export const BIOME_LABELS = Object.fromEntries(
    Object.entries(GAME_CONFIG.biomes).map(([key, b]) => [key, b.label])
);

/** Cores (fog/ambient) dos biomas, no formato que o SceneManager já usava. */
export const BIOME_COLORS = Object.fromEntries(
    Object.entries(GAME_CONFIG.biomes).map(([key, b]) => [
        key,
        { fog: b.fog, ambient: b.ambient },
    ])
);
