/**
 * PowerUpVisuals.js — Leitura visual dos power-ups ativos no grão
 *
 * Só visual (nenhuma regra aqui): aura/anel ao redor do personagem,
 * estrelas girando do escudo, armadura de pipoca (overlay ao redor
 * do grão ÚNICO — centro transparente, nunca espiga nem balde),
 * rastros do Avanço Rápido e partículas ambiente por efeito.
 * Sprites reutilizados, criados uma vez; update só move/tinta.
 *
 * Estados da pipoca (spec): transformação (overlay cresce com
 * overshoot + partículas), corrida blindada (overlay acompanha o
 * grão balançando), quebra (some + explosão de pipoca nos Effects)
 * e retorno ao normal (expiração encolhe e some).
 */
import * as THREE from 'three';
import { getPowerUpTexture } from '../sprites/index.js';

export class PowerUpVisuals {
    /**
     * @param {THREE.Scene} scene
     * @param {PlayerController} player
     * @param {Effects} effects
     * @param {PowerUpManager} manager
     */
    constructor(scene, player, effects, manager) {
        this._player = player;
        this._effects = effects;
        this._manager = manager;
        this._time = 0;
        this._particleTimer = 0;
        this._trailTimer = 0;
        this._armorScale = 0;   // 0 = sem armadura, 1 = vestida
        this._armorTarget = 0;

        // Anel de aura (tingido pela cor do efeito dominante).
        this._aura = new THREE.Sprite(new THREE.SpriteMaterial({
            map: getPowerUpTexture('glowRing'),
            transparent: true, opacity: 0, depthWrite: false,
        }));
        this._aura.scale.set(1.75, 1.75, 1);
        this._aura.renderOrder = 15;
        this._aura.visible = false;
        scene.add(this._aura);

        // Estrelas girando (escudo / segunda vida / 2x).
        this._stars = [];
        for (let i = 0; i < 5; i++) {
            const sp = new THREE.Sprite(new THREE.SpriteMaterial({
                map: getPowerUpTexture('sparkle'),
                transparent: true, opacity: 0, depthWrite: false,
            }));
            sp.scale.set(0.4, 0.4, 1);
            sp.renderOrder = 16;
            sp.visible = false;
            scene.add(sp);
            this._stars.push(sp);
        }

        // Armadura de pipoca: overlay preso ao grupo do jogador,
        // na frente do sprite do grão (renderOrder maior).
        this._armor = new THREE.Sprite(new THREE.SpriteMaterial({
            map: getPowerUpTexture('popcornOverlay'),
            transparent: true, alphaTest: 0.08, depthWrite: false,
        }));
        this._armor.scale.set(0.01, 0.01, 1);
        this._armor.position.set(0, 0.05, 0);
        this._armor.renderOrder = 14;
        this._armor.visible = false;
        player.mesh.add(this._armor);

        manager.on('activate', ({ id }) => {
            if (id === 'popcornArmor') this._armorTarget = 1;
            this._burst(id);
        });
        manager.on('expire', ({ id }) => {
            if (id === 'popcornArmor') this._armorTarget = 0;
        });
        manager.on('armorBreak', () => {
            this._armorTarget = 0;
            this._armorScale = 0;
            this._armor.visible = false;
            this._effects.popcornBurst(player.position);
        });
        manager.on('extraLifeUsed', () => {
            this._effects.heartBurst(player.position);
        });
    }

    /** Explosão de ativação por tipo (partículas dos Effects). */
    _burst(id) {
        const pos = this._player.position;
        if (id === 'popcornArmor') this._effects.popcornBurst(pos, 10);
        else if (id === 'extraLife') this._effects.heartBurst(pos, 8);
        else if (id === 'coinMagnet') this._effects.magnetBurst(pos);
        else if (id === 'speedBoost') this._effects.speedBurst(pos);
        else this._effects.powerupBurst(pos, id === 'doubleCoins');
    }

    reset() {
        this._armorScale = 0;
        this._armorTarget = 0;
        this._armor.visible = false;
        this._aura.visible = false;
        for (const sp of this._stars) sp.visible = false;
    }

    /**
     * @param {number} dt — só chamado em PLAYING (pausa congela).
     */
    update(dt) {
        this._time += dt;
        const m = this._manager;
        const pos = this._player.position;

        // ─── Armadura de pipoca: transformação / expiração ───
        if (this._armorScale !== this._armorTarget) {
            const dir = Math.sign(this._armorTarget - this._armorScale);
            this._armorScale = THREE.MathUtils.clamp(
                this._armorScale + dir * dt * 3.2, 0, 1);
        }
        if (this._armorScale > 0) {
            // Overshoot cartoon na transformação, depois balanço
            // de corrida blindada acompanhando o grão.
            const t = this._armorScale;
            const over = t < 1 ? 1 + Math.sin(t * Math.PI) * 0.22 : 1;
            const bob = Math.sin(this._time * 11) * 0.03;
            const s = 1.7 * t * over;
            this._armor.scale.set(s, s, 1);
            this._armor.position.y = 0.05 + bob;
            this._armor.material.rotation =
                Math.sin(this._time * 5.5) * 0.05;
            this._armor.visible = true;
        } else {
            this._armor.visible = false;
        }

        // ─── Aura do efeito dominante ───
        // Prioridade de leitura: escudo/recuperação > ímã > 2x >
        // velocidade. Pipoca e vida guardada têm leitura própria
        // (overlay / HUD), sem anel permanente.
        let auraColor = null;
        if (m.invincible) auraColor = 0xffd94d;
        else if (m.magnetActive) auraColor = 0x4da3ff;
        else if (m.coinMultiplier > 1) auraColor = 0xffc21e;
        else if (m.speedMultiplier > 1) auraColor = 0xff8a1e;

        if (auraColor) {
            const pulse = 1 + Math.sin(this._time * 6) * 0.07;
            // Escudo piscando nos últimos 2 s: o jogador vê que
            // está acabando antes de ficar vulnerável.
            const ending = m.isActive('invincibility')
                && m.remaining('invincibility') < 2;
            const blink = ending
                ? (Math.floor(this._time * 6) % 2 === 0 ? 0.15 : 0.6)
                : 0.55;
            this._aura.visible = true;
            this._aura.position.copy(pos);
            this._aura.scale.set(1.75 * pulse, 1.75 * pulse, 1);
            this._aura.material.color.setHex(auraColor);
            this._aura.material.opacity = blink;
            this._aura.material.rotation += dt * 1.6;
        } else {
            this._aura.visible = false;
        }

        // Estrelas orbitando (escudo, 2x ou recuperação).
        const showStars = m.invincible || m.coinMultiplier > 1;
        for (let i = 0; i < this._stars.length; i++) {
            const sp = this._stars[i];
            sp.visible = showStars;
            if (!showStars) continue;
            const a = this._time * 3.4 + (i / this._stars.length) * Math.PI * 2;
            sp.position.set(
                pos.x + Math.cos(a) * 0.95,
                pos.y + Math.sin(a * 1.7) * 0.45,
                pos.z + Math.sin(a) * 0.35,
            );
            sp.material.color.setHex(
                m.invincible ? 0xffe27a : 0xffd94d);
            sp.material.opacity = 0.9;
        }

        // ─── Partículas ambiente + rastros ───
        this._particleTimer -= dt;
        if (this._particleTimer <= 0) {
            this._particleTimer = 0.14;
            if (m.magnetActive) this._effects.magnetSpark(pos);
            if (m.coinMultiplier > 1) this._effects.goldSpark(pos);
            if (m.hasArmor) this._effects.popcornSpark(pos);
        }
        this._trailTimer -= dt;
        if (m.speedMultiplier > 1 && this._trailTimer <= 0) {
            this._trailTimer = 0.05;
            this._effects.speedTrail(pos);
        }
    }
}
