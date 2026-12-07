/**
 * Biomes.js — Obstacle factory functions for each biome
 *
 * MIGRAÇÃO PIXEL ART (2026-12-07): os obstáculos deixaram de ser
 * geometria 3D (MeshToonMaterial/MeshPhysicalMaterial) e passaram a ser
 * SPRITES de pixel art — planos billboard com texturas geradas a partir
 * de MAPAS DE PIXEL ART em texto (src/sprites/obstacles.js: 1 char =
 * 1 pixel + paleta), com NearestFilter e alphaTest. É isso que faz o
 * jogo parecer pixel art 16-bit de verdade, e não "3D pixelizado".
 *
 * NADA DE REGRA MUDOU: cada obstáculo tem o MESMO AABB (hw/hh/hd), a
 * MESMA posição de ativação e o MESMO comportamento de animação de
 * antes — só o visual mudou. O dente molar 3D (createMolarMesh) continua
 * existindo: o SceneManager usa o mesmo na decoração da Boca.
 *
 * Each obstacle has:
 *   mesh        — THREE.Sprite (billboard pixel art)
 *   aabb        — { x,y,z, hw,hh,hd } AABB half-extents (inalterado)
 *   activate(pos, type)
 *   deactivate()
 *   update?()
 */
import * as THREE from 'three';
import { createToonMaterial } from '../rendering/ToonMaterial.js';
import { getObstacleTexture, getObstacleDef } from '../sprites/index.js';

// ─── Geometry cache (só para o molar 3D da decoração) ────────
const _geoCache = {};
function cachedGeo(key, fn) {
    if (!_geoCache[key]) _geoCache[key] = fn();
    return _geoCache[key];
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

// ─── Base de sprite pixel art ───────────────────────────────
// Cria o THREE.Sprite de um obstáculo a partir do mapa de pixels:
// textura gerada em runtime (NearestFilter), transparência com
// alphaTest (descarta os pixels vazios) e o tamanho no mundo definido
// em src/sprites/obstacles.js (cobre o AABB de colisão).
function _makeSprite(type) {
    const def = getObstacleDef(type);
    const mat = new THREE.SpriteMaterial({
        map: getObstacleTexture(type),
        transparent: true,
        alphaTest: 0.5,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(def.spriteW, def.spriteH, 1);
    sprite.center.set(0.5, 0.5);
    sprite.visible = false;
    return sprite;
}

// ─── Obstacle types (sprites) ───────────────────────────────

class ToothObstacle {
    constructor(scene) {
        // Dente = sprite pixel do molar pendurado (cúspides para
        // baixo, desenhado assim no mapa — sem rotação). AABB igual
        // ao anterior (não muda a regra: dente alto, só desvia).
        this.mesh = _makeSprite('tooth');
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
        // Onda peristáltica: faixa azul viva ondulada (arte conceitual).
        this.mesh = _makeSprite('muscleWave');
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
        // Jato de ácido verde brilhante (coluna que alarga para baixo).
        this.mesh = _makeSprite('acidJet');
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
        this.mesh = _makeSprite('foodDebris');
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
        // Giro em passos de 30° (retrô) — rotação do sprite no plano.
        this._spinTick = (this._spinTick ?? 0) + 1;
        if (this._spinTick >= 4) {
            this._spinTick = 0;
            this.mesh.material.rotation += Math.PI / 6;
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
        this.mesh = _makeSprite('villus');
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
        this.mesh.material.rotation = (Math.round(Math.sin(this._phase) * 4) / 4) * 0.15;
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
        this.mesh = _makeSprite('tongue');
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
        // Bactéria verde com espinhos e olhos (sprite pixel).
        this.mesh = _makeSprite('bacteria');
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
        // Giro em passos de 22,5° (retrô) — rotação do sprite no plano.
        this._spinTick = (this._spinTick ?? 0) + 1;
        if (this._spinTick >= 5) {
            this._spinTick = 0;
            this.mesh.material.rotation += Math.PI / 8;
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
        // Gás verde-claro (nuvem pixel).
        this.mesh = _makeSprite('gasBurst');
        this._baseScale = { x: this.mesh.scale.x, y: this.mesh.scale.y };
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
        this.mesh.scale.set(this._baseScale.x * s, this._baseScale.y * s, 1);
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
        this.mesh = _makeSprite('wall');
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.8, hh: 1.2, hd: 0.25 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 1.2;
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
        this.mesh = _makeSprite('barrier');
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.8, hh: 0.35, hd: 0.3 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this.mesh.position.y = 0.35;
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
    // Fallback (não deve aparecer nos chunks): pedra pixel, não caixa.
    constructor(scene) {
        this.mesh = _makeSprite('generic');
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
