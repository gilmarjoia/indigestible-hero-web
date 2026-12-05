/**
 * Coin.js — Collectible spinning coin with pool support
 *
 * Reformulação visual 2026-12-05: moeda dourada de verdade — cilindro
 * com MeshToonMaterial + emissivo dourado (brilha mesmo no bioma mais
 * escuro) e uma estrela de 5 pontas em cada face, para ser reconhecível
 * de longe e girando.
 */
import * as THREE from 'three';
import { createToonMaterial } from '../rendering/ToonMaterial.js';

// Estrela de 5 pontas (ShapeGeometry, compartilhada por todas as moedas).
let _starGeo = null;
function starGeometry() {
    if (_starGeo) return _starGeo;
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 0.16 : 0.07;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();
    _starGeo = new THREE.ShapeGeometry(shape);
    return _starGeo;
}

export class Coin {
    constructor(scene) {
        this._scene = scene;

        const geo = new THREE.CylinderGeometry(0.25, 0.25, 0.06, 16);
        const mat = createToonMaterial(0xFFD93B, {
            emissive: 0x8a6d00,
            emissiveIntensity: 0.45,
        });
        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.visible = false;

        // Estrela dourada-escura nas duas faces.
        const starMat = new THREE.MeshBasicMaterial({ color: 0xB8860B });
        const starGeo = starGeometry();
        for (const s of [-1, 1]) {
            const star = new THREE.Mesh(starGeo, starMat);
            // Face de cima (+Y) ou de baixo (-Y) do cilindro.
            star.rotation.x = s > 0 ? -Math.PI / 2 : Math.PI / 2;
            star.position.y = s * 0.035;
            this.mesh.add(star);
        }

        // AABB half-extents
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.3, hh: 0.3, hd: 0.3 };
        scene.add(this.mesh);
    }

    activate(position) {
        this.mesh.position.copy(position);
        this.mesh.visible = true;
        this._updateAABB();
    }

    deactivate() {
        this.mesh.visible = false;
    }

    update() {
        this.mesh.rotation.y += 0.06;
        this._updateAABB();
    }

    _updateAABB() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}
