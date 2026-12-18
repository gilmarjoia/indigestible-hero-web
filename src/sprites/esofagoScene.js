/**
 * esofagoScene.js — assets ilustrados do Esôfago em pixel art 16-bit
 *
 * Bioma 02 (2026-12-17): túnel muscular orgânico desenhado como dados
 * em texto (1 caractere = 1 pixel, '.' = transparente), mesma técnica
 * da Boca (bocaScene.js). Paleta da arte conceito do usuário: vermelho
 * profundo, carmesim, magenta, rosa, destaques laranja e sombras
 * roxo-escuras, com clusters de pixel, contornos escuros e brilho
 * úmido em blocos — sem gradiente suave.
 *
 * ESÔFAGO NÃO TEM DENTES: nenhum asset aqui reutiliza dente, gengiva,
 * língua ou mandíbula da Boca. Os obstáculos são contração/onda
 * muscular, dobra de tecido pendurada e parede de tecido.
 *
 * Texturas longitudinais (tunnelWall, trackFloor) são periódicas no
 * eixo v (frequências inteiras) e a geometria do EsofagoModule usa
 * uv.v = distância do traçado: textura fixa no mundo, offset zero.
 */

const OUTLINE = 'K';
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

function toRows(grid) {
    return grid.map(row => row.join(''));
}

function addOutline(grid, thickness = 1) {
    let out = grid.map(row => row.slice());
    for (let pass = 0; pass < thickness; pass++) {
        const src = out.map(row => row.slice());
        const h = src.length;
        const w = src[0].length;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (src[y][x] === '.') continue;
                const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1
                    || src[y - 1][x] === '.' || src[y + 1][x] === '.'
                    || src[y][x - 1] === '.' || src[y][x + 1] === '.';
                if (edge) out[y][x] = OUTLINE;
            }
        }
    }
    return out;
}

// Paleta muscular compartilhada (rampa do escuro roxo ao brilho
// laranja da arte conceito).
const MUSCLE_PALETTE = {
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
    '9': '#FF9E57', // destaque laranja
    A: '#FFC46B', // brilho laranja claro
    B: '#FFD9C0', // brilho úmido pálido
    M: '#E8B7D4', // muco rosado
    m: '#B87AA8', // muco sombra
};

// Rampa por valor de tom (-1..1) -> caractere da paleta.
function ramp(tone) {
    if (tone < -0.78) return '1';
    if (tone < -0.52) return '2';
    if (tone < -0.28) return '3';
    if (tone < -0.05) return '4';
    if (tone < 0.18) return '5';
    if (tone < 0.42) return '6';
    if (tone < 0.64) return '7';
    if (tone < 0.82) return '8';
    return '9';
}

// ─── Parede do túnel muscular ─────────────────────────────────
// u = volta completa do túnel (0 topo, 0,25 direita, 0,5 fundo,
// 0,75 esquerda), v = ao longo do traçado (tile periódico).
// Dobras longitudinais serpenteando + sombreamento transversal de
// contração irregular: nada de anéis geométricos repetitivos nem
// padrão espelhado (fases diferentes por lado, frequências inteiras
// só para o tile fechar sem costura).
function buildTunnelWallMap() {
    const W = 512;
    const H = 512;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / W;
        const v = cy / H;
        const cellX = Math.floor(cx / 8);
        const cellY = Math.floor(cy / 8) % (H / 8);

        // Dobras longitudinais: bandas musculares correndo ao longo
        // do túnel, serpenteando com fases assimétricas.
        const bands = Math.sin(TAU * (7 * u
            + 0.30 * Math.sin(TAU * 2 * v + 1.3)
            + 0.16 * Math.sin(TAU * 5 * v + u * 9.0)));
        const bands2 = Math.sin(TAU * (13 * u
            - 0.22 * Math.sin(TAU * 3 * v + 4.0)) + 2.1);
        // Contrações transversais MUITO quebradas (correção da
        // auditoria 2026-12-17: nada de anéis/espiral concêntrica):
        // amplitude baixa, fase deslocada forte com u (a crista vira
        // diagonal irregular, nunca fecha em volta) e amplitude
        // modulada por setor assimétrico — trechos da volta quase
        // não têm banda transversal. Quem manda são as dobras
        // LONGITUDINAIS acima.
        const sector = 0.25 + 0.75 * Math.abs(
            Math.sin(Math.PI * u + 0.9 + Math.sin(TAU * 2 * v) * 0.6));
        const squeeze = Math.sin(TAU * (4 * v
            + 0.95 * Math.sin(TAU * 2 * u + 0.7)
            + 0.50 * Math.sin(TAU * 5 * u + 2.9)
            + 0.30 * Math.sin(TAU * 3 * v - u * 11.0))) * sector;
        const squeeze2 = Math.sin(TAU * (9 * v
            + 0.85 * Math.sin(TAU * 3 * u + 5.1)
            + 0.40 * Math.sin(TAU * 7 * u + 1.2)) + 1.4) * sector;
        // Fibras longitudinais finas correndo pelo túnel, fase
        // serpenteando com v — reforçam a direção da viagem e
        // quebram qualquer leitura de anel.
        const fibre = Math.sin(TAU * (21 * u
            + 0.55 * Math.sin(TAU * 2 * v + u * 17.0)
            + 0.25 * Math.sin(TAU * 6 * v + 2.0)));

        // Luz: laterais e topo recebem mais; o fundo do túnel
        // (u≈0,5, atrás da pista) fica em sombra roxa.
        const sideLight = 0.30 + 0.42 * Math.abs(Math.sin(u * Math.PI));
        const topLight = u < 0.14 || u > 0.86 ? -0.10 : 0;
        let tone = bands * 0.44 + bands2 * 0.22 + fibre * 0.10
            + squeeze * 0.10 + squeeze2 * 0.05
            + sideLight - 0.42 + topLight
            + (hash(cellX, cellY + 7) - 0.5) * 0.34;

        // Veias: linhas escuras finas serpenteando ao longo do túnel.
        const vein = Math.abs(Math.sin(TAU * (11 * u
            + 0.45 * Math.sin(TAU * 2 * v + u * 14.0)) + 0.9));
        if (vein < 0.07 && hash(cellX, cellY + 19) > 0.25) tone -= 0.55;

        let ch = ramp(tone);
        // Brilho úmido: traços curtos laranja/pálidos nas cristas,
        // quebrados por clusters — nunca arco completo.
        if (tone > 0.68 && hash(Math.floor(cx / 6), Math.floor(cy / 6) % 86 + 31) > 0.80) {
            ch = hash(cellX, cellY + 43) > 0.5 ? 'A' : '9';
        }
        if (tone > 0.86 && hash(Math.floor(cx / 7), Math.floor(cy / 7) % 74 + 53) > 0.90) ch = 'B';
        // Filetes de muco escorrendo nas paredes (trechos curtos).
        const mucus = Math.abs(Math.sin(TAU * (5 * u + 1.7)
            + Math.sin(TAU * 3 * v) * 0.8));
        if (mucus < 0.045 && u > 0.08 && u < 0.92
            && hash(cellX, cellY + 61) > 0.45) {
            ch = hash(cellX, cellY + 67) > 0.4 ? 'M' : 'm';
        }
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...MUSCLE_PALETTE } };
}

// ─── Pista de tecido muscular ─────────────────────────────────
// u = largura da pista, v = ao longo do traçado (tile longo,
// periódico). Dobras transversais irregulares com crista brilhante,
// manchas assimétricas, bordas em sombra ondulante — NENHUMA linha
// longitudinal de faixa (as lanes são só lógica, como na língua).
function buildTrackFloorMap() {
    const W = 256;
    const H = 512;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / (W - 1);
        const v = cy / H;
        const cellX = Math.floor(cx / 8);
        const cellY = Math.floor(cy / 8) % (H / 8);
        const edgeDist = Math.min(u, 1 - u);

        // 4 dobras transversais por tile, espaçamento/profundidade
        // desiguais, crista serpenteando com u.
        const folds = [
            [0.10, 0.95], [0.38, 0.70], [0.63, 1.05], [0.88, 0.62],
        ];
        let foldTone = 0;
        for (const [fv, amp] of folds) {
            let d = Math.abs(v - fv
                + Math.sin(u * 9.0 + fv * 40.0) * 0.012
                + Math.sin(u * 23.0 + fv * 90.0) * 0.005);
            d = Math.min(d, 1 - d);
            // Crista clara logo antes do vale escuro da dobra.
            foldTone += amp * (Math.exp(-((d - 0.030) ** 2) / 0.00045) * 0.55
                - Math.exp(-(d ** 2) / 0.00030) * 0.75);
        }
        // Fibras longitudinais suaves (sem linha reta: fase ondula).
        const fibre = Math.sin(TAU * (9 * u
            + 0.20 * Math.sin(TAU * 3 * v + u * 6.0))) * 0.13;
        const patch = Math.sin(TAU * (2 * v + u * 1.7)
            + Math.sin(TAU * (3 * v - u * 2.3)) * 1.2) * 0.20;
        // Borda em sombra de largura ondulante, fases por lado.
        const edgeWobble = 0.10
            + (u < 0.5 ? Math.sin(TAU * 3 * v + 0.8) : Math.sin(TAU * 4 * v + 3.4)) * 0.025;
        const edgeShade = -0.85 * smooth((edgeWobble - edgeDist) / 0.10);

        let tone = 0.16 + foldTone + fibre + patch + edgeShade
            + (hash(cellX, cellY + 11) - 0.5) * 0.30;
        let ch = ramp(tone);
        // Brilho úmido em traços curtos inclinados nas cristas.
        if (tone > 0.62 && hash(Math.floor(cx / 6), Math.floor(cy / 6) % 86 + 23) > 0.78) {
            ch = hash(cellX, cellY + 29) > 0.45 ? 'A' : '9';
        }
        if (tone > 0.88 && hash(Math.floor(cx / 7), Math.floor(cy / 7) % 74 + 37) > 0.92) ch = 'B';
        // Muco espalhado: manchinhas rosadas pequenas e raras.
        if (hash(Math.floor(cx / 7), Math.floor(cy / 7) % 74 + 47) > 0.972 && edgeDist > 0.16) {
            ch = hash(cellX, cellY + 59) > 0.35 ? 'm' : 'M';
        }
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...MUSCLE_PALETTE } };
}

// ─── Abertura profunda ao fundo ───────────────────────────────
// Destino escuro assimétrico com dobras de tecido convergindo e
// filete de muco — sem anéis concêntricos (alvo = caleidoscópio).
function buildOpeningMap() {
    const W = 256;
    const H = 384;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const nx = (cx - (W - 1) / 2) / (W / 2);
        const ny = cy / (H - 1);

        const fold = Math.sin(nx * 5.2 + ny * 9.0 + Math.sin(ny * 6.0) * 0.9);
        let ch = ny < 0.20 ? '3' : ny < 0.55 ? '2' : ny < 0.82 ? '1' : '0';
        if (Math.abs(nx) > 0.70 && fold > 0.40) ch = '4';
        if (Math.abs(nx) > 0.88 && fold < -0.30) ch = '1';

        // Abertura: elipse deformada por ângulo/lado/clusters.
        const dx = (nx - 0.04) / 0.58;
        const dy = (ny - 0.44) / 0.24;
        const ang = Math.atan2(dy, dx);
        const r0 = Math.sqrt(dx * dx + dy * dy);
        const warp = Math.sin(ang * 2 + 1.9) * 0.34
            + Math.sin(ang * 5 - 0.4) * 0.16
            + Math.sin(ang * 8 + 3.1) * 0.07
            + Math.sin(ny * 19 + nx * 3.7) * 0.06
            + Math.sin(ny * 7.0 - nx * 9.0) * 0.08;
        const r = r0 + warp * (0.35 + r0);
        if (r < 1.30) {
            const depth = r
                + Math.sin(ang * 3 + 0.6) * 0.38
                + Math.sin(ang * 7 - 1.8) * 0.14
                + Math.sin(ang * 11 + ny * 6.0) * 0.07
                + (dx > 0 ? dx * 0.20 : -dx * 0.05)
                + (hash(Math.floor(cx / 10), Math.floor(cy / 10)) - 0.5) * 0.22;
            if (depth < 0.36) ch = '0';
            else if (depth < 0.55) ch = '1';
            else if (depth < 0.72) ch = '2';
            else if (depth < 0.88) ch = '3';
            else if (depth < 1.02) ch = '4';
            else if (depth < 1.16) ch = '5';
            else ch = '5';
            // Luz molhada em trechos curtos da borda inferior.
            if (dy > 0.32 && dx < 0.30 && r > 0.55 && r < 1.18
                && hash(Math.floor(cx / 14), Math.floor(cy / 6)) > 0.42) {
                ch = String(Math.min(8, Number(ch) + 1));
            }
            if (dx < -0.48 && dy < -0.04 && r > 0.6) {
                ch = String(Math.max(1, Number(ch) - 1));
            }
        }

        // Estrias de tecido convergindo, quebradas (nunca anéis).
        const streak = Math.abs(Math.sin(ang * 7 + r0 * 2.2
            + Math.sin(ang * 3) * 1.4));
        if (r >= 1.02 && r < 1.85 && streak < 0.16
            && hash(Math.floor(cx / 12), Math.floor(cy / 8)) > 0.35) {
            ch = fold > 0 ? '5' : '2';
        }
        // Filete de muco pendurado do topo, deslocado do centro.
        const strandX = 0.22 + Math.sin(ny * 9.0) * 0.03;
        if (Math.abs(nx - strandX) < 0.035 && ny < 0.34) {
            ch = Math.abs(nx - strandX) < 0.016 ? 'M' : 'm';
        }
        if (Math.abs(nx - strandX) < 0.07 && ny >= 0.34 && ny < 0.42) {
            ch = Math.abs(nx - strandX) < 0.035 ? 'M' : 'm';
        }
        return ch;
    });
    return { w: W, h: H, rows: toRows(grid), palette: { ...MUSCLE_PALETTE } };
}

// ─── Gota de muco pendurada ───────────────────────────────────
function buildMucusDropMap() {
    const W = 32;
    const H = 64;
    const grid = makeGrid(W, H, (x, y) => {
        const nx = (x - (W - 1) / 2) / (W / 2);
        const ny = y / (H - 1);
        // Fio fino no topo engrossando na gota da ponta.
        const halfW = ny < 0.55
            ? 0.10 + ny * 0.16
            : 0.19 + Math.sin((ny - 0.55) / 0.45 * Math.PI) * 0.38;
        if (Math.abs(nx) > halfW || ny > 0.985) return '.';
        let ch = nx > 0.18 ? 'm' : 'M';
        if (nx < -0.10 && ny > 0.58 && ny < 0.90) ch = 'B';
        if (ny > 0.90) ch = 'm';
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        palette: { K: '#5E1233', B: '#FFF3F8', M: '#E8B7D4', m: '#B87AA8' },
    };
}

// ─── Partículas de comida flutuando ───────────────────────────
function buildFoodChunkMap(variant = 0) {
    const W = 32;
    const H = 32;
    const grid = makeGrid(W, H, (x, y) => {
        const nx = (x - (W - 1) / 2) / (W / 2);
        const ny = (y - (H - 1) / 2) / (H / 2);
        const ang = Math.atan2(ny, nx);
        const r = Math.sqrt(nx * nx + ny * ny)
            + Math.sin(ang * 3 + variant * 2.4) * 0.13
            + Math.sin(ang * 5 - variant * 1.1) * 0.07;
        if (r > 0.92) return '.';
        const cell = hash(Math.floor(x / 5) + variant * 17, Math.floor(y / 5));
        let ch = variant === 0
            ? (cell > 0.62 ? 'G' : cell > 0.30 ? 'O' : 'o')
            : (cell > 0.66 ? 'Y' : cell > 0.34 ? 'O' : 'o');
        if (nx < -0.25 && ny < -0.20 && cell > 0.4) ch = 'H';
        if (r > 0.74) ch = 'o';
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        // Paleta apagada (correção da auditoria 2026-12-17):
        // decoração leve, sem contorno preto nem cores sólidas de
        // obstáculo — combinada com opacidade no EsofagoModule.
        palette: {
            K: '#8A5A30', H: '#F7E3C0', Y: '#E8C87A',
            O: '#D9A05E', o: '#B07F45', G: '#A9BC7E',
        },
    };
}

// ─── Obstáculo: dobra de tecido pendurada (slot 'tooth') ──────
// Contração que desce do teto/parede sobre uma faixa: raiz larga
// no topo (entra no teto do túnel, sem ilha flutuante), corpo
// estreitando e ponta arredondada embaixo. Desliza por baixo.
// Sprite alto (32×128): a raiz some dentro do teto em qualquer
// ângulo; a ponta marca o AABB de sempre.
function buildTissueFoldMap() {
    const W = 96;
    const H = 128;
    const grid = makeGrid(W, H, (x, y) => {
        const nx = (x - (W - 1) / 2) / (W / 2);
        const ny = y / (H - 1); // 0 topo (raiz) … 1 ponta
        // Silhueta (correção da auditoria 2026-12-17, iterada após
        // captura): raiz SÓLIDA em leque de largura total até a
        // borda superior — sem recorte, sem dither, sem franja — e
        // ombros longos em declive fundindo no teto/paredes. O
        // corpo é bem mais estreito que o leque e curva com sway,
        // para não ler como coluna vertical reta. O sprite é
        // posicionado com a raiz bem dentro do teto do túnel.
        let halfW;
        if (ny < 0.10) halfW = 1.02;
        else if (ny < 0.46) halfW = 1.02 - (ny - 0.10) * 1.85;
        else if (ny < 0.82) halfW = 0.35 - (ny - 0.46) * 0.10
            + Math.sin(ny * 15.0) * 0.03;
        else halfW = 0.32 * Math.sqrt(Math.max(0.08,
            1 - ((ny - 0.82) / 0.22) ** 2));
        const sway = Math.sin(ny * 4.6 + 0.4) * 0.16 * ny
            + ny * ny * 0.08;
        if (Math.abs(nx - sway) > halfW) return '.';
        const lx = nx - sway;
        // Dobras DIAGONAIS fortes + luz à esquerda; a raiz escurece
        // em direção ao teto (sombra roxa, nunca preto) para fundir
        // com a parede do túnel atrás dela. Brilho laranja só em
        // clusters pequenos, nunca faixa vertical larga.
        const fold = Math.sin(lx * 13.0 + ny * 17.0
            + Math.sin(ny * 7.0) * 1.4);
        const fold2 = Math.sin(lx * 23.0 - ny * 11.0);
        // Corpo mais escuro e roxo que a onda (legibilidade
        // 2026-12-17): quem chama o olho é a PONTA pálida e o vão
        // claro embaixo dela, não o corpo.
        let tone = 0.08 - lx * 0.55 + fold * 0.26 + fold2 * 0.10
            - smooth((0.46 - ny) / 0.46) * 1.05
            - smooth((ny - 0.82) / 0.18) * 0.32
            + (hash(Math.floor(x / 6), Math.floor(y / 8)) - 0.5) * 0.30;
        let ch = ramp(tone);
        if (tone > 0.68 && hash(Math.floor(x / 8), Math.floor(y / 10)) > 0.86) ch = '9';
        if (lx < -halfW * 0.45 && ny > 0.50 && ny < 0.90
            && hash(Math.floor(x / 7), Math.floor(y / 9)) > 0.97) ch = '9';
        // Muco escorrendo num filete lateral fino.
        if (Math.abs(lx - halfW * 0.55) < 0.045 && ny > 0.45 && ny < 0.94
            && hash(Math.floor(x / 5), Math.floor(y / 12)) > 0.45) ch = 'M';
        // ARO PÁLIDO DA PONTA (legibilidade): faixa clara de muco
        // contornando a ponta livre — é a linha que separa "vão
        // por baixo" de "tecido". Leitura: pendurado com ponta
        // clara e vão embaixo = ABAIXAR.
        if (ny > 0.90 && ny <= 0.955) ch = hash(Math.floor(x/6),9) > 0.25 ? '8' : '7';
        if (ny > 0.955) ch = hash(Math.floor(x/5),11) > 0.3 ? 'B' : 'M';
        return ch;
    });
    // Borda do corpo/ponta em roxo-magenta escuro, NUNCA preto:
    // contorno preto desenhava placa/cortina com moldura (prova
    // anterior). Tecido funde no túnel; quem separa é o tom.
    const outlined = grid.map(row => row.slice());
    for (let y = Math.floor(H * 0.58); y < H; y++) {
        for (let x = 0; x < W; x++) {
            if (grid[y][x] === '.') continue;
            const edge = x === 0 || y === H - 1 || x === W - 1
                || grid[y - 1][x] === '.' || grid[y + 1][x] === '.'
                || grid[y][x - 1] === '.' || grid[y][x + 1] === '.';
            if (edge) outlined[y][x] = '2';
        }
    }
    return {
        w: W, h: H, rows: toRows(outlined),
        palette: { ...MUSCLE_PALETTE },
    };
}

// ─── Obstáculo: onda peristáltica (slot 'muscleWave') ─────────
// Crista muscular atravessando a faixa, enraizada na pista (a base
// do sprite entra no chão), corcovas irregulares com brilho laranja
// no topo. Desliza por baixo quando ela sobe / desvia.
function buildPeristalticWaveMap() {
    const W = 128;
    const H = 64;
    const grid = makeGrid(W, H, (x, y) => {
        const u = x / (W - 1);
        const ny = y / (H - 1); // 0 topo … 1 base
        // Silhueta da crista: corcovas desiguais, bordas descendo
        // para fundir na pista dos lados.
        const crest = 0.10
            + Math.sin(u * 12.0 + 0.8) * 0.05
            + Math.sin(u * 23.0 + 2.6) * 0.03
            + Math.pow(Math.abs(u - 0.5) * 2, 2.4) * 0.26;
        if (ny < crest) return '.';
        const depth = (ny - crest) / Math.max(0.05, 1 - crest);
        // Bandas de dobra seguindo a crista.
        const band = Math.sin(depth * 16.0 - u * 5.0
            + Math.sin(u * 9.0) * 1.1);
        let tone = 0.16 - depth * 0.48 + band * 0.16 + (Math.sin(u * 44.0) > 0.72 ? 0.30 : 0)
            + (hash(Math.floor(x / 8), Math.floor(y / 8)) - 0.5) * 0.26;
        let ch = ramp(tone);
        // CRISTA CLARA GROSSA (legibilidade 2026-12-17): faixa
        // creme/laranja contínua no topo + sulco escuro logo
        // abaixo. É a assinatura da onda: barreira baixa no chão
        // com topo claro = PULAR. Nenhum outro obstáculo do
        // Esôfago tem essa faixa.
        if (depth < 0.18) {
            ch = depth < 0.08
                ? (hash(Math.floor(x / 9), 3) > 0.35 ? 'B' : 'A')
                : (hash(Math.floor(x / 8), 4) > 0.4 ? 'A' : '9');
        } else if (depth < 0.27) {
            ch = '2';
        }
        // Base escura enraizada: fecha a silhueta contra a pista.
        if (depth > 0.86) ch = depth > 0.94 ? '1' : '2';
        // Muco na face da onda.
        if (hash(Math.floor(x / 8), Math.floor(y / 7)) > 0.965 && depth > 0.2) ch = 'm';
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        palette: { ...MUSCLE_PALETTE, K: '#3D0A24' },
    };
}

// ─── Obstáculo: parede de tecido (slot 'wall') ────────────────
// Contração que fecha a faixa: massa muscular enraizada na pista
// e nas laterais, dobras verticais, topo irregular. Só desviando.
function buildTissueWallMap() {
    const W = 64;
    const H = 96;
    const grid = makeGrid(W, H, (x, y) => {
        const u = x / (W - 1);
        const ny = y / (H - 1); // 0 topo … 1 base
        const top = 0.05 + Math.sin(u * 10.0 + 1.2) * 0.035
            + Math.sin(u * 21.0) * 0.02
            + Math.pow(Math.abs(u - 0.48) * 2, 3) * 0.10;
        if (ny < top) return '.';
        // Dobras verticais profundas + luz no centro-esquerda.
        const fold = Math.sin(u * 26.0 + Math.sin(ny * 7.0) * 1.3);
        const fold2 = Math.sin(u * 47.0 - ny * 4.0);
        let tone = 0.10 - Math.abs(u - 0.38) * 0.45
            + fold * 0.34 + fold2 * 0.12
            - smooth((ny - 0.80) / 0.20) * 0.30
            + (hash(Math.floor(x / 7), Math.floor(y / 8)) - 0.5) * 0.26;
        let ch = ramp(tone);
        // Topo ESCURO (legibilidade): a parede não tem crista
        // clara de pular nem ponta pálida de abaixar — é massa
        // alta de colunas verticais fechando a faixa = DESVIAR.
        if (ny - top < 0.09) ch = hash(Math.floor(x / 8), 2) > 0.4 ? '2' : '3';
        if (tone > 0.62 && hash(Math.floor(x / 10), Math.floor(y / 10)) > 0.8) ch = '8';
        // Filetes de muco descendo pelas dobras.
        if (Math.abs(Math.sin(u * 26.0 + 1.57)) < 0.10 && ny > 0.25
            && hash(Math.floor(x / 6), Math.floor(y / 14)) > 0.45) ch = 'M';
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        palette: { ...MUSCLE_PALETTE, K: '#3D0A24' },
    };
}

// ─── Protrusão de parede (decoração que passa) ────────────────
function buildWallFoldMap(variant = 0) {
    const W = 64;
    const H = 64;
    const grid = makeGrid(W, H, (x, y) => {
        const nx = (x - (W - 1) / 2) / (W / 2);
        const ny = (y - (H - 1) / 2) / (H / 2);
        const ang = Math.atan2(ny, nx);
        const r = Math.sqrt(nx * nx + ny * ny)
            + Math.sin(ang * 3 + variant * 2.1) * 0.10
            + Math.sin(ang * 6 - variant) * 0.05;
        if (r > 0.96) return '.';
        const fold = Math.sin(ang * 5 + r * 7.0 + variant * 1.7);
        let tone = 0.34 - r * 0.42 + fold * 0.20 - nx * 0.22
            + (hash(Math.floor(x / 7), Math.floor(y / 7)) - 0.5) * 0.26;
        let ch = ramp(tone);
        if (tone > 0.58 && hash(Math.floor(x / 9), Math.floor(y / 9)) > 0.6) ch = '9';
        if (r > 0.82) ch = '3';
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        palette: { ...MUSCLE_PALETTE },
    };
}

export const ESOFAGO_SCENE_MAPS = {
    tunnelWall: buildTunnelWallMap(),
    trackFloor: buildTrackFloorMap(),
    opening: buildOpeningMap(),
    mucusDrop: buildMucusDropMap(),
    foodChunk0: buildFoodChunkMap(0),
    foodChunk1: buildFoodChunkMap(1),
    tissueFold: buildTissueFoldMap(),
    peristalticWave: buildPeristalticWaveMap(),
    tissueWall: buildTissueWallMap(),
    wallFold0: buildWallFoldMap(0),
    wallFold1: buildWallFoldMap(1),
};

export const ESOFAGO_SCENE_REPEAT = {
    tunnelWall: true,
    trackFloor: true,
};
