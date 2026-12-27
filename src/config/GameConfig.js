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
 * (frase curta mostrada na troca de fase), obstacleTypes (tipos usados
 * nos chunks daquela fase — todos existem em OBSTACLE_MAP de Biomes.js)
 * e lightLevel (intensidade da luz ambiente da fase — SceneManager
 * aplica em ambientLight.intensity; a Saída é a mais clara, com luz
 * branca no fim do túnel).
 *
 * Correção de escurecimento (2026-12-05): os fogs antigos ficavam cada
 * vez mais escuros (ex.: intestino_delgado 0x1a3a2a) e o FogExp2 com
 * densidade 0.015 fazia a cor escura dominar a tela à distância. Todos
 * os fogs/ambients/tunnelColors foram clareados; a luminância relativa
 * de cada bioma fica acima de 0.25 e a Saída é a mais clara (ver
 * CHANGES.md). A identidade de cor de cada bioma foi mantida: Boca
 * rosa/vermelho, Esôfago vermelho, Estômago laranja/amarelo, Delgado
 * rosa/magenta, Grosso verde, Saída claro/branco.
 *
 * PERSONAGENS (skins): 6 milhos jogáveis. Cada um tem id, name, color
 * (cor do corpo), cost (preço em moedas — totalCoins no SaveManager;
 * 0 = padrão, sempre livre) e accessory (acessório visual embutido na
 * skin, construído pelo SkinManager com primitivas 3D simples).
 *
 * PREÇOS (2026-12-27): caminhos de moedas frequentes ~triplicaram
 * as moedas por corrida; preços subiram ×1,5 para a loja continuar
 * sendo progressão (antes 80–800, agora 120–1200; total da loja
 * 5.050 → 7.575). Moedas já salvas valem o mesmo número, só
 * compram um pouco menos — decisão nomeada na prova.
 *
 * ACESSÓRIOS: 12 itens compráveis com moedas e equipáveis (um slot por
 * vez, combinado com a skin). Cada um tem id, name, cost e description.
 * O SkinManager constrói a malha primitiva de cada um; o MainMenu
 * mostra a loja/seleção; o SaveManager persiste compras e seleção.
 *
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
            cost: 0,
            accessory: null,
            description: 'O clássico caroço indigestível.',
            // Paleta do sprite pixel art (palette swap SNES): as cores
            // da arte do milho. Outras skins trocam só essas cores.
            palette: {
                body: '#FFD93B', bodyLight: '#FFE98A',
                kernel: '#F5A623', kernelDark: '#D98E04',
                outline: '#7A5200',
            },
        },
        {
            id: 'glasses',
            name: 'Óculos',
            color: 0xF5B81F,
            cost: 150,
            accessory: 'sunglasses',
            description: 'Estilo demais para ser digerido.',
            palette: {
                body: '#F5B81F', bodyLight: '#FFD75E',
                kernel: '#E8A010', kernelDark: '#C07F00',
                outline: '#6B4A00',
            },
        },
        {
            id: 'captain',
            name: 'Capitão',
            color: 0xFFD93B,
            cost: 375,
            accessory: 'bandana_red',
            description: 'Capitão do intestino!',
            palette: {
                body: '#FFD93B', bodyLight: '#FFE98A',
                kernel: '#F5A623', kernelDark: '#D98E04',
                outline: '#7A5200',
            },
        },
        {
            id: 'pirate',
            name: 'Pirata',
            color: 0xF0A92E,
            cost: 600,
            accessory: 'pirate_hat',
            description: 'O terror dos sete mares... gástricos.',
            palette: {
                body: '#F0A92E', bodyLight: '#FFC95E',
                kernel: '#D98E04', kernelDark: '#A86600',
                outline: '#5E3D00',
            },
        },
        {
            id: 'robot',
            name: 'Robô',
            color: 0x9AA5B1,
            cost: 900,
            accessory: 'robot_visor',
            description: 'Milho de aço inoxidável.',
            palette: {
                body: '#9AA5B1', bodyLight: '#C3CEDA',
                kernel: '#7C8894', kernelDark: '#5A6A78',
                outline: '#2E3A44',
            },
        },
        {
            id: 'ninja',
            name: 'Ninja',
            color: 0x3A3F4A,
            cost: 1200,
            accessory: 'ninja_mask',
            description: 'Silencioso. Indigestível. Letal.',
            palette: {
                body: '#3A3F4A', bodyLight: '#5A6172',
                kernel: '#2A2E38', kernelDark: '#1A1D24',
                outline: '#0E1013',
            },
        },
    ],

    // Personagem selecionado no momento (salvo no SaveManager; o
    // MainMenu sincroniza este campo ao carregar).
    selectedCharacterId: 'corn',

    // Acessórios compráveis (um slot por vez, combinado com a skin).
    accessories: [
        { id: 'hat', name: 'Chapéu', cost: 225, description: 'Chapéu de caubói marrom.' },
        { id: 'cap', name: 'Boné', cost: 180, description: 'Boné vermelho e branco.' },
        { id: 'crown', name: 'Coroa', cost: 750, description: 'Coroa dourada de rei do intestino.' },
        { id: 'glasses', name: 'Óculos', cost: 150, description: 'Óculos escuros.' },
        { id: 'mask', name: 'Máscara', cost: 300, description: 'Máscara vermelha de herói.' },
        { id: 'bandana', name: 'Bandana', cost: 120, description: 'Bandana azul.' },
        { id: 'backpack', name: 'Mochila', cost: 270, description: 'Mochila marrom de viagem.' },
        { id: 'cape', name: 'Capa', cost: 375, description: 'Capa vermelha de herói.' },
        { id: 'chain', name: 'Corrente', cost: 450, description: 'Corrente dourada.' },
        { id: 'wings', name: 'Asa', cost: 900, description: 'Asas brancas.' },
        { id: 'horns', name: 'Chifre', cost: 300, description: 'Chifres vermelhos.' },
        { id: 'headphones', name: 'Fone', cost: 330, description: 'Fone de ouvido.' },
    ],

    // Acessório equipado no momento (null = nenhum). Salvo no SaveManager.
    selectedAccessoryId: null,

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
            fog: 0xB02444,
            ambient: 0xffb3c1,
            tunnelColor: 0xC81E3E,
            // Chão da Boca = LÍNGUA: rosa vivo e brilhante (o chão é a
            // língua, com papilas e sulco central — ver SceneManager).
            floorColor: 0xE8385A,
            ringColor: 0xF0566E,
            lightLevel: 1.3,
            durationSeconds: 20,
            description: 'Abaixe na onda! Pule a poça!',
            obstacleTypes: ['tooth', 'tongue', 'muscleWave'],
        },
        esofago: {
            label: 'ESÔFAGO',
            fog: 0x8E1030,
            ambient: 0xff8a65,
            tunnelColor: 0xC95048,
            floorColor: 0xA83E38,
            ringColor: 0xE07060,
            lightLevel: 1.2,
            durationSeconds: 30,
            description: 'Crista clara: pule! Ponta pendurada: abaixe!',
            obstacleTypes: ['tooth', 'muscleWave', 'wall'],
        },
        estomago: {
            label: 'ESTÔMAGO',
            fog: 0xE89B3C,
            ambient: 0xffb74d,
            tunnelColor: 0xD07A35,
            floorColor: 0xB06A28,
            ringColor: 0xF0A040,
            lightLevel: 1.3,
            durationSeconds: 30,
            description: 'Pule entre as plataformas!',
            obstacleTypes: ['acidJet', 'foodDebris', 'barrier'],
        },
        intestino_delgado: {
            label: 'INTESTINO DELGADO',
            fog: 0xE0609A,
            ambient: 0xf48fb1,
            tunnelColor: 0xD1558A,
            floorColor: 0xA84878,
            ringColor: 0xF080B0,
            lightLevel: 1.25,
            durationSeconds: 35,
            // Dica ensina a mecânica (spec 2026-12-19): desviar
            // das vilosidades e antecipar a queda anunciada.
            description: 'Desvie das vilosidades! Prepare-se para a queda!',
            obstacleTypes: ['villus', 'foodDebris'],
        },
        intestino_grosso: {
            label: 'INTESTINO GROSSO',
            fog: 0x7FBF62,
            ambient: 0xaed581,
            tunnelColor: 0x5F9E52,
            floorColor: 0x4E8A44,
            ringColor: 0x8AC878,
            lightLevel: 1.2,
            durationSeconds: 35,
            description: 'Bactérias e gases!',
            obstacleTypes: ['bacteria', 'gasBurst', 'wall'],
        },
        saida: {
            label: 'SAÍDA',
            fog: 0xFFF3D6,
            ambient: 0xffffff,
            tunnelColor: 0xF2E3B8,
            floorColor: 0xD8C898,
            ringColor: 0xFFFFFF,
            lightLevel: 1.6,
            durationSeconds: 20,
            description: 'Quase lá — colete tudo e escape!',
            obstacleTypes: ['gasBurst', 'bacteria', 'barrier'],
        },
    },

    // POWER-UPS (spec 2026-12-19): definições configuráveis dos
    // seis coletáveis. duration em segundos (extraLife é recurso
    // único, sem timer), weight = peso relativo no sorteio do
    // spawn, color/label alimentam HUD, anel do pickup e toast.
    powerups: {
        spawn: {
            // Chance de um power-up nascer num chunk e distância
            // mínima entre dois spawns: aparece jogando (um a cada
            // ~10–15 s de corrida) sem virar chuva de power-up.
            chancePerChunk: 0.34,
            minGapMeters: 55,
            // Multiplicador da chance por bioma (1 = padrão).
            biomeChance: {
                boca: 0.85,
                esofago: 1,
                estomago: 1.1,
                intestino_delgado: 1.1,
                intestino_grosso: 1,
                saida: 0.8,
            },
        },
        doubleCoins: {
            label: '2X MOEDAS', duration: 15, multiplier: 2,
            weight: 22, color: '#FFD94D',
        },
        coinMagnet: {
            label: 'ÍMÃ DE MOEDAS', duration: 12, radius: 7,
            weight: 20, color: '#4DA3FF',
        },
        invincibility: {
            label: 'INVENCIBILIDADE', duration: 8,
            weight: 16, color: '#FFE27A',
        },
        speedBoost: {
            label: 'AVANÇO RÁPIDO', duration: 6, multiplier: 1.35,
            // Teto da velocidade efetiva: os padrões de obstáculos
            // foram desenhados até 22 m/s; 24 mantém o boost
            // perceptível sem criar padrão impossível no fim.
            maxSpeed: 24,
            weight: 16, color: '#FF8A1E',
        },
        popcornArmor: {
            label: 'MODO PIPOCA', duration: 12,
            weight: 16, color: '#FFE9C4',
        },
        extraLife: {
            label: 'SEGUNDA VIDA', duration: 0,
            weight: 10, color: '#F22E4C',
        },
    },

    // ALIMENTOS POR TRÁS (2026-12-24, ideia do Gilmar): a pessoa
    // continua comendo e, de vez em quando, um sólido ou um gole
    // vem por trás do grão na Boca e no Esôfago, com aviso de
    // faixa antes. Frequência contida: primeiro aviso aos ~78 m,
    // depois um evento a cada ~100–175 m conforme o DDA (tier
    // maior = intervalo menor, nunca spam). Ver
    // src/events/IncomingFood.js para justiça e números.
    incomingFood: {
        biomes: ['boca', 'esofago'],
        firstWarningZ: 78,
        baseGapMeters: 150,
        gapPerTierMeters: 10,
        gapJitterMeters: 35,
        warningSeconds: 1.8,
        relativeSpeed: 6, // m/s mais rápido que o grão
        startBehindMeters: 3.4,
        solidChance: 0.6,
    },

    monetization: {
        // Tudo desligado de propósito: a monetização será ligada na
        // próxima etapa (anúncios recompensados, remover anúncios, loja).
        adsEnabled: false,
        rewardedAds: false,
        removeAdsPrice: null,
    },
};

/** Personagem atualmente selecionado. */
export function getSelectedCharacter() {
    return (
        GAME_CONFIG.characters.find(c => c.id === GAME_CONFIG.selectedCharacterId) ||
        GAME_CONFIG.characters[0]
    );
}

/** Acessório equipado no momento (null = nenhum). */
export function getSelectedAccessory() {
    if (!GAME_CONFIG.selectedAccessoryId) return null;
    return (
        GAME_CONFIG.accessories.find(a => a.id === GAME_CONFIG.selectedAccessoryId) ||
        null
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
