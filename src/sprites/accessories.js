/**
 * accessories.js — Acessórios em pixel art (dados em TEXTO)
 *
 * Cada acessório é um mapa pequeno recortado no seu bounding box, com
 * posição (x, y) no grid 48×56 do grão de milho e uma versão por vista
 * (front/back — null quando não aparece naquela vista). Os mapas foram
 * convertidos dos rects do antigo PixelArt.js para strings e revisados
 * à mão. As cores são fixas (ACCESSORY_PALETTE) — não fazem palette
 * swap com a skin.
 *
 * Formato: { front: { x, y, rows } | null, back: ... }
 * '.' = transparente; as cores vivem em ACCESSORY_PALETTE.
 */

export const ACCESSORY_PALETTE = {
    '5': '#555555',
    'B': '#1A1A1A',
    'R': '#D32F2F',
    'r': '#FF6659',
    'd': '#B71C1C',
    'W': '#FFFFFF',
    'V': '#222831',
    'C': '#00E5FF',
    'v': '#78909C',
    'H': '#6D4C41',
    'h': '#8D6E63',
    'S': '#4E342E',
    'A': '#FFD700',
    'a': '#B8860B',
    'U': '#1E88E5',
    'u': '#64B5F6',
    'n': '#0D47A1',
    'w': '#E0E0E0'
};

export const ACCESSORIES = {
    'sunglasses': {
        'front': {
            'x': 13,
            'y': 21,
            'rows': [
                'BBBBBBBBBB..BBBBBBBBBB',
                'B555BBBBBB..B555BBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBB..BBBBBBBBBB',
                'BBBBBBBBBB..BBBBBBBBBB'
            ]
        },
        'back': {
            'x': 10,
            'y': 21,
            'rows': [
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBB'
            ]
        }
    },
    'bandana_red': {
        'front': {
            'x': 8,
            'y': 11,
            'rows': [
                'rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                '..RRRR..........................',
                '..RRRR..........................'
            ]
        },
        'back': {
            'x': 8,
            'y': 11,
            'rows': [
                'rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                '..RRRR....RRRR....dddd..........',
                '..RRRR....RRRR....dddd..........',
                '..........RRRR....dddd..........',
                '..........RRRR....dddd..........',
                '..........RRRR....dddd..........',
                '..........RRRR..................'
            ]
        }
    },
    'pirate_hat': {
        'front': {
            'x': 6,
            'y': 4,
            'rows': [
                '......555555555555555555555555......',
                '......555555555555555555555555......',
                '......BBBBBBBBBBBBBBBBBBBBBBBB......',
                '......BBBBBBBBBBBWWBBBBBBBBBBB......',
                '......BBBBBBBBBBWWWWBBBBBBBBBB......',
                '......BBBBBBBBBBWBBWBBBBBBBBBB......',
                '......BBBBBBBBBBBBBBBBBBBBBBBB......',
                '......BBBBBBBBBBBBBBBBBBBBBBBB......',
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
                '....................................',
                '....................................',
                '....................................',
                '....................................',
                '....BBBBBBBBBBBBBBBBBBBBBBBBBB......',
                '....................................',
                '.......................BBBBBBB......',
                '.......................BBBBBBB......',
                '.......................BBBBBBB......',
                '.......................BBBBBBB......',
                '.......................BBBBBBB......',
                '.......................BBBBBBB......',
                '.......................BBBBBBB......'
            ]
        },
        'back': {
            'x': 6,
            'y': 4,
            'rows': [
                '......555555555555555555555555......',
                '......555555555555555555555555......',
                '......BBBBBBBBBBBBBBBBBBBBBBBB......',
                '......BBBBBBBBBBBWWBBBBBBBBBBB......',
                '......BBBBBBBBBBWWWWBBBBBBBBBB......',
                '......BBBBBBBBBBWBBWBBBBBBBBBB......',
                '......BBBBBBBBBBBBBBBBBBBBBBBB......',
                '......BBBBBBBBBBBBBBBBBBBBBBBB......',
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB'
            ]
        }
    },
    'robot_visor': {
        'front': {
            'x': 11,
            'y': 21,
            'rows': [
                'VVVVVVVVVVVVVVVVVVVVVVVVVV',
                'VVVVVVVVVVVCCCCVVVVVVVVVVV',
                'VVVVVVVVVVVCWWCVVVVVVVVVVV',
                'VVVVVVVVVVVCWWCVVVVVVVVVVV',
                'VVVVVVVVVVVCCCCVVVVVVVVVVV',
                'VVVVVVVVVVVVVVVVVVVVVVVVVV'
            ]
        },
        'back': {
            'x': 6,
            'y': 24,
            'rows': [
                'vvvv............................vvvv',
                'vvvv............................vvvv',
                'vvvv............................vvvv',
                'vvvv............................vvvv',
                'vvvv............................vvvv',
                'vvvv............................vvvv',
                'vvvv............................vvvv',
                'vvvv............................vvvv',
                'vvvv............................vvvv',
                'vvvv............................vvvv'
            ]
        }
    },
    'ninja_mask': {
        'front': {
            'x': 8,
            'y': 11,
            'rows': [
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '................................',
                '....555555555555555555555555....',
                '....BBBBBBBBBBBBBBBBBBBBBBBB....',
                '....BBBBBBBBBBBBBBBBBBBBBBBB....',
                '....BBBBBBBBBBBBBBBBBBBBBBBB....',
                '....BBBBBBBBBBBBBBBBBBBBBBBB....',
                '....BBBBBBBBBBBBBBBBBBBBBBBB....',
                '....BBBBBBBBBBBBBBBBBBBBBBBB....',
                '....BBBBBBBBBBBBBBBBBBBBBBBB....'
            ]
        },
        'back': {
            'x': 8,
            'y': 11,
            'rows': [
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                '..........RRR......ddd..........',
                '..........RRR......ddd..........',
                '..........RRR......ddd..........',
                '..........RRR......ddd..........',
                '..........RRR......ddd..........',
                '..........RRR......ddd..........',
                '..........RRR...................'
            ]
        }
    },
    'hat': {
        'front': {
            'x': 5,
            'y': 3,
            'rows': [
                '.........hhhhhhhhhhhhhhhhhhhh.........',
                '.........hhhhhhhhhhhhhhhhhhhh.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                '.........SSSSSSSSSSSSSSSSSSSS.........',
                '.........SSSSSSSSSSSSSSSSSSSS.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                'HHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHH',
                'HHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHH',
                'HHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHH'
            ]
        },
        'back': {
            'x': 5,
            'y': 3,
            'rows': [
                '.........hhhhhhhhhhhhhhhhhhhh.........',
                '.........hhhhhhhhhhhhhhhhhhhh.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                '.........SSSSSSSSSSSSSSSSSSSS.........',
                '.........SSSSSSSSSSSSSSSSSSSS.........',
                '.........HHHHHHHHHHHHHHHHHHHH.........',
                'HHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHH',
                'HHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHH',
                'HHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHH'
            ]
        }
    },
    'cap': {
        'front': {
            'x': 10,
            'y': 4,
            'rows': [
                'rrrrrrrrrrrrrrrrrrrrrrrrrrrr',
                'rrrrrrrrrrrrrrrrrrrrrrrrrrrr',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRWWWWWWWWWWWWWWWWWWWWWWWWRR',
                '..WWWWWWWWWWWWWWWWWWWWWWWW..',
                '..WWWWWWWWWWWWWWWWWWWWWWWW..'
            ]
        },
        'back': {
            'x': 10,
            'y': 4,
            'rows': [
                'rrrrrrrrrrrrrrrrrrrrrrrrrrrr',
                'rrrrrrrrrrrrrrrrrrrrrrrrrrrr',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRRRR'
            ]
        }
    },
    'crown': {
        'front': {
            'x': 11,
            'y': 0,
            'rows': [
                '.......AAAA....AAAA.......',
                '.......AAAA....AAAA.......',
                'AAAA...AAAA....AAAA...AAAA',
                'AAAA...AAAA....AAAA...AAAA',
                'AAAA...AAAA....AAAA...AAAA',
                'AAAA...AAAA....AAAA...AAAA',
                'AAAAAAAAAAAAAAAAAAAAAAAAAA',
                'AAAAAAAAAAAAAAAAAAAAAAAAAA',
                'AAAAAAARRRRAAAAUUUUAAAAAAA',
                'AAAAAAARRRRAAAAUUUUAAAAAAA',
                'AAAAAAARRRRAAAAUUUUAAAAAAA',
                'AAAAAAAAAAAAAAAAAAAAAAAAAA',
                'AAAAAAAAAAAAAAAAAAAAAAAAAA'
            ]
        },
        'back': {
            'x': 11,
            'y': 0,
            'rows': [
                '.......AAAA....AAAA.......',
                '.......AAAA....AAAA.......',
                'AAAA...AAAA....AAAA...AAAA',
                'AAAA...AAAA....AAAA...AAAA',
                'AAAA...AAAA....AAAA...AAAA',
                'AAAA...AAAA....AAAA...AAAA',
                'AAAAAAAAAAAAAAAAAAAAAAAAAA',
                'AAAAAAAAAAAAAAAAAAAAAAAAAA',
                'AAAAAAARRRRAAAAUUUUAAAAAAA',
                'AAAAAAARRRRAAAAUUUUAAAAAAA',
                'AAAAAAARRRRAAAAUUUUAAAAAAA',
                'AAAAAAAAAAAAAAAAAAAAAAAAAA',
                'AAAAAAAAAAAAAAAAAAAAAAAAAA'
            ]
        }
    },
    'glasses': {
        'front': {
            'x': 13,
            'y': 21,
            'rows': [
                'BBBBBBBBBB..BBBBBBBBBB',
                'B555BBBBBB..B555BBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBB..BBBBBBBBBB',
                'BBBBBBBBBB..BBBBBBBBBB'
            ]
        },
        'back': {
            'x': 10,
            'y': 21,
            'rows': [
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBB',
                'BBBBBBBBBBBBBBBBBBBBBBBBBBBB'
            ]
        }
    },
    'mask': {
        'front': {
            'x': 11,
            'y': 21,
            'rows': [
                'RRRRRRRRRRRRRRRRRRRRRRRRRR',
                'RRRWWWWRRRRRRRRRRRRWWWWRRR',
                'RRRWWWWRRRRRRRRRRRRWWWWRRR',
                'RRRWWWWRRRRRRRRRRRRWWWWRRR',
                'RRRRRRRRRRRRRRRRRRRRRRRRRR'
            ]
        },
        'back': {
            'x': 8,
            'y': 22,
            'rows': [
                'RRRR........................RRRR',
                'RRRR........................RRRR',
                'RRRR........................RRRR'
            ]
        }
    },
    'bandana': {
        'front': {
            'x': 8,
            'y': 11,
            'rows': [
                'uuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu',
                'UUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU',
                'UUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU',
                'UUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU',
                'UUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU'
            ]
        },
        'back': {
            'x': 8,
            'y': 11,
            'rows': [
                'uuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu',
                'UUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU',
                'UUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU',
                'UUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU',
                'UUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU',
                '..........UUUU....nnnn..........',
                '..........UUUU....nnnn..........',
                '..........UUUU....nnnn..........',
                '..........UUUU....nnnn..........',
                '..........UUUU....nnnn..........',
                '..........UUUU..................'
            ]
        }
    },
    'backpack': {
        'front': {
            'x': 4,
            'y': 24,
            'rows': [
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh',
                'hhh..................................hhh'
            ]
        },
        'back': {
            'x': 17,
            'y': 24,
            'rows': [
                'HHHHHHHHHHHHHH',
                'HHHHHHHHHHHHHH',
                'HHHHHHHHHHHHHH',
                'hhhhhhhhhhhhhh',
                'hhhhhhhhhhhhhh',
                'hhhhhhhhhhhhhh',
                'hhhhhhhhhhhhhh',
                'hhhhhhhhhhhhhh',
                'hhhhSSSSSShhhh',
                'hhhhSSSSSShhhh',
                'hhhhSSSSSShhhh',
                'hhhhSSSSSShhhh',
                'hhhhSSSSSShhhh',
                'hhhhSSSSSShhhh',
                'hhhhSSSSSShhhh',
                'hhhhSSSSSShhhh',
                'hhhhhhhhhhhhhh',
                'hhhhhhhhhhhhhh',
                'HHHHHHHHHHHHHH',
                'HHHHHHHHHHHHHH'
            ]
        }
    },
    'cape': {
        'front': {
            'x': 2,
            'y': 20,
            'rows': [
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR',
                'RRRRR..................................RRRRR'
            ]
        },
        'back': {
            'x': 2,
            'y': 20,
            'rows': [
                '.........dddddddRRRRRRRRRRRRRRRRRRR.........',
                '.........dddddddRRRRRRRRRRRRRRRRRRR.........',
                '.........dddddddRRRRRRRRRRRRRRRRRRR.........',
                '........ddddddddRRRRRRRRRRRRRRRRRRRR........',
                '........ddddddddRRRRRRRRRRRRRRRRRRRR........',
                '........ddddddddRRRRRRRRRRRRRRRRRRRR........',
                '.......dddddddddRRRRRRRRRRRRRRRRRRRRR.......',
                '.......dddddddddRRRRRRRRRRRRRRRRRRRRR.......',
                '.......dddddddddRRRRRRRRRRRRRRRRRRRRR.......',
                '......ddddddddddRRRRRRRRRRRRRRRRRRRRRR......',
                '......ddddddddddRRRRRRRRRRRRRRRRRRRRRR......',
                '......ddddddddddRRRRRRRRRRRRRRRRRRRRRR......',
                '.....dddddddddddRRRRRRRRRRRRRRRRRRRRRRR.....',
                '.....dddddddddddRRRRRRRRRRRRRRRRRRRRRRR.....',
                '.....dddddddddddRRRRRRRRRRRRRRRRRRRRRRR.....',
                '....ddddddddddddRRRRRRRRRRRRRRRRRRRRRRRR....',
                '....ddddddddddddRRRRRRRRRRRRRRRRRRRRRRRR....',
                '....ddddddddddddRRRRRRRRRRRRRRRRRRRRRRRR....',
                '...dddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRR...',
                '...dddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRR...',
                '..ddddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRRR..',
                '..ddddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRRR..',
                '..ddddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRRR..',
                '.dddddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRRRR.',
                '.dddddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRRRR.',
                '.dddddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRRRR.',
                'ddddddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRRRRR',
                '..ddddddddddddddRRRRRRRRRRRRRRRRRRRRRRRRRR..',
                '....ddddddddddddRRRRRRRRRRRRRRRRRRRRRRRR....',
                '.....dddddddddddRRRRRRRRRRRRRRRRRRRRRRR.....'
            ]
        }
    },
    'chain': {
        'front': {
            'x': 14,
            'y': 38,
            'rows': [
                'AAAAAAAAAAAAAAAAAAAA',
                'AAAAAAAAAAAAAAAAAAAA',
                'AAAAAAAAAAAAAAAAAAAA',
                '..AAAAAAAAAAAAAAAA..',
                '..AAAAAAAAAAAAAAAA..',
                '........AAAA........',
                '........AAAA........',
                '........AAAA........',
                '........AAAA........'
            ]
        },
        'back': {
            'x': 14,
            'y': 38,
            'rows': [
                'aaaaaaaaaaaaaaaaaaaa',
                'aaaaaaaaaaaaaaaaaaaa'
            ]
        }
    },
    'wings': {
        'front': {
            'x': 0,
            'y': 20,
            'rows': [
                'WWWWWW....................................WWWWWW',
                'WWWWWWW..................................WWWWWWW',
                'WwwwwwW..................................WwwwwwW',
                'WwwwwwwW................................WwwwwwwW',
                'WWWWWWWW................................WWWWWWWW',
                'WWWWWWWW................................WWWWWWWW',
                'WWWWWWW..................................WWWWWWW',
                'WwwwwwW..................................WwwwwwW',
                'WwwwwW....................................WwwwwW',
                'WWWWWW....................................WWWWWW',
                'WWWWW......................................WWWWW',
                'WWWWW......................................WWWWW'
            ]
        },
        'back': {
            'x': 0,
            'y': 20,
            'rows': [
                'WWWWWW....................................WWWWWW',
                'WWWWWWW..................................WWWWWWW',
                'WwwwwwW..................................WwwwwwW',
                'WwwwwwwW................................WwwwwwwW',
                'WWWWWWWW................................WWWWWWWW',
                'WWWWWWWW................................WWWWWWWW',
                'WWWWWWW..................................WWWWWWW',
                'WwwwwwW..................................WwwwwwW',
                'WwwwwW....................................WwwwwW',
                'WWWWWW....................................WWWWWW',
                'WWWWW......................................WWWWW',
                'WWWWW......................................WWWWW'
            ]
        }
    },
    'horns': {
        'front': {
            'x': 10,
            'y': 2,
            'rows': [
                'RrrrR..................RrrrR',
                'RrrrR..................RrrrR',
                'RrrrR..................RrrrR',
                'RrrrR..................RrrrR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR'
            ]
        },
        'back': {
            'x': 10,
            'y': 2,
            'rows': [
                'RrrrR..................RrrrR',
                'RrrrR..................RrrrR',
                'RrrrR..................RrrrR',
                'RrrrR..................RrrrR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR',
                'RRRRR..................RRRRR'
            ]
        }
    },
    'headphones': {
        'front': {
            'x': 5,
            'y': 8,
            'rows': [
                '...BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...',
                '...BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...',
                '...BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...',
                '......................................',
                '......................................',
                '......................................',
                '......................................',
                '......................................',
                '......................................',
                '......................................',
                'BBBBBB..........................BBBBBB',
                'BBBBBB..........................BBBBBB',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'BBBBBB..........................BBBBBB',
                'BBBBBB..........................BBBBBB'
            ]
        },
        'back': {
            'x': 5,
            'y': 8,
            'rows': [
                '...BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...',
                '...BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...',
                '...BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...',
                '......................................',
                '......................................',
                '......................................',
                '......................................',
                '......................................',
                '......................................',
                '......................................',
                'BBBBBB..........................BBBBBB',
                'BBBBBB..........................BBBBBB',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'B5555B..........................B5555B',
                'BBBBBB..........................BBBBBB',
                'BBBBBB..........................BBBBBB'
            ]
        }
    }
};
