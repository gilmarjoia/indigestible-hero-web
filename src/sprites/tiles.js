/**
 * tiles.js — Tiles de pixel art do cenário (dados em TEXTO)
 *
 * Dois padrões 32×32 repetíveis, desenhados como mapas de strings
 * (1 caractere = 1 pixel):
 *  - FLOOR_TILE: chão de tecido — manchas + estrias horizontais
 *    (dobras) + pontinhos de acento da cor do bioma.
 *  - WALL_TILE: parede do túnel — fibras musculares verticais com
 *    ondulação + manchas + pontinhos de acento.
 * A cor vem da paleta do bioma (BIOME_TILE_PALETTES — mesmo padrão,
 * cores trocadas, como o palette swap de 16 bits). As texturas são
 * geradas em runtime (ver src/sprites/index.js) com RepeatWrapping e
 * NearestFilter.
 */

export const TILE_W = 32;
export const TILE_H = 32;

export const FLOOR_TILE = [
    'BBBBBBBBBBBABBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBLLLBBBBBBABBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBAABBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBAABBBBBBBB',
    'BBDBDDDBBDDBBBBDDDBDDBBDDBDDDDDB',
    'DBDBBBDBBBBBDDDBDBDDBBBDBBDBBBBB',
    'BBBBBBBBBBBABBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBABBBBBBAA',
    'BBBAABBBBBBBBBBBBBBBBBBBBBBBDDBB',
    'BBBBBBBBBBBBBBBBBBBDDDBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBDDDBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBDDDBBDDBBLLBBBBB',
    'BBBBBBBBBBBBBBBBDDDBBBBBBLLBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBAABBB',
    'BBBBBBBBBDDDBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBDDDBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBLLBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBDDDBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBDBDDDBDDDDBBDBBBDDBDDDDDBDDBD',
    'DBBBBBDBDDLLBBBBBBBBDBDDBBBBLLDB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBLLBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBABBBBBBBLLLBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
];

export const WALL_TILE = [
    'BBDBBBBBDBBBBBBDBBBBDBBBBBDBBBBB',
    'BBDBBBBBDBABBBBDBBBBDBBLBBDBBBBB',
    'BBBDBBBBBDBBBBBBDBBBBDBABBBDBBBB',
    'BBBDBBBBBDBBBBBBDBBBBDBBBBBDBBBB',
    'BBBDBBBBBDBBBBBBDBBBBDBBBBBDBBBB',
    'BBBDBBBBBDBBBBBBDBBBBDBBBBBDBBBB',
    'BBBBDBBBBBDBBBBBDBBBBBDBBBBBDBBB',
    'BBBBDBBBBBDBBBBBDBBBBBDBBBBBDBBB',
    'BBLBDDBBBBDBBBBBDBBBBBDBBBBBDBBB',
    'BBBBDBBBBBDBBBBDBBBBBBDLBBBBDBBB',
    'BBBBDBBBBBDBBBBDBBBBBBDBBBBBDBBB',
    'BBBBDBBBBBDBBBBDBBBBBBDBBBBBDBBB',
    'BBBBDBDDBBDBBBBDBBBBBBDBBBBBDBBB',
    'BBBDBBBBBDBBBBDBBBBBADBBBBBDBBBB',
    'BBBDBBBDDDBBBBDBBBBBBDBBBBBDBBBB',
    'BBBDBBBBBDBBBBLBBBBBBDBBBBBDBBBB',
    'ABDBBBBBDBBBBBDBBBBBDBBBBBDBBBBB',
    'BBDBBBBBDBBBBBDBBBBBDBBBBBDBBBBB',
    'BBDBBBBBDBBBBBDBBBBBDBBBBBDBBBBB',
    'BBDBBDDBDBBBBBDDBBBBDBBBBBDBBBBB',
    'BBDBBDBBDBBBBBDDBBBBABBBBBDBBBLB',
    'BBDBBBBBDBBBBBBDBABBDBBBBBDBBBBB',
    'BBABBBBBDBBBBBBDBBBBDBBBBBDBBBBB',
    'BBBDBBBBBDBBBBBBDBBBBDBBBBBDBBBB',
    'BBBDBBBBBDBBBBBBDBBBBDBBBBBDBBBB',
    'BBBDBBBBBDBBBBBBDBBBBDBBBBBDBBBB',
    'BBBDBBBBBDBBBBBBDBBBBDBBBBBDBBBB',
    'BBBBDBBBBBDBBBBBDBBBBLDBBBBBDBBB',
    'BBBBDDDBBBDBBBBBDBBBLBDBBBBBDBLB',
    'BBBBDBBBBBDBBBBBDBBBBBDBBBBBDBBB',
    'BBBBDBBBBBDBBBBDBBBBABDBBBBBDBBB',
    'BBBLDBBBBBDBBBBDBBBBBBDBBBBBDBBB',
];

export const BIOME_TILE_PALETTES = {
    'boca': {
        'floor': {
            'B': '#D65A78',
            'D': '#A83A58',
            'L': '#F28AA0',
            'A': '#FF8FA3'
        },
        'wall': {
            'B': '#D4657A',
            'D': '#A84A5E',
            'L': '#F28AA0',
            'A': '#E85D75'
        }
    },
    'esofago': {
        'floor': {
            'B': '#A83E38',
            'D': '#7E2A26',
            'L': '#D06050',
            'A': '#E07060'
        },
        'wall': {
            'B': '#C95048',
            'D': '#9E3A34',
            'L': '#E07060',
            'A': '#FF8FA3'
        }
    },
    'estomago': {
        'floor': {
            'B': '#B06A28',
            'D': '#7E4A18',
            'L': '#E89B3C',
            'A': '#C6E81F'
        },
        'wall': {
            'B': '#D07A35',
            'D': '#9E5A22',
            'L': '#F0A040',
            'A': '#D8F53C'
        }
    },
    'intestino_delgado': {
        'floor': {
            'B': '#A84878',
            'D': '#7E2F5A',
            'L': '#E0609A',
            'A': '#FF7FA8'
        },
        'wall': {
            'B': '#D1558A',
            'D': '#9E3F68',
            'L': '#F080B0',
            'A': '#FF7FA8'
        }
    },
    'intestino_grosso': {
        'floor': {
            'B': '#4E8A44',
            'D': '#35632E',
            'L': '#7FBF62',
            'A': '#B8E986'
        },
        'wall': {
            'B': '#5F9E52',
            'D': '#47783C',
            'L': '#8AC878',
            'A': '#B8E986'
        }
    },
    'saida': {
        'floor': {
            'B': '#D8C898',
            'D': '#B09A68',
            'L': '#FFF3D6',
            'A': '#FFFFFF'
        },
        'wall': {
            'B': '#F2E3B8',
            'D': '#C9B586',
            'L': '#FFF8E0',
            'A': '#FFFFFF'
        }
    }
};
