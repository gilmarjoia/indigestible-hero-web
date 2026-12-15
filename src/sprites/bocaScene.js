/**
 * bocaScene.js — Sprites/texturas do CENÁRIO da Boca (pixel art 16-bit)
 *
 * Correção visual (2026-12-15): a Boca foi refeita para bater com a
 * imagem de referência do usuário (boca aberta de desenho animado:
 * dentes grandes em cima e embaixo, língua ondulante ocupando a parte
 * inferior, garganta escura profunda ao fundo). Os mapas são gerados
 * por funções determinísticas (forma + sombreamento em BLOCOS de cor +
 * contorno escuro de 1 px), no mesmo formato de dados em texto dos
 * outros sprites ({ w, h, rows, palette }, 1 caractere = 1 pixel) —
 * assim passam pela mesma fábrica de texturas (NearestFilter, sem
 * suavização) e pelo validador de mapas (pixelData.js).
 *
 * Paleta limitada e consistente, como num jogo de Super Nintendo:
 * contorno vinho quase preto, língua em rosa/vermelho/magenta, dentes
 * creme com sombra lavanda/rosa, paredes vermelho profundo. Nada de
 * gradiente suave: cada tom é um bloco de cor.
 */

const OUTLINE = 'K';

/** Hash determinístico 0..1 (layout estável entre loads). */
function hash(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
}

/** Grade de caracteres → rows (strings). */
function toRows(grid) {
    return grid.map(row => row.join(''));
}

/**
 * Contorno escuro de 1 px: todo pixel preenchido com vizinho
 * transparente vira contorno. É o que separa os sprites do fundo,
 * como nos desenhos e nos jogos de 16 bits.
 */
function addOutline(grid) {
    const h = grid.length;
    const w = grid[0].length;
    const out = grid.map(row => row.slice());
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (grid[y][x] === '.') continue;
            const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1
                || grid[y - 1][x] === '.' || grid[y + 1][x] === '.'
                || grid[y][x - 1] === '.' || grid[y][x + 1] === '.';
            if (edge) out[y][x] = OUTLINE;
        }
    }
    return out;
}

// ─── Língua (textura da pista, repetível ao longo do comprimento) ──
// 64×32: a largura inteira da língua (bordas escuras/sulco central
// embutidos) e UMA dobra horizontal completa por tile (vale escuro →
// sombra magenta → base vermelha → crista com brilho molhado). O
// BocaModule repete o tile a cada ~7 m e rola o offset com a corrida.
function buildTongueMap() {
    const W = 64;
    const H = 32;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            // A dobra ondula: a fase desloca com x (não é uma faixa reta).
            const wave = Math.sin(x * 0.16) * 1.7 + Math.sin(x * 0.05 + 1.7) * 1.3;
            const d = (((y + wave) % H) + H) % H / H; // 0..1 dentro da dobra
            let ch;
            if (d < 0.07) ch = 'V';        // vale: linha escura da dobra
            else if (d < 0.20) ch = 'S';   // sombra magenta
            else if (d < 0.42) ch = 'M';   // base vermelha
            else if (d < 0.52) ch = 'L';   // subida da crista (rosa)
            else if (d < 0.60) {
                // Crista: brilho molhado em faixas interrompidas.
                ch = Math.sin(x * 0.23 + 0.8) > 0.35 ? 'H' : 'L';
            } else if (d < 0.78) ch = 'M';
            else if (d < 0.92) ch = 'S';
            else ch = 'V';
            // Sulco central da língua (vinco escuro + brilho ao lado).
            const cx = Math.abs(x - (W - 1) / 2);
            if (cx < 1.2 && ch !== 'V') ch = 'S';
            else if (cx < 2.6 && (ch === 'M' || ch === 'L')) ch = 'L';
            // Bordas caem na sombra (a língua é arredondada, não uma laje).
            const edge = Math.min(x, W - 1 - x);
            if (edge < 2) ch = 'E';
            else if (edge < 5 && ch !== 'V') ch = 'S';
            else if (edge < 8 && ch === 'H') ch = 'L';
            // Papilas: pontinhos esparsos de luz/sombra (textura da língua).
            const n = hash(x >> 1, y >> 1);
            if (n > 0.965 && (ch === 'M' || ch === 'S')) ch = 'L';
            else if (n < 0.045 && ch === 'M') ch = 'S';
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            H: '#F78CA5', // brilho molhado da crista
            L: '#FF7D9C', // rosa claro
            M: '#E02647', // base vermelho-rosa
            S: '#C2183F', // sombra magenta
            V: '#8E0E2E', // vale da dobra
            E: '#6E0A24', // borda/sombra lateral
        },
    };
}

// ─── Molar inferior (fileiras laterais, cúspides para cima) ────
// Forma anatômica estilizada: coroa larga com duas cúspides e sulco
// no meio, sombra lavanda à direita/embaixo, brilho à esquerda e
// gengiva rosa na base — como os molares da referência.
function buildMolarMap() {
    const W = 32;
    const H = 30;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const nx = (x - (W - 1) / 2) / (W / 2);   // -1..1
            const ny = y / (H - 1);                    // 0 topo, 1 base
            // Silhueta: corpo arredondado + duas cúspides no topo.
            const cusp = Math.exp(-Math.pow((Math.abs(nx) - 0.45) / 0.34, 2)) * 0.16;
            const top = 0.14 - cusp + Math.exp(-Math.pow(nx / 0.16, 2)) * 0.07;
            const halfW = 0.94 - 0.20 * Math.pow(Math.max(0, ny - 0.72) / 0.28, 2);
            let ch = '.';
            if (ny >= top && ny <= 0.97 && Math.abs(nx) <= halfW) {
                if (ny > 0.86) ch = 'G';                    // gengiva na base
                else if (nx > 0.42) ch = 'P';               // sombra lavanda
                else if (nx > 0.18) ch = 'C';               // creme
                else if (ny > 0.62 && nx > -0.1) ch = 'R';  // sombra rosa embaixo
                else ch = 'W';                              // esmalte claro
                // Brilho do esmalte (bloco de luz na cúspide esquerda).
                if (nx > -0.72 && nx < -0.34 && ny > top + 0.06 && ny < 0.42) ch = 'H';
                // Sulco entre as cúspides.
                if (Math.abs(nx) < 0.07 && ny < 0.34) ch = 'P';
                if (ny > 0.86 && nx > 0.3) ch = 'g';        // gengiva na sombra
            }
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        palette: {
            K: '#2B0714', // contorno
            H: '#FFFFFF', // brilho
            W: '#FFF6E8', // esmalte
            C: '#F7E3C2', // creme
            P: '#C9A8D8', // sombra lavanda
            R: '#E8A0A8', // sombra rosa
            G: '#F0566E', // gengiva
            g: '#C93A56', // gengiva na sombra
        },
    };
}

// ─── Dente superior (fileira pendurada no topo da tela) ────────
// Incisivo/molar grande e arredondado, cortado pelo topo do quadro,
// com gengiva rosa em cima e sombra lavanda — a fileira que emoldura
// a parte superior na referência.
function buildUpperToothMap() {
    const W = 28;
    const H = 36;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const nx = (x - (W - 1) / 2) / (W / 2);
            const ny = y / (H - 1); // 0 topo (gengiva), 1 ponta
            // Silhueta: larga em cima, ponta inferior arredondada.
            const bottom = 0.99 - 0.16 * Math.pow(Math.abs(nx), 2.4);
            const halfW = 0.96 - 0.10 * Math.pow(Math.max(0, ny - 0.55) / 0.45, 2);
            let ch = '.';
            if (ny <= bottom && Math.abs(nx) <= halfW) {
                if (ny < 0.16) ch = nx > 0.25 ? 'g' : 'G';  // gengiva
                else if (nx > 0.60) ch = 'P';               // sombra lavanda
                else if (nx > 0.22) ch = 'C';               // creme
                else if (ny > 0.78) ch = 'R';               // ponta rosada
                else ch = 'W';
                if (nx > -0.68 && nx < -0.30 && ny > 0.24 && ny < 0.62) ch = 'H';
                if (ny >= 0.16 && ny < 0.21) ch = 'R';      // linha da gengiva
            }
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        palette: {
            K: '#2B0714',
            H: '#FFFFFF',
            W: '#FFF6E8',
            C: '#F7E3C2',
            P: '#C9A8D8',
            R: '#E8A0A8',
            G: '#F0566E',
            g: '#C93A56',
        },
    };
}

// ─── Parede interna da boca (laterais, repetível) ──────────────
// Dobras verticais largas e brilhantes de tecido, com estrias de
// saliva e sombra embaixo — parede de boca, não túnel genérico.
function buildWallMap() {
    const W = 64;
    const H = 64;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const fold = Math.sin(x * 0.26 + Math.sin(y * 0.09) * 1.4);
            let ch;
            if (fold > 0.72) ch = 'L';        // crista brilhante da dobra
            else if (fold > 0.15) ch = 'M';   // base
            else if (fold > -0.45) ch = 'S';  // sombra
            else ch = 'D';                    // vale profundo
            // Estrias de saliva escorrendo (brilho vertical esparso).
            if (hash(x, 7) > 0.90 && fold > 0.3 && hash(x, y >> 3) > 0.35) ch = 'H';
            // Sombra em cima (perto do céu da boca) e embaixo (perto
            // dos dentes inferiores): a parede "abraça" a cena.
            if (y < 7 && ch !== 'D') ch = 'S';
            if (y > H - 9 && ch !== 'D') ch = 'S';
            if (y > H - 4) ch = 'D';
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            H: '#E88AA0', // brilho de saliva
            L: '#C12747', // crista da dobra
            M: '#9E1029', // base vermelho profundo
            S: '#6E0A20', // sombra
            D: '#420514', // vale
        },
    };
}

// ─── Céu da boca (teto, repetível ao longo do comprimento) ─────
// Rugas transversais rosadas do palato com a linha central — o teto
// que faltava na composição (antes era o cilindro genérico).
function buildPalateMap() {
    const W = 64;
    const H = 32;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const wave = Math.sin(x * 0.15) * 1.5 + Math.sin(x * 0.06 + 0.9) * 1.1;
            const d = (((y + wave) % H) + H) % H / H;
            let ch;
            if (d < 0.10) ch = 'D';       // sulco da ruga
            else if (d < 0.34) ch = 'S';
            else if (d < 0.62) ch = 'M';  // base rosada
            else if (d < 0.74) ch = 'L';  // crista
            else ch = 'S';
            const cx = Math.abs(x - (W - 1) / 2);
            if (cx < 1.2) ch = 'D';       // linha central do palato
            const edge = Math.min(x, W - 1 - x);
            if (edge < 4) ch = 'D';       // sombra junto às paredes
            else if (edge < 8 && ch === 'L') ch = 'M';
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            L: '#FF8FA3',
            M: '#D12A4E',
            S: '#A81634',
            D: '#6E0A24',
        },
    };
}

// ─── Garganta (fundo: anéis concêntricos até o buraco preto) ───
// O fundo da referência: anéis de tecido cada vez mais escuros
// convergindo para um buraco negro no centro — profundidade de
// verdade, desenhada em blocos de cor (sem gradiente suave).
function buildThroatMap() {
    const W = 96;
    const H = 64;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const dx = (x - W / 2) / (W / 2);
            const dy = (y - H * 0.54) / (H / 2);
            const ang = Math.atan2(dy, dx);
            // Anéis ondulados (tecido, não círculos perfeitos).
            const r = Math.sqrt(dx * dx + dy * dy)
                + Math.sin(ang * 5 + 1.3) * 0.018
                + Math.sin(ang * 9) * 0.010;
            let ch;
            if (r < 0.20) ch = '0';                    // buraco negro
            else if (r < 0.30) ch = '1';
            else if (r < 0.42) ch = '2';
            else if (r < 0.55) ch = '3';
            else if (r < 0.70) ch = '4';
            else if (r < 0.86) ch = '5';
            else ch = '6';
            // Brilho molhado na parte inferior dos anéis (luz da boca).
            const ringPhase = (r * 7.5) % 1;
            if (dy > 0.12 && ringPhase > 0.82 && r >= 0.30 && r < 0.95) {
                ch = ch === '6' ? '5' : String(Math.min(6, Number(ch) + 1));
            }
            // Sombra na parte superior interna.
            if (dy < -0.25 && r >= 0.30 && r < 0.70 && ringPhase < 0.25) {
                ch = String(Math.max(1, Number(ch) - 1));
            }
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            '0': '#050103',
            '1': '#180208',
            '2': '#38040F',
            '3': '#5E081C',
            '4': '#8E0E2A',
            '5': '#B3122F',
            '6': '#7A0C22',
        },
    };
}

// ─── Arco de tecido (anéis que passam pelo jogador) ────────────
// Moldura elíptica de tecido com centro transparente: vários arcos
// reciclados ao longo do caminho criam os anéis concêntricos em
// movimento da referência (profundidade por sobreposição).
function buildArchMap() {
    const W = 96;
    const H = 72;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const dx = (x - W / 2) / (W / 2);
            const dy = (y - H / 2) / (H / 2);
            const ang = Math.atan2(dy, dx);
            const r = Math.sqrt(dx * dx + dy * dy)
                + Math.sin(ang * 6 + 0.7) * 0.015;
            let ch = '.';
            if (r >= 0.78 && r <= 1.02) {
                if (r < 0.83) ch = 'D';            // borda interna escura
                else if (dy > 0.35 && r < 0.92) ch = 'L'; // brilho embaixo
                else if (dy < -0.35) ch = 'S';     // sombra em cima
                else ch = 'M';
                if (r > 0.97) ch = 'D';            // borda externa
            }
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            L: '#E5384F',
            M: '#A81634',
            S: '#7A0C22',
            D: '#4A0616',
        },
    };
}

/** Todos os mapas do cenário da Boca (gerados uma vez, na importação). */
export const BOCA_SCENE_MAPS = {
    tongue: buildTongueMap(),
    molar: buildMolarMap(),
    upperTooth: buildUpperToothMap(),
    wall: buildWallMap(),
    palate: buildPalateMap(),
    throat: buildThroatMap(),
    arch: buildArchMap(),
};

/** Quais mapas repetem (wrap) em cada eixo. */
export const BOCA_SCENE_REPEAT = {
    tongue: true,
    wall: true,
    palate: true,
};
