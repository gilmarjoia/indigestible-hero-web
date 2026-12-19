/**
 * PowerUpManager.js — Estado e regras dos seis power-ups
 * (spec do usuário 2026-12-19, arte conceito dos seis cards).
 *
 * Modular e independente: as definições (duração, multiplicador,
 * raio, peso de spawn, cor, rótulo) vivem em GameConfig.powerups;
 * aqui ficam só o estado por power-up, os timers por delta time
 * (congelam na pausa porque o loop não chama update em PAUSED),
 * as regras de empilhamento e os eventos de ativação/expiração.
 *
 * Empilhamento:
 * - Mesmo power-up de novo: RENOVA a duração, sem multiplicar o
 *   efeito (2x continua 2x, velocidade continua ×1,35).
 * - Power-ups diferentes: operam juntos (ímã + 2x + escudo...).
 * - Velocidade: um único multiplicador, com teto de velocidade
 *   efetiva no VariableManager (nunca empilha sem controle).
 * - Segunda Vida: recurso único, máximo uma guardada; coletar
 *   outra com uma guardada não empilha (o pickup nem spawna —
 *   ver ChunkManager — e activate() aqui também recusa).
 *
 * Decisões de regra (documentadas no CHANGES.md):
 * - Invencibilidade e armadura de pipoca protegem de OBSTÁCULOS.
 *   NÃO salvam de queda no ácido do Estômago (o ácido não é um
 *   obstáculo que se atravessa — é o chão que falta).
 * - Segunda Vida salva de qualquer morte fatal, inclusive ácido:
 *   consome a vida, renasce em posição segura e ganha
 *   invulnerabilidade breve de recuperação.
 * - Quebrar a armadura também dá invulnerabilidade breve, para o
 *   obstáculo seguinte não matar no mesmo instante da quebra.
 */
import { GAME_CONFIG } from '../config/GameConfig.js';
import { POWERUP_IDS } from '../sprites/powerups.js';

export class PowerUpManager {
    constructor() {
        this._defs = GAME_CONFIG.powerups;
        /** id → { remaining, duration } (extraLife: remaining=1) */
        this._active = new Map();
        this._recoveryTimer = 0; // invulnerabilidade de recuperação
        this._listeners = {};
    }

    on(event, fn) {
        (this._listeners[event] = this._listeners[event] || []).push(fn);
    }
    _emit(event, data) {
        (this._listeners[event] || []).forEach(fn => fn(data));
    }

    /** Definição configurável de um power-up. */
    def(id) { return this._defs[id]; }
    get ids() { return POWERUP_IDS; }

    isActive(id) { return this._active.has(id); }
    remaining(id) { return this._active.get(id)?.remaining ?? 0; }
    duration(id) { return this._defs[id]?.duration ?? 0; }

    /** Lista para o HUD: [{ id, label, color, remaining, duration, stored }] */
    activeList() {
        const list = [];
        for (const id of POWERUP_IDS) {
            const st = this._active.get(id);
            if (!st) continue;
            list.push({
                id,
                label: this._defs[id].label,
                color: this._defs[id].color,
                remaining: st.remaining,
                duration: this._defs[id].duration,
                stored: id === 'extraLife',
            });
        }
        return list;
    }

    /**
     * Ativa (ou renova) um power-up coletado.
     * @returns {boolean} false se recusado (vida extra já guardada).
     */
    activate(id) {
        const def = this._defs[id];
        if (!def) return false;
        if (id === 'extraLife') {
            if (this._active.has(id)) return false; // máximo uma
            this._active.set(id, { remaining: 1 });
        } else {
            // Renova a duração cheia; o efeito nunca multiplica.
            this._active.set(id, { remaining: def.duration });
        }
        this._emit('activate', { id, def });
        return true;
    }

    /** Desativa sem evento de expiração (reset de corrida). */
    reset() {
        this._active.clear();
        this._recoveryTimer = 0;
    }

    /** Timers por delta time. Pausa congela: o loop não chama. */
    update(dt) {
        if (this._recoveryTimer > 0) {
            this._recoveryTimer = Math.max(0, this._recoveryTimer - dt);
        }
        for (const [id, st] of [...this._active]) {
            if (id === 'extraLife') continue; // recurso, sem timer
            st.remaining -= dt;
            if (st.remaining <= 0) {
                this._active.delete(id);
                this._emit('expire', { id, def: this._defs[id] });
            }
        }
    }

    // ─── Consultas de efeito ───────────────────────────────────

    /** Multiplicador de valor da moeda (1 ou 2). Pontuação não usa. */
    get coinMultiplier() {
        return this.isActive('doubleCoins')
            ? this._defs.doubleCoins.multiplier : 1;
    }

    get magnetActive() { return this.isActive('coinMagnet'); }
    get magnetRadius() { return this._defs.coinMagnet.radius; }

    /** Escudo ativo OU invulnerabilidade breve de recuperação. */
    get invincible() {
        return this.isActive('invincibility') || this._recoveryTimer > 0;
    }
    get recoveryRemaining() { return this._recoveryTimer; }

    /** Multiplicador de velocidade (1 ou 1,35 — nunca empilha). */
    get speedMultiplier() {
        return this.isActive('speedBoost')
            ? this._defs.speedBoost.multiplier : 1;
    }

    get hasArmor() { return this.isActive('popcornArmor'); }
    get hasExtraLife() { return this.isActive('extraLife'); }

    /** Invulnerabilidade breve (quebra de armadura / renascimento). */
    grantRecovery(seconds) {
        this._recoveryTimer = Math.max(this._recoveryTimer, seconds);
    }

    /**
     * Tenta absorver um golpe fatal.
     * @param {'obstacle'|'acid'} kind
     * @returns {'invincible'|'armor'|'extraLife'|null}
     *   null = morte de verdade (quem chama aciona o game over).
     */
    tryAbsorbHit(kind) {
        if (kind === 'obstacle') {
            if (this.invincible) return 'invincible';
            if (this.hasArmor) {
                this._active.delete('popcornArmor');
                this.grantRecovery(1.5);
                this._emit('armorBreak', { id: 'popcornArmor' });
                return 'armor';
            }
        }
        if (this.hasExtraLife) {
            this._active.delete('extraLife');
            this.grantRecovery(2.5);
            this._emit('extraLifeUsed', { id: 'extraLife' });
            return 'extraLife';
        }
        return null;
    }
}
