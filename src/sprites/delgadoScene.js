/**
 * delgadoScene.js — assets ilustrados do Intestino Delgado em
 * pixel art 16-bit
 *
 * Bioma 04 (2026-12-19) a partir da arte conceito do usuário:
 * pista orgânica sinuosa descendo entre florestas de vilosidades
 * rosa/magenta/laranja, paredes de tecido com vilosidades, moedas
 * em arco nas curvas, setas claras na pista indicando descida e
 * um vírus roxo decorativo na parede. Identidade própria: sem
 * dentes/língua da Boca, sem túnel muscular escuro do Esôfago,
 * sem lago de ácido/plataformas do Estômago — é um cânion vivo de
 * vilosidades em montanha-russa descendente.
 *
 * Mesma técnica dos outros biomas: mapas gerados como dados em
 * texto (1 caractere = 1 pixel, '.' = transparente), NearestFilter
 * via sprites/index.js. Texturas longitudinais (wall, track) são
 * periódicas no eixo v e a geometria do DelgadoModule usa
 * uv.v = distância do traçado: textura fixa no mundo, offset zero.
 *
 * Legibilidade das vilosidades-obstáculo (lições anteriores):
 * aglomerado ALTO magenta de pontas pálidas = trocar de faixa
 * (não dá para pular); aglomerado BAIXO laranja e largo = pular
 * ou desviar. Vilosidade decorativa da parede é menor, mais
 * apagada e fica fora das faixas.
 */

const TAU = Math.PI * 2;

function hash(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
}

function makeGrid(w, h, fn) {
    const grid = [];
    for (let y = 0; y < h; y++) {
        const row = [];
        for (let x = 0; x < w; x++) row.push(fn(x, y));
        grid.push(row);
    }
    return grid;
}

const toRows = grid => grid.map(row => row.join(''));

function addOutline(grid, ch = 'K') {
    const out = grid.map(row => row.slice());
    for (let y = 0; y < grid.length; y++) {
        for (let x = 0; x < grid[0].length; x++) {
            if (grid[y][x] === '.') continue;
            const edge = x === 0 || y === 0 || x === grid[0].length - 1
                || y === grid.length - 1
                || grid[y - 1][x] === '.' || grid[y + 1][x] === '.'
                || grid[y][x - 1] === '.' || grid[y][x + 1] === '.';
            if (edge) out[y][x] = ch;
        }
    }
    return out;
}

// Paleta da arte conceito: rosa/magenta/carmesim/laranja, sombras
// roxas, brilho úmido pálido, muco rosado.
const PALETTE = {
    K: '#2A0418', // contorno
    '0': '#1D0210', // fundo quase preto
    '1': '#3D0A2E', // sombra roxo-escura
    '2': '#5E1245', // roxo-magenta escuro
    '3': '#8E1450', // magenta escuro
    '4': '#B81E5E', // magenta
    '5': '#D81E6E', // magenta vivo
    '6': '#E8387E', // rosa-magenta
    '7': '#F0568A', // rosa
    '8': '#FF8FB0', // rosa claro
    '9': '#FF9E57', // laranja
    A: '#FFC46B', // laranja claro
    B: '#FFD9E8', // brilho pálido
    C: '#E85D2A', // laranja profundo
    D: '#F4782E', // laranja vivo
    E: '#C21847', // carmesim
    F: '#E0245E', // vermelho-rosa
    G: '#FF6B4A', // coral
    M: '#E8B7D4', // muco rosado
    V: '#9B30C9', // vírus roxo
    v: '#C44FE0', // vírus claro
};

function tissueRamp(tone) {
    if (tone < -0.78) return '1';
    if (tone < -0.52) return '2';
    if (tone < -0.28) return '3';
    if (tone < -0.05) return '4';
    if (tone < 0.18) return '5';
    if (tone < 0.42) return '6';
    if (tone < 0.64) return '7';
    if (tone < 0.82) return '9';
    return 'A';
}

// ─── Parede do cânion (floresta de vilosidades desenhada) ─────
// u = altura da parede (0 topo, 1 base), v = ao longo do traçado
// (tile periódico). Vilosidades em forma de dedo subindo da base
// e penduradas do topo, dobras orgânicas entre elas — a parede
// já nasce "peluda" antes das vilosidades 3D instanciadas.
function buildWallMap() {
    const W = 512;
    const H = 256;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / W;
        const v = cy / H;
        const cellX = Math.floor(cx / 8);
        const cellY = Math.floor(cy / 8) % (H / 8);

        // Dobras LONGITUDINAIS (ao longo da corrida): variam com
        // a altura u e serpenteiam devagar em v — nada de faixas
        // perpendiculares ao avanço (liam como anéis/caleidoscópio
        // na primeira captura, 2026-12-19).
        const folds = Math.sin(TAU * (3 * u
            + 0.22 * Math.sin(TAU * 1 * v + 1.9)
            + 0.10 * Math.sin(TAU * 2 * v + u * 4.0)));
        const folds2 = Math.sin(TAU * (6 * u
            - 0.16 * Math.sin(TAU * 2 * v + 0.4)) + 2.6);
        // Vilosidades desenhadas: dedos separados ao longo de v,
        // fase quebrada por altura para não virar grade.
        const villi = Math.sin(TAU * (13 * v
            + 0.85 * Math.sin(TAU * (2 * u + v) + 1.1)
            + 0.45 * Math.sin(TAU * 3 * u + v * 4.0)));
        const villiTip = Math.pow(Math.max(0, villi), 3);
        const pockets = Math.sin(TAU * (1 * v + 2 * u + 2.2)
            + Math.sin(TAU * (2 * u - 1 * v)) * 1.2);

        // Base mais escura (sombra do cânion), topo com brilho.
        let tone = folds * 0.30 + folds2 * 0.14 + pockets * 0.16
            + villiTip * 0.20 - u * 0.34 + 0.02
            + (hash(cellX, cellY + 5) - 0.5) * 0.34;

        let ch = tissueRamp(tone);
        // Pontas das vilosidades em rosa claro (laranja raro).
        if (villi > 0.92 && tone > 0.08) {
            ch = hash(cellX, cellY + 19) > 0.78 ? '9' : '8';
        }
        // Brilho úmido em clusters pequenos nas cristas.
        if (tone > 0.72 && hash(Math.floor(cx / 4), Math.floor(cy / 4) % 64 + 29) > 0.86) {
            ch = 'B';
        }
        // Filetes de muco escorrendo.
        const mucus = Math.abs(Math.sin(TAU * (5 * v + 1.4)
            + Math.sin(TAU * 2 * u) * 0.9));
        if (mucus < 0.035 && hash(cellX, cellY + 59) > 0.45) ch = 'M';
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Pista orgânica ───────────────────────────────────────────
// u = largura da pista, v = ao longo do traçado (tile periódico).
// Dobras LONGITUDINAIS vermelho-rosa com cristas laranja e vales
// magenta escuros, bordas mais escuras — a pista da arte conceito,
// sem linhas de faixa (as setas de descida são decalques à parte).
function buildTrackMap() {
    const W = 256;
    const H = 256;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / W;
        const v = cy / H;
        const cellX = Math.floor(cx / 8) % (W / 8);
        const cellY = Math.floor(cy / 8) % (H / 8);

        // Dobras ao longo da corrida, serpenteando devagar.
        const folds = Math.sin(TAU * (6 * u
            + 0.30 * Math.sin(TAU * 2 * v + 0.8)
            + 0.16 * Math.sin(TAU * 3 * v + u * 5.0)));
        const folds2 = Math.sin(TAU * (11 * u
            - 0.22 * Math.sin(TAU * 3 * v + 2.4)) + 1.2);
        // Ondulação transversal suave (tecido vivo, sem degrau).
        const ripple = Math.sin(TAU * (3 * v + 0.4 * Math.sin(TAU * u)));
        const edge = Math.pow(Math.abs(u - 0.5) * 2, 2.4);

        let tone = folds * 0.34 + folds2 * 0.14 + ripple * 0.08
            - edge * 0.60 - 0.04
            + (hash(cellX, cellY + 3) - 0.5) * 0.24;

        // Vermelho profundo da arte conceito, crista laranja só
        // no topo da dobra (primeira captura lia rosa-claro com
        // manchas laranja/brancas grandes demais).
        let ch;
        if (tone < -0.55) ch = '2';
        else if (tone < -0.30) ch = '3';
        else if (tone < -0.06) ch = 'E';
        else if (tone < 0.18) ch = 'F';
        else if (tone < 0.40) ch = '6';
        else if (tone < 0.62) ch = 'G';
        else ch = 'D';
        // Brilho úmido em clusters bem pequenos.
        if (tone > 0.66 && hash(Math.floor(cx / 4) % 64, Math.floor(cy / 4) % 64 + 17) > 0.88) {
            ch = 'A';
        }
        // Manchinhas de muco rosado (raras e pequenas).
        if (hash(cellX, cellY + 37) > 0.988) ch = '8';
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Aglomerado de vilosidades (obstáculo) ────────────────────
// Dedos orgânicos de pontas arredondadas nascendo de uma base de
// tecido. ALTO magenta de pontas pálidas = trocar de faixa;
// BAIXO laranja e largo = pular ou desviar. Nunca espinho nem
// dente: ponta redonda, contorno escuro, brilho pixel.
function buildVillusClusterMap(kind) {
    const tall = kind === 'tall';
    const W = tall ? 96 : 112;
    const H = tall ? 128 : 72;
    // Dedos: [centro x (0–1), altura (0–1), raio x (0–1), fase]
    const fingers = tall
        ? [
            [0.18, 0.72, 0.13, 0.4], [0.36, 0.97, 0.15, 1.7],
            [0.55, 0.84, 0.14, 3.1], [0.72, 1.00, 0.15, 4.4],
            [0.88, 0.66, 0.12, 5.6], [0.47, 0.62, 0.11, 2.5],
        ]
        : [
            [0.14, 0.62, 0.12, 0.9], [0.30, 0.92, 0.14, 2.2],
            [0.47, 0.74, 0.13, 3.8], [0.63, 1.00, 0.14, 5.0],
            [0.79, 0.80, 0.13, 1.4], [0.92, 0.55, 0.10, 4.1],
        ];
    const grid = makeGrid(W, H, (x, y) => {
        const u = x / W;
        const v = y / H; // 0 topo, 1 base
        let best = null;
        for (const [fx, fh, fr, phase] of fingers) {
            // Dedo ondula de leve ao subir (orgânico, não reto).
            const sway = Math.sin(v * 4.2 + phase) * 0.018 * (1 - v);
            const dx = (u - fx - sway) / fr;
            const top = 1 - fh;
            if (v < top) continue;
            // Ponta arredondada: largura fecha perto do topo.
            const tipT = Math.min(1, (v - top) / 0.16);
            const widthScale = Math.sqrt(Math.max(0.04, 1 - (1 - tipT) * (1 - tipT)));
            const d = Math.abs(dx) / widthScale;
            if (d < 1 && (!best || d < best.d)) {
                best = { d, dx, v, top, phase };
            }
        }
        // Base de tecido ligando os dedos (sem ilhas flutuantes).
        const baseTop = tall ? 0.90 : 0.84;
        const inBase = v > baseTop
            && Math.abs(u - 0.5) < 0.48 - (v - baseTop) * 0.6;
        if (!best && !inBase) return '.';
        const cellX = Math.floor(x / 5);
        const cellY = Math.floor(y / 5);
        const noise = (hash(cellX, cellY + (tall ? 7 : 13)) - 0.5) * 0.36;
        let tone;
        if (best) {
            // Luz da esquerda: flanco claro, sombra à direita.
            tone = -best.dx * 0.55 + (1 - best.v) * 0.30 + noise;
        } else {
            tone = -0.35 + noise;
        }
        let ch;
        if (tall) {
            if (tone < -0.45) ch = '2';
            else if (tone < -0.18) ch = '3';
            else if (tone < 0.08) ch = '4';
            else if (tone < 0.34) ch = '5';
            else if (tone < 0.58) ch = '6';
            else ch = '7';
            // Ponta pálida: assinatura do aglomerado alto.
            if (best && best.v - best.top < 0.10) ch = 'B';
            else if (best && best.v - best.top < 0.20) ch = '8';
        } else {
            if (tone < -0.45) ch = '3';
            else if (tone < -0.18) ch = 'E';
            else if (tone < 0.08) ch = 'C';
            else if (tone < 0.34) ch = 'D';
            else if (tone < 0.58) ch = '9';
            else ch = 'A';
            if (best && best.v - best.top < 0.12) ch = 'A';
        }
        // Brilho úmido no flanco claro.
        if (best && best.dx < -0.35 && best.dx > -0.75
            && hash(cellX, cellY + 29) > 0.72) ch = 'B';
        return ch;
    });
    return { w: W, h: H, rows: toRows(addOutline(grid)), palette: { ...PALETTE } };
}

// ─── Pele da vilosidade decorativa (instanciada) ──────────────
// u = volta do dedo, v = altura; estrias verticais com ponta
// clara. A decorativa é mais apagada que o obstáculo.
function buildVillusSkinMap() {
    const W = 64;
    const H = 64;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / W;
        const v = cy / H; // 0 ponta, 1 base
        const streaks = Math.sin(TAU * (4 * u + 0.3 * Math.sin(v * 5 + u * 7)));
        const cellX = Math.floor(cx / 6) % 11;
        const cellY = Math.floor(cy / 6);
        let tone = streaks * 0.34 - v * 0.42 + 0.28
            + (hash(cellX, cellY + 9) - 0.5) * 0.30;
        let ch = tissueRamp(tone);
        if (v < 0.14 && tone > 0.1) ch = '8';
        if (tone > 0.62 && hash(cellX, cellY + 31) > 0.8) ch = 'B';
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Seta de descida (decalque na pista) ──────────────────────
// Chevron claro apontando para a frente (topo do mapa = direção
// da corrida), como as setas da arte conceito. Sinal de cenário:
// descida/queda à frente.
function buildChevronMap() {
    const W = 64;
    const H = 64;
    const grid = makeGrid(W, H, (x, y) => {
        const u = Math.abs(x - 32) / 32;
        // Invertido: deitada na pista (rotação do módulo), a
        // ponta tem que apontar p/ a frente da corrida — na
        // primeira captura apontava p/ a câmera.
        const v = 1 - y / H; // 0 frente, 1 trás
        // Duas faixas em V invertido (apontando p/ frente).
        const band = Math.abs(v - (0.12 + u * 0.42));
        const band2 = Math.abs(v - (0.44 + u * 0.42));
        if (band < 0.085) return 'B';
        if (band2 < 0.085) return '8';
        return '.';
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Gota de muco ─────────────────────────────────────────────
function buildMucusDropMap() {
    const W = 32;
    const H = 40;
    const grid = makeGrid(W, H, (x, y) => {
        const dx = (x - 16) / 11;
        const dy = (y - 24) / 14;
        const taper = y < 18 ? (y / 18) * 0.8 + 0.2 : 1;
        const r = Math.sqrt((dx / taper) * (dx / taper) + dy * dy);
        if (r > 1) return '.';
        if (dx < -0.25 && dy < -0.2 && r < 0.65) return 'B';
        return r > 0.8 ? '7' : 'M';
    });
    return { w: W, h: H, rows: toRows(addOutline(grid, '3')), palette: { ...PALETTE } };
}

// ─── Pedaço de comida (flutuando / caindo) ────────────────────
function buildFoodMap(variant) {
    const W = 64;
    const H = 56;
    const grid = makeGrid(W, H, (x, y) => {
        const dx = (x - 32) / (variant === 0 ? 27 : 23);
        const dy = (y - 28) / (variant === 0 ? 21 : 24);
        const ang = Math.atan2(dy, dx);
        const wobble = 1 + Math.sin(ang * 3 + variant * 2.7) * 0.14
            + Math.sin(ang * 5 - variant) * 0.08;
        const r = Math.sqrt(dx * dx + dy * dy) * wobble;
        if (r > 1) return '.';
        const cellX = Math.floor(x / 6);
        const cellY = Math.floor(y / 6);
        const noise = (hash(cellX, cellY + variant * 13) - 0.5)
            + (1 - r) * 0.5 - dy * 0.25;
        let ch;
        if (noise < -0.25) ch = 'C';
        else if (noise < 0.05) ch = '9';
        else if (noise < 0.35) ch = 'A';
        else ch = 'B';
        if (hash(cellX, cellY + 53) > 0.9) ch = '3';
        if (r > 0.86) ch = 'C';
        return ch;
    });
    return { w: W, h: H, rows: toRows(addOutline(grid)), palette: { ...PALETTE } };
}

// ─── Vírus roxo decorativo (parede, fora das faixas) ──────────
// Da arte conceito: bola roxa espinhosa com cara brava, sentada
// na parede. É decoração — não é inimigo novo nem obstáculo.
function buildVirusMap() {
    const W = 64;
    const H = 64;
    const grid = makeGrid(W, H, (x, y) => {
        const dx = (x - 32) / 21;
        const dy = (y - 32) / 21;
        const r = Math.sqrt(dx * dx + dy * dy);
        const ang = Math.atan2(dy, dx);
        // Espinhos radiais irregulares.
        const spike = 1 + Math.pow(Math.abs(Math.sin(ang * 7 + 0.6)), 6) * 0.55
            + Math.pow(Math.abs(Math.sin(ang * 11 - 1.2)), 8) * 0.35;
        if (r > spike) return '.';
        if (r > 1) return 'V'; // espinho
        const cellX = Math.floor(x / 5);
        const cellY = Math.floor(y / 5);
        const noise = (hash(cellX, cellY + 17) - 0.5) * 0.4
            - dx * 0.3 - dy * 0.25;
        let ch = noise < -0.2 ? '2' : (noise < 0.12 ? 'V' : 'v');
        if (r > 0.88) ch = 'V';
        // Cara: olhos brancos com pupila, sobrancelha brava, boca.
        const eyeL = Math.hypot(x - 24, y - 28);
        const eyeR = Math.hypot(x - 40, y - 28);
        if (eyeL < 4.6 || eyeR < 4.6) ch = 'B';
        if (Math.hypot(x - 25, y - 29) < 2.0
            || Math.hypot(x - 39, y - 29) < 2.0) ch = 'K';
        if (y === 21 && x > 18 && x < 29) ch = 'K';
        if (y === 21 && x > 35 && x < 46) ch = 'K';
        if (y > 40 && y < 44 && x > 25 && x < 39
            && Math.abs(y - 42 - Math.sin((x - 25) * 0.9) * 1.4) < 1.2) ch = 'K';
        // Presinhas.
        if ((x === 28 || x === 36) && y >= 42 && y <= 45) ch = 'B';
        return ch;
    });
    return { w: W, h: H, rows: toRows(addOutline(grid)), palette: { ...PALETTE } };
}

// ─── Abertura profunda do cânion ──────────────────────────────
// Fundo magenta escuro assimétrico com dobras convergindo e
// silhuetas de vilosidades — destino estável, sem anéis.
function buildOpeningMap() {
    const W = 256;
    const H = 192;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const dx = (cx - 128) / 116;
        const dy = (cy - 102) / 90;
        const r = Math.sqrt(dx * dx + dy * dy);
        const ang = Math.atan2(dy, dx);
        const cellX = Math.floor(cx / 8);
        const cellY = Math.floor(cy / 8);
        const folds = Math.sin(ang * 6 + r * 5.0 + Math.sin(ang * 3) * 1.4);
        const villi = Math.pow(Math.max(0,
            Math.sin(ang * 14 + r * 3.0)), 3) * 0.22;
        let tone = (r - 0.22) * 1.1 + folds * 0.15 + villi
            + (hash(cellX, cellY + 7) - 0.5) * 0.30;
        if (dy > 0.5) tone += (dy - 0.5) * 0.55;
        let ch;
        if (r < 0.15) ch = '1';
        else if (r < 0.28) ch = '2';
        else if (tone < -0.35) ch = '1';
        else if (tone < -0.05) ch = '2';
        else if (tone < 0.28) ch = '3';
        else if (tone < 0.60) ch = '4';
        else ch = '6';
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

export const DELGADO_SCENE_MAPS = {
    wall: buildWallMap(),
    track: buildTrackMap(),
    villusTall: buildVillusClusterMap('tall'),
    villusLow: buildVillusClusterMap('low'),
    villusSkin: buildVillusSkinMap(),
    chevron: buildChevronMap(),
    mucusDrop: buildMucusDropMap(),
    food0: buildFoodMap(0),
    food1: buildFoodMap(1),
    virus: buildVirusMap(),
    opening: buildOpeningMap(),
};

// Texturas que repetem (wrap nos dois eixos).
export const DELGADO_SCENE_REPEAT = {
    wall: true,
    track: true,
    villusSkin: true,
};
