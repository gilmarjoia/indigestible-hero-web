/**
 * estomagoScene.js — assets ilustrados do Estômago em pixel art 16-bit
 *
 * Bioma 03 (2026-12-17) a partir da arte conceito do usuário: câmara
 * muscular vermelho/laranja com dobras profundas, lago de ácido
 * gástrico amarelo/laranja borbulhante e plataformas orgânicas
 * flutuantes (topo rosado, laterais roxo/carmesim). Identidade
 * própria: sem dentes/gengiva/língua da Boca, sem túnel muscular do
 * Esôfago — é uma câmara enorme com lago de ácido, não caverna de lava.
 *
 * Mesma técnica dos outros biomas: mapas gerados como dados em texto
 * (1 caractere = 1 pixel, '.' = transparente), NearestFilter via
 * sprites/index.js. Texturas longitudinais (chamberWall, acid) são
 * periódicas no eixo v e a geometria do EstomagoModule usa
 * uv.v = distância do traçado: textura fixa no mundo, offset zero.
 *
 * Legibilidade das plataformas (lição do Esôfago): plataforma SEGURA
 * tem topo rosado vivo com borda clara; a que DESABA tem topo pálido
 * rachado (rachaduras escuras visíveis de longe); a MÓVEL tem aro
 * dourado no topo. Dá para saber o tipo antes de pousar.
 */

const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };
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

// Paleta da arte conceito: parede vermelho/laranja, ácido
// amarelo/dourado, plataforma rosada com lateral roxa.
const PALETTE = {
    K: '#2A0410', // contorno
    '0': '#1D0210', // fundo quase preto
    '1': '#3D0A24', // sombra roxo-escura
    '2': '#5E1233', // roxo-magenta escuro
    '3': '#8E1030', // carmesim escuro
    '4': '#B31235', // carmesim
    '5': '#D81E42', // vermelho vivo
    '6': '#E8385A', // rosa-vermelho
    '7': '#F0567A', // rosa
    '8': '#FF8FA3', // rosa claro
    '9': '#FF9E57', // laranja
    A: '#FFC46B', // laranja claro
    B: '#FFD9C0', // brilho pálido
    C: '#E85D04', // ácido laranja profundo
    D: '#F48C06', // ácido laranja
    E: '#FAA307', // ácido âmbar
    F: '#FFBA08', // ácido amarelo
    G: '#FFD60A', // ácido amarelo vivo
    H: '#FFF3B0', // espuma/brilho do ácido
    P: '#E8C39E', // topo pálido (plataforma que desaba)
    p: '#C89B7B', // sombra do topo pálido
    M: '#E8B7D4', // muco rosado
};

function wallRamp(tone) {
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

// ─── Parede da câmara ─────────────────────────────────────────
// u = volta completa (0 topo, 0,5 fundo atrás do ácido), v = ao
// longo do traçado (tile periódico). Dobras musculares grandes e
// irregulares, mais laranja que o Esôfago (o ácido ilumina a câmara
// de baixo: brilho quente nas laterais baixas).
function buildChamberWallMap() {
    const W = 512;
    const H = 256;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / W;
        const v = cy / H;
        const cellX = Math.floor(cx / 8);
        const cellY = Math.floor(cy / 8) % (H / 8);

        // Dobras grandes serpenteando (frequências inteiras em v
        // para o tile fechar; fases assimétricas por lado).
        const folds = Math.sin(TAU * (5 * u
            + 0.34 * Math.sin(TAU * 2 * v + 0.7)
            + 0.18 * Math.sin(TAU * 3 * v + u * 7.0)));
        const folds2 = Math.sin(TAU * (9 * u
            - 0.26 * Math.sin(TAU * 3 * v + 2.9)) + 1.4);
        const fibre = Math.sin(TAU * (17 * u
            + 0.5 * Math.sin(TAU * 2 * v + u * 13.0)
            + 0.25 * Math.sin(TAU * 4 * v + 1.0)));
        // Bolsões escuros irregulares (profundidade da câmara).
        const pockets = Math.sin(TAU * (2 * v + 3 * u + 0.6)
            + Math.sin(TAU * (3 * u - v)) * 1.3);

        // Luz do ácido vindo de baixo: laterais baixas (u≈0,25/0,75
        // descendo para 0,5) ganham brilho laranja; topo mais escuro.
        const lowGlow = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 1.6);
        const topShade = (u < 0.12 || u > 0.88) ? -0.22 : 0;
        let tone = folds * 0.40 + folds2 * 0.20 + fibre * 0.09
            + pockets * 0.16 + lowGlow * 0.42 - 0.34 + topShade
            + (hash(cellX, cellY + 5) - 0.5) * 0.32;

        // Veias escuras finas.
        const vein = Math.abs(Math.sin(TAU * (8 * u + 0.4 * Math.sin(TAU * 2 * v + u * 11.0)) + 2.2));
        if (vein < 0.06 && hash(cellX, cellY + 17) > 0.3) tone -= 0.5;

        let ch = wallRamp(tone);
        // Brilho úmido quente nas cristas baixas (reflexo do ácido).
        if (tone > 0.62 && lowGlow > 0.45
            && hash(Math.floor(cx / 6), Math.floor(cy / 6) % 43 + 29) > 0.78) {
            ch = hash(cellX, cellY + 41) > 0.45 ? 'A' : '9';
        }
        if (tone > 0.88 && hash(Math.floor(cx / 7), Math.floor(cy / 7) % 37 + 51) > 0.9) ch = 'B';
        // Filetes de muco escorrendo (trechos curtos).
        const mucus = Math.abs(Math.sin(TAU * (4 * u + 2.6)
            + Math.sin(TAU * 2 * v) * 0.8));
        if (mucus < 0.04 && u > 0.1 && u < 0.9
            && hash(cellX, cellY + 59) > 0.5) {
            ch = 'M';
        }
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Lago de ácido ────────────────────────────────────────────
// u = largura do lago, v = ao longo do traçado (tile periódico).
// Amarelo/laranja/dourado com bolhas desenhadas, espuma clara e
// redemoinhos escuros — borbulhante mesmo parado; as bolhas 3D
// instanciadas do módulo dão o movimento.
function buildAcidMap() {
    const W = 256;
    const H = 256;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / W;
        const v = cy / H;
        const cellX = Math.floor(cx / 16) % (W / 16);
        const cellY = Math.floor(cy / 16) % (H / 16);

        const swirl = Math.sin(TAU * (3 * u + 2 * v)
            + Math.sin(TAU * (2 * v - u)) * 1.6);
        const swirl2 = Math.sin(TAU * (6 * v - 4 * u + 0.8)
            + Math.sin(TAU * (3 * u + v)) * 1.1);
        let tone = swirl * 0.34 + swirl2 * 0.24
            + (hash(cellX, cellY + 3) - 0.5) * 0.20;

        let ch;
        if (tone < -0.55) ch = 'C';
        else if (tone < -0.25) ch = 'D';
        else if (tone < 0.05) ch = 'E';
        else if (tone < 0.38) ch = 'F';
        else ch = 'G';

        // Bolhas desenhadas: anéis de espuma com centro claro,
        // em células sorteadas (periódicas nos dois eixos).
        const bx = Math.floor(cx / 16) % 16;
        const by = Math.floor(cy / 16) % 16;
        if (hash(bx, by + 71) > 0.62) {
            const lx = (cx % 16) - 8;
            const ly = (cy % 16) - 8;
            const r = Math.sqrt(lx * lx + ly * ly);
            const br = 3 + hash(bx, by + 73) * 3.5;
            if (r < br) ch = r < br * 0.45 ? 'H' : (r > br * 0.78 ? 'D' : 'G');
        }
        // Espuma cintilante em clusters.
        if (hash(Math.floor(cx / 6) % 43, Math.floor(cy / 6) % 43 + 83) > 0.965) ch = 'H';
        // Manchas de detrito dissolvendo (marrom escuro raro).
        if (hash(cellX, cellY + 97) > 0.988) ch = 'C';
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Topo da plataforma ───────────────────────────────────────
// Mapa circular (UV da tampa do cilindro): borda escura de contorno,
// anel rosado claro e centro com manchas orgânicas. Variantes:
// safe (rosado vivo), cracked (pálido rachado = desaba), moving
// (aro dourado = se move).
function buildPlatformTopMap(kind) {
    const W = 128;
    const H = 128;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const dx = (cx - 64) / 64;
        const dy = (cy - 64) / 64;
        const r = Math.sqrt(dx * dx + dy * dy);
        const ang = Math.atan2(dy, dx);
        const cellX = Math.floor(cx / 4);
        const cellY = Math.floor(cy / 4);
        const noise = (hash(cellX, cellY + 7) - 0.5) * 0.34
            + Math.sin(ang * 5 + r * 7) * 0.16
            + Math.sin(ang * 9 - r * 11) * 0.10;

        if (r > 0.985) return 'K';
        if (kind === 'cracked') {
            // Pálido e rachado: leitura imediata de "vai desabar".
            let ch = noise > 0.18 ? 'P' : (noise < -0.22 ? 'p' : 'P');
            if (r > 0.90) ch = 'p';
            // Rachaduras escuras radiais irregulares.
            const crack = Math.abs(Math.sin(ang * 3 + Math.sin(r * 9) * 0.7 + 1.2));
            const crack2 = Math.abs(Math.sin(ang * 5 - r * 6 + 3.1));
            if ((crack < 0.07 && r > 0.18) || (crack2 < 0.05 && r > 0.45)) ch = '1';
            if (r < 0.16) ch = 'p';
            return ch;
        }
        // Segura / móvel: topo rosado vivo.
        let ch;
        const tone = noise + (1 - r) * 0.35;
        if (tone < -0.28) ch = '5';
        else if (tone < 0.05) ch = '6';
        else if (tone < 0.38) ch = '7';
        else ch = '8';
        if (r > 0.90) ch = '4';           // borda carmesim
        if (r > 0.955) ch = '2';          // contorno roxo
        if (kind === 'moving' && r > 0.80 && r <= 0.90) {
            // Aro dourado segmentado: assinatura da plataforma móvel.
            ch = Math.sin(ang * 8) > -0.25 ? 'F' : 'E';
        }
        // Brilho úmido em clusters.
        if (tone > 0.42 && hash(Math.floor(cx / 6), Math.floor(cy / 6) + 13) > 0.82) ch = 'B';
        // Manchinhas de comida digerindo.
        if (hash(cellX, cellY + 23) > 0.94 && r < 0.8) ch = '9';
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Lateral da plataforma ────────────────────────────────────
// u = volta, v = altura (0 topo). Roxo/carmesim com estrias
// verticais orgânicas, brilho do ácido embaixo.
function buildPlatformSideMap(kind) {
    const W = 256;
    const H = 64;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / W;
        const v = cy / H; // 0 topo da lateral
        const cellX = Math.floor(cx / 8) % (W / 8);
        const cellY = Math.floor(cy / 8);
        const streaks = Math.sin(TAU * (14 * u + 0.3 * Math.sin(v * 5 + u * 9)));
        const streaks2 = Math.sin(TAU * (27 * u - v * 1.5) + 2.0);
        let tone = streaks * 0.30 + streaks2 * 0.14
            - v * 0.55 + (hash(cellX, cellY + 9) - 0.5) * 0.34;
        let ch;
        if (kind === 'cracked') {
            ch = tone < -0.35 ? '2' : (tone < 0.05 ? 'p' : 'P');
            const crack = Math.abs(Math.sin(TAU * (6 * u) + v * 4.5 + 0.8));
            if (crack < 0.08) ch = '1';
        } else {
            if (tone < -0.55) ch = '1';
            else if (tone < -0.25) ch = '2';
            else if (tone < 0.08) ch = '3';
            else if (tone < 0.40) ch = '4';
            else ch = '5';
        }
        if (v < 0.10) ch = kind === 'cracked' ? 'p' : '6'; // lábio do topo
        // Reflexo quente do ácido na base.
        if (v > 0.82 && hash(cellX, cellY + 31) > 0.55) ch = 'C';
        if (v > 0.94) ch = 'D';
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Gêiser de ácido (coluna) ─────────────────────────────────
// u = volta da coluna, v = altura; tile vertical repetível com
// filetes subindo e espuma. A erupção é geometria (escala Y) com
// aviso de bolha crescendo — ver Biomes.js/EstomagoModule.
function buildGeyserMap() {
    const W = 64;
    const H = 128;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / W;
        const v = cy / H;
        const streaks = Math.sin(TAU * (5 * u + 0.4 * Math.sin(TAU * 2 * v + u * 6)));
        const cellX = Math.floor(cx / 6) % 11;
        const cellY = Math.floor(cy / 6) % 22;
        let ch;
        const tone = streaks * 0.4 + (hash(cellX, cellY + 3) - 0.5) * 0.4;
        if (tone < -0.3) ch = 'D';
        else if (tone < 0.1) ch = 'E';
        else if (tone < 0.45) ch = 'F';
        else ch = 'G';
        if (hash(cellX, cellY + 43) > 0.88) ch = 'H';
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Detrito de comida (pedaço flutuando/caindo) ──────────────
function buildDebrisMap(variant) {
    const W = 64;
    const H = 56;
    const grid = makeGrid(W, H, (x, y) => {
        const dx = (x - 32) / (variant === 0 ? 27 : 23);
        const dy = (y - 28) / (variant === 0 ? 21 : 24);
        const ang = Math.atan2(dy, dx);
        const wobble = 1 + Math.sin(ang * 3 + variant * 2.1) * 0.14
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
        if (hash(cellX, cellY + 53) > 0.9) ch = '3'; // pontinhos escuros
        if (r > 0.86) ch = 'C';
        return ch;
    });
    return { w: W, h: H, rows: toRows(addOutline(grid)), palette: { ...PALETTE } };
}

// ─── Bolha de ácido ───────────────────────────────────────────
function buildBubbleMap() {
    const W = 32;
    const H = 32;
    const grid = makeGrid(W, H, (x, y) => {
        const dx = (x - 16) / 14;
        const dy = (y - 16) / 14;
        const r = Math.sqrt(dx * dx + dy * dy);
        if (r > 1) return '.';
        if (r > 0.82) return 'E';
        if (dx < -0.25 && dy < -0.25 && r < 0.62) return 'H';
        return r < 0.45 ? 'G' : 'F';
    });
    return { w: W, h: H, rows: toRows(addOutline(grid, 'D')), palette: { ...PALETTE } };
}

// ─── Abertura profunda da câmara ──────────────────────────────
// Fundo vermelho escuro assimétrico com dobras convergindo — destino
// estável no fim do trecho visível, sem anéis concêntricos.
function buildOpeningMap() {
    const W = 256;
    const H = 192;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const dx = (cx - 138) / 118;
        const dy = (cy - 104) / 88;
        const r = Math.sqrt(dx * dx + dy * dy);
        const ang = Math.atan2(dy, dx);
        const cellX = Math.floor(cx / 8);
        const cellY = Math.floor(cy / 8);
        const folds = Math.sin(ang * 6 + r * 5.5 + Math.sin(ang * 3) * 1.2);
        let tone = (r - 0.25) * 1.15 + folds * 0.16
            + (hash(cellX, cellY + 7) - 0.5) * 0.30;
        // Brilho do ácido na parte de baixo da abertura.
        if (dy > 0.45) tone += (dy - 0.45) * 0.9;
        let ch;
        if (r < 0.16) ch = '0';
        else if (r < 0.30) ch = '1';
        else if (tone < -0.35) ch = '1';
        else if (tone < -0.05) ch = '2';
        else if (tone < 0.28) ch = '3';
        else if (tone < 0.60) ch = '4';
        else ch = '9';
        if (dy > 0.72 && hash(cellX, cellY + 37) > 0.5) ch = 'D';
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...PALETTE } };
}

// ─── Pilha de detritos (barreira baixa do Estômago) ───────────
function buildDebrisPileMap() {
    const W = 96;
    const H = 48;
    const grid = makeGrid(W, H, (x, y) => {
        const dx = (x - 48) / 46;
        const dy = (y - 46) / 42;
        const r = Math.sqrt(dx * dx + dy * dy)
            * (1 + Math.sin(Math.atan2(dy, dx) * 4 + 1.0) * 0.10);
        if (r > 1 || y < 4) return '.';
        const cellX = Math.floor(x / 6);
        const cellY = Math.floor(y / 6);
        const noise = (hash(cellX, cellY + 11) - 0.5) + (1 - r) * 0.45;
        let ch;
        if (noise < -0.28) ch = '3';
        else if (noise < 0.02) ch = 'C';
        else if (noise < 0.32) ch = '9';
        else ch = 'A';
        if (hash(cellX, cellY + 61) > 0.88) ch = 'E'; // ácido escorrendo
        if (r > 0.88) ch = '2';
        return ch;
    });
    return { w: W, h: H, rows: toRows(addOutline(grid)), palette: { ...PALETTE } };
}

export const ESTOMAGO_SCENE_MAPS = {
    chamberWall: buildChamberWallMap(),
    acid: buildAcidMap(),
    platformTop: buildPlatformTopMap('safe'),
    platformTopCracked: buildPlatformTopMap('cracked'),
    platformTopMoving: buildPlatformTopMap('moving'),
    platformSide: buildPlatformSideMap('safe'),
    platformSideCracked: buildPlatformSideMap('cracked'),
    geyser: buildGeyserMap(),
    debris0: buildDebrisMap(0),
    debris1: buildDebrisMap(1),
    bubble: buildBubbleMap(),
    opening: buildOpeningMap(),
    debrisPile: buildDebrisPileMap(),
};

// Texturas que repetem (wrap nos dois eixos).
export const ESTOMAGO_SCENE_REPEAT = {
    chamberWall: true,
    acid: true,
    platformSide: true,
    platformSideCracked: true,
    geyser: true,
};
