/**
 * bocaScene.js — assets do cenário da Boca em pixel art 16-bit
 *
 * Reconstrução visual (2026-12-15): os mapas são maiores e desenhados
 * por forma + clusters de cor, não por primitivas chapadas. A língua
 * tem dobras largas com vale/sombra/crista/brilho; os dentes têm
 * silhueta arredondada, esmalte creme, sombra lavanda/rosa e contorno
 * escuro; paredes e garganta usam vermelho/roxo em blocos. Tudo passa
 * pela fábrica de texturas com NearestFilter e sem mipmaps.
 *
 * Formato igual ao restante do projeto: { w, h, rows, palette },
 * 1 caractere = 1 pixel, '.' = transparente.
 */

const OUTLINE = 'K';

function hash(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
}

function toRows(grid) {
    return grid.map(row => row.join(''));
}

/** Contorno escuro de 1 px ao redor da silhueta. */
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

// ─── Língua: uma dobra completa, larga e orgânica ─────────────
// 128×64. O desenho é quantizado em células 2×2 para formar clusters
// visíveis no alvo 240×426, sem virar ruído de 1 px.
function buildTongueMap() {
    const W = 128;
    const H = 64;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const cx = Math.floor(x / 2) * 2;
            const cy = Math.floor(y / 2) * 2;
            const nx = (cx - (W - 1) / 2) / (W / 2);
            const wave = Math.sin(cx * 0.075) * 3.2
                + Math.sin(cx * 0.031 + 1.4) * 2.1
                + Math.sin(Math.abs(nx) * 2.2) * 1.2;
            const d = (((cy + wave) % H) + H) % H / H;
            let ch;
            if (d < 0.055) ch = 'V';       // vale escuro da dobra
            else if (d < 0.18) ch = 'S';   // sombra magenta
            else if (d < 0.45) ch = 'M';   // vermelho principal
            else if (d < 0.54) ch = 'L';   // subida rosada
            else if (d < 0.60) {
                // Brilho molhado só em traços curtos da crista.
                const dash = hash(Math.floor(cx / 10), Math.floor(cy / 4));
                ch = dash > 0.42 && (cx % 18) < 11 ? 'H' : 'L';
            } else if (d < 0.80) ch = 'M';
            else if (d < 0.94) ch = 'S';
            else ch = 'V';

            // Sulco central discreto, sem virar linha de pista.
            const center = Math.abs(cx - (W - 1) / 2);
            if (center < 1 && ch !== 'V') ch = 'S';

            // Bordas arredondadas caem em sombra junto aos molares.
            const edge = Math.min(cx, W - 1 - cx);
            if (edge < 4) ch = 'E';
            else if (edge < 10 && ch !== 'V') ch = 'S';
            else if (edge < 16 && ch === 'H') ch = 'L';

            // Papilas em clusters raros, não chuvisco.
            const n = hash(cx >> 2, cy >> 2);
            if (n > 0.972 && (ch === 'M' || ch === 'S')) ch = 'L';
            else if (n < 0.035 && ch === 'M') ch = 'S';
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            H: '#FFD1DC',
            L: '#FF7D9C',
            M: '#E02647',
            S: '#B31235',
            V: '#6E0A24',
            E: '#4A0616',
        },
    };
}

// ─── Molares inferiores: duas variantes para não repetir o mesmo carimbo ──
function buildMolarMap(variant = 0) {
    const W = 48;
    const H = 44;
    const grid = [];
    const mirror = variant === 1 ? -1 : 1;
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const nx = ((x - (W - 1) / 2) / (W / 2)) * mirror;
            const ny = y / (H - 1);
            const cuspL = Math.exp(-Math.pow((nx + 0.48) / 0.30, 2));
            const cuspR = Math.exp(-Math.pow((nx - 0.42) / 0.34, 2));
            const top = 0.17 - Math.max(cuspL, cuspR) * 0.13
                + Math.exp(-Math.pow(nx / 0.15, 2)) * 0.055;
            const belly = 0.96 - 0.16 * Math.pow(Math.max(0, ny - 0.68) / 0.32, 2);
            let ch = '.';
            if (ny >= top && ny <= 0.985 && Math.abs(nx) <= belly) {
                if (ny > 0.875) ch = nx > 0.25 ? 'g' : 'G';
                else if (nx > 0.58) ch = 'P';
                else if (nx > 0.24) ch = 'C';
                else if (ny > 0.66 && nx > -0.08) ch = 'R';
                else ch = 'W';
                // Luz em bloco na cúspide esquerda e sombra sob o sulco.
                if (nx > -0.74 && nx < -0.34 && ny > top + 0.05 && ny < 0.40) ch = 'H';
                if (Math.abs(nx + 0.02) < 0.055 && ny < 0.36) ch = 'P';
                if (ny > 0.78 && ny <= 0.875 && nx > 0.42) ch = 'P';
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
            C: '#F3DDBB',
            P: '#B794D6',
            R: '#E8A0A8',
            G: '#E83A5C',
            g: '#B31235',
        },
    };
}

// ─── Dente superior: incisivo arredondado, não painel retangular ──
function buildUpperToothMap() {
    const W = 40;
    const H = 44;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const nx = (x - (W - 1) / 2) / (W / 2);
            const ny = y / (H - 1);
            const bottom = 0.995 - 0.20 * Math.pow(Math.abs(nx), 2.7);
            const halfW = 0.97 - 0.13 * Math.pow(Math.max(0, ny - 0.48) / 0.52, 2);
            let ch = '.';
            if (ny <= bottom && Math.abs(nx) <= halfW) {
                if (ny < 0.13) ch = nx > 0.25 ? 'g' : 'G';
                else if (nx > 0.62) ch = 'P';
                else if (nx > 0.25) ch = 'C';
                else if (ny > 0.80) ch = 'R';
                else ch = 'W';
                if (nx > -0.70 && nx < -0.32 && ny > 0.22 && ny < 0.58) ch = 'H';
                if (ny >= 0.13 && ny < 0.175) ch = 'R';
                if (ny > 0.68 && nx > 0.45) ch = 'P';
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
            C: '#F3DDBB',
            P: '#B794D6',
            R: '#E8A0A8',
            G: '#E83A5C',
            g: '#B31235',
        },
    };
}

// ─── Parede interna: dobras musculares largas e curvas ─────────
function buildWallMap() {
    const W = 96;
    const H = 96;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const cx = Math.floor(x / 2) * 2;
            const cy = Math.floor(y / 2) * 2;
            const fold = Math.sin(cx * 0.115 + Math.sin(cy * 0.045) * 1.8 + Math.sin((cx + cy) * 0.018));
            let ch;
            if (fold > 0.78) ch = 'L';
            else if (fold > 0.22) ch = 'M';
            else if (fold > -0.38) ch = 'S';
            else ch = 'D';
            // Saliva escorrendo em fios curtos e raros.
            if (hash(cx, 11) > 0.925 && fold > 0.35 && hash(cx, cy >> 3) > 0.42) ch = 'H';
            if (cy < 10 && ch !== 'D') ch = 'S';
            if (cy > H - 14 && ch !== 'D') ch = 'S';
            if (cy > H - 6) ch = 'D';
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            H: '#F2A0B5',
            L: '#C12747',
            M: '#8E0E2A',
            S: '#5E081C',
            D: '#30030F',
        },
    };
}

// ─── Céu da boca: rugas transversais do palato ─────────────────
function buildPalateMap() {
    const W = 96;
    const H = 48;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const wave = Math.sin(x * 0.075) * 2.2 + Math.sin(x * 0.031 + 0.9) * 1.5;
            const d = (((y + wave) % H) + H) % H / H;
            let ch;
            if (d < 0.09) ch = 'D';
            else if (d < 0.34) ch = 'S';
            else if (d < 0.63) ch = 'M';
            else if (d < 0.75) ch = 'L';
            else ch = 'S';
            const cx = Math.abs(x - (W - 1) / 2);
            if (cx < 2) ch = 'D';
            const edge = Math.min(x, W - 1 - x);
            if (edge < 6) ch = 'D';
            else if (edge < 12 && ch === 'L') ch = 'M';
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            L: '#FF8FA3',
            M: '#C2183F',
            S: '#8E0E2E',
            D: '#4A0616',
        },
    };
}

// ─── Garganta: anéis roxo/vermelhos até o buraco negro ─────────
function buildThroatMap() {
    const W = 128;
    const H = 96;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const dx = (x - W / 2) / (W / 2);
            const dy = (y - H * 0.53) / (H / 2);
            const ang = Math.atan2(dy, dx);
            const r = Math.sqrt(dx * dx * 0.82 + dy * dy)
                + Math.sin(ang * 5 + 1.3) * 0.020
                + Math.sin(ang * 9) * 0.011;
            let ch;
            if (r < 0.17) ch = '0';
            else if (r < 0.27) ch = '1';
            else if (r < 0.39) ch = '2';
            else if (r < 0.52) ch = '3';
            else if (r < 0.67) ch = '4';
            else if (r < 0.84) ch = '5';
            else ch = '6';
            const ringPhase = (r * 7.2) % 1;
            if (dy > 0.10 && ringPhase > 0.84 && r >= 0.27 && r < 0.96) {
                ch = ch === '6' ? '5' : String(Math.min(6, Number(ch) + 1));
            }
            if (dy < -0.24 && r >= 0.27 && r < 0.70 && ringPhase < 0.24) {
                ch = String(Math.max(1, Number(ch) - 1));
            }
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            '0': '#030006',
            '1': '#16020E',
            '2': '#32041B',
            '3': '#56081F',
            '4': '#820E2A',
            '5': '#A81634',
            '6': '#5E081C',
        },
    };
}

// ─── Arco de tecido irregular (profundidade por sobreposição) ──
function buildArchMap() {
    const W = 128;
    const H = 96;
    const grid = [];
    for (let y = 0; y < H; y++) {
        const row = [];
        for (let x = 0; x < W; x++) {
            const dx = (x - W / 2) / (W / 2);
            const dy = (y - H / 2) / (H / 2);
            const ang = Math.atan2(dy, dx);
            const r = Math.sqrt(dx * dx * 0.86 + dy * dy)
                + Math.sin(ang * 6 + 0.7) * 0.018
                + Math.sin(ang * 11) * 0.008;
            const inner = 0.80 + Math.sin(ang * 4 - 0.4) * 0.025;
            let ch = '.';
            if (r >= inner && r <= 1.03) {
                if (r < inner + 0.045) ch = 'D';
                else if (dy > 0.38 && r < 0.94) ch = 'L';
                else if (dy < -0.38) ch = 'S';
                else ch = 'M';
                if (r > 0.985) ch = 'D';
            }
            row.push(ch);
        }
        grid.push(row);
    }
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            L: '#D12A4E',
            M: '#8E0E2A',
            S: '#5E081C',
            D: '#30030F',
        },
    };
}

export const BOCA_SCENE_MAPS = {
    tongue: buildTongueMap(),
    molar: buildMolarMap(0),
    molarAlt: buildMolarMap(1),
    upperTooth: buildUpperToothMap(),
    wall: buildWallMap(),
    palate: buildPalateMap(),
    throat: buildThroatMap(),
    arch: buildArchMap(),
};

export const BOCA_SCENE_REPEAT = {
    tongue: true,
    wall: true,
    palate: true,
};
