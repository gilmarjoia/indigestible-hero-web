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

// ─── Geometry cache ──────────────────────────────────────────
const _geoCache = {};
function cachedGeo(key, fn) {
    if (!_geoCache[key]) _geoCache[key] = fn();
    return _geoCache[key];
}

// ─── Material helpers ─────────────────────────────────────────
function matPhong(color, emissive = 0x000000, emi = 0.0) {
    return new THREE.MeshPhongMaterial({ color, emissive, emissiveIntensity: emi });
}

// ─── Obstacle types ───────────────────────────────────────────

class ToothObstacle {
    constructor(scene) {
        const geo = cachedGeo('tooth', () =>
            new THREE.ConeGeometry(0.45, 1.4, 6)
        );
        this.mesh = new THREE.Mesh(geo, matPhong(0xf0ece0, 0x443322, 0.05));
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
        this.mesh = new THREE.Mesh(geo, matPhong(0xc0504c, 0x440000, 0.15));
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
        this.mesh.position.y = 1.5 + Math.sin(this._phase) * 0.5;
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
        this.mesh = new THREE.Mesh(geo, matPhong(0xaadd00, 0x446600, 0.3));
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
        this.mesh = new THREE.Mesh(geo, matPhong(0x8b6040, 0x331100, 0.1));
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
        this.mesh.rotation.y += 0.03;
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
        this.mesh = new THREE.Mesh(geo, matPhong(0xff8fa0, 0x551133, 0.1));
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
        this.mesh.rotation.z = Math.sin(this._phase) * 0.15;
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
    constructor(scene) {
        const geo = cachedGeo('tongue', () =>
            new THREE.BoxGeometry(1.6, 0.6, 0.9)
        );
        this.mesh = new THREE.Mesh(geo, matPhong(0xe0607e, 0x441122, 0.15));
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
        const geo = cachedGeo('bacterium', () => new THREE.SphereGeometry(0.22, 6, 6));
        const mat = matPhong(0x88cc44, 0x224400, 0.2);
        for (let i = 0; i < 5; i++) {
            const m = new THREE.Mesh(geo, mat);
            m.position.set(
                (Math.random() - 0.5) * 0.8,
                (Math.random() - 0.5) * 0.6,
                (Math.random() - 0.5) * 0.8
            );
            this.mesh.add(m);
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
        this.mesh.rotation.y += 0.015;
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
        this.mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
            color: 0xccaa00,
            transparent: true,
            opacity: 0.65,
            emissive: 0x443300,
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
        const s = 1 + Math.sin(this._t * 3) * 0.15;
        this.mesh.scale.setScalar(s);
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

// Generic fallback
class GenericObstacle {
    constructor(scene) {
        const geo = new THREE.BoxGeometry(0.7, 1.0, 0.7);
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
