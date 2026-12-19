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
import { GameState } from '../core/GameManager.js';
import { getSelectedCharacter, GAME_CONFIG } from '../config/GameConfig.js';
import { SaveManager } from '../core/SaveManager.js';
import { applySkin } from './SkinManager.js';
import { getCornTextures, PIXEL_W, PIXEL_H } from '../sprites/index.js';
import { trackCenterX, trackElevationY } from '../world/TrackPath.js';
import { CharacterAnimator, AnimState } from './CharacterAnimator.js';

// Animação retrô: o movimento é quantizado em passos de 12 fps
// (estilo SNES) — o ciclo de corrida dá pequenos saltos em vez de
// interpolar tudo de forma totalmente suave.
const RETRO_FPS = 12;
const quantize12 = v => Math.round(v * RETRO_FPS) / RETRO_FPS;

const LANES = [-2, 0, 2];
const LANE_LERP = 8;    // units/s for lateral smoothing (no chão)
// Controle aéreo (pedido do usuário jogando): no ar a troca de
// faixa responde mais rápido que no chão — o comando durante o
// salto tem que pousar na faixa escolhida, não "chegar depois".
const AIR_LANE_LERP = 15;
const JUMP_VY = 8;    // initial vertical velocity
const GRAVITY = -18;  // m/s²
// Queda rápida: comando de descer durante o salto multiplica a
// gravidade e impõe velocidade mínima de descida — o grão "mergulha"
// para o chão em vez de completar o arco do pulo.
const FAST_FALL_GRAVITY_MULT = 3.4;
const FAST_FALL_MIN_VY = -15; // m/s (descida imediata ao comandar)
const FAST_FALL_MAX_VY = -24; // teto de velocidade de queda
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

        // Build corn kernel mesh (grão único cartoon)
        this.mesh = this._buildMesh();
        scene.add(this.mesh);

        // Sombra de contato no chão (acompanha x/z; encolhe e clareia
        // no pulo, como desenho animado).
        this._shadow = new THREE.Mesh(
            new THREE.CircleGeometry(0.42, 20),
            new THREE.MeshBasicMaterial({
                color: 0x2A0510, transparent: true, opacity: 0.35, depthWrite: false,
            })
        );
        this._shadow.rotation.x = -Math.PI / 2;
        this._shadow.position.set(LANES[1], 0.04, 0);
        scene.add(this._shadow);

        // Position state — coordenadas de PISTA (lógica): faixa
        // lateral suavizada + altura do pulo/deslize. A posição de
        // mundo do mesh é a transformação do traçado (curvas/morros
        // de TrackPath) aplicada a essas coordenadas; ver update().
        this._laneIdx = 1;              // start in centre lane
        this._targetX = LANES[1];
        this._laneX = LANES[1];         // offset lateral lógico atual
        this._heightY = 0.6;            // altura lógica (chão = 0,6)
        this._vy = 0;             // vertical velocity
        this._onGround = true;
        this._slideTimer = 0;
        this._sliding = false;
        this._fastFalling = false; // queda rápida comandada no ar
        this._speed = 0;
        // Suporte de plataforma (Estômago): quando definido, o chão
        // deixa de ser fixo em 0,6 e passa a ser consultado por
        // (laneX, z) — plataforma flutuante ou ácido embaixo. Fora
        // do Estômago é null e a física é exatamente a de sempre.
        this.groundProvider = null;
        this._groundHeight = 0.6; // centro em pé sobre o suporte
        this._supportId = -1;
        this._supportType = null;

        // Hitbox for AABB collision (half-extents)
        this._halfW = 0.4;
        this._halfH = 0.5;
        this._halfD = 0.4;

        // Estado da animação retrô (ciclo de corrida, squash, giro).
        this._stepPhase = 0;      // fase do ciclo de corrida (rad)
        this._lastStepIdx = 0;    // último frame de corrida (poeira de passo)
        this._squashTimer = 0;    // squash ao aterrissar / pulo
        this._squashKind = null;  // 'land' | 'jump'
        this._faceFront = false;  // qual textura o sprite mostra
        this._frame = 'idle0';    // frame de animação atual (ver _setFrame)
        this._airTime = 0;        // tempo no ar (fases do salto)
        this._jumped = false;     // saiu do chão pulando (vs queda)
        this._landTimer = 0;      // recuperação de pouso (jump7)
        this.animator = new CharacterAnimator(frame => this._setFrame(frame));
        this._deathT = 0;
        // Token da animação de morte: reset() e uma nova morte o
        // incrementam, cancelando qualquer animação anterior que
        // ainda esteja rodando via requestAnimationFrame. Sem isso,
        // reiniciar rápido (a tela de game over aparece na hora)
        // deixava a animação antiga continuar DEPOIS do reset,
        // zerando a opacidade do jogador na corrida nova — o grão
        // ficava invisível e nunca voltava (bug iPhone/Chrome).
        this._deathAnimId = 0;

        this._listeners = {};

        this._setupInput();
    }

    get position() { return this.mesh.position; }
    get isGrounded() { return this._onGround; }
    get isSliding() { return this._sliding; }
    get isFastFalling() { return this._fastFalling; }
    /** Velocidade vertical lógica (m/s; negativa = caindo). */
    get vy() { return this._vy; }
    /** Índice da faixa alvo (0/1/2). */
    get laneIdx() { return this._laneIdx; }
    /** Altura lógica do centro (chão normal = 0,6). */
    get heightY() { return this._heightY; }
    /** Offset lateral lógico da faixa (-2/0/+2 suavizado). */
    get laneX() { return this._laneX; }
    /** Id da plataforma de apoio atual (Estômago), -1 sem apoio. */
    get supportId() { return this._supportId; }

    on(event, fn) {
        (this._listeners[event] = this._listeners[event] || []).push(fn);
    }
    _emit(event, data) {
        (this._listeners[event] || []).forEach(fn => fn(data));
    }

    _buildMesh() {
        // RETRÔ (2026-12-07): o milho é um SPRITE PIXEL ART de 16
        // bits. O personagem é um THREE.Sprite com textura gerada a
        // partir de MAPAS DE PIXEL ART em texto (src/sprites/: 1 char
        // = 1 pixel + paleta; ver corn.js) com filtro Nearest — como
        // nos runners de SNES. O grupo continua sendo o "mesh"
        // (posição, escala e colisão não mudam nada): o sprite fica
        // dentro dele, sempre virado para a câmera.
        //
        // O milho continua DE COSTAS correndo para frente (+Z), como
        // na versão anterior: durante a corrida o sprite mostra a
        // textura 'back' (grãos + tufo da espiga); fora da corrida
        // (menu, game over, vitória) mostra a 'front' (rosto). A troca
        // é só a textura — o sprite nunca precisa girar.
        const group = new THREE.Group();
        group.position.set(LANES[1], 0.6, 0);

        const character = getSelectedCharacter();
        const tex = getCornTextures(character.id, GAME_CONFIG.selectedAccessoryId);
        const mat = new THREE.SpriteMaterial({
            map: tex.back,
            // A textura tem fundo transparente: transparent + alphaTest
            // descartam os pixels vazios — sem isso o sprite fica
            // dentro de um retângulo preto (visto na 1ª captura).
            transparent: true,
            alphaTest: 0.5,
        });
        const sprite = new THREE.Sprite(mat);
        // Grid 64×64 do redesign. Altura visual de 1,28 m: grão
        // legível com luvas/tênis, sem dominar a pista; a linha de
        // base dos frames (pés ~y61) pousa no chão lógico.
        // Posição/AABB não mudam.
        sprite.scale.set(1.28 * (PIXEL_W / PIXEL_H), 1.28, 1);
        sprite.position.y = 0.02;
        sprite.center.set(0.5, 0.5);
        group.add(sprite);
        group.userData.playerSprite = sprite;
        group.userData.spriteMaterial = mat;
        group.userData.textures = tex;
        group.userData.characterId = character.id;
        group.userData.accessoryId = GAME_CONFIG.selectedAccessoryId;

        // Skin + acessório salvos (texturas pixel com palette swap).
        applySkin(group, character.id, GAME_CONFIG.selectedAccessoryId);

        return group;
    }

    /** Troca a textura do sprite entre costas (corrida) e rosto (menu/fim). */
    _setFace(front) {
        if (this._faceFront === front) return;
        this._faceFront = front;
        this._applyTexture();
    }

    /**
     * Troca o frame de animação do sprite (corrida 3 frames, salto,
     * queda, deslize, morte). As texturas vêm dos mapas de pixel art
     * (src/sprites/) e são cacheadas por (skin, acessório, frame).
     */
    _setFrame(frame) {
        if (this._frame === frame) return;
        this._frame = frame;
        this._applyTexture();
    }

    /** Aplica a textura certa para (vista, frame) atuais. */
    _applyTexture() {
        const mat = this.mesh.userData.spriteMaterial;
        if (!mat) return;
        const tex = getCornTextures(
            this.mesh.userData.characterId,
            this.mesh.userData.accessoryId,
            this._frame,
        );
        this.mesh.userData.textures = tex;
        mat.map = this._faceFront ? tex.front : tex.back;
    }

    /** Reaplica a skin/acessório atualmente selecionados (ex.: após comprar no menu). */
    applySkin() {
        const save = SaveManager.load();
        GAME_CONFIG.selectedCharacterId = save.selectedCharacterId;
        GAME_CONFIG.selectedAccessoryId = save.selectedAccessoryId;
        applySkin(this.mesh, save.selectedCharacterId, save.selectedAccessoryId, this._frame);
        // Mostra a vista certa para o estado atual (costas correndo,
        // rosto fora da corrida), forçando a textura — sem depender
        // de _setFace detectar mudança.
        this._faceFront = this.gm.state !== GameState.PLAYING;
        this._applyTexture();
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
            this._jumped = true;
            this._airTime = 0;
            this._fastFalling = false;
            // Estica no pulo (squash & stretch retrô).
            this._squashTimer = 0.18;
            this._squashKind = 'jump';
            this._emit('jump', null);
        }
    }

    /**
     * Comando de descer/abaixar (seta baixo, S, Ctrl, swipe p/ baixo).
     * No chão: deslize de sempre. NO AR: queda rápida — o grão
     * mergulha para o chão na hora (pedido do usuário). O pouso é
     * firme (squash + efeito de impacto), SEM deslizar sozinho:
     * previsível e seguro sobre plataforma do Estômago (deslizar
     * sem pedir poderia jogar o jogador para fora da borda).
     * Sobre o ácido sem plataforma continua sendo queda no ácido —
     * nenhum salvamento mágico, só controle.
     */
    _startSlide() {
        if (!this._onGround) {
            if (!this._fastFalling) {
                this._fastFalling = true;
                this._vy = Math.min(this._vy, FAST_FALL_MIN_VY);
                this._emit('fastFall', null);
            }
            return;
        }
        if (!this._sliding) {
            this._sliding = true;
            this._slideTimer = SLIDE_TIME;
            this.mesh.scale.set(1, 1, 1);
            this._heightY = this._groundHeight - 0.3;
            this._emit('slide', null);
        } else {
            // Repetir o comando deslizando RENOVA o deslize: quem
            // abaixa cedo e desliza de novo ao ver a dobra não pode
            // levantar no meio da passagem porque o segundo swipe
            // foi ignorado (relato de colisão abaixando, 2026-12-18).
            this._slideTimer = SLIDE_TIME;
            this.animator.renewSlide(SLIDE_TIME);
        }
    }

    /**
     * Pouso seguro de transição de fase: ao entrar num bioma com
     * chão contínuo (todos menos o Estômago), se o jogador cruzar
     * a fronteira abaixo do nível do chão novo (ex.: caindo sobre
     * o ácido bem na fronteira Estômago→Intestino), ele pousa no
     * chão novo em vez de morrer/clipar por surpresa. No ar acima
     * do chão, nada muda — o arco do pulo continua e a janela de
     * segurança de obstáculos cobre o pouso.
     */
    ensureSafeLanding() {
        if (this._heightY < 0.6) {
            this._heightY = 0.6;
            this._vy = 0;
            this._onGround = true;
            this._fastFalling = false;
            if (this._sliding) {
                this._sliding = false;
                this._slideTimer = 0;
                this.mesh.scale.set(1, 1, 1);
            }
        }
    }

    update(dt) {
        // Rosto para frente, costas para a câmera: durante a corrida
        // (PLAYING) o sprite mostra as COSTAS (textura 'back'); fora
        // da corrida (menu, game over, vitória) mostra o ROSTO
        // (textura 'front'). A troca é só a textura — o sprite nunca
        // gira, como um sprite de SNES.
        this._setFace(this.gm.state !== GameState.PLAYING);
        if (this.gm.state !== GameState.PLAYING) {
            // Menu/vitória: idle de frente (respiração + piscar).
            // Pausa congela; morte é conduzida por playDeathAnimation.
            if (this.gm.state === GameState.MENU || this.gm.state === GameState.WON) {
                this.animator.setState(AnimState.IDLE);
                this.animator.update(dt, {});
            }
            return;
        }

        // Velocidade efetiva: base do DDA × Avanço Rápido (teto
        // no VariableManager). Animação de corrida acompanha —
        // no boost o grão corre visivelmente mais intenso.
        const speed = this.gm.vars.effectiveSpeed;

        // Advance along Z (peristaltism) — distância lógica da pista
        this.mesh.position.z += speed * dt;
        const z = this.mesh.position.z;

        // Lateral lerp (offset lógico da faixa; o centro da pista
        // curva por baixo dele via TrackPath). No ar a resposta é
        // mais rápida (controle aéreo): comandar esquerda/direita
        // durante o salto pousa na faixa escolhida.
        const laneRate = this._onGround ? LANE_LERP : AIR_LANE_LERP;
        this._laneX = THREE.MathUtils.lerp(
            this._laneX, this._targetX, Math.min(1, laneRate * dt)
        );

        // Vertical physics (altura lógica acima do chão da pista).
        // Com groundProvider (Estômago), o apoio é a plataforma sob
        // (laneX, z) — ou nenhum apoio sobre o ácido: sair da borda
        // vira queda de verdade até pousar na próxima plataforma
        // (ou no ácido, que o módulo transforma em game over).
        const support = this.groundProvider
            ? this.groundProvider(this._laneX, z) : null;
        this._supportId = support?.supported ? support.id : -1;
        this._supportType = support?.type ?? null;
        if (support?.supported) this._groundHeight = support.height;
        else if (!support) this._groundHeight = 0.6;
        const wasAirborne = !this._onGround;
        if (!this._onGround) this._airTime += dt;
        if (this._landTimer > 0) this._landTimer -= dt;
        if (!this._onGround) {
            const prevHeight = this._heightY;
            // Queda rápida: gravidade multiplicada + teto de
            // velocidade (mergulho controlado, sem atravessar o
            // topo da plataforma num frame longo — a tolerância de
            // pouso abaixo cobre 0,65 m e dt é limitado a 50 ms).
            const gravity = this._fastFalling
                ? GRAVITY * FAST_FALL_GRAVITY_MULT : GRAVITY;
            this._vy += gravity * dt;
            if (this._fastFalling) {
                this._vy = Math.max(this._vy, FAST_FALL_MAX_VY);
            }
            this._heightY += this._vy * dt;
            if (support) {
                // Pouso: caindo e cruzando o topo da plataforma
                // (tolerância p/ não atravessar em frame longo).
                if (this._vy <= 0 && support.supported
                    && this._heightY <= support.height
                    && prevHeight >= support.height - 0.65) {
                    this._heightY = support.height;
                    this._vy = 0;
                    this._onGround = true;
                }
            } else if (this._heightY <= 0.6) {
                this._heightY = 0.6;
                this._vy = 0;
                this._onGround = true;
            }
        } else if (support) {
            if (!support.supported
                || support.height < this._heightY - 0.45) {
                // Saiu da borda / plataforma desabou: começa a cair.
                this._onGround = false;
                this._vy = 0;
                this._jumped = false;
                this._airTime = 0;
                if (this._sliding) {
                    this._sliding = false;
                    this.mesh.scale.set(1, 1, 1);
                }
            } else if (!this._sliding) {
                // Acompanha o topo (flutuação, sobe/desce, degrau).
                this._heightY = support.height;
            } else {
                this._heightY = support.height - 0.3;
            }
        }
        // Aterrissou: squash achatado por 0,14 s + evento visual
        // (anel/respingo de pouso nos efeitos cartoon). Pouso de
        // queda rápida é mais firme (squash um pouco mais longo).
        if (wasAirborne && this._onGround) {
            this._landTimer = 0.14;
            this._jumped = false;
            this._airTime = 0;
            this._squashTimer = this._fastFalling ? 0.2 : 0.14;
            this._squashKind = 'land';
            const wasFastFalling = this._fastFalling;
            this._fastFalling = false;
            this._emit('land', null);
            // Comando de descer no ar fora do Estômago (sem
            // suporte de plataforma: support é null) pousa JÁ
            // deslizando: quem manda abaixar durante o salto quer
            // passar por baixo do que vem de cima, não levantar
            // no pouso bem na frente da dobra. No Estômago o
            // pouso continua firme, sem deslizar sozinho (poderia
            // jogar o jogador para fora da plataforma).
            if (wasFastFalling && !support && !this._sliding) {
                this._sliding = true;
                this._slideTimer = SLIDE_TIME;
                this.mesh.scale.set(1, 1, 1);
                this._heightY = this._groundHeight - 0.3;
                this._emit('slide', null);
            }
        }

        // Slide timeout
        if (this._sliding) {
            this._slideTimer -= dt;
            if (this._slideTimer <= 0) {
                this._sliding = false;
                this.mesh.scale.set(1, 1, 1);
                this._heightY = this._groundHeight;
            }
        }

        // ─── Animação do personagem (CharacterAnimator) ───
        // Estado visual a partir do estado real de movimento:
        // deslize, salto (fases do arco), queda (saiu da borda /
        // queda rápida / queda do Delgado) ou corrida (12 frames).
        let animState = AnimState.RUNNING;
        if (this._sliding) animState = AnimState.SLIDING;
        else if (!this._onGround) {
            animState = (this._jumped && !this._fastFalling)
                ? AnimState.JUMPING : AnimState.FALLING;
        }
        this.animator.setState(animState, { slideTotal: SLIDE_TIME });
        this.animator.update(dt, {
            vy: this._vy, airTime: this._airTime,
            landTimer: this._landTimer, speed,
        });

        // Poeirinha de passo: evento a cada ~1/6 do ciclo de
        // corrida, só com o pé no chão (efeito visual).
        this._stepPhase += speed * dt * 1.6;
        const stepIdx = Math.floor(this._stepPhase / 1.2);
        if (stepIdx !== this._lastStepIdx) {
            this._lastStepIdx = stepIdx;
            if (this._onGround && !this._sliding) this._emit('step', null);
        }
        const sprite = this.mesh.userData.playerSprite;
        if (sprite) sprite.position.y = 0.02;

        // Squash & stretch leve de pouso/pulo (os frames já trazem
        // o squash desenhado; aqui é só um reforço curto).
        if (this._squashTimer > 0) {
            this._squashTimer -= dt;
            if (this._squashKind === 'land') this.mesh.scale.set(1.12, 0.86, 1);
            else this.mesh.scale.set(0.92, 1.1, 1);
            if (this._squashTimer <= 0) this.mesh.scale.set(1, 1, 1);
        } else if (!this._sliding) {
            this.mesh.scale.set(1, 1, 1);
        }

        // Transformação pista → mundo: o grão acompanha a curva e o
        // morro do traçado. Como obstáculos/moedas na mesma distância
        // recebem o mesmo deslocamento, o AABB de mundo colide igual.
        const groundY = trackElevationY(z);
        this.mesh.position.x = trackCenterX(z) + this._laneX;
        this.mesh.position.y = groundY + this._heightY;

        // Sombra de contato: segue o grão no chão da pista (curva e
        // morro incluídos) e reage à altura do pulo.
        if (this._shadow) {
            // Sombra sobre o apoio atual: plataforma no Estômago,
            // superfície do ácido sobre o vão, chão nos demais.
            const shadowBase = support
                ? (support.supported ? support.height - 0.56 : -1.48)
                : 0.04;
            const h = Math.max(0, this._heightY - 0.6);
            const sc = Math.max(0.45, 1 - h * 0.28);
            this._shadow.position.set(
                this.mesh.position.x, groundY + shadowBase, z);
            this._shadow.scale.set(sc, sc * 0.55, 1);
            this._shadow.material.opacity = Math.max(0.12, 0.35 - h * 0.13);
        }

        // Inclinação do corpo ao trocar de faixa (rotação do sprite
        // no plano da tela, em degraus de ~3°).
        const lean = THREE.MathUtils.clamp((this._targetX - this._laneX) * -0.14, -0.3, 0.3);
        if (this.mesh.userData.spriteMaterial) {
            this.mesh.userData.spriteMaterial.rotation = Math.round(lean / 0.05) * 0.05;
        }
    }

    /**
     * AABB collision check against a box {x,y,z, hw,hh,hd}.
     *
     * A comparação é em COORDENADAS DE PISTA, não de mundo:
     * jogador e obstáculo estão em z diferentes durante a janela
     * de colisão (±0,8 m) e o traçado curva/sobe entre os dois —
     * comparar o y de mundo fazia o morro "levantar" o jogador
     * contra o obstáculo. Era a causa raiz do relato "mesmo
     * abaixando tá acontecendo colisão" na dobra do Esôfago
     * (2026-12-18): margem de 0,05 m no plano, mas descendo o
     * morro (inclinação até 0,25 m/m) o chão do jogador fica até
     * 0,20 m acima do chão do obstáculo na borda da janela —
     * colidia deslizando, antes de qualquer contato visual.
     * Subtraindo centro/elevação da pista em cada z, sobra a
     * altura/faixa lógica, que é onde as regras foram desenhadas
     * (ver TrackPath: a lógica sempre foi em coordenadas de
     * pista; só a colisão comparava mundo com mundo).
     */
    collidesAABB(box) {
        const p = this.mesh.position;
        const hh = this._sliding ? 0.25 : this._halfH;
        const dx = (p.x - trackCenterX(p.z)) - (box.x - trackCenterX(box.z));
        const dy = (p.y - trackElevationY(p.z)) - (box.y - trackElevationY(box.z));
        return (
            Math.abs(dx) < (this._halfW + box.hw) &&
            Math.abs(dy) < (hh + box.hh) &&
            Math.abs(p.z - box.z) < (this._halfD + box.hd)
        );
    }

    reset() {
        // Cancela qualquer animação de morte ainda rodando: ela NÃO
        // pode tocar no sprite depois do reset (era a causa do
        // jogador invisível ao reiniciar rápido).
        this._deathAnimId++;
        this._laneIdx = 1;
        this._targetX = LANES[1];
        this._laneX = LANES[1];
        this._heightY = 0.6;
        this._vy = 0;
        this._onGround = true;
        this._sliding = false;
        this._slideTimer = 0;
        this._fastFalling = false;
        this._stepPhase = 0;
        this._groundHeight = 0.6;
        this._supportId = -1;
        this._supportType = null;
        this._squashTimer = 0;
        this._squashKind = null;
        this._frame = 'run0';
        this._deathT = 0;
        this.mesh.position.set(LANES[1], 0.6, 0);
        this.mesh.scale.set(1, 1, 1);
        this.mesh.rotation.set(0, 0, 0);
        this.mesh.visible = true;
        const mat = this.mesh.userData.spriteMaterial;
        if (mat) {
            mat.rotation = 0;
            mat.opacity = 1;
            mat.transparent = true;
            mat.alphaTest = 0.5;
            if (mat.color) mat.color.set(0xffffff);
        }
        const sprite = this.mesh.userData.playerSprite;
        if (sprite) {
            sprite.visible = true;
            sprite.position.set(0, 0.02, 0);
            sprite.scale.set(1.28 * (PIXEL_W / PIXEL_H), 1.28, 1);
            sprite.center.set(0.5, 0.5);
        }
        if (this._shadow) {
            this._shadow.visible = true;
            this._shadow.position.set(LANES[1], 0.04, 0);
            this._shadow.scale.set(1, 0.55, 1);
            this._shadow.material.opacity = 0.35;
        }
        // Frame/vista de corrida aplicados de verdade (sem depender
        // de _setFace/_setFrame detectarem mudança): o reset é
        // completo e idempotente, venha o sprite do estado que for.
        this._airTime = 0;
        this._jumped = false;
        this._landTimer = 0;
        this.animator.reset();
        this._frame = 'run0';
        this._faceFront = false;
        this._applyTexture();
    }

    /**
     * Renascimento da Segunda Vida: restaura o grão numa posição
     * segura válida (faixa/altura calculadas por quem chama —
     * plataforma no Estômago, chão nos demais biomas), em pé,
     * visível e correndo. Cancela qualquer animação de morte e
     * restaura opacidade/escala como o reset() — nunca invisível.
     */
    revive(laneX, z, heightY) {
        this._deathAnimId++;
        const laneIdx = LANES.reduce((best, x, i) =>
            Math.abs(x - laneX) < Math.abs(LANES[best] - laneX) ? i : best, 1);
        this._laneIdx = laneIdx;
        this._targetX = LANES[laneIdx];
        this._laneX = laneX;
        this._heightY = heightY;
        this._groundHeight = heightY;
        this._vy = 0;
        this._onGround = true;
        this._sliding = false;
        this._slideTimer = 0;
        this._fastFalling = false;
        this._jumped = false;
        this._airTime = 0;
        this._squashTimer = 0.18;
        this._squashKind = 'jump';
        this.mesh.position.set(
            trackCenterX(z) + laneX, trackElevationY(z) + heightY, z);
        this.mesh.scale.set(1, 1, 1);
        this.mesh.rotation.set(0, 0, 0);
        this.mesh.visible = true;
        const mat = this.mesh.userData.spriteMaterial;
        if (mat) {
            mat.rotation = 0;
            mat.opacity = 1;
            mat.transparent = true;
            mat.alphaTest = 0.5;
            if (mat.color) mat.color.set(0xffffff);
        }
        const sprite = this.mesh.userData.playerSprite;
        if (sprite) sprite.visible = true;
        this.animator.reset();
        this._frame = 'run0';
        this._faceFront = false;
        this._applyTexture();
    }

    /**
     * Animação de morte cartoon (redesign): dano (5 frames, recuo +
     * estrelas) e depois morte (8 frames, giro engraçado estilo era
     * Crash, achatando no fim), a 12 FPS pelo CharacterAnimator.
     * O token de cancelamento é o mesmo de antes: reiniciar rápido
     * cancela e a animação antiga nunca toca no sprite da corrida
     * nova (bug do jogador invisível).
     */
    playDeathAnimation(type = 'squish') {
        const animId = ++this._deathAnimId;
        return new Promise(resolve => {
            const mat = this.mesh.userData.spriteMaterial;
            if (mat) { mat.transparent = true; mat.opacity = 1; mat.rotation = 0; }
            this.mesh.scale.set(1, 1, 1);
            this._setFace(true);
            this.animator.setState(AnimState.DAMAGED, { force: true });
            let phase = 'hurt';
            let last = performance.now();
            const anim = (now) => {
                if (animId !== this._deathAnimId
                    || this.gm.state !== GameState.DEAD) {
                    resolve();
                    return;
                }
                const dt = Math.min(0.05, (now - last) / 1000);
                last = now;
                this.animator.update(dt, {});
                const t = this.animator._time;
                if (phase === 'hurt' && t >= 5 / 12) {
                    phase = 'dead';
                    this.animator.setState(AnimState.DEAD, { force: true });
                } else if (phase === 'dead') {
                    // Some só no rabo da animação, depois do achatamento.
                    if (mat && t > 0.55) {
                        mat.opacity = Math.max(0, 1 - (t - 0.55) * 2.4);
                    }
                    if (t >= 8 / 12 + 0.25) { resolve(); return; }
                }
                requestAnimationFrame(anim);
            };
            requestAnimationFrame(anim);
        });
    }
}
