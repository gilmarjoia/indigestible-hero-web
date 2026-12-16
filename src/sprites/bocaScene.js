/**
 * bocaScene.js — assets ilustrados da Boca em pixel art 16-bit
 *
 * Reconstrução 2.5D (2026-12-15): a arte vem destes assets em camadas,
 * não de reduzir a resolução de uma cena 3D. Fundo da garganta, céu da
 * boca/gengivas, bochechas assimétricas, língua, dentes superiores e
 * inferiores são mapas de pixel separados, com paleta controlada,
 * clusters visíveis, contornos escuros e sombras/highlights em blocos.
 *
 * Formato do projeto: { w, h, rows, palette }, 1 caractere = 1 pixel,
 * '.' = transparente. As formas são desenhadas por silhueta e clusters
 * de cor; a quantização em células evita ruído de 1 px e gradiente suave.
 */

const OUTLINE = 'K';
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };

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

// ─── Camada 1: garganta profunda e cavidade da boca ───────────
// Fundo retrato 256×512. A abertura fica um pouco acima do centro,
// atrás do horizonte da língua, com abertura assimétrica e
// úvula deslocada — sem anéis concêntricos nem padrão radial.
function buildThroatBackgroundMap() {
    const W = 256;
    const H = 512;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const nx = (cx - (W - 1) / 2) / (W / 2);
        const ny = cy / (H - 1);

        // Cavidade muscular escura, mais roxa nas bordas inferiores.
        const fold = Math.sin(nx * 4.4 + ny * 8.0 + Math.sin(ny * 7.0) * 0.8);
        let ch = ny < 0.16 ? 'a' : ny < 0.58 ? 'b' : ny < 0.82 ? 'c' : 'd';
        if (Math.abs(nx) > 0.72 && fold > 0.45) ch = 'e';
        if (Math.abs(nx) > 0.86 && fold < -0.35) ch = 'd';
        if (ny > 0.68 && Math.abs(nx) < 0.72) ch = 'd';

        // Garganta: abertura escura profunda e ASSIMÉTRICA. Sem
        // anéis concêntricos: a profundidade é deformada por ângulo,
        // lado e clusters, então as faixas de cor serpenteiam como
        // dobras de tecido em vez de formar um alvo de círculos
        // (que, expandindo, lia como caleidoscópio — feedback do
        // usuário jogando em 2026-12-16).
        const dx = (nx - 0.03) / 0.60;
        const dy = (ny - 0.42) / 0.205;
        const ang = Math.atan2(dy, dx);
        const r0 = Math.sqrt(dx * dx + dy * dy);
        const warp = Math.sin(ang * 2 + 0.7) * 0.20
            + Math.sin(ang * 5 - 1.1) * 0.09
            + Math.sin(ang * 9 + 2.3) * 0.04
            + Math.sin(ny * 21 + nx * 3.1) * 0.035;
        const r = r0 + warp * (0.35 + r0);
        if (r < 1.28) {
            // Profundidade aparente deformada: mesmo raio, cores
            // diferentes conforme o lado/ângulo — nada de anel.
            const depth = r
                + Math.sin(ang * 3 + 2.0) * 0.20
                + Math.sin(ang * 7 - 0.6) * 0.06
                + (dx > 0 ? dx * 0.10 : -dx * 0.04)
                + (hash(Math.floor(cx / 10), Math.floor(cy / 10)) - 0.5) * 0.10;
            if (depth < 0.34) ch = '0';
            else if (depth < 0.52) ch = '1';
            else if (depth < 0.68) ch = '2';
            else if (depth < 0.82) ch = '3';
            else if (depth < 0.94) ch = '5';
            else if (depth < 1.06) ch = '6';
            else ch = '7';

            // Luz molhada em trechos curtos e assimétricos da borda
            // inferior/esquerda — nunca um arco completo.
            if (dy > 0.30 && dx < 0.25 && r > 0.55 && r < 1.15
                && hash(Math.floor(cx / 14), Math.floor(cy / 6)) > 0.45) {
                ch = String(Math.min(6, Number(ch) + 1));
            }
            if (dx < -0.45 && dy < -0.05 && r > 0.6) {
                ch = String(Math.max(1, Number(ch) - 1));
            }
        }

        // Dobras de tecido convergindo para a abertura: estrias
        // radiais irregulares e quebradas (nunca anéis), só na
        // borda externa, para a garganta ler como destino profundo.
        if (r >= 1.05 && r < 1.75) {
            const streak = Math.sin(ang * 11 + Math.sin(ang * 3) * 2.2 + r * 1.6);
            const broken = hash(Math.floor(cx / 12), Math.floor(cy / 12));
            if (streak > 0.55 && broken > 0.30) ch = 'e';
            else if (streak < -0.62 && broken > 0.45) ch = 'd';
        }

        // Úvula pendurada, deslocada do centro, com filete de saliva:
        // quebra qualquer leitura radial/simétrica do fundo.
        const ux = (nx - 0.06) / 0.095;
        const uy = (ny - 0.295) / 0.082;
        if (ux * ux + uy * uy < 1) ch = ux > 0.25 ? '5' : '6';
        if (ux * ux + uy * uy < 0.32 && ux < -0.1) ch = '7';
        if (Math.abs(nx - 0.078) < 0.010 && ny > 0.365 && ny < 0.50) ch = 's';

        return ch;
    });
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            '0': '#020006', '1': '#14020E', '2': '#30041B', '3': '#56081F',
            '4': '#820E2A', '5': '#A81634', '6': '#C12747', '7': '#E85D7E',
            a: '#6E0A24', b: '#4A0616', c: '#32030F', d: '#1D0109',
            e: '#8E0E2A', s: '#7FB6D9',
        },
    };
}

// ─── Camada 2: céu da boca e gengivas ─────────────────────────
// Recorte com transparência: arco do palato, rugas transversais,
// crista central e gengiva recortada onde nascem os dentes superiores.
function buildPalateMap() {
    const W = 256;
    const H = 160;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const nx = (cx - (W - 1) / 2) / (W / 2);
        const ny = cy / (H - 1);
        const bottom = 0.66 - 0.30 * Math.pow(Math.abs(nx), 1.7)
            + Math.sin(nx * 13.0) * 0.018;
        if (ny > bottom) return '.';

        const wave = Math.sin(cx * 0.055) * 3.0 + Math.sin(cx * 0.021 + 1.1) * 2.0;
        const d = (((cy + wave) % 34) + 34) % 34 / 34;
        let ch;
        if (d < 0.10) ch = 'D';
        else if (d < 0.36) ch = 'S';
        else if (d < 0.68) ch = 'M';
        else if (d < 0.82) ch = 'L';
        else ch = 'S';

        // Crista central e sombra junto às bochechas.
        if (Math.abs(cx - (W - 1) / 2) < 3) ch = 'D';
        if (Math.abs(nx) > 0.82) ch = 'S';
        if (Math.abs(nx) > 0.94) ch = 'D';

        // Gengiva: banda rosada recortada na borda inferior.
        const gum = bottom - ny;
        if (gum < 0.13) {
            const scallop = Math.sin(cx * 0.24 + Math.sin(cx * 0.05) * 1.4);
            ch = scallop > 0.45 ? 'G' : 'g';
            if (gum < 0.035) ch = 'D';
        }
        // Brilho molhado em traços curtos.
        if (hash(Math.floor(cx / 12), Math.floor(cy / 8)) > 0.86 && ch === 'L') ch = 'H';
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        palette: {
            K: '#2B0714', H: '#FFC2D1', L: '#FF8FA3', M: '#C2183F',
            S: '#8E0E2E', D: '#4A0616', G: '#F0567A', g: '#B31235',
        },
    };
}

// ─── Camada 3: bochechas internas assimétricas ────────────────
// Cada lado tem silhueta e dobras próprias. A borda interna tem uma
// crista clara e um contorno escuro, como uma ilustração de arcade.
function buildCheekMap(side = -1) {
    const W = 144;
    const H = 384;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = side < 0 ? cx / (W - 1) : 1 - cx / (W - 1); // 0 fora, 1 centro
        const ny = cy / (H - 1);
        const taper = smooth(ny / 0.10) * smooth((1 - ny) / 0.16);
        const boundary = (side < 0 ? 0.72 : 0.67)
            - 0.22 * Math.sin(ny * Math.PI)
            + (side < 0 ? 0.045 * Math.sin(ny * 11.0) : 0.06 * Math.sin(ny * 8.0 + 1.7));
        if (u > boundary * (0.35 + 0.65 * taper)) return '.';

        const foldPhase = u * (side < 0 ? 5.2 : 4.5)
            + ny * (side < 0 ? 7.5 : 6.4)
            + Math.sin(ny * 6.0 + (side < 0 ? 0 : 1.4)) * 0.55;
        const fold = Math.sin(foldPhase * Math.PI);
        let ch;
        if (fold > 0.72) ch = 'L';
        else if (fold > 0.18) ch = 'M';
        else if (fold > -0.42) ch = 'S';
        else ch = 'D';

        // Crista interna brilhante e sombra profunda junto à garganta.
        const edgeDist = boundary - u;
        if (edgeDist < 0.030) ch = 'H';
        else if (edgeDist < 0.09 && fold > -0.2) ch = 'L';
        if (ny > 0.78 && ch === 'L') ch = 'M';
        if (ny > 0.90) ch = 'D';

        // Papilas/veias em clusters raros.
        const n = hash(Math.floor(cx / 4), Math.floor(cy / 4) + (side < 0 ? 0 : 90));
        if (n > 0.978 && (ch === 'M' || ch === 'S')) ch = 'P';
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        palette: {
            K: '#2B0714', H: '#FF9EB5', L: '#D12A4E', M: '#9E1230',
            S: '#5E081C', D: '#30030F', P: '#C94F7C', s: '#9FD8F2',
        },
    };
}

// ─── Cavidade da boca (paredes + teto como geometria do mundo) ─
// Textura longitudinal da superfície interna inteira: u atravessa o
// perfil (bochecha esquerda → gengiva → palato → gengiva → bochecha
// direita) e v corre ao longo do traçado, repetindo a cada trecho.
// A textura é FIXA NO MUNDO (uv.v = distância do traçado): quem se
// move é a câmera avançando pela cavidade, então dobras, veias e
// brilhos passam pelas laterais/teto por perspectiva real — sem
// offset animado nem shader de fluxo (que lia como caleidoscópio).
// O desenho é periódico em v (senos inteiros e hash com wrap) para
// a emenda do tile não aparecer, e assimétrico em u: bochecha
// esquerda diferente da direita, nada espelhado.
function buildCavityMap() {
    const W = 512;
    const H = 256;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / (W - 1);          // 0 bochecha esq. … 1 bochecha dir.
        const v = cy / H;                // ao longo do traçado (tile)
        const cellY = Math.floor(cy / 8) % (H / 8);

        // Zonas do perfil com bordas onduladas ao longo do
        // percurso (fases diferentes por lado): a gengiva não é uma
        // faixa reta de largura constante, é tecido com festões.
        const bCheekL = 0.24 + Math.sin(v * Math.PI * 2 * 3 + 0.7) * 0.014
            + Math.sin(v * Math.PI * 2 * 7 + 2.0) * 0.007;
        const bPalL = 0.33 + Math.sin(v * Math.PI * 2 * 2 + 2.2) * 0.012
            + Math.sin(v * Math.PI * 2 * 5 + 0.4) * 0.006;
        const bPalR = 0.67 + Math.sin(v * Math.PI * 2 * 2 + 4.1) * 0.012
            + Math.sin(v * Math.PI * 2 * 6 + 1.3) * 0.006;
        const bCheekR = 0.76 + Math.sin(v * Math.PI * 2 * 3 + 3.4) * 0.014
            + Math.sin(v * Math.PI * 2 * 8 + 0.9) * 0.007;
        const cheekL = u < bCheekL;
        const cheekR = u > bCheekR;
        const gumL = u >= bCheekL && u < bPalL;
        const gumR = u > bPalR && u <= bCheekR;
        const palate = u >= bPalL && u <= bPalR;

        // Dobras transversais onduladas (periódicas em v, fase
        // serpenteando com u — sem faixa reta nem ritmo espelhado).
        const foldPhase = v * Math.PI * 2 * 3
            + Math.sin(u * 9.0 + 0.8) * 1.4
            + Math.sin(u * 23.0) * 0.5
            + Math.sin(v * Math.PI * 2 * 1 + u * 5.0) * 0.9;
        const foldAmp = 0.55 + 0.45 * Math.sin(v * Math.PI * 2 * 2 + u * 7.0);
        const fold = Math.sin(foldPhase) * foldAmp
            + Math.sin(v * Math.PI * 2 * 5 + u * 17.0) * 0.22;
        const fold2 = Math.sin(v * Math.PI * 2 * 7 + u * 14.0 + 2.0);

        let ch;
        if (cheekL || cheekR) {
            // Bochechas: tecido fundo com dobras largas; a direita é
            // mais escura e com dobras em outro ritmo.
            const f = cheekL ? fold : fold2 * 0.7 + fold * 0.3;
            const brokenFold = hash(Math.floor(cx / 16), cellY + (cheekL ? 3 : 19));
            if (f > 0.86 && brokenFold > 0.28) ch = 'L';
            else if (f > -0.30) ch = 'M';
            else if (f > -1.02) ch = 'S';
            else ch = 'D';
            if (cheekR && ch === 'L') ch = 'M';
            // Sombra junto à língua (bordas do perfil).
            const edge = cheekL ? u / 0.24 : (1 - u) / 0.24;
            if (edge < 0.16) ch = 'D';
            else if (edge < 0.30 && ch === 'L') ch = 'M';
        } else if (gumL || gumR) {
            // Gengiva onde nascem os dentes superiores: tecido
            // contínuo com variação de tom lenta e irregular em
            // blocos (sem alternância claro/escuro em ritmo, que
            // lia como arco listrado). Sulco de sombra no centro da
            // faixa, onde a raiz do dente entra, e festão de luz
            // raro e quebrado junto às bordas.
            const inner = gumL
                ? (u - bCheekL) / Math.max(0.01, bPalL - bCheekL)
                : (bCheekR - u) / Math.max(0.01, bCheekR - bPalR);
            const tone = Math.sin(v * Math.PI * 2 * 2 + (gumL ? 0.9 : 3.7)
                    + Math.sin(v * Math.PI * 2 * 5 + (gumL ? 0 : 1.8)) * 0.8)
                + (hash(Math.floor(cx / 10), cellY + (gumL ? 7 : 23)) - 0.5) * 1.1;
            ch = tone > 0.72 ? 'G' : tone < -0.78 ? 'S' : 'g';
            // Sulco central de sombra (raiz dos dentes).
            const groove = Math.abs(inner - 0.48
                + Math.sin(v * Math.PI * 2 * 4 + (gumL ? 0 : 2.0)) * 0.05);
            if (groove < 0.13) ch = 'S';
            else if (groove < 0.20 && ch === 'G') ch = 'g';
            // Transição suave para bochecha/palato, sem linha dura.
            if (inner < 0.10 || inner > 0.92) ch = 'S';
            else if ((inner < 0.20 || inner > 0.82) && ch === 'G') ch = 'g';
            // Brilho úmido pontual, raro.
            if (hash(Math.floor(cx / 8), cellY + (gumL ? 31 : 47)) > 0.93
                && groove >= 0.20) ch = 'H';
        } else if (palate) {
            // Palato: rugas transversais rosadas com crista central
            // deslocada e sombra caindo para as gengivas.
            const ridge = Math.abs(u - 0.515);
            const brokenRidge = hash(Math.floor(cx / 18), cellY + 11);
            if (fold > 0.92 && brokenRidge > 0.34) ch = 'p';
            else if (fold > -0.38) ch = 'M';
            else if (fold > -1.05) ch = 'S';
            else ch = 'D';
            if (ridge < 0.012) ch = 'S';
            else if (ridge < 0.05 && ch === 'p') ch = 'M';
            if (Math.abs(u - 0.5) > 0.145 && ch === 'p') ch = 'M';
        }

        // Veias longitudinais serpenteando (curvas periódicas em v,
        // posições diferentes de cada lado).
        const veins = [
            [0.10, 2, 0.4], [0.17, 3, 2.1], [0.86, 2, 4.0],
            [0.93, 3, 1.2],
        ];
        for (const [u0, k, ph] of veins) {
            const uc = u0 + Math.sin(v * Math.PI * 2 * k + ph) * 0.016;
            if (Math.abs(u - uc) < 0.0035 && (ch === 'M' || ch === 'S')) ch = 'V';
        }

        // Manchas/papilas em clusters (hash com wrap em v).
        const n = hash(Math.floor(cx / 10), cellY + (cheekR ? 40 : 0));
        if (n > 0.990 && (ch === 'M' || ch === 'S')) ch = 'P';
        else if (n < 0.018 && ch === 'M') ch = 'S';

        // Brilho úmido em traços curtos assimétricos.
        const wet = hash(Math.floor(cx / 14), Math.floor(cy / 8) % (H / 8));
        if (wet > 0.962 && (ch === 'L' || ch === 'p' || ch === 'G')) ch = 'H';
        if (wet > 0.965 && ch === 'M') ch = 'L';

        // Filetes de saliva escorrendo ao longo das bochechas.
        const streaks = [[0.145, 1, 1.7], [0.885, 1, 4.4], [0.065, 2, 0.3]];
        for (const [u0, k, ph] of streaks) {
            const uc = u0 + Math.sin(v * Math.PI * 2 * k + ph) * 0.010;
            if (Math.abs(u - uc) < 0.0028 && (ch === 'S' || ch === 'D' || ch === 'M')) ch = 's';
        }
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            H: '#FFC2D1', L: '#D12A4E', p: '#FF8FA3', M: '#A81634',
            S: '#7E0E2A', D: '#4A0616', G: '#F0567A', g: '#B31235',
            P: '#C94F7C', V: '#7A1E4E', s: '#9FD8F2',
        },
    };
}

// ─── Camada 5: textura da língua ──────────────────────────────
// Superfície orgânica contínua, SEM nenhuma linha longitudinal:
// nada de costura de faixa denunciando as 3 lanes (a lógica das
// lanes continua, só some visualmente). Tile longo (256×512,
// ~27 m de percurso no BocaModule) para a repetição não se
// denunciar: 4 dobras transversais irregulares em espaçamento
// desigual, sulco central serpenteante e quebrado, papilas em
// clusters, brilho úmido em traços curtos inclinados, manchas de
// tom assimétricas e bordas com sombra de largura ondulante.
// Tudo periódico em v (tileável ao longo do traçado) e assimétrico
// esquerda/direita. A silhueta curva vem da geometria em fita.
function buildTongueMap() {
    const W = 256;
    const H = 512;
    const TAU = Math.PI * 2;
    // Dobras transversais: centros e larguras desiguais (em v).
    const folds = [
        { c: 0.055, w: 0.021, depth: 1.0 },
        { c: 0.305, w: 0.016, depth: 0.75 },
        { c: 0.565, w: 0.025, depth: 0.9 },
        { c: 0.835, w: 0.018, depth: 0.65 },
    ];
    const wrapDist = (a, b) => {
        let d = Math.abs(a - b) % 1;
        return d > 0.5 ? 1 - d : d;
    };
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / (W - 1);
        const v = cy / H;
        const cellY4 = Math.floor(cy / 4) % (H / 4);
        const cellY8 = Math.floor(cy / 8) % (H / 8);

        // Manchas de tom largas e assimétricas (blocos, sem
        // gradiente): o corpo oscila entre magenta vivo e rosa.
        const blotch = Math.sin(u * 7.3 + Math.sin(v * TAU * 2 + 0.8) * 1.6)
            + Math.sin(u * 3.1 - v * TAU * 3 + 2.0) * 0.8
            + Math.sin((u - 0.3) * 11.0 + v * TAU * 5) * 0.45
            + (hash(Math.floor(cx / 8), Math.floor(cy / 8) % (H / 8)) - 0.5) * 0.55;
        let ch = blotch > 1.10 ? 'L' : blotch < -1.30 ? 'S' : 'M';

        // Dobras transversais irregulares: a crista serpenteia na
        // largura (fase depende de u com frequências quebradas) e
        // cada dobra tem profundidade própria. Vale escuro, crista
        // rosa logo depois — nunca faixa reta nem ritmo metronômico.
        for (let i = 0; i < folds.length; i++) {
            const f = folds[i];
            const wobble = Math.sin(u * 9.0 + i * 2.4) * 0.014
                + Math.sin(u * 23.0 - i * 1.3) * 0.006
                + Math.sin(u * 4.0 + i * 5.1) * 0.010;
            const d = wrapDist(v, f.c + wobble);
            const signed = ((v - (f.c + wobble) + 1.5) % 1) - 0.5;
            if (d < f.w * 0.32) ch = f.depth > 0.9 ? 'V' : 'S';
            else if (d < f.w) ch = 'S';
            else if (signed > f.w && signed < f.w * 2.1 && ch !== 'V') {
                // Crista iluminada após o vale, quebrada por clusters.
                if (hash(Math.floor(cx / 12), cellY8 + i * 31) > 0.30) ch = 'L';
            }
        }

        // Sulco central serpenteante e QUEBRADO: o centro vagueia
        // de um lado para o outro e o sulco some em trechos — não
        // é uma linha reta longitudinal contínua.
        const grooveU = 0.5 + Math.sin(v * TAU * 2 + 0.7) * 0.045
            + Math.sin(v * TAU * 5 + 2.1) * 0.022;
        const grooveOn = Math.sin(v * TAU * 3 + 1.0)
            + Math.sin(v * TAU * 7 + 0.4) * 0.6;
        const gd = Math.abs(u - grooveU);
        if (grooveOn > 0.25 && gd < 0.008 && ch === 'M') ch = 'S';
        else if (grooveOn > 0.75 && gd < 0.020 && ch === 'L') ch = 'M';

        // Bordas caindo para a sombra com largura ondulante e
        // fases diferentes por lado — sem banda reta longitudinal.
        const edgeW = cx < W / 2
            ? 15 + Math.sin(v * TAU * 3 + 0.6) * 6 + Math.sin(v * TAU * 8) * 3
            : 13 + Math.sin(v * TAU * 4 + 2.8) * 7 + Math.sin(v * TAU * 7 + 1.2) * 3;
        const edge = Math.min(cx, W - 1 - cx);
        if (edge < edgeW * 0.38) ch = 'E';
        else if (edge < edgeW && ch !== 'V') ch = 'S';
        else if (edge < edgeW * 1.9 && ch === 'L') ch = 'M';

        // Papilas em clusters orgânicos: pontinhos rosados com
        // sombrinha curta deslocada, densidade variando por região.
        const pap = hash(Math.floor(cx / 4), cellY4);
        const papZone = 0.5 + 0.5 * Math.sin(u * 5.0 + v * TAU * 4 + 1.4);
        if (pap > 0.972 - papZone * 0.012 && (ch === 'M' || ch === 'L')) ch = 'P';
        else if (pap < 0.030 && ch === 'M') ch = 'S';
        if (hash(Math.floor(cx / 6) + 40, Math.floor(cy / 6) % Math.ceil(H / 6)) > 0.986
            && ch === 'M') ch = 'P';

        // Brilho úmido em traços curtos inclinados (saliva sobre a
        // língua): células esparsas com elipse rotacionada pelo
        // hash — nunca fileira alinhada nem risco longitudinal.
        const cellW = 34;
        const cellH = 26;
        const gx = Math.floor(cx / cellW);
        const gy = Math.floor(cy / cellH) % Math.ceil(H / cellH);
        const gh = hash(gx + 7, gy + 3);
        if (gh > 0.55 && (ch === 'M' || ch === 'L')) {
            const lx = (cx % cellW) / cellW - 0.5;
            const ly = ((cy % cellH) / cellH - 0.5) * (cellH / cellW);
            const ang = (gh - 0.55) * 2.4 - 0.55;
            const rx = lx * Math.cos(ang) - ly * Math.sin(ang);
            const ry = lx * Math.sin(ang) + ly * Math.cos(ang);
            const len = 0.11 + gh * 0.10;
            if ((rx * rx) / (len * len) + (ry * ry) / 0.0009 < 1) ch = 'H';
        }
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            H: '#FFE3EC', P: '#FFA8C0', L: '#FF7096', M: '#F02A5C',
            S: '#C21847', V: '#6E0A28', E: '#38040F',
        },
    };
}

// ─── Camadas 4/6: dentes com silhuetas próprias ───────────────
const TOOTH_PALETTE = {
    K: '#2B0714', H: '#FFFFFF', W: '#FFF6E8', C: '#F3DDBB',
    P: '#B794D6', R: '#E8A0A8', G: '#F0567A', g: '#B31235',
    d: '#6E0A24',
};

function buildLowerToothMap(variant = 0) {
    const W = 72;
    const H = 80;
    const mirror = variant % 2 === 1 ? -1 : 1;
    const cuspShift = [0, 0.08, -0.06, 0.13][variant];
    const grid = makeGrid(W, H, (x, y) => {
        const nx = ((x - (W - 1) / 2) / (W / 2)) * mirror;
        const ny = y / (H - 1);
        const cuspA = Math.exp(-Math.pow((nx + 0.48 + cuspShift) / 0.30, 2));
        const cuspB = Math.exp(-Math.pow((nx - 0.40 - cuspShift * 0.6) / 0.34, 2));
        const cuspC = variant >= 2
            ? Math.exp(-Math.pow((nx - 0.02) / 0.21, 2)) * 0.55 : 0;
        const top = 0.24 - Math.max(cuspA, cuspB, cuspC) * 0.10
            + Math.exp(-Math.pow((nx + cuspShift) / 0.14, 2)) * 0.05;
        // Corpo de molar: coroa larga, barriga e pescoço estreitando
        // para dentro da gengiva (não é um bloco nem um copo).
        const belly = 0.98 - 0.10 * Math.pow(Math.max(0, ny - 0.45) / 0.55, 2)
            - 0.16 * smooth((ny - 0.68) / 0.32)
            - (variant === 3 ? 0.04 * smooth((ny - 0.35) / 0.4) : 0);
        if (ny < top || ny > 0.995 || Math.abs(nx) > belly) return '.';

        // Gengiva envolvendo a base: margem em festão, mais alta
        // nas laterais (entre os dentes) e descendo no centro,
        // com sombra de contato logo acima da margem.
        const gumEdge = 0.82 - 0.17 * Math.pow(Math.abs(nx), 1.5)
            + Math.sin(nx * 6.0 + variant * 1.9) * 0.018;
        if (ny > gumEdge) {
            const tone = Math.sin(nx * 4.0 + variant * 2.3)
                + (hash(Math.floor(x / 7), Math.floor(y / 7) + variant * 13) - 0.5);
            let g = tone > 0.55 ? 'G' : 'g';
            if (ny > 0.94) g = 'd';
            else if (ny < gumEdge + 0.035) g = 'G';
            return g;
        }
        let ch;
        if (nx > 0.58) ch = 'P';                        // sombra roxa
        else if (nx > 0.24) ch = 'C';                   // marfim sombreado
        else if (ny > 0.56 && nx > -0.10) ch = 'R';     // reflexo rosa
        else ch = 'W';
        if (nx > -0.78 && nx < -0.34 && ny > top + 0.05 && ny < 0.40) ch = 'H';
        if (Math.abs(nx + cuspShift) < 0.045 && ny < 0.36) ch = 'P';
        // Sombra de contato sobre a gengiva.
        if (ny > gumEdge - 0.055) ch = nx > 0.2 ? 'P' : 'R';
        // Sulcos e uma rachadura curta, diferentes por variante.
        if (Math.abs(nx - (0.12 + variant * 0.07)) < 0.025 && ny > 0.32 && ny < 0.58) ch = 'C';
        if (variant === 2 && Math.abs(nx + 0.28 + (ny - 0.4) * 0.25) < 0.025 && ny > 0.38 && ny < 0.62) ch = 'P';
        return ch;
    });
    return { w: W, h: H, rows: toRows(addOutline(grid)), palette: TOOTH_PALETTE };
}

function buildUpperToothMap(variant = 0, { obstacle = false } = {}) {
    const W = 64;
    const H = 96;
    const mirror = variant === 1 ? -1 : 1;
    const grid = makeGrid(W, H, (x, y) => {
        const nx = ((x - (W - 1) / 2) / (W / 2)) * mirror;
        const ny = y / (H - 1);
        // Topo irregular de tecido: a margem de gengiva sobe até
        // encostar/sobrepor o teto e a crista de gengiva contínua
        // da fileira — nenhum vão de cavidade acima do dente.
        const top = 0.012 + 0.034 * (0.5 + 0.5 * Math.sin(nx * 6.0 + variant * 2.1));
        if (ny < top) return '.';
        const mamelon = variant === 2
            ? 0.030 * Math.cos(nx * 9.0) : 0.017 * Math.cos(nx * 6.0 + variant);
        const bottom = 0.995 - (0.085 + variant * 0.017) * Math.pow(Math.abs(nx), 2.2) + mamelon;
        if (ny > bottom) return '.';

        // Gengiva envolvendo a raiz: faixa de tecido de LARGURA
        // TOTAL do sprite (não só um pescoço estreito), com margem
        // em festão descendo nas laterais e subindo no centro.
        // Com a fileira densa, as faixas dos dentes vizinhos se
        // encostam e formam a gengiva contínua de onde as coroas
        // nascem — sem ilha flutuante separada do teto.
        // Dente-obstáculo: faixa de gengiva mais curta e raiz
        // estreita, para descer sobre a pista sem ler como bloco
        // de gengiva flutuando (a fileira usa a faixa larga que
        // se encosta na crista contínua).
        const gumEdge = (obstacle ? 0.17 : 0.30)
            + (obstacle ? 0.13 : 0.15) * Math.pow(Math.abs(nx), 1.4)
            + Math.sin(nx * 6.5 + variant * 2.1) * 0.016;
        // Faixa de gengiva afunilando para o topo (trapézio de
        // tecido entrando na crista), nunca um bloco retangular
        // com contorno fechado flutuando sobre a coroa.
        const taperTop = obstacle ? 0.58 : 0.70;
        if (ny < gumEdge && Math.abs(nx) > taperTop + (1 - taperTop) * smooth(ny / gumEdge)) return '.';
        if (ny < gumEdge) {
            const tone = Math.sin(nx * 4.2 + variant * 1.7)
                + (hash(Math.floor(x / 7), Math.floor(y / 7) + variant * 17) - 0.5);
            // Rosa vivo dominante: a faixa precisa ler como
            // gengiva, não como cavidade escura atrás da coroa.
            let g = tone > -0.25 ? 'G' : 'g';
            if (ny < 0.04) g = 'd';                       // sombra junto ao teto
            else if (ny > gumEdge - 0.032) g = 'G';       // luz da margem
            // Sombra entre dentes vizinhos: separa as coroas sem
            // abrir vão na faixa de gengiva.
            if (Math.abs(nx) > 0.93 && ny > 0.10) g = 'd';
            else if (Math.abs(nx) > 0.82 && ny > gumEdge - 0.10) g = 'g';
            // Sulco de sombra no centro, onde a raiz entra.
            if (Math.abs(nx) < 0.16 && ny > gumEdge - 0.13) g = 'g';
            return g;
        }
        // Coroa de molar abaixo da gengiva: pescoço estreitando
        // logo sob a margem e barriga larga, base chata.
        const halfW = 0.80 + 0.16 * smooth((ny - gumEdge) / 0.22)
            - 0.05 * Math.pow(Math.max(0, ny - 0.84) / 0.16, 2)
            - (variant === 1 ? 0.03 * smooth((ny - 0.35) / 0.5) : 0);
        if (Math.abs(nx) > halfW) return '.';
        let ch;
        if (nx > 0.58) ch = 'P';
        else if (nx > 0.24) ch = 'C';
        else if (ny > 0.86) ch = 'R';
        else ch = 'W';
        if (nx > -0.74 && nx < -0.30 && ny > 0.48 && ny < 0.74) ch = 'H';
        // Sombra de contato sob a gengiva.
        if (ny < gumEdge + 0.05) ch = nx > 0.2 ? 'P' : 'R';
        if (ny > 0.76 && nx > 0.42) ch = 'P';
        if (Math.abs(nx - (0.05 + variant * 0.09)) < 0.028 && ny > 0.54 && ny < 0.80) ch = 'C';
        return ch;
    });
    return { w: W, h: H, rows: toRows(addOutline(grid)), palette: TOOTH_PALETTE };
}

// ─── Crista de gengiva contínua da fileira superior ───────────
// Textura da faixa de tecido longitudinal de onde os dentes
// superiores nascem: u atravessa o perfil da crista (declive
// interno junto ao palato → parte inferior da crista, onde as
// raízes entram → declive externo fundindo na bochecha) e v corre
// ao longo do traçado, periódica. A geometria (BocaModule) é uma
// fita do mundo seguindo curva/morro, com uv.v = distância do
// traçado — textura fixa no mundo, sem offset animado. É ela que
// fecha qualquer vão entre o topo dos dentes e o teto: entre um
// dente e outro aparece gengiva, não cavidade vermelha.
function buildGumRidgeMap() {
    const W = 256;
    const H = 128;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const u = cx / (W - 1);   // 0 declive interno … 1 bochecha
        const v = cy / H;         // ao longo do traçado (tile)
        const cellY = Math.floor(cy / 8) % (H / 8);

        // Festões ao longo do percurso (periódicos em v): a parte
        // inferior da crista ondula onde cada dente nasce, sem
        // ritmo de listra — fases quebradas por clusters.
        const scallop = Math.sin(v * Math.PI * 2 * 4 + Math.sin(u * 7.0) * 0.9)
            + Math.sin(v * Math.PI * 2 * 9 + 1.7) * 0.35;
        const tone = Math.sin(v * Math.PI * 2 * 2 + u * 5.0
                + Math.sin(v * Math.PI * 2 * 5 + u * 3.0) * 0.8)
            + (hash(Math.floor(cx / 10), cellY + 5) - 0.5) * 1.1;

        let ch;
        if (u < 0.22) {
            // Declive interno junto ao palato, ainda gengiva.
            ch = tone > 0.10 ? 'G' : 'g';
            if (u < 0.07) ch = 'S';
        } else if (u < 0.64) {
            // Parte inferior da crista: gengiva rosa viva contínua
            // (dominante, para ler como tecido e não cavidade),
            // sulco de sombra estreito onde as raízes entram.
            ch = tone > -0.55 ? 'G' : 'g';
            const groove = Math.abs(u - 0.44
                + Math.sin(v * Math.PI * 2 * 4 + 0.6) * 0.035);
            if (groove < 0.038) ch = 'S';
            else if (groove < 0.075 && ch === 'G') ch = 'g';
            // Luz do festão na borda inferior, quebrada.
            if (scallop > 0.95 && u > 0.30 && u < 0.60
                && hash(Math.floor(cx / 12), cellY + 13) > 0.35) ch = 'G';
            if (hash(Math.floor(cx / 8), cellY + 29) > 0.94
                && groove >= 0.10) ch = 'H';
        } else {
            // Declive externo fundindo na bochecha.
            ch = tone > 0.35 ? 'g' : tone < -0.75 ? 'D' : 'S';
            if (u > 0.90) ch = 'D';
        }
        // Brilho úmido pontual, raro e assimétrico.
        if (hash(Math.floor(cx / 14), cellY + 41) > 0.965 && ch === 'G') ch = 'H';
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            H: '#FFC2D1', G: '#F0567A', g: '#B31235',
            S: '#7E0E2A', D: '#4A0616',
        },
    };
}

// ─── Saliva desenhada (gota longa com brilho) ─────────────────
function buildSalivaMap() {
    const W = 32;
    const H = 48;
    const grid = makeGrid(W, H, (x, y) => {
        const nx = (x - (W - 1) / 2) / (W / 2);
        const ny = y / (H - 1);
        const halfW = ny < 0.42
            ? 0.10 + ny * 0.42
            : 0.28 + Math.sin((ny - 0.42) / 0.58 * Math.PI) * 0.42;
        if (Math.abs(nx) > halfW || ny > 0.985) return '.';
        let ch = nx > 0.22 ? 'c' : 'C';
        if (nx < -0.12 && ny > 0.48 && ny < 0.86) ch = 'H';
        if (ny > 0.88) ch = 'c';
        return ch;
    });
    return {
        w: W, h: H, rows: toRows(addOutline(grid)),
        palette: { K: '#173A5E', H: '#FFFFFF', C: '#BDEFFF', c: '#69B7E8' },
    };
}

const lower0 = buildLowerToothMap(0);
const lower1 = buildLowerToothMap(1);
const lower2 = buildLowerToothMap(2);
const lower3 = buildLowerToothMap(3);
const upper0 = buildUpperToothMap(0);
const upper1 = buildUpperToothMap(1);
const upper2 = buildUpperToothMap(2);

export const BOCA_SCENE_MAPS = {
    throat: buildThroatBackgroundMap(),
    palate: buildPalateMap(),
    cheekLeft: buildCheekMap(-1),
    cheekRight: buildCheekMap(1),
    tongue: buildTongueMap(),
    cavity: buildCavityMap(),
    gumRidge: buildGumRidgeMap(),
    lowerTooth0: lower0,
    lowerTooth1: lower1,
    lowerTooth2: lower2,
    lowerTooth3: lower3,
    upperTooth0: upper0,
    upperTooth1: upper1,
    upperTooth2: upper2,
    obstacleTooth: buildUpperToothMap(0, { obstacle: true }),
    saliva: buildSalivaMap(),
    // Compatibilidade com exportador/ferramentas das rodadas anteriores.
    molar: lower0,
    molarAlt: lower1,
    upperTooth: upper0,
    wall: buildCheekMap(-1),
    arch: buildThroatBackgroundMap(),
};

export const BOCA_SCENE_REPEAT = {
    tongue: true,
    cavity: true,
    gumRidge: true,
};
