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
        const dx = (nx - 0.04) / 0.46;
        const dy = (ny - 0.33) / 0.135;
        const ang = Math.atan2(dy, dx);
        const r0 = Math.sqrt(dx * dx + dy * dy);
        const warp = Math.sin(ang * 2 + 0.7) * 0.17
            + Math.sin(ang * 5 - 1.1) * 0.07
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
            if (depth < 0.10) ch = '0';
            else if (depth < 0.26) ch = '1';
            else if (depth < 0.44) ch = '2';
            else if (depth < 0.62) ch = '3';
            else if (depth < 0.80) ch = '4';
            else if (depth < 0.98) ch = '5';
            else ch = '6';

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

        // Úvula pendurada, deslocada do centro, com filete de saliva:
        // quebra qualquer leitura radial/simétrica do fundo.
        const ux = (nx - 0.07) / 0.075;
        const uy = (ny - 0.252) / 0.058;
        if (ux * ux + uy * uy < 1) ch = ux > 0.25 ? '5' : '6';
        if (Math.abs(nx - 0.085) < 0.009 && ny > 0.30 && ny < 0.385) ch = 's';

        return ch;
    });
    return {
        w: W, h: H, rows: toRows(grid),
        palette: {
            '0': '#020006', '1': '#14020E', '2': '#30041B', '3': '#56081F',
            '4': '#820E2A', '5': '#A81634', '6': '#C12747',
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

        // Zonas do perfil.
        const cheekL = u < 0.24;
        const cheekR = u > 0.76;
        const gumL = u >= 0.24 && u < 0.33;
        const gumR = u > 0.67 && u <= 0.76;
        const palate = u >= 0.33 && u <= 0.67;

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
            if (f > 0.78) ch = 'L';
            else if (f > -0.15) ch = 'M';
            else if (f > -0.72) ch = 'S';
            else ch = 'D';
            if (cheekR && ch === 'L') ch = 'M';
            // Sombra junto à língua (bordas do perfil).
            const edge = cheekL ? u / 0.24 : (1 - u) / 0.24;
            if (edge < 0.16) ch = 'D';
            else if (edge < 0.30 && ch === 'L') ch = 'M';
        } else if (gumL || gumR) {
            // Gengiva onde nascem os dentes superiores: banda rosada
            // recortada em festões ao longo do percurso.
            const scallop = Math.sin(v * Math.PI * 2 * 9
                + (gumL ? 0 : 2.4) + Math.sin(u * 40.0) * 0.6);
            ch = scallop > 0.55 ? 'G' : scallop > -0.35 ? 'g' : 'S';
            const inner = gumL ? (u - 0.24) / 0.09 : (0.76 - u) / 0.09;
            if (inner < 0.14 || inner > 0.88) ch = 'D';
            else if (scallop > 0.94) ch = 'H';
        } else if (palate) {
            // Palato: rugas transversais rosadas com crista central
            // deslocada e sombra caindo para as gengivas.
            const ridge = Math.abs(u - 0.515);
            if (fold > 0.82) ch = 'p';
            else if (fold > -0.25) ch = 'M';
            else if (fold > -0.85) ch = 'S';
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
        const n = hash(Math.floor(cx / 6), cellY + (cheekR ? 40 : 0));
        if (n > 0.965 && (ch === 'M' || ch === 'S')) ch = 'P';
        else if (n < 0.025 && ch === 'M') ch = 'S';

        // Brilho úmido em traços curtos assimétricos.
        const wet = hash(Math.floor(cx / 14), Math.floor(cy / 8) % (H / 8));
        if (wet > 0.90 && (ch === 'L' || ch === 'p' || ch === 'G')) ch = 'H';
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
            S: '#6E0A24', D: '#38040F', G: '#F0567A', g: '#B31235',
            P: '#C94F7C', V: '#7A1E4E', s: '#9FD8F2',
        },
    };
}

// ─── Camada 5: textura da língua ──────────────────────────────
// Uma dobra completa em 256×256: vale escuro, sombra magenta, corpo
// vermelho, crista rosa e brilho molhado em traços. A silhueta curva
// vem da geometria em fita do BocaModule; aqui ficam as dobras e a
// superfície orgânica, sem segmentos retangulares de estrada.
function buildTongueMap() {
    const W = 256;
    const H = 256;
    const grid = makeGrid(W, H, (x, y) => {
        const cx = Math.floor(x / 2) * 2;
        const cy = Math.floor(y / 2) * 2;
        const nx = (cx - (W - 1) / 2) / (W / 2);
        // Dobras bem onduladas (sem faixa horizontal dura): a fase
        // varia bastante com x, então a crista serpenteia na largura.
        const wave = Math.sin(cx * 0.045) * 13.0
            + Math.sin(cx * 0.019 + 1.5) * 9.0
            + Math.sin(Math.abs(nx) * 3.4) * 4.0;
        const d = (((cy + wave) % H) + H) % H / H;
        let ch;
        if (d < 0.018) ch = 'V';
        else if (d < 0.07) ch = 'S';
        else if (d < 0.46) ch = 'M';
        else if (d < 0.60) ch = 'L';
        else if (d < 0.68) {
            const dash = hash(Math.floor(cx / 18), Math.floor(cy / 10));
            ch = dash > 0.55 && (cx % 48) < 18 ? 'H' : 'L';
        } else if (d < 0.88) ch = 'M';
        else if (d < 0.98) ch = 'S';
        else ch = 'V';

        // Sulco central discreto e bordas caindo para a sombra.
        if (Math.abs(cx - (W - 1) / 2) < 1 && ch === 'M') ch = 'S';
        const edge = Math.min(cx, W - 1 - cx);
        if (edge < 7) ch = 'E';
        else if (edge < 18 && ch !== 'V') ch = 'S';
        else if (edge < 30 && ch === 'H') ch = 'L';

        // Papilas em clusters: pontos rosados e sombras curtas.
        const n = hash(Math.floor(cx / 4), Math.floor(cy / 4));
        if (n > 0.978 && (ch === 'M' || ch === 'L')) ch = 'P';
        else if (n < 0.032 && ch === 'M') ch = 'S';
        if (hash(Math.floor(cx / 8), Math.floor(cy / 8)) > 0.985 && ch === 'M') ch = 'H';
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
};

function buildLowerToothMap(variant = 0) {
    const W = 64;
    const H = 72;
    const mirror = variant % 2 === 1 ? -1 : 1;
    const cuspShift = [0, 0.08, -0.06, 0.13][variant];
    const grid = makeGrid(W, H, (x, y) => {
        const nx = ((x - (W - 1) / 2) / (W / 2)) * mirror;
        const ny = y / (H - 1);
        const cuspA = Math.exp(-Math.pow((nx + 0.48 + cuspShift) / 0.29, 2));
        const cuspB = Math.exp(-Math.pow((nx - 0.40 - cuspShift * 0.6) / 0.33, 2));
        const cuspC = variant >= 2
            ? Math.exp(-Math.pow((nx - 0.02) / 0.20, 2)) * 0.55 : 0;
        const top = 0.28 - Math.max(cuspA, cuspB, cuspC) * 0.09
            + Math.exp(-Math.pow((nx + cuspShift) / 0.14, 2)) * 0.045;
        const belly = 0.97 - 0.22 * Math.pow(Math.max(0, ny - 0.52) / 0.48, 2)
            - (variant === 3 ? 0.05 * smooth((ny - 0.35) / 0.4) : 0);
        if (ny < top || ny > 0.99 || Math.abs(nx) > belly) return '.';

        let ch;
        if (ny > 0.84) ch = nx > 0.22 ? 'g' : 'G';          // gengiva
        else if (nx > 0.58) ch = 'P';                        // sombra roxa
        else if (nx > 0.24) ch = 'C';                        // marfim sombreado
        else if (ny > 0.64 && nx > -0.10) ch = 'R';          // reflexo rosa
        else ch = 'W';
        if (nx > -0.76 && nx < -0.34 && ny > top + 0.05 && ny < 0.42) ch = 'H';
        if (Math.abs(nx + cuspShift) < 0.045 && ny < 0.38) ch = 'P';
        if (ny > 0.76 && ny <= 0.84 && nx > 0.38) ch = 'P';
        // Sulcos e uma rachadura curta, diferentes por variante.
        if (Math.abs(nx - (0.12 + variant * 0.07)) < 0.025 && ny > 0.34 && ny < 0.62) ch = 'C';
        if (variant === 2 && Math.abs(nx + 0.28 + (ny - 0.4) * 0.25) < 0.025 && ny > 0.4 && ny < 0.66) ch = 'P';
        return ch;
    });
    return { w: W, h: H, rows: toRows(addOutline(grid)), palette: TOOTH_PALETTE };
}

function buildUpperToothMap(variant = 0) {
    const W = 56;
    const H = 72;
    const mirror = variant === 1 ? -1 : 1;
    const grid = makeGrid(W, H, (x, y) => {
        const nx = ((x - (W - 1) / 2) / (W / 2)) * mirror;
        const ny = y / (H - 1);
        const mamelon = variant === 2
            ? 0.035 * Math.cos(nx * 9.0) : 0.02 * Math.cos(nx * 6.0 + variant);
        const bottom = 0.99 - (0.24 + variant * 0.03) * Math.pow(Math.abs(nx), 1.7) + mamelon;
        const halfW = 0.97 - 0.30 * Math.pow(Math.max(0, ny - 0.32) / 0.68, 1.6)
            - (variant === 1 ? 0.04 * smooth((ny - 0.2) / 0.5) : 0);
        if (ny > bottom || Math.abs(nx) > halfW) return '.';

        let ch;
        if (ny < 0.09) ch = nx > 0.22 ? 'g' : 'G';           // gengiva
        else if (nx > 0.60) ch = 'P';
        else if (nx > 0.24) ch = 'C';
        else if (ny > 0.78) ch = 'R';
        else ch = 'W';
        if (nx > -0.72 && nx < -0.30 && ny > 0.24 && ny < 0.60) ch = 'H';
        if (ny >= 0.09 && ny < 0.14) ch = 'R';
        if (ny > 0.66 && nx > 0.42) ch = 'P';
        if (Math.abs(nx - (0.05 + variant * 0.09)) < 0.028 && ny > 0.38 && ny < 0.72) ch = 'C';
        return ch;
    });
    return { w: W, h: H, rows: toRows(addOutline(grid)), palette: TOOTH_PALETTE };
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
    lowerTooth0: lower0,
    lowerTooth1: lower1,
    lowerTooth2: lower2,
    lowerTooth3: lower3,
    upperTooth0: upper0,
    upperTooth1: upper1,
    upperTooth2: upper2,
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
};
