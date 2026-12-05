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
        // Milho bonito: caroço amarelo vivo com volume de verdade.
        // Esfera de 24×18 segmentos achatada em forma de grão.
        //
        // ROSTO PARA FRENTE (reformulação 2, 2026-12-05): o rosto fica
        // no lado +Z — a direção da corrida — como em Subway Surfers /
        // Temple Run: durante a corrida vê-se o milho DE COSTAS. A
        // versão anterior tinha o rosto em -Z (para a câmera), e o
        // usuário reclamou com razão: parecia um mascote posando para
        // foto, não um corredor. O rosto aparece de frente no menu,
        // game over e vitória: fora da corrida o mesh gira 180° para
        // a câmera (ver update()).
        const bodyGeo = new THREE.SphereGeometry(0.5, 24, 18);
        const pos = bodyGeo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            pos.setX(i, pos.getX(i) * 0.75);
            pos.setY(i, pos.getY(i) * 1.05);
            pos.setZ(i, pos.getZ(i) * 0.85);
        }
        bodyGeo.computeVertexNormals();

        // Cor do personagem selecionado (salvo no SaveManager).
        const character = getSelectedCharacter();
        const mat = createToonMaterial(character.color);
        const mesh = new THREE.Mesh(bodyGeo, mat);
        mesh.position.set(LANES[1], 0.6, 0);
        mesh.castShadow = false;

        // Fileiras de grãos: pequenas esferas achatadas amarelo-laranja
        // sobre a superfície das COSTAS (-Z, o lado que a câmera vê na
        // corrida) + laterais, em InstancedMesh (1 draw call).
        mesh.add(this._buildKernels());

        // Tufo de folhas verdes da espiga nas costas (-Z): é o que a
        // câmera vê durante a corrida, junto com os grãos. Sem ele as
        // costas seriam uma bola amarela lisa.
        const husk = new THREE.Group();
        const leafMat = createToonMaterial(0x66BB6A);
        for (const [lx, rz] of [[-0.17, 0.5], [0, 0], [0.17, -0.5]]) {
            const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.5, 6), leafMat);
            leaf.position.set(lx, 0.62, -0.26);
            leaf.rotation.set(-0.5, 0, rz); // inclina para trás (-Z)
            husk.add(leaf);
        }
        const stem = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.07, 0.22, 8),
            createToonMaterial(0x4E8A44),
        );
        stem.position.set(0, 0.55, -0.3);
        stem.rotation.x = -0.4;
        husk.add(stem);
        mesh.add(husk);

        // ─── Rosto (lado +Z, direção da corrida) ───
        // Olhos e bochechas usam createToonMaterial (com gradientMap):
        // MeshToonMaterial sem gradientMap amostra 0 e fica cinza.
        const face = new THREE.Group();
        const whiteMat = createToonMaterial(0xFFFFFF);
        const blackMat = new THREE.MeshBasicMaterial({ color: 0x1A1A1A });
        const pinkMat = createToonMaterial(0xFF9EBB);
        const eyeGeo = new THREE.SphereGeometry(0.11, 12, 10);
        const pupilGeo = new THREE.SphereGeometry(0.055, 10, 8);
        const cheekGeo = new THREE.SphereGeometry(0.06, 8, 8);
        for (const s of [-1, 1]) {
            const eye = new THREE.Mesh(eyeGeo, whiteMat);
            eye.position.set(s * 0.17, 0.18, 0.36);
            eye.scale.set(1, 1.15, 0.5);
            face.add(eye);
            const pupil = new THREE.Mesh(pupilGeo, blackMat);
            pupil.position.set(s * 0.17, 0.16, 0.44);
            pupil.scale.set(1, 1.2, 0.5);
            face.add(pupil);
            const cheek = new THREE.Mesh(cheekGeo, pinkMat);
            cheek.position.set(s * 0.29, 0.0, 0.30);
            cheek.scale.set(1, 0.8, 0.5);
            face.add(cheek);
        }
        // Sorriso: arco de toro virado para +Z (metade de baixo do círculo).
        const smile = new THREE.Mesh(
            new THREE.TorusGeometry(0.11, 0.022, 6, 12, Math.PI),
            new THREE.MeshBasicMaterial({ color: 0x5D4037 }),
        );
        smile.position.set(0, -0.02, 0.4);
        smile.rotation.set(0, 0, Math.PI);
        face.add(smile);
        mesh.add(face);

        // Skin + acessório salvos (cor do corpo e primitivas presas ao mesh).
        applySkin(mesh, character.id, GAME_CONFIG.selectedAccessoryId);

        return mesh;
    }

    /** Fileiras de grãos do milho (InstancedMesh). */
    _buildKernels() {
        // Elipsoide do corpo: raios (0.375, 0.525, 0.425).
        // Os grãos ficam nas COSTAS (-Z, o lado que a câmera vê na
        // corrida) e nas laterais — o rosto agora fica em +Z, então
        // não há mais área de rosto para evitar aqui: as costas ficam
        // totalmente cobertas de grãos, como um milho de verdade.
        const kernelGeo = new THREE.SphereGeometry(0.085, 8, 6);
        const kernelMat = createToonMaterial(0xF5A623);
        const inst = new THREE.InstancedMesh(kernelGeo, kernelMat, 25);
        const dummy = new THREE.Object3D();
        let i = 0;
        for (const rowY of [-0.35, -0.18, 0.0, 0.18, 0.34]) {
            for (const colX of [-0.3, -0.15, 0.0, 0.15, 0.3]) {
                // Ponto na superfície -Z do elipsoide para (x, y).
                const nx = colX / 0.375, ny = rowY / 0.525;
                const k = nx * nx + ny * ny;
                if (k >= 0.85) continue;
                const z = -0.425 * Math.sqrt(1 - k);
                dummy.position.set(colX, rowY, z);
                dummy.scale.set(1, 1.25, 0.45);
                dummy.rotation.set(0, 0, 0);
                dummy.updateMatrix();
                inst.setMatrixAt(i++, dummy.matrix);
            }
        }
        inst.count = i;
        return inst;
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
        // Rosto para frente, costas para a câmera: durante a corrida
        // (PLAYING) o milho olha para +Z (rosto para frente, costas
        // para a câmera). Fora da corrida (menu, game over, vitória)
        // ele gira 180° e mostra o rosto para a câmera. O giro é
        // suave (lerp) — ao começar, ele "vira" para correr.
        const targetRotY = this.gm.state === GameState.PLAYING ? 0 : Math.PI;
        this.mesh.rotation.y = THREE.MathUtils.lerp(
            this.mesh.rotation.y, targetRotY, Math.min(dt * 6, 1),
        );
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
