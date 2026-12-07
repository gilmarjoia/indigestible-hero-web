/**
 * Biomes.js — Obstacle factory functions for each biome
 *
 * Each obstacle has:
 *   mesh        — THREE.Mesh / Group
 *   aabb        — { x,y,z, hw,hh,hd } AABB half-extents
 *   activate(pos, type)
 *   deactivate()
 *   update?()
 */
import * as THREE from 'three';
import { createToonMaterial, createWetMaterial } from '../rendering/ToonMaterial.js';

// ─── Geometry cache ──────────────────────────────────────────
// Animação retrô: os obstáculos balançam/trepidam em passos de 12 fps
// (estilo SNES), não de forma totalmente suave — ver quantize12().
const quantize12 = v => Math.round(v * 12) / 12;

const _geoCache = {};
function cachedGeo(key, fn) {
    if (!_geoCache[key]) _geoCache[key] = fn();
    return _geoCache[key];
}

// ─── Material helpers ─────────────────────────────────────────
// MeshToonMaterial (reformulação visual 2026-12-05): o MeshPhongMaterial
// antigo ficava chapado/escuro sem luz direta e não respeitava o fog;
// o toon com gradientMap dá cor, volume e sombra legíveis no celular.
function matPhong(color, emissive = 0x000000, emi = 0.0) {
    return createToonMaterial(color, { emissive, emissiveIntensity: emi });
}

// Material molhado (MeshPhysicalMaterial): brilho de muco/saliva —
// usado em tudo que é tecido vivo (língua, ácido, gás, esmalte).
function matWet(color, opts = {}) {
    return createWetMaterial(color, opts);
}

/**
 * Dente molar de verdade (exportado: o SceneManager usa o mesmo na
 * decoração da Boca). Coroa com 4 cúspides + 2 raízes, esmalte branco
 * levemente amarelado. "Para cima" = cúspides para cima; para pendurar
 * no teto, gire o grupo π em X. Altura total ~1,2 m.
 *
 * Esmalte em MeshToonMaterial (não físico): o físico com clearcoat
 * ficava cinza-acizentado nas faces viradas para longe da luz, e o
 * dente precisa ser BRANCO e legível em qualquer bioma. As raízes
 * só existem quando `roots: true` — no dente pendurado elas ficariam
 * para cima como duas "chaminés" (visto na captura), então o dente
 * pendurado é só coroa + cúspides.
 */
export function createMolarMesh({ roots = true } = {}) {
    const group = new THREE.Group();
    const enamel = createToonMaterial(0xFFF6E0);
    const crown = new THREE.Mesh(
        cachedGeo('molarCrown', () => new THREE.BoxGeometry(0.8, 0.45, 0.6)),
        enamel,
    );
    crown.position.y = 0.25;
    group.add(crown);
    const cuspGeo = cachedGeo('molarCusp', () => new THREE.SphereGeometry(0.26, 10, 8));
    for (const [cx, cz] of [[-0.2, -0.16], [0.2, -0.16], [-0.2, 0.16], [0.2, 0.16]]) {
        const cusp = new THREE.Mesh(cuspGeo, enamel);
        cusp.position.set(cx, 0.56, cz);
        cusp.scale.set(1, 0.9, 1);
        group.add(cusp);
    }
    if (roots) {
        const rootGeo = cachedGeo('molarRoot', () => new THREE.CylinderGeometry(0.13, 0.09, 0.4, 8));
        for (const rx of [-0.2, 0.2]) {
            const root = new THREE.Mesh(rootGeo, enamel);
            root.position.set(rx, -0.18, 0);
            group.add(root);
        }
    }
    return group;
}

// ─── Obstacle types ───────────────────────────────────────────

class ToothObstacle {
    constructor(scene) {
        // Dente = molar pendurado no teto (cúspides para baixo), sem
        // raízes (elas ficariam para cima como chaminés) — não mais um
        // cone branco solto. AABB igual à anterior (não muda a regra:
        // dente alto, só desvia de pista).
        this.mesh = createMolarMesh({ roots: false });
        this.mesh.rotation.x = Math.PI;
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.4, hh: 0.7, hd: 0.4 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 1.3;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() { this._sync(); }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class MuscleWaveObstacle {
    constructor(scene) {
        const geo = cachedGeo('muscleWave', () =>
            new THREE.TorusGeometry(1.8, 0.35, 8, 24, Math.PI)
        );
        // Onda peristáltica: anel azul vivo (arte conceitual).
        this.mesh = new THREE.Mesh(geo, matPhong(0x4a90e2, 0x0a2a66, 0.25));
        this.mesh.rotation.x = Math.PI / 2;
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 1.5, hh: 0.4, hd: 0.4 };
        this._phase = Math.random() * Math.PI * 2;
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 1.5;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() {
        this._phase += 0.025;
        // Balanço em degraus (retrô): 5 posições, não seno suave.
        this.mesh.position.y = 1.5 + (Math.round(Math.sin(this._phase) * 4) / 4) * 0.5;
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class AcidJetObstacle {
    constructor(scene) {
        const geo = cachedGeo('acidJet', () =>
            new THREE.CylinderGeometry(0.15, 0.4, 1.8, 8)
        );
        // Ácido brilhante/molhado (não mais toon fosco).
        this.mesh = new THREE.Mesh(geo, matWet(0x9dff00, {
            roughness: 0.15, clearcoat: 1.0, emissive: 0x336600, emissiveIntensity: 0.35,
        }));
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.35, hh: 0.9, hd: 0.35 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 1.0;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() { this._sync(); }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class FoodDebrisObstacle {
    constructor(scene) {
        const geo = cachedGeo('debris', () =>
            new THREE.DodecahedronGeometry(0.4, 0)
        );
        this.mesh = new THREE.Mesh(geo, matPhong(0x9c6644, 0x331100, 0.1));
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.4, hh: 0.4, hd: 0.4 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 0.5;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() {
        // Giro em passos de 30° (retrô).
        this._spinTick = (this._spinTick ?? 0) + 1;
        if (this._spinTick >= 4) {
            this._spinTick = 0;
            this.mesh.rotation.y += Math.PI / 6;
        }
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class VillusObstacle {
    constructor(scene) {
        const geo = cachedGeo('villus', () =>
            new THREE.CylinderGeometry(0.12, 0.22, 1.6, 6)
        );
        this.mesh = new THREE.Mesh(geo, matPhong(0xff7fa8, 0x551133, 0.15));
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.2, hh: 0.8, hd: 0.2 };
        this._phase = Math.random() * Math.PI * 2;
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 1.0;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() {
        this._phase += 0.02;
        // Balanço em degraus (retrô): 5 posições.
        this.mesh.rotation.z = (Math.round(Math.sin(this._phase) * 4) / 4) * 0.15;
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class TongueObstacle {
    // Língua (fase 'boca'): laje larga e BAIXA (0,6 de altura) — dá para
    // pular por cima, diferente do dente (alto, só desvia de pista).
    // Formato de língua de verdade: esfera achatada rosa BRILHANTE
    // (material molhado, como a língua do chão), não caixa.
    constructor(scene) {
        const geo = cachedGeo('tongue', () =>
            new THREE.SphereGeometry(0.8, 12, 8)
        );
        this.mesh = new THREE.Mesh(geo, matWet(0xff5c8a, {
            roughness: 0.22, clearcoat: 1.0, emissive: 0x881133, emissiveIntensity: 0.25,
        }));
        this.mesh.scale.set(1, 0.38, 0.55);
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.8, hh: 0.3, hd: 0.45 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 0.3;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() { this._sync(); }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class BacteriaCluster {
    constructor(scene) {
        this.mesh = new THREE.Group();
        const geo = cachedGeo('bacterium', () => new THREE.SphereGeometry(0.22, 8, 8));
        const mat = matPhong(0x7ed321, 0x224400, 0.25);
        for (let i = 0; i < 5; i++) {
            const m = new THREE.Mesh(geo, mat);
            m.position.set(
                (Math.random() - 0.5) * 0.8,
                (Math.random() - 0.5) * 0.6,
                (Math.random() - 0.5) * 0.8
            );
            this.mesh.add(m);
        }
        // Espinhos: a bactéria precisa ser reconhecível de longe.
        const spikeGeo = cachedGeo('bacteriumSpike', () => new THREE.ConeGeometry(0.07, 0.3, 6));
        const spikeMat = matPhong(0x4a8c1a, 0x113300, 0.2);
        for (let i = 0; i < 6; i++) {
            const sp = new THREE.Mesh(spikeGeo, spikeMat);
            const a = (i / 6) * Math.PI * 2;
            sp.position.set(Math.cos(a) * 0.45, (i % 2 ? 0.25 : -0.25), Math.sin(a) * 0.45);
            sp.rotation.set(Math.sin(a) * 1.2, 0, Math.cos(a) * 1.2);
            this.mesh.add(sp);
        }
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.5, hh: 0.5, hd: 0.5 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 0.6;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() {
        // Giro em passos de 22,5° (retrô).
        this._spinTick = (this._spinTick ?? 0) + 1;
        if (this._spinTick >= 5) {
            this._spinTick = 0;
            this.mesh.rotation.y += Math.PI / 8;
        }
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class GasBurst {
    constructor(scene) {
        const geo = cachedGeo('gas', () => new THREE.SphereGeometry(0.55, 8, 8));
        // Gás verde-claro translúcido e brilhante (arte conceitual).
        this.mesh = new THREE.Mesh(geo, createWetMaterial(0xb8e986, {
            transparent: true,
            opacity: 0.65,
            roughness: 0.1,
            clearcoat: 1.0,
            emissive: 0x335511,
            emissiveIntensity: 0.3,
        }));
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.5, hh: 0.5, hd: 0.5 };
        this._t = 0;
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 1.0;
        this.mesh.visible = true;
        this._t = 0;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() {
        this._t += 0.04;
        // Pulso em degraus (retrô): 5 tamanhos.
        const s = 1 + (Math.round(Math.sin(this._t * 3) * 4) / 4) * 0.15;
        this.mesh.scale.setScalar(s);
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

// ─── Obstáculos novos da arte conceitual ────────────────────────

class WallObstacle {
    // Parede alta (2,4 m) que ocupa uma pista: NÃO dá para pular por
    // cima (o pulo chega a ~1,9 m de altura livre) — só desviando.
    constructor(scene) {
        this.mesh = new THREE.Group();
        const wall = new THREE.Mesh(
            cachedGeo('wall', () => new THREE.BoxGeometry(1.6, 2.4, 0.5)),
            matPhong(0xc0392b, 0x441111, 0.1)
        );
        wall.position.y = 1.2;
        const stripeGeo = cachedGeo('wallStripe', () => new THREE.BoxGeometry(1.62, 0.22, 0.52));
        const stripeMat = matPhong(0xffd93b, 0x443300, 0.1);
        const stripeTop = new THREE.Mesh(stripeGeo, stripeMat);
        stripeTop.position.y = 2.1;
        const stripeMid = new THREE.Mesh(stripeGeo, stripeMat);
        stripeMid.position.y = 1.2;
        this.mesh.add(wall, stripeTop, stripeMid);
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.8, hh: 1.2, hd: 0.25 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 0;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() { this._sync(); }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = 1.2;
        this.aabb.z = this.mesh.position.z;
    }
}

class BarrierObstacle {
    // Barreira listrada BAIXA (0,7 m): pula por cima ou desvia.
    constructor(scene) {
        this.mesh = new THREE.Group();
        const barOrange = new THREE.Mesh(
            cachedGeo('barrierOrange', () => new THREE.BoxGeometry(1.6, 0.22, 0.18)),
            matPhong(0xff7f11, 0x442200, 0.1)
        );
        barOrange.position.y = 0.55;
        const barWhite = new THREE.Mesh(
            cachedGeo('barrierWhite', () => new THREE.BoxGeometry(1.6, 0.22, 0.18)),
            matPhong(0xffffff, 0x444444, 0.1)
        );
        barWhite.position.y = 0.28;
        const postL = new THREE.Mesh(
            cachedGeo('barrierPost', () => new THREE.BoxGeometry(0.12, 0.7, 0.12)),
            matPhong(0x555555, 0x111111, 0.1)
        );
        postL.position.set(-0.7, 0.35, 0);
        const postR = postL.clone();
        postR.position.x = 0.7;
        this.mesh.add(barOrange, barWhite, postL, postR);
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.8, hh: 0.35, hd: 0.3 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 0;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() { this._sync(); }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = 0.35;
        this.aabb.z = this.mesh.position.z;
    }
}

// Generic fallback
class GenericObstacle {
    // Fallback (não deve aparecer nos chunks): pedra marrom, não caixa.
    constructor(scene) {
        const geo = new THREE.DodecahedronGeometry(0.5, 0);
        this.mesh = new THREE.Mesh(geo, matPhong(0x885533));
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.35, hh: 0.5, hd: 0.35 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 0.6;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

// ─── Factory ─────────────────────────────────────────────────
// Todos os tipos usados nos chunks existem aqui — nada cai no
// GenericObstacle por acidente: bacteria e gasBurst têm classes
// próprias (BacteriaCluster e GasBurst), assim como 'tongue'.
const OBSTACLE_MAP = {
    tooth: ToothObstacle,
    tongue: TongueObstacle,
    muscleWave: MuscleWaveObstacle,
    acidJet: AcidJetObstacle,
    foodDebris: FoodDebrisObstacle,
    villus: VillusObstacle,
    bacteria: BacteriaCluster,
    gasBurst: GasBurst,
    wall: WallObstacle,
    barrier: BarrierObstacle,
    generic: GenericObstacle,
};

/**
 * Create an obstacle of the given type attached to scene.
 * The object starts deactivated (invisible).
 */
export function createObstacle(scene, type = 'generic') {
    const Cls = OBSTACLE_MAP[type] ?? GenericObstacle;
    return new Cls(scene);
}
