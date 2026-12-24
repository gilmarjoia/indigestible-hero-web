/**
 * FieldProps3D.js — Espiga, mão e boca da intro do milharal em 3D.
 *
 * Ajuste pedido pelo Gilmar em 2026-12-24 sobre a prova do
 * milharal: "Essa espiga pode, as mãos, a boca pode ser feitas
 * no mesmo estilo do herói, algo menos pixel art e mais 3d".
 * É uma exceção dele para estes três elementos da intro, como
 * já foi para o personagem. Nada aqui vaza para biomas, HUD
 * ou menu. Segunda rodada, mesmo dia: mão com dedos naturais
 * (aberta e fechada), boca integrada num rosto cartoon que
 * entra pelo topo da tela e fundo do milharal harmonizado em
 * formas lisas (cornfieldScene.js).
 *
 * Mesma linguagem do CornModel3D: geometria procedural lisa e
 * arredondada, MeshToonMaterial com o mesmo mapa de degraus,
 * cores saturadas de desenho animado, contorno cartoon fino,
 * sem PBR realista, sem plástico, sem anatomia realista.
 *
 * Performance: cada peça/pose é renderizada UMA vez para o
 * canvas dela (espiga, espiga mordida, mão aberta, mão
 * fechada, rosto aberto, rosto mordendo = 6 renders estáticos
 * por abertura) e a timeline move os canvases com
 * transform/opacity, com crossfade entre poses. Nenhum loop
 * novo, nenhuma cena escondida renderizando atrás do menu.
 */
import * as THREE from 'three';

// Degraus do toon shading — os mesmos do herói (CornModel3D).
function _gradientMap() {
    const data = new Uint8Array([90, 150, 205, 255]);
    const tex = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
}
const GRADIENT = _gradientMap();

const GEO = {
    sphere: new THREE.SphereGeometry(1, 20, 14),
    sphereLow: new THREE.SphereGeometry(1, 12, 9),
    capsule: new THREE.CapsuleGeometry(1, 1, 4, 12),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 20),
    cone: new THREE.ConeGeometry(1, 1, 16),
    torus: new THREE.TorusGeometry(1, 0.24, 12, 36),
};

function toon(color) {
    return new THREE.MeshToonMaterial({ color, gradientMap: GRADIENT });
}

function mesh(geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    return m;
}

/** Contorno cartoon: casca invertida um pouco maior (como o herói). */
function outlined(geo, mat, outlineColor, x, y, z, sx, sy, sz, grow = 1.045) {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: outlineColor, side: THREE.BackSide,
    }));
    shell.scale.set(sx * grow, sy * (1 + (grow - 1) * 0.7), sz * grow);
    const body = mesh(geo, mat, 0, 0, 0, sx, sy, sz);
    g.add(shell, body);
    g.position.set(x, y, z);
    return g;
}

// ─── Renderer compartilhado das peças (fora da tela) ─────────
let _renderer = null;
let _scene = null;
let _camera = null;

function _ensureRenderer() {
    if (_renderer) return;
    _renderer = new THREE.WebGLRenderer({
        antialias: true, alpha: true, preserveDrawingBuffer: true,
    });
    _renderer.setClearColor(0x000000, 0);
    _scene = new THREE.Scene();
    // Mesmas luzes da prévia do herói (CornPreview).
    _scene.add(new THREE.HemisphereLight(0xffffff, 0x8a5a7a, 1.15));
    const dir = new THREE.DirectionalLight(0xffffff, 1.6);
    dir.position.set(2, 4, 5);
    _scene.add(dir);
    _camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
}

let _renderCount = 0;
/** Quantas vezes as peças foram renderizadas (sonda de custo). */
export function fieldPropsRenderCount() { return _renderCount; }

function _renderTo(canvas, group, camY, camZ) {
    if (!canvas) return;
    _ensureRenderer();
    _renderer.setSize(canvas.width, canvas.height);
    _camera.aspect = canvas.width / canvas.height;
    _camera.position.set(0, camY, camZ);
    _camera.lookAt(0, camY, 0);
    _camera.updateProjectionMatrix();
    _scene.add(group);
    _renderer.render(_scene, _camera);
    _scene.remove(group);
    _renderCount++;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(_renderer.domElement, 0, 0, canvas.width, canvas.height);
}

// ─── Espiga protagonista 3D ──────────────────────────────────
// Corpo lathe arredondado e afunilado, grãos vizinhos como
// relevo liso (esferas achatadas em fileiras ao redor da
// frente), palha verde arredondada abraçando a base e um berço
// claro no centro onde o herói (modelo 3D de sempre) se
// destaca. Grãos vizinhos são fundo, sem rosto: a espiga é
// cenário/origem, nunca o personagem.
// bitten=true: topo comido em arco, miolo claro exposto.
const EAR_PROFILE = [
    [0.001, -1.28], [0.34, -1.24], [0.52, -1.05], [0.62, -0.72],
    [0.66, -0.30], [0.64, 0.14], [0.58, 0.55], [0.48, 0.90],
    [0.34, 1.16], [0.16, 1.32], [0.001, 1.38],
];
const EAR_BITTEN_PROFILE = [
    [0.001, -1.28], [0.34, -1.24], [0.52, -1.05], [0.62, -0.72],
    [0.66, -0.30], [0.64, 0.14], [0.58, 0.55], [0.50, 0.82],
    [0.42, 0.94], [0.001, 0.97],
];

function earRadiusAt(profile, y) {
    for (let i = 1; i < profile.length; i++) {
        const [r1, y1] = profile[i];
        const [r0, y0] = profile[i - 1];
        if (y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
    }
    return 0.001;
}

function buildEar(bitten) {
    const g = new THREE.Group();
    const profile = bitten ? EAR_BITTEN_PROFILE : EAR_PROFILE;
    const coreGeo = new THREE.LatheGeometry(
        profile.map(([r, y]) => new THREE.Vector2(r, y)), 28);
    const core = outlined(coreGeo, toon(0xe8a20c), 0x7a5200,
        0, 0, 0, 1, 1, 0.86, 1.035);
    g.add(core);

    // Berço claro do herói: recesso liso no centro da frente.
    const socket = mesh(GEO.sphere, toon(0xfff3b0),
        0, 0.10, 0.45, 0.30, 0.43, 0.17);
    g.add(socket);
    const socketShade = mesh(GEO.sphere, toon(0xffe98a),
        0, -0.28, 0.49, 0.24, 0.13, 0.11);
    g.add(socketShade);

    // Grãos vizinhos em relevo: fileiras ao redor da frente,
    // alternadas, cores do herói, sem grade dura de blocos.
    const kernelMats = [toon(0xffd93b), toon(0xffb703), toon(0xf7c948)];
    const topY = bitten ? 0.80 : 1.24;
    let row = 0;
    for (let y = -1.08; y <= topY; y += 0.235, row++) {
        const r = earRadiusAt(profile, y);
        const cols = 9;
        for (let c = 0; c < cols; c++) {
            const a = -1.25 + (c / (cols - 1)) * 2.5
                + (row % 2 ? 0.14 : -0.02);
            const x = Math.sin(a) * r;
            const z = Math.cos(a) * r * 0.86;
            // Berço do herói fica livre de grãos.
            const inSocket = Math.abs(x) < 0.31
                && y > -0.42 && y < 0.60 && z > 0.18;
            if (inSocket) continue;
            // Mordida: some o topo central, em arco.
            if (bitten && y > 0.52 && Math.abs(x) < 0.46 - (y - 0.52)) {
                continue;
            }
            const k = mesh(GEO.sphereLow, kernelMats[(c + row) % 3],
                x, y, z, 0.125, 0.155, 0.085);
            k.rotation.y = a;
            k.rotation.x = -0.08;
            g.add(k);
        }
    }

    if (bitten) {
        // Miolo claro exposto + grãos partidos na borda da mordida.
        const cob = mesh(GEO.sphere, toon(0xfff8dc),
            0, 0.90, 0.05, 0.42, 0.16, 0.34);
        g.add(cob);
        for (let i = -2; i <= 2; i++) {
            const chunk = mesh(GEO.sphereLow, toon(i % 2 ? 0xfff3b0 : 0xffd93b),
                i * 0.17, 0.86 + (2 - Math.abs(i)) * 0.035, 0.34,
                0.10, 0.09, 0.08);
            g.add(chunk);
        }
    } else {
        // Cabelo da espiga: fios lisos e finos no topo.
        const silkMat = toon(0xe8d27a);
        for (let i = -2; i <= 2; i++) {
            const silk = mesh(GEO.capsule, silkMat,
                i * 0.09, 1.42, 0, 0.022, 0.10, 0.022);
            silk.rotation.z = i * 0.22;
            g.add(silk);
        }
    }

    // Palha arredondada abraçando a base: folhas lisas
    // arqueadas para os lados e duas na frente.
    const huskMats = [toon(0x2e8b3a), toon(0x46b04c), toon(0x79d95f)];
    const leaf = (x, y, z, rz, len, mat, ry = 0) => {
        const l = outlined(GEO.sphere, mat, 0x14511f,
            x, y, z, 0.20, len, 0.075, 1.06);
        l.rotation.z = rz;
        l.rotation.y = ry;
        g.add(l);
        // Veia central clara da folha.
        const vein = mesh(GEO.capsule, huskMats[2],
            x, y, z + 0.055, 0.028, len * 0.72, 0.028);
        vein.rotation.z = rz;
        vein.rotation.y = ry;
        g.add(vein);
    };
    leaf(-0.58, -0.92, -0.10, 0.78, 0.78, huskMats[0], -0.35);
    leaf(0.58, -0.92, -0.10, -0.78, 0.78, huskMats[0], 0.35);
    leaf(-0.44, -1.02, 0.16, 0.48, 0.66, huskMats[1], -0.2);
    leaf(0.44, -1.02, 0.16, -0.48, 0.66, huskMats[1], 0.2);
    leaf(-0.16, -1.14, 0.34, 0.20, 0.52, huskMats[1]);
    leaf(0.16, -1.14, 0.34, -0.20, 0.52, huskMats[2]);
    // Caule curto embaixo.
    const stem = mesh(GEO.cylinder, toon(0x1d6b2a),
        0, -1.38, 0, 0.13, 0.22, 0.13);
    g.add(stem);

    g.rotation.y = -0.16;
    g.rotation.x = 0.04;
    return g;
}

export function drawHeroEar3D(canvas, bitten = false) {
    _renderTo(canvas, buildEar(bitten), 0.02, 5.6);
}

// ─── Mão cartoon 3D ──────────────────────────────────────────
// Ajuste de 2026-12-24 (segunda rodada): dedos naturais.
// Cada dedo é um tubo curvo (TubeGeometry sobre curva) com
// articulações marcadas por esferas que afunilam, comprimentos
// diferentes por dedo (médio maior, mindinho menor), unhas
// ovais nas pontas e polegar opondo os dedos pela frente.
// Duas poses renderizadas uma vez: aberta chegando e fechada
// agarrando — a timeline faz o crossfade durante a pegada,
// então a mão fecha de verdade em vez de deslizar pronta.

function tube(points, radius, mat) {
    const curve = new THREE.CatmullRomCurve3(
        points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const geo = new THREE.TubeGeometry(curve, 20, radius, 10, false);
    return { mesh: new THREE.Mesh(geo, mat), curve };
}

/**
 * Um dedo articulado: tubo curvo + juntas afunilando + unha.
 * points: caminho da base à ponta; r0/r1 raios inicial/final.
 */
function finger(points, r0, r1, mats) {
    const g = new THREE.Group();
    const { mesh: body, curve } = tube(points, r0 * 0.98, mats.skin);
    g.add(body);
    // Juntas: esferas nos pontos de articulação, afunilando —
    // é o que tira a leitura de "salsicha" uniforme.
    const joints = [0, 0.38, 0.68, 1];
    joints.forEach((p, i) => {
        const pos = curve.getPoint(p);
        const r = r0 + (r1 - r0) * p;
        const j = mesh(GEO.sphere, i % 2 ? mats.skin : mats.skinLight,
            pos.x, pos.y, pos.z, r, r * 0.94, r);
        g.add(j);
        // Dobra discreta na articulação: anel fino mais escuro.
        if (i > 0 && i < 3) {
            const crease = mesh(GEO.torus, mats.crease,
                pos.x, pos.y, pos.z, r * 0.92, r * 0.92, r * 0.92);
            const tan = curve.getTangent(p);
            crease.lookAt(pos.clone().add(tan));
            crease.scale.set(r * 0.90, r * 0.90, 0.10);
            g.add(crease);
        }
    });
    // Unha oval na ponta, por cima.
    const tipPos = curve.getPoint(1);
    const tipTan = curve.getTangent(1);
    const nailMesh = mesh(GEO.sphere, mats.nail,
        tipPos.x - tipTan.x * r1 * 0.4,
        tipPos.y + r1 * 0.62,
        tipPos.z + r1 * 0.45,
        r1 * 0.62, r1 * 0.30, r1 * 0.78);
    nailMesh.rotation.z = Math.atan2(tipTan.y, tipTan.x) * 0.5;
    g.add(nailMesh);
    return g;
}

function buildHand(pose) {
    const closed = pose === 'closed';
    const g = new THREE.Group();
    const mats = {
        skin: toon(0xf2b183),
        skinLight: toon(0xffc79b),
        skinDark: toon(0xdd9668),
        nail: toon(0xffe8d2),
        crease: toon(0xdca075),
    };
    const outlineC = 0x7a3b1e;

    // Antebraço afunilado + manga listrada saindo da direita.
    const arm = outlined(GEO.capsule, mats.skin, outlineC,
        1.04, 0.00, -0.10, 0.32, 0.58, 0.32);
    arm.rotation.z = Math.PI / 2 - 0.05;
    g.add(arm);
    const sleeve = outlined(GEO.cylinder, toon(0x2a9d8f), 0x14524a,
        1.38, 0.03, -0.10, 0.45, 0.36, 0.45);
    sleeve.rotation.z = Math.PI / 2 - 0.05;
    g.add(sleeve);
    const cuff = mesh(GEO.torus, toon(0x57c4ad), 1.20, 0.02, -0.10,
        0.43, 0.43, 0.16);
    cuff.rotation.y = Math.PI / 2;
    g.add(cuff);
    const stripe = mesh(GEO.torus, toon(0xffd93b), 1.44, 0.04, -0.10,
        0.45, 0.45, 0.10);
    stripe.rotation.y = Math.PI / 2;
    g.add(stripe);

    // Palma esculpida: dorso arredondado, monte do polegar
    // (thenar), monte do mindinho e barra dos nós dos dedos.
    const palm = outlined(GEO.sphere, mats.skin, outlineC,
        0.40, -0.02, -0.02, 0.56, 0.64, 0.38);
    g.add(palm);
    const thenar = mesh(GEO.sphere, mats.skinLight,
        0.26, -0.36, 0.16, 0.28, 0.36, 0.20);
    thenar.rotation.z = 0.5;
    g.add(thenar);
    const hypothenar = mesh(GEO.sphere, mats.skin,
        0.30, -0.42, 0.10, 0.26, 0.34, 0.20);
    g.add(hypothenar);
    const knuckleBar = mesh(GEO.sphere, mats.skin,
        0.06, 0.04, 0.08, 0.26, 0.56, 0.22);
    g.add(knuckleBar);
    // Linha da palma, curva fina e discreta.
    const palmLine = tube(
        [[0.52, 0.28, 0.34], [0.34, 0.05, 0.40], [0.30, -0.24, 0.38]],
        0.016, mats.crease);
    g.add(palmLine.mesh);

    // Quatro dedos: comprimentos e espessuras diferentes.
    // Fechada: enrolam ao redor da espiga (curva em z, pontas
    // atrás). Aberta: estendidos com leve arco e abertura.
    const specs = [
        { y: 0.44, len: 0.88, r: 0.148 },  // indicador
        { y: 0.16, len: 0.97, r: 0.152 },  // médio
        { y: -0.13, len: 0.90, r: 0.144 }, // anelar
        { y: -0.40, len: 0.70, r: 0.126 }, // mindinho
    ];
    specs.forEach((s, i) => {
        const spread = (1.5 - i) * 0.055;
        let points;
        if (closed) {
            points = [
                [0.06, s.y, 0.14],
                [-0.30 * s.len, s.y + spread * 0.6, 0.36],
                [-0.62 * s.len, s.y + spread * 0.4, 0.38],
                [-0.86 * s.len, s.y - 0.03, 0.14],
                [-0.90 * s.len, s.y - 0.06, -0.22],
            ];
        } else {
            points = [
                [0.06, s.y, 0.12],
                [-0.38 * s.len, s.y + spread * 1.5, 0.24],
                [-0.72 * s.len, s.y + spread * 2.1, 0.22],
                [-0.98 * s.len, s.y + spread * 2.5 - 0.05, 0.08],
            ];
        }
        g.add(finger(points, s.r, s.r * 0.72, mats));
    });

    // Polegar opondo pela frente: nasce do monte thenar e
    // cruza na frente da espiga, fechando a pegada.
    const thumbPoints = closed
        ? [[0.30, -0.52, 0.22], [-0.08, -0.70, 0.44],
           [-0.48, -0.58, 0.52], [-0.74, -0.34, 0.44]]
        : [[0.30, -0.52, 0.20], [-0.06, -0.78, 0.36],
           [-0.44, -0.86, 0.34], [-0.72, -0.80, 0.20]];
    g.add(finger(thumbPoints, 0.165, 0.125, mats));

    g.rotation.y = -0.18;
    g.rotation.x = 0.04;
    g.rotation.z = closed ? 0.03 : -0.04;
    return g;
}

export function drawFieldHand3D(canvas, pose = 'closed') {
    _renderTo(canvas, buildHand(pose), -0.04, 4.7);
}

// ─── Rosto cartoon 3D (parte inferior) ───────────────────────
// Ajuste de 2026-12-24 (segunda rodada): nada de boca oval
// flutuante no canto. A boca pertence a uma pessoa: parte
// inferior do rosto cartoon entra pelo topo da tela —
// bochechas, nariz, queixo e cabelo na borda — e a espiga é
// levada até a boca dela. Sem rosto realista nem anatomia
// detalhada: formas lisas no estilo do herói.
// Duas poses renderizadas uma vez: boca aberta esperando e
// boca fechada mordendo — crossfade na mordida.
function buildFace(closed) {
    const g = new THREE.Group();
    const skin = toon(0xf2b183);
    const skinLight = toon(0xffc79b);
    const skinShade = toon(0xe09a6c);
    const outlineC = 0x7a3b1e;

    // Cabeça: forma grande arredondada, cortada pelo topo do
    // canvas/tela — a pessoa está fora de quadro, inclinada
    // sobre a espiga.
    const head = outlined(GEO.sphere, skin, outlineC,
        0, 0.42, -0.25, 1.34, 1.28, 0.72, 1.025);
    g.add(head);
    // Mandíbula/queixo arredondado embaixo.
    const jaw = mesh(GEO.sphere, closed ? skinShade : skin,
        0, closed ? -0.72 : -0.82, 0.05, 0.78, 0.52, 0.48);
    g.add(jaw);
    const chin = mesh(GEO.sphere, skinLight,
        0, closed ? -0.98 : -1.08, 0.30, 0.34, 0.20, 0.20);
    g.add(chin);
    // Bochechas cheias dos dois lados da boca.
    [-1, 1].forEach((side) => {
        const cheek = mesh(GEO.sphere, skinLight,
            side * 0.80, -0.24, 0.22, 0.40, 0.36, 0.24);
        g.add(cheek);
        const blush = mesh(GEO.sphere, toon(0xff9e9e),
            side * 0.84, -0.38, 0.44, 0.20, 0.11, 0.06);
        g.add(blush);
        // Orelha na lateral, metade fora de quadro.
        const ear = outlined(GEO.sphere, skin, outlineC,
            side * 1.30, 0.18, -0.05, 0.20, 0.30, 0.14, 1.06);
        g.add(ear);
        const earInner = mesh(GEO.sphere, skinShade,
            side * 1.32, 0.18, 0.06, 0.10, 0.18, 0.06);
        g.add(earInner);
    });

    // Cabelo na borda superior: franja de mechas arredondadas.
    const hair = toon(0x5a3319);
    const hairLight = toon(0x7a4a24);
    for (let i = -3; i <= 3; i++) {
        const lock = mesh(GEO.sphere, i % 2 ? hair : hairLight,
            i * 0.36, 1.52 - Math.abs(i) * 0.07, 0.18,
            0.30, 0.34 - Math.abs(i) * 0.02, 0.26);
        g.add(lock);
    }
    const hairTop = mesh(GEO.sphere, hair, 0, 1.78, -0.05, 1.30, 0.55, 0.62);
    g.add(hairTop);

    // Olhos fechados de alegria (arcos) + sobrancelhas: a
    // pessoa está saboreando. Arco = torus fino parcial.
    [-1, 1].forEach((side) => {
        const eye = new THREE.Mesh(
            new THREE.TorusGeometry(0.17, 0.035, 8, 20, Math.PI),
            toon(0x3a1c0d));
        eye.position.set(side * 0.52, 0.72, 0.52);
        eye.rotation.z = Math.PI; // arco para baixo = olho fechado feliz
        eye.rotation.y = side * 0.18;
        g.add(eye);
        const brow = mesh(GEO.capsule, hair,
            side * 0.54, 1.02, 0.50, 0.045, 0.20, 0.045);
        brow.rotation.z = Math.PI / 2 + side * 0.18;
        g.add(brow);
    });

    // Nariz arredondado sobre a boca, narinas discretas.
    const nose = outlined(GEO.sphere, skinLight, outlineC,
        0, 0.34, 0.56, 0.17, 0.22, 0.18, 1.05);
    g.add(nose);
    [-1, 1].forEach((side) => {
        const nostril = mesh(GEO.sphere, skinShade,
            side * 0.075, 0.19, 0.70, 0.038, 0.030, 0.03);
        g.add(nostril);
    });

    // Boca no rosto: cavidade, língua, dentes e lábios.
    const mouthY = closed ? -0.40 : -0.44;
    const openH = closed ? 0.16 : 0.42;
    const inside = mesh(GEO.sphere, toon(0x4a0618),
        0, mouthY, 0.30, 0.50, openH, 0.30);
    g.add(inside);
    if (!closed) {
        const tongue = outlined(GEO.sphere, toon(0xff7096), 0x8e2432,
            0, mouthY - 0.24, 0.48, 0.34, 0.15, 0.18, 1.05);
        g.add(tongue);
        const tongueLight = mesh(GEO.sphere, toon(0xff9eb5),
            -0.11, mouthY - 0.18, 0.62, 0.17, 0.06, 0.06);
        g.add(tongueLight);
    }
    const toothMat = toon(0xfff8dc);
    const toothShade = toon(0xe8dcc0);
    for (let i = 0; i < 7; i++) {
        const x = -0.36 + i * 0.12;
        const drop = (closed ? 0.30 : 0.26) - Math.abs(i - 3) * 0.028;
        const tooth = outlined(GEO.sphere, toothMat, 0xb8a888,
            x, mouthY + openH - drop / 2 + 0.04, 0.52,
            0.064, drop / 2 + 0.04, 0.06, 1.07);
        g.add(tooth);
        const rise = (closed ? 0.26 : 0.14) - Math.abs(i - 3) * 0.016;
        const lower = mesh(GEO.sphere, i % 2 ? toothShade : toothMat,
            x + 0.015, mouthY - openH + rise / 2 - 0.02, 0.50,
            0.056, rise / 2 + 0.035, 0.055);
        g.add(lower);
    }
    // Lábios ao redor da abertura, com brilho.
    const lips = outlined(GEO.torus, toon(0xc9184a), 0x6d0a2c,
        0, mouthY, 0.48, 0.54, openH + 0.08, 0.36, 1.035);
    g.add(lips);
    const lipLight = mesh(GEO.capsule, toon(0xff5d8f),
        -0.30, mouthY + openH + 0.05, 0.66, 0.035, 0.13, 0.035);
    lipLight.rotation.z = Math.PI / 2 - 0.25;
    g.add(lipLight);

    g.rotation.y = -0.10;
    g.rotation.x = 0.10; // inclinado sobre a espiga
    return g;
}

export function drawFieldMouth3D(canvas, closed = false) {
    _renderTo(canvas, buildFace(closed), 0.08, 6.1);
}
