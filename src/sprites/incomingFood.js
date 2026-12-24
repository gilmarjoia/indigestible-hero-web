/**
 * incomingFood.js — Alimentos que vêm POR TRÁS (2026-12-24)
 *
 * Pixel art em dados de texto, como o resto do gameplay. Os mapas
 * ocupam a largura/altura inteiras do sprite de propósito: a borda
 * desenhada é a borda da colisão (ver IncomingFood.js e o item da
 * suíte "alimentos por trás").
 *
 * Sólido: 1,64 × 1,95 m por faixa — alto demais para pular por
 * cima (o pé do grão chega a 1,88 m), então a leitura é desviar.
 * Líquido: 1,64 × 0,55 m por faixa — onda baixa, pula ou desvia.
 */

export const INCOMING_FOOD_PALETTE = {
    K: '#26221F', // contorno
    W: '#FFFFFF',
    // Carne
    R: '#C0392B', r: '#922B21', P: '#F1948A', p: '#E5989B',
    B: '#F5CBA7', // osso
    // Brócolis
    G: '#229954', g: '#145A32', L: '#82E0AA', S: '#A9DFBF',
    // Bolo mastigado
    N: '#B9770E', n: '#7E5109', O: '#F39C12', Y: '#F7DC6F',
    // Líquidos
    J: '#F39C12', j: '#D35400', // suco
    C: '#5DADE2', c: '#2471A3', // água
    V: '#A569BD', v: '#6C3483', // refrigerante
    F: '#FDEDEC', // espuma
};

/** Pedaço de carne com osso — sólido, desviar. */
const MEAT = [
    '......KKKKKKKKKKKK......',
    '....KKBBBBBBBBBBBBKK....',
    '..KKBBRRRRRRRRRRRRBBKK..',
    '.KBBRRPPRRRRRRRRPPRRBBK.',
    'KBRRPPPPRRRRRRRRPPPPRBBK',
    'KBRPPPPPPRRRRRRPPPPPPRBK',
    'KBRPPPPPPPPPPPPPPPPPPRBK',
    'KBRRPPPPPPPPPPPPPPPPRRBK',
    'KBRRRPPPPPPPPPPPPPPRRRBK',
    '.KBRRRRPPPPPPPPPPRRRRBK.',
    '.KBRRRRRRPPPPPPRRRRRRBK.',
    '..KBRRRRRRRPPRRRRRRRBK..',
    '..KBRRRRRRRRRRRRRRRRBK..',
    '...KBRRRRRRRRRRRRRRBK...',
    '...KBrRRRRRRRRRRRRrBK...',
    '....KBrrRRRRRRRRrrBK....',
    '....KBrrrRRRRRRrrrBK....',
    '.....KBrrrrrrrrrrBK.....',
    '.....KBrrrrrrrrrrBK.....',
    '......KBrrrrrrrrBK......',
    '......KBrrrrrrrrBK......',
    '.......KBrrrrrrBK.......',
    '.......KBrrrrrrBK.......',
    '........KBrrrrBK........',
    '........KBrrrrBK........',
    '.........KBrrBK.........',
    '.........KBBBBK.........',
    '..........KKKK..........',
];

/** Brócolis — sólido, desviar. */
const BROCCOLI = [
    '...KKKKK...KKKK...KKKKK.',
    '..KGGGGGKKKGGGGKKKGGGGGK',
    '.KGLLGGGGKGLLGGGGLLGGGGK',
    'KGLLLLGGGGGLLLGGGLLLLGGG',
    'KGLLLGGGGGGGGGGGGGLLGGGG',
    'KGGGGGGgGGGGGGgGGGGGGGGG',
    'KGGgGGGGGGGGGGGGGGgGGgGG',
    '.KGGGGGGgGGGGgGGGGGGGGGK',
    '.KgGGGGGGGGGGGGGGGGgGGgK',
    '..KggGGGGgGGGGgGGGGgggK.',
    '..KgggGGGGGGGGGGGGggggK.',
    '...KgggggGGGGGGggggggK..',
    '....KKgggggggggggggKK...',
    '......KKKSSSSSSSKKK.....',
    '....KKSSKSSSSSSSKSSKK...',
    '...KSSKSSSSSSSSSSSKSSK..',
    '..KSSKSSSSSSSSSSSSSKSSK.',
    '..KSKSSSSSSSSSSSSSSKSK..',
    '.KSKSSSSSSSSSSSSSSSSKSK.',
    '.KSKSSSSSSSSSSSSSSSSKSK.',
    'KSKSSSSSSSSSSSSSSSSSSKSK',
    'KSKSSSSSSSSSSSSSSSSSSKSK',
    'KSKSSSSSSSSSSSSSSSSSSKSK',
    'KSKSSSSSSSSSSSSSSSSSSKSK',
    'KSKSSSSSSSSSSSSSSSSSSKSK',
    'KSSSSSSSSSSSSSSSSSSSSSSK',
    'KSSSSSSSSSSSSSSSSSSSSSSK',
    'KKKKKKKKKKKKKKKKKKKKKKKK',
];

/** Bolo de comida mastigada — sólido, desviar. */
const BOLUS = [
    '.......KKKKKKKKKK.......',
    '.....KKOOOOOOOOOOKK.....',
    '...KKOOYYOOOOOOYYOOKK...',
    '..KOOYYYYOOOOOOYYYYOOK..',
    '.KOYYYYYOOONNOOYYYYYYOK.',
    'KOYYYYYOOONNNNOOYYYYYOKO',
    'KOOYYYOOONNNNNNOOOYYOOKO',
    'KOOOONNNNOOOOOOOONNOOOOK',
    'KONNNNNNOOGGOOOONNNNOOOK',
    'KONNNNOOGGGGGOOONNNNOOOK',
    '.KOONOOGGGGGGGGOONNOOOK.',
    '.KOOOOGGLLGGGGGOOOOOKK..',
    '..KOOOGGLLLLGGGOOOOOK...',
    '..KOOOGGLLLLGGGOOOOOK...',
    '...KOOOGGLLGGGOOOOOK....',
    '...KOOOOOGGGGOOOOOOK....',
    '....KOOOOOOOOOOOOOK.....',
    '....KnnOOOOOOOOOOnnK....',
    '.....KnnnOOOOOOnnnK.....',
    '.....KnnnnnOOnnnnnK.....',
    '......KnnnnnnnnnnK......',
    '......KnnnnnnnnnnK......',
    '.......KnnnnnnnnK.......',
    '.......KnnnnnnnnK.......',
    '........KnnnnnnK........',
    '........KnnnnnnK........',
    '.........KnnnnK.........',
    '..........KKKK..........',
];

/** Onda de suco — líquido baixo, pular ou desviar. */
const JUICE = [
    'KFFK....KFFK....KFFK....',
    'KFFFFKKKFFFFKKKFFFFKKKFF',
    'KJJJJJJJJJJJJJJJJJJJJJJJ',
    'KJWWJJJJJJJJJJJJWWJJJJJJ',
    'KJJJJJJJWWJJJJJJJJJJJJJJ',
    'KJJJJJJJJJJJJJJJJWWJJJJJ',
    'KjjJJJJJJJJJJJJJJJJJJjjJ',
    'KjjjJJJJJJJJJJJJJJJJjjjJ',
    'KjjjjjjjjjjjjjjjjjjjjjjJ',
    'KKKKKKKKKKKKKKKKKKKKKKKK',
];

/** Onda de água — líquido baixo, pular ou desviar. */
const WATER = [
    'KFFK....KFFK....KFFK....',
    'KFFFFKKKFFFFKKKFFFFKKKFF',
    'KCCCCCCCCCCCCCCCCCCCCCCC',
    'KCWWCCCCCCCCCCCCWWCCCCCC',
    'KCCCCCCCWWCCCCCCCCCCCCCC',
    'KCCCCCCCCCCCCCCCCWWCCCCC',
    'KccCCCCCCCCCCCCCCCCCCccC',
    'KcccCCCCCCCCCCCCCCCCcccC',
    'KccccccccccccccccccccccC',
    'KKKKKKKKKKKKKKKKKKKKKKKK',
];

/** Onda de refrigerante — líquido baixo, pular ou desviar. */
const SODA = [
    'KFFK....KFFK....KFFK....',
    'KFFFFKKKFFFFKKKFFFFKKKFF',
    'KVVVVVVVVVVVVVVVVVVVVVVV',
    'KVWWVVVVVVVVVVVVWWVVVVVV',
    'KVVVVVVVWWVVVVVVVVVVVVVV',
    'KVVVVVVVVVVVVVVVVWWVVVVV',
    'KvVVVVVVVVVVVVVVVVVVVVvV',
    'KvvvVVVVVVVVVVVVVVVVvvvV',
    'KvvvvvvvvvvvvvvvvvvvvvvV',
    'KKKKKKKKKKKKKKKKKKKKKKKK',
];

export const INCOMING_FOOD_MAPS = {
    meat: { w: 24, h: 28, rows: MEAT, spriteW: 1.64, spriteH: 1.95, palette: INCOMING_FOOD_PALETTE },
    broccoli: { w: 24, h: 28, rows: BROCCOLI, spriteW: 1.64, spriteH: 1.95, palette: INCOMING_FOOD_PALETTE },
    bolus: { w: 24, h: 28, rows: BOLUS, spriteW: 1.64, spriteH: 1.95, palette: INCOMING_FOOD_PALETTE },
    juice: { w: 24, h: 10, rows: JUICE, spriteW: 1.64, spriteH: 0.55, palette: INCOMING_FOOD_PALETTE },
    water: { w: 24, h: 10, rows: WATER, spriteW: 1.64, spriteH: 0.55, palette: INCOMING_FOOD_PALETTE },
    soda: { w: 24, h: 10, rows: SODA, spriteW: 1.64, spriteH: 0.55, palette: INCOMING_FOOD_PALETTE },
};

export const SOLID_VARIANTS = ['meat', 'broccoli', 'bolus'];
export const LIQUID_VARIANTS = ['juice', 'water', 'soda'];
