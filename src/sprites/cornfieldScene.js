/**
 * cornfieldScene.js — milharal da abertura (2026-12-24).
 *
 * Origem do herói pedida pelo Gilmar: campo de milho, câmera
 * aproximando de uma espiga, um único grão protagonista nela,
 * mão que pega a espiga, mordida e o grão caindo para a boca.
 *
 * Ajuste de 2026-12-24 (segunda rodada): o fundo deixou de ser
 * pixel art duro porque brigava com a espiga, a mão e a boca
 * em 3D cartoon. Agora o milharal é desenhado em formas lisas
 * e arredondadas, na mesma família visual das peças 3D —
 * camadas com profundidade (longe claro e suave, perto
 * saturado), céu e nuvens lisos, folhas arqueadas em curvas.
 * É só esta cena: o resto do jogo continua pixel art.
 *
 * Desenhado uma vez em canvas de alta resolução; a timeline só
 * move o mundo com transform. Nenhum custo por frame.
 */

const hash = (n) => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
};

function ellipse(ctx, x, y, rx, ry, color, rot = 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
}

/** Folha longa e arqueada: forma lisa afunilando na ponta. */
function leaf(ctx, x, y, len, wid, dir, droop, color, vein) {
    const tipX = x + dir * len;
    const tipY = y - len * 0.34 + droop;
    const midX = x + dir * len * 0.52;
    const midY = y - len * 0.42 + droop * 0.35;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(midX, midY - wid, tipX, tipY);
    ctx.quadraticCurveTo(midX, midY + wid * 0.72, x, y + wid * 0.55);
    ctx.closePath();
    ctx.fill();
    // Veia central seguindo a curva.
    ctx.strokeStyle = vein;
    ctx.lineWidth = Math.max(1.4, wid * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + dir * 2, y + wid * 0.12);
    ctx.quadraticCurveTo(midX, midY - wid * 0.1, tipX - dir * len * 0.06, tipY);
    ctx.stroke();
}

/** Espiguinha lateral lisa, com palha abraçando a base. */
function sideEar(ctx, x, y, w, h, dir, pal) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(dir * 0.30);
    const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    grad.addColorStop(0, pal.earDark);
    grad.addColorStop(0.42, pal.ear);
    grad.addColorStop(1, pal.earLight);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, -h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Fileiras de grãos como arcos suaves, sem grade dura.
    ctx.strokeStyle = pal.earLine;
    ctx.lineWidth = Math.max(1.2, w * 0.05);
    for (let i = 1; i <= 3; i++) {
        const yy = -h + (h / 4) * i;
        ctx.beginPath();
        ctx.ellipse(0, yy, w * 0.40, h * 0.10, 0, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
    }
    // Palha na base.
    leaf(ctx, -w * 0.1, 2, w * 1.9, w * 0.42, -1, h * 0.34, pal.leafDark, pal.vein);
    leaf(ctx, w * 0.1, 2, w * 1.9, w * 0.42, 1, h * 0.34, pal.leaf, pal.vein);
    leaf(ctx, 0, -h * 0.08, w * 1.3, w * 0.36, -1, h * 0.42, pal.leaf, pal.vein);
    ctx.restore();
}

/** Um pé de milho liso: caule afunilado, folhas, pendão, espiga. */
function stalk(ctx, x, baseY, h, pal, seed, earScale = 1) {
    const w = h * 0.038;
    // Caule com volume: sombra de um lado, luz do outro.
    const grad = ctx.createLinearGradient(x - w, 0, x + w, 0);
    grad.addColorStop(0, pal.stemDark);
    grad.addColorStop(0.45, pal.stem);
    grad.addColorStop(1, pal.stemLight);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x - w, baseY);
    ctx.quadraticCurveTo(x - w * 0.55, baseY - h * 0.55, x - w * 0.32, baseY - h);
    ctx.lineTo(x + w * 0.32, baseY - h);
    ctx.quadraticCurveTo(x + w * 0.55, baseY - h * 0.55, x + w, baseY);
    ctx.closePath();
    ctx.fill();
    // Nós do caule.
    ctx.strokeStyle = pal.stemDark;
    ctx.lineWidth = Math.max(1.2, w * 0.22);
    for (let i = 1; i <= 3; i++) {
        const yy = baseY - h * (0.26 * i);
        ctx.beginPath();
        ctx.moveTo(x - w * 0.72, yy);
        ctx.quadraticCurveTo(x, yy + w * 0.5, x + w * 0.72, yy);
        ctx.stroke();
    }
    // Folhas arqueadas alternando lados, maiores embaixo.
    const leaves = 6;
    for (let i = 0; i < leaves; i++) {
        const p = i / (leaves - 1);
        const ly = baseY - h * (0.16 + p * 0.66);
        const dir = (i + (seed % 2)) % 2 === 0 ? 1 : -1;
        const len = h * (0.42 - p * 0.17) * (0.9 + hash(seed * 7 + i) * 0.25);
        leaf(ctx, x, ly, len, h * 0.035, dir, h * (0.10 + p * 0.05),
            i % 2 ? pal.leaf : pal.leafLight, pal.vein);
    }
    // Pendão: fios curvos no topo.
    ctx.strokeStyle = pal.tassel;
    ctx.lineWidth = Math.max(1.6, h * 0.012);
    ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(x, baseY - h);
        ctx.quadraticCurveTo(
            x + i * h * 0.035, baseY - h - h * 0.075,
            x + i * h * 0.055, baseY - h - h * 0.045 + Math.abs(i) * h * 0.012);
        ctx.stroke();
    }
    // Espiga lateral.
    const ey = baseY - h * (0.44 + hash(seed) * 0.14);
    const edir = seed % 2 ? 1 : -1;
    sideEar(ctx, x + edir * w * 1.5, ey, h * 0.078 * earScale, h * 0.20 * earScale, edir, pal);
}

const PALETTES = {
    far: {
        stem: '#7cc47a', stemDark: '#5da862', stemLight: '#a5dd9d',
        leaf: '#8fd18a', leafLight: '#b2e3a4', leafDark: '#6fb96e',
        vein: 'rgba(255,255,255,0.35)', tassel: '#e9dd9a',
        ear: '#f2d06b', earDark: '#dfb84e', earLight: '#ffe89a',
        earLine: 'rgba(190,140,30,0.35)',
    },
    mid: {
        stem: '#3f9e4d', stemDark: '#2c7a38', stemLight: '#6fce74',
        leaf: '#46b04c', leafLight: '#79d95f', leafDark: '#2e8b3a',
        vein: 'rgba(220,255,200,0.28)', tassel: '#e8d27a',
        ear: '#f7c948', earDark: '#d99413', earLight: '#ffe45e',
        earLine: 'rgba(170,110,10,0.4)',
    },
    near: {
        stem: '#2e8b3a', stemDark: '#1d6b2a', stemLight: '#57b24a',
        leaf: '#35a544', leafLight: '#5fce57', leafDark: '#20702e',
        vein: 'rgba(220,255,200,0.30)', tassel: '#e8d27a',
        ear: '#ffb703', earDark: '#e08a00', earLight: '#ffd93b',
        earLine: 'rgba(160,95,0,0.45)',
    },
};

function cloud(ctx, x, y, s, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ellipse(ctx, x, y + 14 * s, 62 * s, 20 * s, '#cdeefb');
    ellipse(ctx, x - 38 * s, y + 6 * s, 40 * s, 24 * s, '#ffffff');
    ellipse(ctx, x + 6 * s, y - 8 * s, 48 * s, 32 * s, '#ffffff');
    ellipse(ctx, x + 48 * s, y + 8 * s, 38 * s, 22 * s, '#ffffff');
    ellipse(ctx, x + 2 * s, y + 16 * s, 56 * s, 16 * s, '#ffffff');
    ctx.restore();
}

/**
 * Fundo do milharal liso (canvas de alta resolução): céu com
 * luz suave, sol com brilho, nuvens arredondadas, morros em
 * curvas e pés de milho em três camadas de profundidade. O
 * centro fica aberto para a espiga protagonista.
 */
export function drawCornfieldBackground(canvas) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const u = W / 720; // unidade de desenho

    // Céu liso com luz quente perto do horizonte.
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.46);
    sky.addColorStop(0, '#5ec8f2');
    sky.addColorStop(0.55, '#9fe3f7');
    sky.addColorStop(1, '#e8f7c8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.48);

    // Sol com brilho suave, atrás do título sem competir.
    const sunX = W * 0.80, sunY = H * 0.085;
    const glow = ctx.createRadialGradient(sunX, sunY, 8 * u, sunX, sunY, 130 * u);
    glow.addColorStop(0, 'rgba(255,240,170,0.95)');
    glow.addColorStop(0.35, 'rgba(255,224,120,0.45)');
    glow.addColorStop(1, 'rgba(255,224,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 140 * u, sunY - 140 * u, 280 * u, 280 * u);
    ellipse(ctx, sunX, sunY, 42 * u, 42 * u, '#ffd94d');
    ellipse(ctx, sunX - 10 * u, sunY - 10 * u, 30 * u, 30 * u, '#ffe98a');

    cloud(ctx, W * 0.20, H * 0.075, 0.95 * u, 0.96);
    cloud(ctx, W * 0.62, H * 0.16, 0.7 * u, 0.9);
    cloud(ctx, W * 0.10, H * 0.20, 0.55 * u, 0.85);

    // Morros distantes em curvas, duas camadas.
    const hill = (baseY, amp, color, phase) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= W; x += W / 24) {
            const y = baseY - amp * (0.6 + 0.4 * Math.sin(x / (W * 0.16) + phase));
            ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H * 0.52);
        ctx.lineTo(0, H * 0.52);
        ctx.closePath();
        ctx.fill();
    };
    hill(H * 0.40, 46 * u, '#8fd18a', 1.2);
    hill(H * 0.44, 34 * u, '#63bb5e', 4.0);

    // Chão do campo com luz no meio.
    const ground = ctx.createLinearGradient(0, H * 0.42, 0, H);
    ground.addColorStop(0, '#57b24a');
    ground.addColorStop(0.4, '#3f9e4d');
    ground.addColorStop(1, '#256b31');
    ctx.fillStyle = ground;
    ctx.fillRect(0, H * 0.42, W, H * 0.58);

    // Clareira de terra suave sob a espiga protagonista.
    const clear = ctx.createRadialGradient(
        W / 2, H * 0.78, 20 * u, W / 2, H * 0.78, 300 * u);
    clear.addColorStop(0, 'rgba(214,164,96,0.55)');
    clear.addColorStop(0.6, 'rgba(190,138,74,0.28)');
    clear.addColorStop(1, 'rgba(190,138,74,0)');
    ctx.fillStyle = clear;
    ctx.beginPath();
    ctx.ellipse(W / 2, H * 0.78, 310 * u, 300 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fileiras em profundidade: longe claro e pequeno, perto
    // grande e saturado; centro livre para a protagonista.
    const rows = [
        { pal: PALETTES.far, y: 0.545, h: 0.185, xs: [0.04, 0.15, 0.26, 0.74, 0.85, 0.96] },
        { pal: PALETTES.far, y: 0.60, h: 0.23, xs: [-0.02, 0.11, 0.23, 0.77, 0.89, 1.02] },
        { pal: PALETTES.mid, y: 0.70, h: 0.32, xs: [-0.05, 0.09, 0.21, 0.79, 0.91, 1.05] },
        { pal: PALETTES.mid, y: 0.83, h: 0.42, xs: [-0.08, 0.07, 0.93, 1.08] },
        { pal: PALETTES.near, y: 1.02, h: 0.56, xs: [-0.10, 0.05, 0.95, 1.10] },
    ];
    rows.forEach((row, ri) => {
        row.xs.forEach((fx, xi) => {
            const jitter = (hash(ri * 31 + xi * 7) - 0.5) * 0.02;
            stalk(ctx, W * (fx + jitter), H * row.y,
                H * row.h * (0.92 + hash(ri * 17 + xi) * 0.16),
                row.pal, ri * 10 + xi, [1, 0.95, 0.85, 0.7, 0.55][ri]);
        });
    });

    // Capim liso e florzinhas no primeiro plano.
    for (let i = 0; i < 42; i++) {
        const x = W * (0.08 + hash(i * 11 + 5) * 0.84);
        const y = H * (0.86 + hash(i * 13 + 6) * 0.13);
        const h = H * (0.035 + hash(i * 17 + 7) * 0.045);
        leaf(ctx, x, y, h * 0.7, h * 0.10, -1, h * 0.4, '#35a544', 'rgba(220,255,200,0.4)');
        leaf(ctx, x, y, h * 0.7, h * 0.10, 1, h * 0.4, '#46b04c', 'rgba(220,255,200,0.4)');
        if (i % 6 === 0) {
            ellipse(ctx, x, y - h * 0.55, 7 * u, 7 * u, '#fff3b0');
            ellipse(ctx, x, y - h * 0.55, 3.4 * u, 3.4 * u, '#ffb703');
        }
    }

    // Folhas grandes emoldurando os cantos de baixo, suaves e
    // um pouco translúcidas para dar profundidade sem cobrir.
    ctx.save();
    ctx.globalAlpha = 0.92;
    leaf(ctx, -30 * u, H * 1.0, W * 0.52, 54 * u, 1, -H * 0.10, '#20702e', 'rgba(190,240,170,0.5)');
    leaf(ctx, W + 30 * u, H * 1.0, W * 0.52, 54 * u, -1, -H * 0.10, '#1d6b2a', 'rgba(190,240,170,0.5)');
    leaf(ctx, -20 * u, H * 0.94, W * 0.40, 42 * u, 1, -H * 0.16, '#2e8b3a', 'rgba(220,255,200,0.45)');
    leaf(ctx, W + 20 * u, H * 0.94, W * 0.40, 42 * u, -1, -H * 0.16, '#35a544', 'rgba(220,255,200,0.45)');
    ctx.restore();

    // Vinheta quente bem leve para assentar a cena.
    const vig = ctx.createRadialGradient(
        W / 2, H * 0.46, H * 0.30, W / 2, H * 0.52, H * 0.78);
    vig.addColorStop(0, 'rgba(60,30,0,0)');
    vig.addColorStop(1, 'rgba(60,30,0,0.16)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
}
