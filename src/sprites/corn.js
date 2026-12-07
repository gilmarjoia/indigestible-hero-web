/**
 * corn.js — Mapas de pixel art do personagem (dados em TEXTO)
 *
 * 1 caractere = 1 pixel; '.' = transparente. A paleta é resolvida em
 * tempo de execução (ver pixelData.js): os caracteres Y/L/O/D/K são
 * trocados pela paleta da skin (palette swap clássico de 16 bits, os
 * mesmos 5 campos de GAME_CONFIG.characters[].palette); os demais
 * caracteres usam as cores fixas de CORN_PALETTE.
 *
 * Base gerada a partir da arte pixel que já existia em
 * src/player/PixelArt.js (convertida de rects para strings) e revisada
 * à mão: contorno de 1 px, rosto, grãos e tufo. Os frames de animação
 * são a base com as linhas 44–55 substituídas pela tira do frame
 * (CORN_LOWER): corrida (3 frames, pés em posições diferentes), salto,
 * queda, deslize e morte (corpo achatado). Overlays da morte: estrelas
 * de tontura + olhos X (só na frente).
 *
 * Nenhum PNG é usado em runtime: as texturas são geradas a partir
 * destes dados (ver src/sprites/index.js).
 */

export const CORN_W = 48;
export const CORN_H = 56;

/** Linha onde começam as tiras inferiores dos frames. */
export const CORN_LOWER_Y = 44;

/** Paleta padrão do milho (cores fixas + as 5 que a skin troca). */
export const CORN_PALETTE = {
    'K': '#7A5200',
    'Y': '#FFD93B',
    'L': '#FFE98A',
    'O': '#F5A623',
    'D': '#D98E04',
    'G': '#66BB6A',
    'g': '#4E8A44',
    'W': '#FFFFFF',
    'w': '#D8D8D8',
    'B': '#1A1A1A',
    'P': '#FF9EBB',
    'M': '#5D4037',
    'S': '#4E342E',
    's': '#8D6E63',
    '*': '#FFD700'
};

/** Vista de costas (o que a câmera vê durante a corrida). */
export const CORN_BACK = [
    '......................GggG......................',
    '......................GggG......................',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '............KYYGggGYYYggggYYYGggGYYK............',
    '...........KYYYGggGYYYggggYYYGggGYYYK...........',
    '..........KYYYYYYYYYYYggggYYYYYYYYYYYK..........',
    '.........KYYYYYYYYYYYYYYYYYYYYYYYYYYYYK.........',
    '........KYLLLLLLLYLLLLLYLLLLLYLLLLLYLLLLL.......',
    '.......KYLLYOOOOOYDDDDDYOOOOOYDDDDDYOOOOO.......',
    '......KYLLYYOOOOOYDDDDDYOOOOOYDDDDDYOOOOOK......',
    '......KYLLYYOOOOOYDDDDDYOOOOOYDDDDDYOOOOOK......',
    '.....KYLLYYYOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYK.....',
    '.....KYLLYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYDDYK.....',
    '....KYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLDYK....',
    '....KYOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDDYK....',
    '...KYLOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDDDYK...',
    '...KYLOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDDDYK...',
    '...KYLOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDDDYK...',
    '...KYLLYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYDDYK...',
    '...KYLLLLLLYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLDDYK...',
    '...KYLDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODDYK...',
    '...KYLDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODDYK...',
    '...KYLDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODDYK...',
    '...KYLDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODDYK...',
    '...KYLLYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYDDYK...',
    '...KYLLLLLLYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLDDYK...',
    '...KYLOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDDDYK...',
    '...KYLOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDDDYK...',
    '...KYLOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDDDYK...',
    '...KYLOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDDDYK...',
    '...KYLLYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYDDYK...',
    '....KYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLDYK....',
    '....KYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODYK....',
    '....KYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODYK....',
    '....KYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODYK....',
    '.....KDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYK.....',
    '.....KYLLYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYDDYK.....',
    '......KYLLYYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLK......',
    '......KYLLYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDK......',
    '.......KYYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
    '........KYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
    '.........KYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
    '..........KYYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
    '...........KYYYYYYYYYYYYYYYYYYYYYYYYK...........',
    '............KYYYYYYYYYYYYYYYYYYYYYYK............',
    '.............KYYYYYYYYYYYYYYYYYYYYK.............',
    '...............KYYYYYYYYYYYYYYYYK...............',
    '.................KYYYYYYYYYYYYK.................',
    '...................KYYYYYYYYK...................',
    '.....................KYYYYK.....................',
    '.......................KK.......................',
];

/** Vista de frente (rosto — menu, game over, vitória). */
export const CORN_FRONT = [
    '......................GggG......................',
    '......................GggG......................',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '...............GggG...GggG...GggG...............',
    '............KYYGggGYYYggggYYYGggGYYK............',
    '...........KYYYGggGYYYggggYYYGggGYYYK...........',
    '..........KYYYYYYYYYYYggggYYYYYYYYYYYK..........',
    '.........KYYYYYYYYYYYYYYYYYYYYYYYYYYYYK.........',
    '........KYLLLLLLLYLLLLLYLLLLLYLLLLLYLLLLL.......',
    '.......KYLLYOOOOOYDDDDDYOOOOOYDDDDDYOOOOO.......',
    '......KYLLYYOOOOOYDDDDDYOOOOOYDDDDDYOOOOOK......',
    '......KYLLYYOOOOOYDDDDDYOOOOOYDDDDDYOOOOOK......',
    '.....KYLLYYYOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYK.....',
    '.....KYLLYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYDDYK.....',
    '....KYLLLLLYYYYYYYYYYYYYYYYYYYYYYYYYLLLLLDYK....',
    '....KYOOOOOYYYYYYYYYYYYYYYYYYYYYYYYYDDDDDDYK....',
    '...KYLOOOOOYYYYYYYYYYYYYYYYYYYYYYYYYDDDDDDDYK...',
    '...KYLOOOOOYwwwwwwYYYYYYYYYYYYwwwwwwDDDDDDDYK...',
    '...KYLOOOOOYWWWWWWYYYYYYYYYYYYWWWWWWDDDDDDDYK...',
    '...KYLLYYYYYWWWBBWYYYYYYYYYYYYWWWBBWYYYYYDDYK...',
    '...KYLLLLLLYWWBBBWYYYYYYYYYYYYWWBBBWLLLLLDDYK...',
    '...KYLDDDDDYWWBBBWYYYYYYYYYYYYWWBBBWOOOOODDYK...',
    '...KYLDDDDDYWWBBBWYYYYYYYYYYYYWWBBBWOOOOODDYK...',
    '...KYLDDDDDYWWBBBWYYYYYYYYYYYYWWBBBWOOOOODDYK...',
    '...KYLDDDDDYWWWWWWYYYYYYYYYYYYWWWWWWOOOOODDYK...',
    '...KYLLYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYDDYK...',
    '...KYLLLLLLYYYYYYYYYYYYYYYYYYYYYYYYYLLLLLDDYK...',
    '...KYLOOOPPPPYYYYYYYYYYYYYYYYYYYYYYPPPPDDDDYK...',
    '...KYLOOOPPPPYYYYYYMMYYYYYYMMYYYYYYPPPPDDDDYK...',
    '...KYLOOOPPPPYYYYYYYMMMMMMMMYYYYYYYPPPPDDDDYK...',
    '...KYLOOOOOYYYYYYYYYYMMMMMMYYYYYYYYYDDDDDDDYK...',
    '...KYLLYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYDDYK...',
    '....KYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLDYK....',
    '....KYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODYK....',
    '....KYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODYK....',
    '....KYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOODYK....',
    '.....KDDDDDYOOOOOYDDDDDYOOOOOYDDDDDYOOOOOYK.....',
    '.....KYLLYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYDDYK.....',
    '......KYLLYYLLLLLYLLLLLYLLLLLYLLLLLYLLLLLK......',
    '......KYLLYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDDK......',
    '.......KYYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
    '........KYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
    '.........KYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
    '..........KYYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
    '...........KYYYYYYYYYYYYYYYYYYYYYYYYK...........',
    '............KYYYYYYYYYYYYYYYYYYYYYYK............',
    '.............KYYYYYYYYYYYYYYYYYYYYK.............',
    '...............KYYYYYYYYYYYYYYYYK...............',
    '.................KYYYYYYYYYYYYK.................',
    '...................KYYYYYYYYK...................',
    '.....................KYYYYK.....................',
    '.......................KK.......................',
];

/** Tiras inferiores (linhas 44–55) por frame de animação. */
export const CORN_LOWER = {
    run0: [
        '.......KYYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '........KYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '.........KYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '..........KYYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
        '...........KYYYYYYYYYYYYYYYYYYYYYYYYK...........',
        '............KYYYYYYYYYYYYYYYYYYYYYYK............',
        '.............KYYYYYYYYYYYYYYYYYYYYK.............',
        '...............SSSSSSSSYYSSSSSSSS...............',
        '...............SSSSSSSSYYSSSSSSSS...............',
        '...............SSSSSSSSYYSSSSSSSS...............',
        '...............SSSSSSSSYYSSSSSSSS...............',
        '...............ssssssssKKssssssss...............',
    ],
    run1: [
        '.......KYYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '........KYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '.........KYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '..........KYYYYYYYYYYYYYYYYSSSSSSSSYYK..........',
        '...........KYYYYYYYYYYYYYYYSSSSSSSSYK...........',
        '............KYYYYYYYYYYYYYYSSSSSSSSK............',
        '.............KYYYYYYYYYYYYYssssssss.............',
        '...............SSSSSSSSYYYYYYYYYK...............',
        '...............SSSSSSSSYYYYYYYK.................',
        '...............SSSSSSSSYYYYYK...................',
        '...............SSSSSSSSYYYK.....................',
        '...............ssssssssKK.......................',
    ],
    run2: [
        '.......KYYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '........KYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '.........KYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '..........KYYSSSSSSSSYYYYYYYYYYYYYYYYK..........',
        '...........KYSSSSSSSSYYYYYYYYYYYYYYYK...........',
        '............KSSSSSSSSYYYYYYYYYYYYYYK............',
        '.............ssssssssYYYYYYYYYYYYYK.............',
        '...............KYYYYYYYYYSSSSSSSS...............',
        '.................KYYYYYYYSSSSSSSS...............',
        '...................KYYYYYSSSSSSSS...............',
        '.....................KYYYSSSSSSSS...............',
        '.......................KKssssssss...............',
    ],
    jump: [
        '.......KYYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '........KYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '.........KYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '..........KYYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
        '...........KYYYYSSSSSSSYYSSSSSSSYYYYK...........',
        '............KYYYSSSSSSSYYSSSSSSSYYYK............',
        '.............KYYSSSSSSSYYSSSSSSSYYK.............',
        '...............KsssssssYYsssssssK...............',
        '.................KYYYYYYYYYYYYK.................',
        '...................KYYYYYYYYK...................',
        '.....................KYYYYK.....................',
        '.......................KK.......................',
    ],
    fall: [
        '.......KYYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '........KYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '.........KYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '..........KYYYYSSSSSSSYYYYYYYYYYYYYYYK..........',
        '...........KYYYSSSSSSSYYYYYYYYYYYYYYK...........',
        '............KYYSSSSSSSYYYYYYYYYYYYYK............',
        '.............KYsssssssYYYYSSSSSSSYK.............',
        '...............KYYYYYYYYYYSSSSSSS...............',
        '.................KYYYYYYYYSSSSSSS...............',
        '...................KYYYYYYsssssss...............',
        '.....................KYYYYK.....................',
        '.......................KK.......................',
    ],
    slide: [
        '.......KYYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '........KYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '.........KYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '..........KYYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
        '...........KYYYYYYYYYYYYYYYYYYYYYYYYK...........',
        '............KYYYYYYYYYYYYYYYYYYYYYYK............',
        '.............KYYYYYYYYYYYYYYYYYYYYK.............',
        '...............KYYYYYYYYYYYYYYYYK...............',
        '.............SSSSSSSSYYYYYYSSSSSSSS...w.........',
        '........w....SSSSSSSSYYYYYYSSSSSSSS.......w.....',
        '......w......SSSSSSSSKYYYYKSSSSSSSS.....w.......',
        '..........w..ssssssss..KK..ssssssss.............',
    ],
    dead: [
        '.......KYYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '........KYYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '.........KYYDDDDDYOOOOOYDDDDDYOOOOOYDDDDD.......',
        '..........KYYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
        '...........KYYYYYYYYYYYYYYYYYYYYYYYYK...........',
        '............KYYYYYYYYYYYYYYYYYYYYYYK............',
        '............KKKKKKKKKKKKKKKKKKKKKKKKK...........',
        '...........KYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
        '...........KYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
        '...........KYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
        '...........KYYYYYYYYYYYYYYYYYYYYYYYYYK..........',
        '...........KKKKKKKKKKKKKKKKKKKKKKKKKKK..........',
    ],
};

/** Estrelas de tontura da morte (as duas vistas). */
export const DEAD_STARS = [{"x":9,"y":4,"ch":"*"},{"x":10,"y":3,"ch":"*"},{"x":11,"y":4,"ch":"*"},{"x":10,"y":5,"ch":"*"},{"x":37,"y":4,"ch":"*"},{"x":38,"y":3,"ch":"*"},{"x":39,"y":4,"ch":"*"},{"x":38,"y":5,"ch":"*"}];

/** Olhos X da morte (só na vista frontal). */
export const DEAD_EYES = [{"x":13,"y":22,"ch":"W"},{"x":14,"y":22,"ch":"W"},{"x":15,"y":22,"ch":"W"},{"x":16,"y":22,"ch":"W"},{"x":17,"y":22,"ch":"W"},{"x":13,"y":23,"ch":"W"},{"x":14,"y":23,"ch":"W"},{"x":15,"y":23,"ch":"W"},{"x":16,"y":23,"ch":"W"},{"x":17,"y":23,"ch":"W"},{"x":13,"y":24,"ch":"W"},{"x":14,"y":24,"ch":"W"},{"x":15,"y":24,"ch":"W"},{"x":16,"y":24,"ch":"W"},{"x":17,"y":24,"ch":"W"},{"x":13,"y":25,"ch":"W"},{"x":14,"y":25,"ch":"W"},{"x":15,"y":25,"ch":"W"},{"x":16,"y":25,"ch":"W"},{"x":17,"y":25,"ch":"W"},{"x":13,"y":26,"ch":"W"},{"x":14,"y":26,"ch":"W"},{"x":15,"y":26,"ch":"W"},{"x":16,"y":26,"ch":"W"},{"x":17,"y":26,"ch":"W"},{"x":13,"y":27,"ch":"W"},{"x":14,"y":27,"ch":"W"},{"x":15,"y":27,"ch":"W"},{"x":16,"y":27,"ch":"W"},{"x":17,"y":27,"ch":"W"},{"x":13,"y":22,"ch":"B"},{"x":13,"y":26,"ch":"B"},{"x":14,"y":23,"ch":"B"},{"x":14,"y":25,"ch":"B"},{"x":15,"y":24,"ch":"B"},{"x":15,"y":24,"ch":"B"},{"x":16,"y":25,"ch":"B"},{"x":16,"y":23,"ch":"B"},{"x":17,"y":26,"ch":"B"},{"x":17,"y":22,"ch":"B"},{"x":31,"y":22,"ch":"W"},{"x":32,"y":22,"ch":"W"},{"x":33,"y":22,"ch":"W"},{"x":34,"y":22,"ch":"W"},{"x":35,"y":22,"ch":"W"},{"x":31,"y":23,"ch":"W"},{"x":32,"y":23,"ch":"W"},{"x":33,"y":23,"ch":"W"},{"x":34,"y":23,"ch":"W"},{"x":35,"y":23,"ch":"W"},{"x":31,"y":24,"ch":"W"},{"x":32,"y":24,"ch":"W"},{"x":33,"y":24,"ch":"W"},{"x":34,"y":24,"ch":"W"},{"x":35,"y":24,"ch":"W"},{"x":31,"y":25,"ch":"W"},{"x":32,"y":25,"ch":"W"},{"x":33,"y":25,"ch":"W"},{"x":34,"y":25,"ch":"W"},{"x":35,"y":25,"ch":"W"},{"x":31,"y":26,"ch":"W"},{"x":32,"y":26,"ch":"W"},{"x":33,"y":26,"ch":"W"},{"x":34,"y":26,"ch":"W"},{"x":35,"y":26,"ch":"W"},{"x":31,"y":27,"ch":"W"},{"x":32,"y":27,"ch":"W"},{"x":33,"y":27,"ch":"W"},{"x":34,"y":27,"ch":"W"},{"x":35,"y":27,"ch":"W"},{"x":31,"y":22,"ch":"B"},{"x":31,"y":26,"ch":"B"},{"x":32,"y":23,"ch":"B"},{"x":32,"y":25,"ch":"B"},{"x":33,"y":24,"ch":"B"},{"x":33,"y":24,"ch":"B"},{"x":34,"y":25,"ch":"B"},{"x":34,"y":23,"ch":"B"},{"x":35,"y":26,"ch":"B"},{"x":35,"y":22,"ch":"B"}];
