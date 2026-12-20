/**
 * CornModel3D.js — O grão herói em 3D (pedido do usuário, 2026-12-19)
 *
 * "O personagem pode ser reformulado, pra ter movimentação fluida.
 * Então ele é o único que pode ficar em 3d."
 *
 * SOMENTE o personagem é 3D; cenários, obstáculos, HUD e ícones
 * continuam pixel art 16-bit. O contraste é intencional: grão 3D
 * cartoon fluido correndo pelo mundo pixel art.
 *
 * Modelo 100% procedural (geometria Three.js no código, sem asset
 * binário): UM ÚNICO GRÃO oval liso levemente afunilado embaixo
 * (lathe), olhos grandes com brilho, sobrancelhas móveis, boca com
 * expressões, braços articulados com luvas brancas cartoon, pernas
 * curtas articuladas com tênis vermelhos de solado branco. Nunca
 * espiga, grade de grãozinhos ou palha.
 *
 * Orientação: a frente (rosto) olha para +Z, a direção da corrida;
 * a câmera atrás vê as costas lisas do grão. No menu/game over o
 * PlayerController gira o modelo para mostrar o rosto.
 *
 * Origem do root = centro lógico do jogador (o mesmo ponto do
 * sprite antigo): pés em y≈-0,65, topo da cabeça em y≈+0,68.
 * Física/hitbox não leem nada daqui.
 *
 * Skins = cor do corpo (paleta do GameConfig) + acessório embutido
 * em 3D; acessórios da loja = peças 3D simples presas ao rig.
 * Armadura do Modo Pipoca = pipocas 3D ao redor do corpo.
 */
import * as THREE from 'three';
import { GAME_CONFIG } from '../config/GameConfig.js';

// ─── Geometrias compartilhadas (criadas uma vez, reusadas) ───
const GEO = {
    sphere: new THREE.SphereGeometry(1, 13, 10),
    sphereLow: new THREE.SphereGeometry(1, 8, 6),
    capsule: new THREE.CapsuleGeometry(1, 1, 3, 8),
    box: new THREE.BoxGeometry(1, 1, 1),
    cone: new THREE.ConeGeometry(1, 1, 10),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 14),
    torus: new THREE.TorusGeometry(1, 0.16, 6, 18),
};

// Corpo: lathe de um grão único — oval, topo arredondado, base
// levemente afunilada. Perfil (raio, y) de baixo para cima.
const BODY_PROFILE = [
    [0.001, -0.34], [0.16, -0.32], [0.27, -0.24], [0.35, -0.10],
    [0.395, 0.06], [0.40, 0.20], [0.375, 0.36], [0.315, 0.50],
    [0.22, 0.60], [0.11, 0.665], [0.001, 0.69],
];
const BODY_GEO = new THREE.LatheGeometry(
    BODY_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 24);
// Identidade das COSTAS (2026-12-19, pedido do usuário: de costas
// o corpo liso lia como ovo amarelo; o gameplay é câmera atrás,
// então as costas são a vista principal). A geometria ganha um
// sulco longitudinal central sutil e dois lóbulos suaves — a
// forma de um grão de milho de verdade, sem grade de grãozinhos,
// sem espiga, sem palha. A frente fica intacta.
{
    const pos = BODY_GEO.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const r = Math.hypot(x, z);
        if (r < 0.05 || z >= 0) continue;
        const backness = Math.min(1, -z / r);
        const heightFade = Math.sin(Math.PI
            * Math.min(1, Math.max(0, (y + 0.34) / 1.03)));
        // Sulco central: empurra a superfície para dentro perto
        // de x=0 nas costas.
        const groove = Math.exp(-((x / 0.075) ** 2))
            * backness * heightFade;
        pos.setZ(i, z + groove * 0.030);
        // Lóbulos: leve abaulamento dos dois lados do sulco.
        const lobe = Math.exp(-(((Math.abs(x) - 0.19) / 0.10) ** 2))
            * backness * heightFade;
        pos.setX(i, x * (1 + lobe * 0.035));
    }
    BODY_GEO.computeVertexNormals();
}

/** Raio do perfil do corpo numa altura y (interpolação linear). */
function bodyRadiusAt(y) {
    for (let i = 1; i < BODY_PROFILE.length; i++) {
        const [r1, y1] = BODY_PROFILE[i];
        const [r0, y0] = BODY_PROFILE[i - 1];
        if (y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
    }
    return 0.001;
}

/**
 * z da superfície das costas em (x, y), já com a escala do corpo
 * (x×1,06, z×0,88) — para colar sulco/brilhos/germe na forma.
 */
function backSurfaceZ(x, y) {
    const r = bodyRadiusAt(y);
    const xr = Math.min(0.98, Math.abs(x) / (1.06 * r));
    return -0.88 * r * Math.sqrt(1 - xr * xr);
}

// Degraus do toon shading (cartoon, sem plástico realista).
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

function toon(color) {
    return new THREE.MeshToonMaterial({ color, gradientMap: GRADIENT });
}

function mesh(geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    return m;
}

export class CornModel3D {
    constructor(characterId, accessoryId) {
        this.root = new THREE.Group();   // origem = centro lógico
        this.rig = new THREE.Group();    // bob/lean/squash da animação
        this.root.add(this.rig);
        this._materials = new Set();
        this._build();
        this.setSkin(characterId, accessoryId);
    }

    _mat(color) {
        const m = toon(color);
        this._materials.add(m);
        return m;
    }

    _build() {
        // Materiais que mudam com a skin.
        this._bodyMat = this._mat(0xffd93b);
        this._bellyMat = this._mat(0xffe98a);
        this._limbMat = this._mat(0xf5a623);
        // Materiais das costas (seguem a paleta da skin).
        this._backShadeMat = this._mat(0xf5a623);
        this._grooveMat = this._mat(0xd98e04);
        this._highlightMat = this._mat(0xffe98a);
        this._outlineMat = new THREE.MeshBasicMaterial({
            color: 0x7a5200, side: THREE.BackSide,
        });
        this._materials.add(this._outlineMat);
        const white = this._mat(0xffffff);
        const dark = this._mat(0x2a1a08);
        const pink = this._mat(0xff9db0);
        const red = this._mat(0xe63229);
        const mouthMat = this._mat(0x8e2432);
        this._white = white; this._dark = dark; this._red = red;

        // ─── Corpo (grão único) ───
        this.body = new THREE.Group();
        this.rig.add(this.body);
        const bodyMesh = new THREE.Mesh(BODY_GEO, this._bodyMat);
        bodyMesh.scale.set(1.06, 1, 0.88);
        this.body.add(bodyMesh);
        // Contorno cartoon: casca invertida um pouco maior.
        const outline = new THREE.Mesh(BODY_GEO, this._outlineMat);
        outline.scale.set(1.115, 1.035, 0.93);
        outline.position.y = 0.005;
        this.body.add(outline);
        // Barriga clara (frente) e mancha do germe (costas): o grão
        // liso ganha leitura de frente/costas sem grade nenhuma.
        const belly = mesh(GEO.sphere, this._bellyMat, 0, -0.27, 0.255, 0.105, 0.145, 0.065);
        this.body.add(belly);
        // Identidade frontal do grão: brilho longitudinal e sombra
        // lateral discretos, sem grade e sem transformar o germe
        // pequeno numa barriga de emoji.
        const frontHighlight = mesh(GEO.sphere, this._highlightMat,
            -0.18, 0.20, 0.28, 0.030, 0.20, 0.028);
        frontHighlight.rotation.z = 0.10;
        this.body.add(frontHighlight);
        for (const side of [-1, 1]) {
            const frontShade = mesh(GEO.sphere, this._backShadeMat,
                side * 0.335, -0.02, 0.15, 0.042, 0.23, 0.055);
            frontShade.rotation.y = side * 0.45;
            this.body.add(frontShade);
        }
        this._buildBack();

        // ─── Rosto (frente, +Z) ───
        this.face = new THREE.Group();
        this.body.add(this.face);
        this._eyes = [];
        this._pupils = [];
        this._brows = [];
        for (const side of [-1, 1]) {
            const eye = new THREE.Group();
            eye.position.set(side * 0.145, 0.30, 0.315);
            const whiteBall = mesh(GEO.sphere, white, 0, 0, 0, 0.088, 0.118, 0.055);
            eye.add(whiteBall);
            const pupil = new THREE.Group();
            pupil.position.set(0, 0.005, 0.045);
            pupil.add(mesh(GEO.sphere, dark, 0, 0, 0, 0.047, 0.062, 0.03));
            pupil.add(mesh(GEO.sphere, white, 0.018, 0.028, 0.026, 0.016, 0.016, 0.01));
            eye.add(pupil);
            this.face.add(eye);
            this._eyes.push(eye);
            this._pupils.push(pupil);

            const brow = mesh(GEO.capsule, dark, side * 0.15, 0.465, 0.315, 0.024, 0.055, 0.024);
            brow.rotation.z = Math.PI / 2 + side * 0.35;
            this.face.add(brow);
            this._brows.push({ mesh: brow, side, baseY: 0.465 });

            const cheek = mesh(GEO.sphere, pink, side * 0.26, 0.08, 0.255, 0.052, 0.034, 0.028);
            this.face.add(cheek);
        }
        // Boca: arco de sorriso + boca aberta (escala por expressão).
        this._mouthSmile = new THREE.Mesh(
            new THREE.TorusGeometry(0.095, 0.02, 8, 20, Math.PI), mouthMat);
        this._mouthSmile.position.set(0, 0.09, 0.365);
        this._mouthSmile.rotation.z = Math.PI;
        this._materials.add(mouthMat);
        this.face.add(this._mouthSmile);
        this._mouthOpen = new THREE.Group();
        this._mouthOpen.position.set(0, 0.04, 0.355);
        this._mouthOpen.add(mesh(GEO.sphere, mouthMat, 0, 0, 0, 0.085, 0.105, 0.04));
        this._mouthOpen.add(mesh(GEO.sphere, pink, 0, -0.045, 0.022, 0.055, 0.035, 0.02));
        this._mouthOpen.scale.setScalar(0.001);
        this.face.add(this._mouthOpen);

        // ─── Braços articulados com luvas brancas ───
        this.arms = [];
        for (const side of [-1, 1]) {
            const shoulder = new THREE.Group();
            shoulder.position.set(side * 0.36, 0.14, 0);
            const upper = mesh(GEO.capsule, this._limbMat, side * 0.03, -0.11, 0, 0.072, 0.085, 0.072);
            upper.rotation.z = side * 0.25;
            shoulder.add(upper);
            const elbow = new THREE.Group();
            elbow.position.set(side * 0.07, -0.22, 0);
            shoulder.add(elbow);
            const fore = mesh(GEO.capsule, this._limbMat, 0, -0.07, 0, 0.062, 0.06, 0.062);
            elbow.add(fore);
            // Luva cartoon: punho + mão redonda + polegar.
            const glove = new THREE.Group();
            glove.position.set(0, -0.17, 0);
            glove.add(mesh(GEO.cylinder, white, 0, 0.055, 0, 0.075, 0.05, 0.075));
            glove.add(mesh(GEO.sphere, white, 0, -0.03, 0.01, 0.135, 0.145, 0.13));
            glove.add(mesh(GEO.sphere, white, -side * 0.10, -0.02, 0.06, 0.052, 0.07, 0.052));
            elbow.add(glove);
            this.body.add(shoulder);
            this.arms.push({ shoulder, elbow, side });
        }

        // ─── Pernas curtas articuladas com tênis vermelhos ───
        this.legs = [];
        for (const side of [-1, 1]) {
            const hip = new THREE.Group();
            hip.position.set(side * 0.16, -0.28, 0);
            const thigh = mesh(GEO.capsule, this._limbMat, 0, -0.08, 0, 0.082, 0.07, 0.082);
            hip.add(thigh);
            const knee = new THREE.Group();
            knee.position.set(0, -0.17, 0);
            hip.add(knee);
            const shin = mesh(GEO.capsule, this._limbMat, 0, -0.05, 0, 0.07, 0.05, 0.07);
            knee.add(shin);
            // Tênis retrô: corpo vermelho, biqueira e solado brancos.
            const shoe = new THREE.Group();
            shoe.position.set(0, -0.145, 0.035);
            shoe.add(mesh(GEO.sphere, red, 0, 0.01, 0, 0.115, 0.085, 0.185));
            shoe.add(mesh(GEO.sphere, white, 0, -0.005, 0.135, 0.105, 0.07, 0.075));
            shoe.add(mesh(GEO.sphere, white, 0, -0.068, 0.01, 0.12, 0.026, 0.20));
            shoe.add(mesh(GEO.box, white, 0, 0.055, -0.02, 0.13, 0.03, 0.09));
            knee.add(shoe);
            this.rig.add(hip);
            this.legs.push({ hip, knee, shoe, side });
        }

        // Acessórios (skin + loja) e armadura de pipoca.
        this._accessoryGroup = new THREE.Group();
        this.body.add(this._accessoryGroup);
        this._buildPopcornArmor();
    }

    /**
     * Costas do grão: germe oval claro com anel, sulco/veio
     * longitudinal central, dois brilhos ao longo dos lóbulos,
     * sombreamento laranja nas laterais e covinha no topo.
     * Tudo colado na superfície (backSurfaceZ), só atrás (z<0) —
     * a frente aprovada não muda. Sem grade, sem espiga.
     */
    _buildBack() {
        const tubeAlongBack = (x, y0, y1, radius, mat, embed) => {
            const points = [];
            const steps = 14;
            for (let i = 0; i <= steps; i++) {
                const y = y0 + (y1 - y0) * (i / steps);
                points.push(new THREE.Vector3(
                    x, y, backSurfaceZ(x, y) + embed));
            }
            const geo = new THREE.TubeGeometry(
                new THREE.CatmullRomCurve3(points), 20, radius, 6);
            const m = new THREE.Mesh(geo, mat);
            this.body.add(m);
            return m;
        };
        // Sombreamento lateral das costas (tom laranja do grão).
        for (const side of [-1, 1]) {
            const shade = mesh(GEO.sphere, this._backShadeMat,
                side * 0.30, 0.04, -0.20, 0.11, 0.27, 0.08);
            shade.rotation.y = -side * 0.55;
            shade.rotation.z = side * 0.10;
            this.body.add(shade);
        }
        // Brilhos longitudinais sobre os lóbulos.
        for (const side of [-1, 1]) {
            tubeAlongBack(side * 0.175, -0.14, 0.46, 0.020,
                this._highlightMat, 0.002);
        }
        // Sulco/veio central discreto, do topo à base afunilada.
        tubeAlongBack(0, -0.24, 0.56, 0.016, this._grooveMat, 0.008);
        // Germe: oval claro alongado com anel mais escuro, no
        // centro-baixo das costas — a marca do grão de milho.
        const germRing = mesh(GEO.sphere, this._grooveMat,
            0, -0.03, backSurfaceZ(0, -0.03) + 0.018, 0.150, 0.255, 0.075);
        this.body.add(germRing);
        const germ = mesh(GEO.sphere, this._bellyMat,
            0, -0.03, backSurfaceZ(0, -0.03) - 0.012, 0.122, 0.218, 0.075);
        this.body.add(germ);
        const germCore = mesh(GEO.sphere, this._highlightMat,
            0, -0.08, backSurfaceZ(0, -0.08) - 0.045, 0.070, 0.130, 0.050);
        this.body.add(germCore);
        // Covinha no topo das costas (ponta do grão).
        const dimple = mesh(GEO.sphere, this._grooveMat,
            0, 0.60, backSurfaceZ(0, 0.60) + 0.010, 0.075, 0.045, 0.050);
        this.body.add(dimple);
    }

    // ─── Armadura do Modo Pipoca: pipocas 3D ao redor do grão ───
    _buildPopcornArmor() {
        const cream = this._mat(0xfff6e0);
        const whiteP = this._mat(0xffffff);
        const golden = this._mat(0xf7c948);
        this._armor = new THREE.Group();
        this._armor.visible = false;
        // Distribuição determinística sobre um elipsoide ao redor do
        // corpo, com abertura na frente para o rosto aparecer.
        let seed = 7;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (let i = 0; i < 30; i++) {
            const theta = (i / 30) * Math.PI * 2 + rnd() * 0.5;
            const y = -0.28 + (i % 5) * 0.21 + rnd() * 0.08;
            const ringR = 0.46 - Math.abs(y - 0.14) * 0.28;
            const x = Math.cos(theta) * ringR;
            const z = Math.sin(theta) * ringR * 0.9;
            if (z > 0.30 && y > -0.05 && y < 0.55 && Math.abs(x) < 0.30) continue;
            const puff = new THREE.Group();
            puff.position.set(x, y, z);
            const s = 0.085 + rnd() * 0.045;
            puff.add(mesh(GEO.sphereLow, cream, 0, 0, 0, s, s * 0.9, s));
            puff.add(mesh(GEO.sphereLow, whiteP, s * 0.55, s * 0.45, s * 0.3, s * 0.7, s * 0.65, s * 0.7));
            puff.add(mesh(GEO.sphereLow, whiteP, -s * 0.5, s * 0.4, -s * 0.25, s * 0.65, s * 0.6, s * 0.65));
            puff.add(mesh(GEO.sphereLow, golden, 0, -s * 0.55, s * 0.2, s * 0.45, s * 0.4, s * 0.45));
            this._armor.add(puff);
        }
        this.body.add(this._armor);
    }

    /** Escala da armadura (0 = sem, 1 = vestida; overshoot > 1 ok). */
    setPopcornArmor(scale) {
        if (scale <= 0.02) { this._armor.visible = false; return; }
        this._armor.visible = true;
        this._armor.scale.setScalar(scale);
    }

    // ─── Skin + acessório ───
    setSkin(characterId, accessoryId) {
        const ch = GAME_CONFIG.characters.find(c => c.id === characterId)
            || GAME_CONFIG.characters[0];
        const p = ch.palette;
        this._bodyMat.color.set(p.body);
        this._bellyMat.color.set(p.bodyLight);
        this._limbMat.color.set(p.kernel);
        this._backShadeMat.color.set(p.kernel);
        this._grooveMat.color.set(p.kernelDark);
        this._highlightMat.color.set(p.bodyLight);
        this._outlineMat.color.set(p.outline);
        this.characterId = ch.id;
        this.accessoryId = accessoryId ?? null;
        // Reconstrói as peças de acessório (skin + loja).
        while (this._accessoryGroup.children.length) {
            this._accessoryGroup.remove(this._accessoryGroup.children[0]);
        }
        this._cape = null;
        this._wings = null;
        if (ch.accessory) this._addAccessory(ch.accessory);
        if (accessoryId) this._addAccessory(accessoryId);
    }

    _addAccessory(id) {
        const g = this._accessoryGroup;
        const M = c => this._mat(c);
        const add = m => { g.add(m); return m; };
        switch (id) {
            case 'sunglasses': case 'glasses': {
                const black = M(0x1a1a1a);
                for (const s of [-1, 1]) {
                    add(mesh(GEO.sphere, black, s * 0.15, 0.31, 0.35, 0.125, 0.10, 0.05));
                    const temple = add(mesh(GEO.box, black, s * 0.36, 0.34, 0.05, 0.035, 0.035, 0.55));
                    temple.rotation.y = s * 0.12;
                }
                add(mesh(GEO.box, black, 0, 0.34, 0.36, 0.12, 0.035, 0.04));
                break;
            }
            case 'bandana_red': case 'bandana': {
                const col = id === 'bandana_red' ? 0xd32f2f : 0x1e88e5;
                const band = add(mesh(GEO.torus, M(col), 0, 0.47, 0, 0.345, 0.345, 0.345));
                band.rotation.x = Math.PI / 2 - 0.18;
                band.scale.z = 0.30;
                for (const s of [-1, 1]) {
                    const tail = add(mesh(GEO.box, M(col), 0.30 + s * 0.05, 0.34, -0.22, 0.07, 0.22, 0.02));
                    tail.rotation.z = s * 0.25;
                }
                break;
            }
            case 'pirate_hat': {
                const black = M(0x222831);
                add(mesh(GEO.cylinder, black, 0, 0.58, 0, 0.42, 0.05, 0.38));
                add(mesh(GEO.sphere, black, 0, 0.62, 0, 0.30, 0.20, 0.27));
                add(mesh(GEO.sphere, this._white, 0, 0.63, 0.26, 0.085, 0.085, 0.03));
                break;
            }
            case 'robot_visor': {
                const darkM = M(0x222831);
                add(mesh(GEO.sphere, darkM, 0, 0.32, 0.10, 0.40, 0.17, 0.34));
                const slit = add(mesh(GEO.box, new THREE.MeshBasicMaterial({ color: 0x00e5ff }),
                    0, 0.32, 0.40, 0.42, 0.055, 0.03));
                this._materials.add(slit.material);
                break;
            }
            case 'ninja_mask': {
                const darkM = M(0x1a1d24);
                add(mesh(GEO.sphere, darkM, 0, 0.02, 0.06, 0.41, 0.30, 0.36));
                const band = add(mesh(GEO.torus, M(0xd32f2f), 0, 0.50, 0, 0.34, 0.34, 0.34));
                band.rotation.x = Math.PI / 2 - 0.15;
                band.scale.z = 0.30;
                break;
            }
            case 'hat': { // caubói marrom
                const brown = M(0x6d4c41);
                add(mesh(GEO.cylinder, brown, 0, 0.57, 0, 0.46, 0.04, 0.42));
                add(mesh(GEO.cylinder, brown, 0, 0.68, 0, 0.26, 0.20, 0.24));
                add(mesh(GEO.cylinder, M(0x4e342e), 0, 0.60, 0, 0.27, 0.06, 0.25));
                break;
            }
            case 'cap': {
                add(mesh(GEO.sphere, M(0xd32f2f), 0, 0.52, -0.02, 0.35, 0.24, 0.32));
                const brim = add(mesh(GEO.cylinder, this._white, 0, 0.52, 0.38, 0.24, 0.03, 0.20));
                brim.scale.x = 0.24;
                break;
            }
            case 'crown': {
                const gold = M(0xffd700);
                add(mesh(GEO.cylinder, gold, 0, 0.66, 0, 0.27, 0.13, 0.25));
                for (let i = 0; i < 6; i++) {
                    const a = (i / 6) * Math.PI * 2;
                    add(mesh(GEO.cone, gold, Math.cos(a) * 0.24, 0.80, Math.sin(a) * 0.22, 0.06, 0.16, 0.06));
                }
                break;
            }
            case 'mask': { // máscara vermelha de herói (faixa nos olhos)
                const redM = M(0xd32f2f);
                add(mesh(GEO.sphere, redM, 0, 0.31, 0.08, 0.41, 0.15, 0.35));
                for (const s of [-1, 1]) {
                    add(mesh(GEO.sphere, this._white, s * 0.145, 0.31, 0.38, 0.085, 0.06, 0.03));
                }
                break;
            }
            case 'backpack': {
                const brown = M(0x6d4c41);
                add(mesh(GEO.sphere, brown, 0, 0.05, -0.42, 0.30, 0.36, 0.17));
                add(mesh(GEO.sphere, M(0x8d6e63), 0, 0.28, -0.46, 0.26, 0.16, 0.14));
                for (const s of [-1, 1]) {
                    const strap = add(mesh(GEO.torus, brown, s * 0.30, 0.18, 0, 0.20, 0.20, 0.20));
                    strap.rotation.y = Math.PI / 2;
                    strap.scale.z = 0.35;
                }
                break;
            }
            case 'cape': {
                const capeMat = new THREE.MeshToonMaterial({
                    color: 0xd32f2f, gradientMap: GRADIENT, side: THREE.DoubleSide,
                });
                this._materials.add(capeMat);
                const capeGeo = new THREE.PlaneGeometry(0.72, 0.95, 6, 6);
                const pos = capeGeo.attributes.position;
                for (let i = 0; i < pos.count; i++) {
                    const y = pos.getY(i);
                    pos.setZ(i, -Math.pow((0.475 - y) / 0.95, 2) * 0.35);
                }
                capeGeo.computeVertexNormals();
                this._cape = new THREE.Mesh(capeGeo, capeMat);
                this._cape.position.set(0, -0.05, -0.34);
                this._cape.rotation.x = 0.25;
                g.add(this._cape);
                break;
            }
            case 'chain': {
                const gold = M(0xffd700);
                const chain = add(mesh(GEO.torus, gold, 0, 0.22, 0.05, 0.30, 0.30, 0.30));
                chain.rotation.x = Math.PI / 2 - 0.55;
                chain.scale.z = 0.45;
                add(mesh(GEO.sphere, gold, 0, -0.02, 0.40, 0.07, 0.09, 0.035));
                break;
            }
            case 'wings': {
                this._wings = [];
                for (const s of [-1, 1]) {
                    const wing = new THREE.Group();
                    wing.position.set(s * 0.24, 0.28, -0.30);
                    for (let i = 0; i < 3; i++) {
                        const feather = mesh(GEO.sphere, this._white,
                            s * (0.16 + i * 0.13), 0.10 - i * 0.09, -0.03 * i,
                            0.20 - i * 0.03, 0.07, 0.035);
                        feather.rotation.z = s * (0.5 - i * 0.28);
                        wing.add(feather);
                    }
                    g.add(wing);
                    this._wings.push({ wing, side: s });
                }
                break;
            }
            case 'horns': {
                for (const s of [-1, 1]) {
                    const horn = add(mesh(GEO.cone, M(0xd32f2f), s * 0.24, 0.66, 0, 0.075, 0.24, 0.075));
                    horn.rotation.z = -s * 0.35;
                }
                break;
            }
            case 'headphones': {
                const darkM = M(0x222831);
                const arc = add(mesh(GEO.torus, darkM, 0, 0.38, 0, 0.40, 0.40, 0.40));
                arc.scale.z = 0.22;
                for (const s of [-1, 1]) {
                    const cup = add(mesh(GEO.cylinder, M(0xd32f2f), s * 0.40, 0.30, 0, 0.13, 0.09, 0.13));
                    cup.rotation.z = Math.PI / 2;
                }
                break;
            }
            default:
                break;
        }
    }

    /**
     * Expressão facial contínua (o animador interpola os valores).
     * brow: -1 relaxada … +1 determinada (inclinada para dentro)
     * mouthOpen: 0 sorriso … 1 boca aberta; smile: largura do sorriso
     * eyeOpen: 0 fechado (piscar) … 1 aberto; pupil: olhar (-1..1)
     */
    applyFace({ brow = 0, browY = 0, mouthOpen = 0, smile = 1, eyeOpen = 1, pupilX = 0, pupilY = 0 }) {
        for (const b of this._brows) {
            b.mesh.rotation.z = Math.PI / 2 + b.side * (0.12 + brow * 0.45);
            b.mesh.position.y = b.baseY + browY - brow * 0.02;
        }
        const open = THREE.MathUtils.clamp(mouthOpen, 0, 1);
        this._mouthOpen.scale.setScalar(Math.max(0.001, open));
        this._mouthSmile.scale.set(smile * (1 - open * 0.6), Math.max(0.001, 1 - open), 1);
        this._mouthSmile.visible = open < 0.95;
        for (let i = 0; i < 2; i++) {
            this._eyes[i].scale.y = Math.max(0.06, eyeOpen);
            this._pupils[i].position.x = pupilX * 0.03;
            this._pupils[i].position.y = 0.005 + pupilY * 0.035;
        }
    }

    /** Opacidade global (fade da morte). 1 = sólido. */
    setOpacity(o) {
        const transparent = o < 1;
        for (const m of this._materials) {
            m.transparent = transparent;
            m.opacity = o;
            m.depthWrite = !transparent;
        }
    }

    /** Movimento secundário de capa/asas (chamado pelo animador). */
    updateAccessories(time, speedFactor) {
        if (this._cape) {
            this._cape.rotation.x = 0.25 + speedFactor * 0.55
                + Math.sin(time * 9) * 0.07 * (0.4 + speedFactor);
        }
        if (this._wings) {
            const flap = Math.sin(time * 10) * 0.35;
            for (const w of this._wings) w.wing.rotation.z = w.side * flap;
        }
    }

    /** Triângulos aproximados do modelo (documentação de performance). */
    triangleCount() {
        let tris = 0;
        this.root.traverse(o => {
            let vis = o.visible;
            for (let a = o.parent; vis && a; a = a.parent) vis = a.visible;
            if (o.isMesh && vis) {
                const geo = o.geometry;
                tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
            }
        });
        return Math.round(tris);
    }
}
