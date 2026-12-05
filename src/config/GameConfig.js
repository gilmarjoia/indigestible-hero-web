/**
 * GameConfig.js — Configuração central do jogo (preparação para customização)
 *
 * Este é o único lugar onde ficam os dados que a próxima etapa vai
 * customizar: personagens, fases (biomas) e monetização. Nada aqui é
 * inventado: os valores de biomas são os mesmos que já estavam no
 * GameManager, só foram movidos para cá para não existirem em dois lugares.
 *
 * - characters: lista de personagens jogáveis. Hoje só existe o milho
 *   padrão ('corn', desbloqueado). A próxima etapa adiciona outros
 *   personagens aqui (com custo em moedas, cor, etc.) e uma tela de
 *   seleção — o PlayerController já lê a cor do personagem selecionado.
 * - biomes: os 4 biomas, com label, fog e ambient. GameManager e
 *   SceneManager leem daqui (via re-export no GameManager).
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

    biomes: {
        esofago: {
            label: 'ESÔFAGO',
            fog: 0x8b2d2d,
            ambient: 0xff7043,
        },
        estomago: {
            label: 'ESTÔMAGO',
            fog: 0x4a2020,
            ambient: 0xff5722,
        },
        intestino_delgado: {
            label: 'INTESTINO DELGADO',
            fog: 0x1a3a2a,
            ambient: 0x66bb6a,
        },
        intestino_grosso: {
            label: 'INTESTINO GROSSO',
            fog: 0x2a1a0a,
            ambient: 0xa5d6a7,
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
