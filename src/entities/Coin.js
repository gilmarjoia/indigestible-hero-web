/**
 * Coin.js — Collectible spinning coin with pool support
 */
import * as THREE from 'three';

export class Coin {
    constructor(scene) {
        this._scene = scene;

        const geo = new THREE.CylinderGeometry(0.25, 0.25, 0.06, 12);
        const mat = new THREE.MeshPhongMaterial({
            color: 0xf7d060,
            specular: 0xffffff,
            shininess: 80,
            emissive: 0x553300,
            emissiveIntensity: 0.2,
        });
        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.visible = false;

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
