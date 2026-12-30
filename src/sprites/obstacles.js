/**
 * obstacles.js — Obstáculos e moeda em pixel art (dados em TEXTO)
 *
 * Desenhados à mão como mapas de strings (1 caractere = 1 pixel;
 * '.' = transparente), com contorno escuro de 1 px e cores vibrantes e
 * contrastantes, no estilo da imagem de referência. As cores vivem em
 * OBSTACLE_PALETTE (fixas por obstáculo — não fazem palette swap).
 *
 * As dimensões dos sprites no mundo (largura × altura em metros) foram
 * escolhidas para COBRIR o AABB de colisão de cada obstáculo (que NÃO
 * mudou — ver Biomes.js): o visual pode ser maior que a hitbox, nunca
 * menor que ela em largura/altura útil.
 *
 * Formato: OBSTACLES[id] = { w, h, rows, spriteW, spriteH, centerY }
 *   spriteW/spriteH — tamanho do plano billboard no mundo (metros);
 *   centerY — altura do centro do sprite (o AABB usa a mesma base).
 */

export const OBSTACLE_PALETTE = {
    K: '#26221F', // contorno (quase preto)
    W: '#FFFFFF', // branco
    w: '#FFF9EC', // branco amarelado (dente)
    y: '#EAD9B0', // sombra do dente
    t: '#F6C9A8', // tom quente (raiz do dente cartoon)
    R: '#E53935', // vermelho
    r: '#C62828', // vermelho escuro
    P: '#FF5C8A', // rosa (língua)
    p: '#D6336C', // rosa escuro
    Q: '#8E1F3C', // sulco da língua (vinho escuro)
    B: '#4A90E2', // azul (onda)
    b: '#2B5FA8', // azul escuro
    G: '#9DFF00', // verde ácido
    g: '#5FA800', // verde ácido escuro
    l: '#D8FF7A', // lima claro (brilho do ácido)
    N: '#9C6644', // marrom (detrito)
    n: '#6B4423', // marrom escuro
    V: '#FF7FA8', // rosa (vilosidade)
    v: '#D6336C', // rosa escuro
    E: '#7ED321', // verde (bactéria)
    e: '#4A8C1A', // verde escuro
    A: '#B8E986', // verde claro (gás)
    a: '#7FBF62', // verde médio (gás)
    O: '#FF7F11', // laranja (barreira)
    Y: '#FFD93B', // amarelo (moeda, listras)
    D: '#B8860B', // dourado escuro (estrela da moeda)
    L: '#FFE98A', // dourado claro (brilho da moeda)
    S: '#8D8D8D', // cinza (pedra, postes)
    s: '#555555', // cinza escuro
    C: '#CDEFFF', // saliva/água (azul bem claro)
    c: '#69B7E8', // saliva/água (azul médio)
    M: '#FFF7D6', // açúcar (creme claro)
    m: '#F2C14E', // açúcar (dourado)
    F: '#FF9E45', // resto de comida (laranja)
    H: '#7FB069', // resto de comida (verde)
};

/** Dente molar pendurado (cúspides para baixo). AABB: hw .4, hh .7. */
const TOOTH = [
    '.........K.............K........',
    '.......KKtKK.........KKtKK......',
    '.......KtttK.........KtttK......',
    '......KtttttK.......KtttttK.....',
    '......KtttttK.......KtttttK.....',
    '......KtttttK.......KtttttK.....',
    '......KtttttK.......KtttttK.....',
    '......KwwwwwwKKKKKKKwwwyyyK.....',
    '......KwwwwwwwwwwwwwwwwyyK......',
    '.....KwwwwwwwwwwwwwwwwwyyyK.....',
    '....KwwwWWwwwwwwwwwwwwwyyyyK....',
    '...KwwwWWWWwwwwwwwwwwwwyyyyyK...',
    '...KwwwWWWWwwwwwwwwwwwwyyyyyK...',
    '...KwwWWWWWWwwwwwwwwwwwyyyyyK...',
    '..KwwwWWWWWWwwwwwwwwwwwyyyyyyK..',
    '..KwwwWWWWWWwwwwwwwwwwwyyyyyyK..',
    '..KwwwWWWWWWwwwwwwwwwwwyyyyyyK..',
    '..KwwwWWWWWWwwwwwwwwwwwyyyyyyK..',
    '..KwwwwWWWWwwwwwwwwwwwwyyyyyyK..',
    '..KwwwwWWWWwwwwwwwwwwwwyyyyyyK..',
    '..KwwwwwWWwwwwwwwwwwwwwyyyyyyK..',
    '...KwwwwwwwwwwwwwwwwwwwyyyyyK...',
    '...KwwwwwwwwwwwwwwwwwwwyyyyyK...',
    '...KwwwwwwwwwwwwwwwwwwwyyyyyK...',
    '....KwwwwwwwwwwwwwwwwwwyyyyK....',
    '....KwwwwwwwwwwwwwwwwwwyyyyyK...',
    '....KwwwwwwwwwwwwwwwwwwyyyyyK...',
    '....KwwwwwwwwwwwwwwwwwwyyyyyK...',
    '...KwwwwwwwwwwwwKwwwwwwyyyyyyK..',
    '....KwwwwwwwwwwK.KwwwwwyyyyyK...',
    '....KwwwwwwwwwwK.KwwwwwyyyyyK...',
    '....KyyyyyyyyyyK.KyyyyyyyyyyK...',
    '.....KyyyyyyyyK...KyyyyyyyyK....',
    '......KKKKKKKK.....KKKKKKKK.....',
    '................................',
    '................................',
];

/** Língua (laje larga e baixa — dá para pular por cima). AABB: hw .8, hh .3. */
const TONGUE = [
    '......KKKKKKKK....KKKKKKKK......',
    '....KKPPPPPPPPK..KPPPPPPPPKK....',
    '...KPPPPPPPPPPK..KPPPPPPPPPPK...',
    '..KPPPPPPPPPPPPPPPPPPPPPPPPPPK..',
    '..KPPPPPPPPPPPPQQPPPPPPPPPPPPK..',
    '..KPPPPPPPPPPPPQQPPPPPPPPPPPPK..',
    '.KPPpPPPPPPPPPPQQPPPPPPPPPpPPPK.',
    '.KPPPPPPPPPPPPPPQQPPPPPPPPPPPPK.',
    '.KPPPPPPPPPPPPPPQQPPPPPPPpPPPPK.',
    '.KPPPPPPPPPPPPPPQQPPPPPPPPPPPPK.',
    '..KPPPPPPPPPPPPQQPPPPPPPPPPPPK..',
    '..KPPPPPPPPPPPPQQPPPPPPPPPPPPK..',
    '...KPPPPPPPPPPPPPPPPPPPPPPPPK...',
    '....KKKKKKKKKKKKKKKKKKKKKKKK....',
];

/** Onda peristáltica (faixa horizontal ondulada). AABB: hw 1.5, hh .4. */
const WAVE = [
    '................................................',
    '............KK.........KK.........KK............',
    '..........KBBK........KBBK........KBBK..........',
    '........KBBBBK.......KBBBBK.......KBBBBK........',
    '......KBBBBBBK......KBBBBBBK......KBBBBBBK......',
    '....KBBBBBBBBK.....KBBBBBBBBK.....KBBBBBBBBK....',
    '....KBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBK....',
    '...KBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBK...',
    '...KBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBK...',
    '....KBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBK....',
    '.....KBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBK.....',
    '......KbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbK......',
    '.......KbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbK.......',
    '........KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK........',
    '................................................',
    '................................................',
];

/** Jato de ácido (coluna com poça de respingo embaixo). AABB: hw .35, hh .9. */
const ACID_JET = [
    '.......KK.......',
    '......KGGK......',
    '......KGGK......',
    '.....KGGGGK.....',
    '.....KlGGGK.....',
    '.....KlGGgK.....',
    '.....KlGGGK.....',
    '.....KlGGGK.....',
    '.....KlGGgK.....',
    '.....KlGGGK.....',
    '.....KlGGGK.....',
    '.....KlGGgK.....',
    '.....KlGGGK.....',
    '.....KlGGGK.....',
    '.....KlGGGK.....',
    '.....KlGGgK.....',
    '.....KlGGGK.....',
    '.....KlGGGK.....',
    '....KGGGGGGK....',
    '....KlGGGGGK....',
    '....KlGGgGGK....',
    '...KGGGGGGGGK...',
    '...KlGGGGGGGK...',
    '...KlGGgGGGGK...',
    '..KGGGGGGGGGGK..',
    '..KlGGGGGGGGGK..',
    '.KGGGGGGGGGGGGK.',
    '.KGGGGGGGGGGGGK.',
    'KGGGGGGGGGGGGGGK',
    '.KKKKKKKKKKKKKK.',
    '................',
    '................',
];

/** Detrito de comida (pedaço marrom). AABB: hw .4, hh .4. */
const FOOD_DEBRIS = [
    '.....KKKKK......',
    '...KKNNNNNKK....',
    '..KNNNNNNNNNK...',
    '..KNNnNNNNNNNK..',
    '.KNNNNNNNNNNNNK.',
    '.KNNnNNNNNNnNNK.',
    '.KNNNNNNNNNNNNK.',
    'KNNNNNnNNNNNNNNK',
    'KNNnNNNNNNNNNNK.',
    'KNNNNNNNNNNnNNK.',
    '.KNNNNNNNNNNNNK.',
    '.KNNnNNNNNNNNNK.',
    '.KNNNNNNnNNNNNK.',
    '..KNNNNNNNNNNK..',
    '..KNNNNNNNNNNK..',
    '...KKKKKKKKKK...',
];

/** Vilosidade (dedo rosa, alto e fino). AABB: hw .2, hh .8. */
const VILLUS = [
    '.....KK.....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '....KVVK....',
    '...KVVVVK...',
    '...KVVvVK...',
    '...KVVvVK...',
    '...KVVvVK...',
    '...KVVvVK...',
    '..KVVVVvVK..',
    '..KVVVVvVK..',
    '..KVVVVvVK..',
    '..KVVVVvVK..',
    '..KVVVVvVK..',
    '..KVVVVvVK..',
    '.KVVVVVVvVK.',
    '.KVVVVVVvVK.',
    '.KVVVVVVvVK.',
    'KKKKKKKKKKKK',
];

/** Bactéria (coco verde com espinhos e olhos). AABB: hw .5, hh .5. */
const BACTERIA = [
    '...........KK...........',
    '...........KeK..........',
    '.....KK...KeK...KK......',
    '....KeKK..KeK..KKeK.....',
    '.....KeK..KeK..KeK......',
    '......KKK.KKK.KKK.......',
    '........KEEEEEEK........',
    '......KEEEEEEEEEEK......',
    '.....KEEEEEEEEEEEEK.....',
    '....KEEEEEEEEEEEEEEK....',
    '...KEEWWEEEEEEEEWWEEK...',
    '...KEEWBEEEEEeEEBWEEK...',
    '...KEEWWEEEEEEEEWWEEK...',
    '...KEEEEEEEEEEEEEEEEK...',
    '....KEEEEEEEeEEEEEEK....',
    '....KEEEEEEEeEEEEEEK....',
    '.....KEEEEEEeEEEEEK.....',
    '......KEEEEeEEEEEK......',
    '.......KEEEeEEEEK.......',
    '......KKK.KKK.KKK.......',
    '.....KeK...K...KeK......',
    '....KeKK.......KKeK.....',
    '.....KK.........KK......',
    '........................',
];

/** Gás (nuvem verde-clara com bolha satélite). AABB: hw .5, hh .5. */
const GAS = [
    '............KKK.',
    '...........KAAAK',
    '...KKK..KKK.KKK.',
    '..KAAAKKAAAK....',
    '.KAAAAAAAAAAK...',
    '.KAAAAAAAAAAK...',
    'KAAAAAAAAAAAAK..',
    'KAAAAAAAAAAAaK..',
    'KAAAAAAAAAAAaK..',
    '.KAAAAAAAAAaAK..',
    '.KAAAAAAAAAaAK..',
    '..KAAAAAAAAaK...',
    '..KAAAAAAAAaK...',
    '...KAAAAAAAK....',
    '....KKKKKKKK....',
    '................',
];

/** Parede alta com listras amarelas (não dá para pular). AABB: hw .8, hh 1.2. */
const WALL = [];
{
    const top = 'K'.repeat(32);
    const body = 'K' + 'R'.repeat(29) + 'rK';
    const stripe = 'K' + 'Y'.repeat(30) + 'K';
    const stripeEdge = 'K' + 'D'.repeat(30) + 'K';
    const seam = 'K' + 'r'.repeat(30) + 'K';
    WALL.push(top);
    for (let i = 0; i < 5; i++) WALL.push(body);
    WALL.push(stripeEdge, stripe, stripeEdge);
    for (let i = 0; i < 7; i++) WALL.push(body);
    WALL.push(seam);
    for (let i = 0; i < 7; i++) WALL.push(body);
    WALL.push(stripeEdge, stripe, stripeEdge);
    for (let i = 0; i < 7; i++) WALL.push(body);
    WALL.push(seam);
    for (let i = 0; i < 4; i++) WALL.push(body);
    WALL.push(top);
}

/** Barreira listrada baixa (pula por cima ou desvia). AABB: hw .8, hh .35. */
const BARRIER = [
    '................................',
    '..KKK......................KKK..',
    '..KSK......................KSK..',
    '..KSK......................KSK..',
    '..KOOOWWOOOOOWWOOOOOWWOOOOOOOK..',
    '..KOWWOOOOOWWOOOOOWWOOOOOOOOOK..',
    '..KWWOOOOOWWOOOOOWWOOOOOOOOOOK..',
    '..KSK......................KSK..',
    '..KSK......................KSK..',
    '..KWWWWWWWWWWWWWWWWWWWWWWWWWWK..',
    '..KWWWWWWWWWWWWWWWWWWWWWWWWWWK..',
    '..KWWWWWWWWWWWWWWWWWWWWWWWWWWK..',
    '..KSK......................KSK..',
    '..KSK......................KSK..',
    '.KKKKK....................KKKKK.',
    '.KKKKK....................KKKKK.',
];

/** Pedra genérica (fallback — não deve aparecer nos chunks). */
const ROCK = [
    '.....KKKKK......',
    '...KKSSSSSKK....',
    '..KSSSSSSSSSK...',
    '..KSSsSSSSSSSK..',
    '.KSSSSSSSSSSSSK.',
    '.KSSsSSSSSSsSSK.',
    '.KSSSSSSSSSSSSK.',
    'KSSSSSsSSSSSSSSK',
    'KSSsSSSSSSSSSSK.',
    'KSSSSSSSSSSsSSK.',
    '.KSSSSSSSSSSSSK.',
    '.KSSsSSSSSSSSSK.',
    '.KSSSSSSsSSSSSK.',
    '..KSSSSSSSSSSK..',
    '..KSSSSSSSSSSK..',
    '...KKKKKKKKKK...',
];

/** Resto de comida (montinho baixo na língua — pula por cima). Boca. */
const FOOD_PILE = [
    '................................',
    '................................',
    '................................',
    '................................',
    '............KKKKKKKK............',
    '.........KKKWWWWFFFFKKK.........',
    '.......KKFWWWWWWWFFFHHHKK.......',
    '.....KKFFNNNWWWWWFFHHHHHFKK.....',
    '....KFFFNNNNNWWWFFHHHHHHHFFK....',
    '...KFFFFNNNNNFFFFFFHHHHHFFFFK...',
    '..KFFFFFNNNNNFFFFFFFHHHFFFFFFK..',
    '..KFFFHHHNNNFFFNNNFFFFFFFFFFFK..',
    '..KFFHHHHHFFFFNNNNNFFFFFFFFFFK..',
    '.KnnnnHHHnnnnnnNNNnnnnnnnnnnnnK.',
    '.KnnnnnnnnnnnnnnnnnnnnnnnnnnnnK.',
    '.KKKKKKKKKKKKKKKKKKKKKKKKKKKKKK.',
];

/** Montinho de açúcar (cristais creme brilhantes — pula por cima). Boca. */
const SUGAR_PILE = [
    '................................',
    '..............KKKK..............',
    '.............KMMWMK.............',
    '............KWMMMMMK............',
    '............KMMMMMMK............',
    '.........KKKMMMMMMWMKKK.........',
    '.......KKWWWWWWWMMMMMMMKK.......',
    '.....KKWWWWWWWWWMMMMMMMWMKK.....',
    '....KMMWWWWWWWWWMMMMWMMMMmmK....',
    '...KMMWWWWWWWWWWMWMMMMMMMmmmK...',
    '...KMMMMWWWWWWWMMMMMMMMMMWmmK...',
    '..KMMMMMMMMWMMMMMMMMMMWMMmmmmK..',
    '..KmmmmmWmmmmmmmmmmWmmmmmmmmmK..',
    '.KmmmWmmmmmmmmmmWmmmmmmmmmmWmmK.',
    '.KWmmmmmmmmmmWmmmmmmmmmmWmmmmmK.',
    '.KKKKKKKKKKKKKKKKKKKKKKKKKKKKKK.',
];

/** Poça de saliva (monte respingando — pula por cima; topo
 *  desenhado = topo do AABB, ver Biomes.js). Boca/Esôfago. */
const SALIVA_PUDDLE = [
    '................................',
    '................................',
    '................................',
    '................................',
    '.....KK......KKKKKK......KK.....',
    '....KCCK....KCCCCCCK....KCCK....',
    '...KCCCCK..KCCWWCCCCK..KCCCCK...',
    '..KCCCCCCKKCCWWWWCCCCKKCCCCCCK..',
    '.KccccccccccWWWWWWccccccccccccK.',
    '.KccWWccccccccccccccccccWWccccK.',
    'KccWWWWccccccccccccccccWWWWccccK',
    'KccccccccccccccccccccccccccccccK',
    'KBBccccccccccccccccccccccccccccK',
    'KBBbbbbbbbbbbbbbbbbbbbbbbbbbbbbK',
    '.KbbbbbbbbbbbbbbbbbbbbbbbbbbbbK.',
    '..KKKKKKKKKKKKKKKKKKKKKKKKKKKK..',
];

/** Onda de água/saliva (espuma branca — desliza por baixo;
 *  borda inferior desenhada = fundo do AABB). Boca. */
const WATER_WAVE = [
    '................................................',
    '................................................',
    '................................................',
    '................................................',
    '......KKK............KKK............KKK.........',
    '.....KWWWK..........KWWWK..........KWWWK........',
    '....KWCCCWK........KWCCCWK........KWCCCWK.......',
    'KWCCCCCCWKKKKKWCCCCCCWKKKKKWCCCCCCWKKKKKWCCCCCCK',
    'KCCBBBBBBBBBBBBCCBBBBBBBBBBBBCCBBBBBBBBBBBBCCBBK',
    'KBCCBBBbbBBBBCCBBBbbBBBBCCBBBbbBBBBCCBBBbbBBBBCK',
    'KBBCCBBbbBBCBBCCBBbbBBCBBCCBBbbBBCBBCCBBbbBBCBBK',
    'KBBBCCBbbBBBBBBCCBbbBBBBBBCCBbbBBBBBBCCBbbBBBBBK',
    'KbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbK',
    'KbbCCbbbbbbbbCCbbbbbbbbCCbbbbbbbbCCbbbbbbbbCCbbK',
    'KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK',
    '................................................',
];

/** Gota de saliva (decoração do BocaModule — cai dos dentes). */
const SALIVA_DROP = [
    '................',
    '................',
    '.......KK.......',
    '.......KK.......',
    '.......KK.......',
    '......KCCK......',
    '......KCCK......',
    '......KCCK......',
    '.....KCCCCK.....',
    '.....KCCCCK.....',
    '.....KCCCCK.....',
    '....KWWCCCCK....',
    '....KWWCCCCK....',
    '...KWWWCCCCcK...',
    '...KWWWCCCCcK...',
    '...KWWWCCCCcK...',
    '..KCWWWCCCCccK..',
    '..KCCWWCCCCccK..',
    '..KCCWCCCCCccK..',
    '..KCCCCCCCCccK..',
    '...KccccccccK...',
    '...KccccccccK...',
    '....KKccccKK....',
    '......KKKK......',
];

/** Moeda de ouro com estrela (gira por achatamento em X, estilo 2D). */
const COIN = [
    '....................',
    '......KKKKKKKK......',
    '.....KDDDYYDDDK.....',
    '...KKDLLYYYYYYDKK...',
    '...KDLLLLYYYYYYDK...',
    '..KDLLLLLYYYYYYYDK..',
    '.KDYLLLLLYYYYYYYYDK.',
    '.KDYLLLLLDDYYYYYYDK.',
    '.KDYYLLLDDDDYYYYYDK.',
    '.KYYYYLDDDDDDYYYYYK.',
    '.KYYYYYDDDDDDYYYYYK.',
    '.KDYYYYYDDDDYYYYYDK.',
    '.KDYYYYYYDDYYYYYYDK.',
    '.KDYYYYYYYYYYYYYYDK.',
    '..KDYYYYYYYYYYYYDK..',
    '...KDYYYYYYYYYYDK...',
    '...KKDYYYYYYYYDKK...',
    '.....KDDDYYDDDK.....',
    '......KKKKKKKK......',
    '....................',
];

export const OBSTACLES = {
    tooth: { w: 32, h: 36, rows: TOOTH, spriteW: 1.38, spriteH: 1.52, centerY: 1.3 },
    tongue: { w: 32, h: 14, rows: TONGUE, spriteW: 1.75, spriteH: 0.6, centerY: 0.3 },
    muscleWave: { w: 48, h: 16, rows: WAVE, spriteW: 3.4, spriteH: 1.15, centerY: 1.5 },
    acidJet: { w: 16, h: 32, rows: ACID_JET, spriteW: 0.8, spriteH: 1.9, centerY: 1.0 },
    foodDebris: { w: 16, h: 16, rows: FOOD_DEBRIS, spriteW: 0.95, spriteH: 0.95, centerY: 0.5 },
    villus: { w: 12, h: 28, rows: VILLUS, spriteW: 0.55, spriteH: 1.75, centerY: 1.0 },
    bacteria: { w: 24, h: 24, rows: BACTERIA, spriteW: 1.15, spriteH: 1.15, centerY: 0.6 },
    // Gás mais baixo e largo (ajuste 2026-12-30, pedido do
    // Gilmar: mais margem no pulo): sprite 1,25×0,8125 centrado
    // a 0,79375 m põe o corpo opaco (linhas 0–14 de 16) entre
    // 0,44 m e 1,20 m — exatamente o AABB em Biomes.js
    // (centro 0,82 m, hh 0,38 m). Antes: 0,50–1,50 m de
    // colisão com desenho até 1,58 m (pulso até 1,66 m).
    gasBurst: { w: 16, h: 16, rows: GAS, spriteW: 1.25, spriteH: 0.8125, centerY: 0.79375 },
    wall: { w: 32, h: 40, rows: WALL, spriteW: 1.7, spriteH: 2.5, centerY: 1.2 },
    barrier: { w: 32, h: 16, rows: BARRIER, spriteW: 1.7, spriteH: 0.85, centerY: 0.35 },
    // Variantes temáticas da Boca (mesmos AABBs dos slots originais —
    // ver o mapeamento em Biomes.js e no CHANGES.md do refinamento).
    foodPile: { w: 32, h: 16, rows: FOOD_PILE, spriteW: 1.6, spriteH: 0.8, centerY: 0.4 },
    sugarPile: { w: 32, h: 16, rows: SUGAR_PILE, spriteW: 1.55, spriteH: 0.64, centerY: 0.32 },
    salivaPuddle: { w: 32, h: 16, rows: SALIVA_PUDDLE, spriteW: 2.0, spriteH: 0.8, centerY: 0.4 },
    waterWave: { w: 48, h: 16, rows: WATER_WAVE, spriteW: 3.4, spriteH: 1.76, centerY: 1.56 },
    salivaDrop: { w: 16, h: 24, rows: SALIVA_DROP, spriteW: 0.5, spriteH: 0.75, centerY: 2.0 },
    generic: { w: 16, h: 16, rows: ROCK, spriteW: 0.9, spriteH: 0.9, centerY: 0.6 },
};

export const COIN_MAP = { w: 20, h: 20, rows: COIN };
