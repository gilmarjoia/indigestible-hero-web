/**
 * PlayerController.js — Input handling and player movement
 *
 * 3 lanes at x ∈ {-2, 0, 2}
 * • Touch swipe left/right → lane change
 * • Tap / Space → jump
 * • Swipe down / S / Ctrl → slide
 * • Input emits events that PlayerStateMachine consumes
 *
 * SENTIDO DAS PISTAS (corrigido 2026-12-05): a câmera fica atrás do
 * jogador olhando para +Z (SceneManager: câmera em z=-6, lookAt z=+10),
 * então a DIREITA da tela corresponde a -X. A pista de índice 0 (x=-2)
 * é a da direita da tela e a de índice 2 (x=+2) é a da esquerda.
 * Por isso _shiftLane INVERTE o dir: seta direita / swipe para a
 * direita (dir=+1) diminui o índice, indo para -X = direita da tela.
 * Antes era _laneIdx + dir, e tudo se movia ao contrário na tela.
 */
import * as THREE from 'three';
import { createToonMaterial } from '../rendering/ToonMaterial.js';
import { GameState } from '../core/GameManager.js';
import { getSelectedCharacter, GAME_CONFIG } from '../config/GameConfig.js';
import { SaveManager } from '../core/SaveManager.js';
import { applySkin } from './SkinManager.js';

const LANES = [-2, 0, 2];
const LANE_LERP = 8;    // units/s for lateral smoothing
const JUMP_VY = 8;    // initial vertical velocity
const GRAVITY = -18;  // m/s²
const SLIDE_TIME = 0.6;  // seconds

export class PlayerController {
    /**
     * @param {THREE.Scene} scene
     * @param {GameManager} gm
     */
    constructor(scene, gm) {
        this.gm = gm;
        this.scene = scene;

        // Sincroniza a seleção salva (skin/acessório) antes de montar o mesh.
        const saved = SaveManager.load();
        GAME_CONFIG.selectedCharacterId = saved.selectedCharacterId;
        GAME_CONFIG.selectedAccessoryId = saved.selectedAccessoryId;

        // Build corn kernel mesh
        this.mesh = this._buildMesh();
        scene.add(this.mesh);

        // Position state
        this._laneIdx = 1;              // start in centre lane
        this._targetX = LANES[1];
        this._vy = 0;             // vertical velocity
        this._onGround = true;
        this._slideTimer = 0;
        this._sliding = false;
        this._speed = 0;

        // Hitbox for AABB collision (half-extents)
        this._halfW = 0.4;
        this._halfH = 0.5;
        this._halfD = 0.4;

        this._listeners = {};

        this._setupInput();
    }

    get position() { return this.mesh.position; }

    on(event, fn) {
        (this._listeners[event] = this._listeners[event] || []).push(fn);
    }
    _emit(event, data) {
        (this._listeners[event] || []).forEach(fn => fn(data));
    }

    _buildMesh() {
        // Corn kernel: squashed sphere + gold toon material
        const geo = new THREE.SphereGeometry(0.5, 8, 8);
        // Squash to kernel shape
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            pos.setX(i, pos.getX(i) * 0.7);
            pos.setZ(i, pos.getZ(i) * 0.8);
        }
        geo.computeVertexNormals();

        // Cor do personagem selecionado (salvo no SaveManager).
        const character = getSelectedCharacter();
        const mat = createToonMaterial(character.color, {
            ambient: 0x442200,
            shininess: 60,
            specularStrength: 0.8
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(LANES[1], 0.6, 0);
        mesh.castShadow = false;

        // Eyes (two small black spheres)
        const eyeGeo = new THREE.SphereGeometry(0.07, 6, 6);
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
        const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
        const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
        eyeL.position.set(-0.18, 0.15, 0.42);
        eyeR.position.set(0.18, 0.15, 0.42);
        mesh.add(eyeL, eyeR);

        // Skin + acessório salvos (cor do corpo e primitivas presas ao mesh).
        applySkin(mesh, character.id, GAME_CONFIG.selectedAccessoryId);

        return mesh;
    }

    /** Reaplica a skin/acessório atualmente selecionados (ex.: após comprar no menu). */
    applySkin() {
        const save = SaveManager.load();
        GAME_CONFIG.selectedCharacterId = save.selectedCharacterId;
        GAME_CONFIG.selectedAccessoryId = save.selectedAccessoryId;
        applySkin(this.mesh, save.selectedCharacterId, save.selectedAccessoryId);
    }

    _setupInput() {
        // Keyboard
        window.addEventListener('keydown', e => {
            if (this.gm.state !== GameState.PLAYING) return;
            if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this._shiftLane(-1);
            if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this._shiftLane(1);
            if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') this._jump();
            if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S'
                || e.key === 'Control') this._startSlide();
        });

        // Touch swipe
        let touchStartX = 0, touchStartY = 0;
        window.addEventListener('touchstart', e => {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
        }, { passive: true });

        window.addEventListener('touchend', e => {
            if (this.gm.state !== GameState.PLAYING) return;
            // Tocar num botão do HUD (ex.: pausa) não deve pular/deslizar.
            if (e.target && e.target.closest && e.target.closest('button')) return;
            const dx = e.changedTouches[0].clientX - touchStartX;
            const dy = e.changedTouches[0].clientY - touchStartY;
            const absDx = Math.abs(dx), absDy = Math.abs(dy);

            if (absDx < 10 && absDy < 10) {
                // Tap → jump
                this._jump();
            } else if (absDx > absDy) {
                this._shiftLane(dx > 0 ? 1 : -1);
            } else {
                if (dy > 0) this._startSlide();
                else this._jump();
            }
        }, { passive: true });
    }

    /**
     * Troca de pista. dir=+1 = seta direita / swipe para a direita, que
     * deve mover o milho para a DIREITA DA TELA. Como a câmera olha
     * para +Z, a direita da tela é -X, ou seja, DIMINUIR o índice da
     * pista (índice 0 → x=-2, direita; índice 2 → x=+2, esquerda).
     */
    _shiftLane(dir) {
        const next = Math.min(2, Math.max(0, this._laneIdx - dir));
        if (next !== this._laneIdx) {
            this._laneIdx = next;
            this._targetX = LANES[next];
            this.gm.vars.addDodge();
            this._emit('laneChange', next);
        }
    }

    _jump() {
        if (this._onGround && !this._sliding) {
            this._vy = JUMP_VY;
            this._onGround = false;
            this._emit('jump', null);
        }
    }

    _startSlide() {
        if (this._onGround && !this._sliding) {
            this._sliding = true;
            this._slideTimer = SLIDE_TIME;
            this.mesh.scale.set(1, 0.45, 1);
            this.mesh.position.y = 0.3;
            this._emit('slide', null);
        }
    }

    update(dt) {
        if (this.gm.state !== GameState.PLAYING) return;

        const speed = this.gm.vars.peristaticSpeed;

        // Advance along Z (peristaltism)
        this.mesh.position.z += speed * dt;

        // Lateral lerp
        this.mesh.position.x = THREE.MathUtils.lerp(
            this.mesh.position.x, this._targetX, LANE_LERP * dt
        );

        // Vertical physics
        if (!this._onGround) {
            this._vy += GRAVITY * dt;
            this.mesh.position.y += this._vy * dt;
            if (this.mesh.position.y <= 0.6) {
                this.mesh.position.y = 0.6;
                this._vy = 0;
                this._onGround = true;
            }
        }

        // Slide timeout
        if (this._sliding) {
            this._slideTimer -= dt;
            if (this._slideTimer <= 0) {
                this._sliding = false;
                this.mesh.scale.set(1, 1, 1);
                this.mesh.position.y = 0.6;
            }
        }

        // Squash & stretch based on vertical velocity
        if (!this._sliding) {
            const squash = 1 + Math.abs(this._vy) * 0.015;
            this.mesh.scale.lerp(new THREE.Vector3(1 / squash, squash, 1 / squash), 10 * dt);
        }

        // Slight forward lean / wiggle
        this.mesh.rotation.z = THREE.MathUtils.lerp(
            this.mesh.rotation.z,
            (this._targetX - this.mesh.position.x) * -0.25,
            8 * dt
        );
        this.mesh.rotation.x = Math.sin(Date.now() * 0.005) * 0.06; // idle wiggle
    }

    /** AABB collision check against a box {x,y,z, hw,hh,hd}. */
    collidesAABB(box) {
        const p = this.mesh.position;
        const hh = this._sliding ? 0.25 : this._halfH;
        return (
            Math.abs(p.x - box.x) < (this._halfW + box.hw) &&
            Math.abs(p.y - box.y) < (hh + box.hh) &&
            Math.abs(p.z - box.z) < (this._halfD + box.hd)
        );
    }

    reset() {
        this._laneIdx = 1;
        this._targetX = LANES[1];
        this._vy = 0;
        this._onGround = true;
        this._sliding = false;
        this._slideTimer = 0;
        this.mesh.position.set(LANES[1], 0.6, 0);
        this.mesh.scale.set(1, 1, 1);
        this.mesh.rotation.set(0, 0, 0);
    }

    /** Slapstick death animation — squish then explode. Returns Promise. */
    playDeathAnimation(type = 'squish') {
        return new Promise(resolve => {
            let t = 0;
            const anim = () => {
                t += 0.04;
                if (type === 'squish') {
                    this.mesh.scale.set(1.6 - t, 0.3 + t * 0.1, 1.6 - t);
                    this.mesh.position.y = Math.max(0.15, 0.6 - t * 2);
                } else if (type === 'explode') {
                    this.mesh.scale.setScalar(1 + t * 2);
                    this.mesh.material.opacity = Math.max(0, 1 - t * 1.5);
                    this.mesh.material.transparent = true;
                }
                if (t < 1) requestAnimationFrame(anim);
                else { resolve(); }
            };
            requestAnimationFrame(anim);
        });
    }
}
