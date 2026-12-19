/**
 * main.js — Application entry point
 * Wires all systems together and boots the game.
 */
import { GameManager, GameState } from './core/GameManager.js';
import { GameLoop } from './core/GameLoop.js';
import { SceneManager } from './rendering/SceneManager.js';
import { Renderer } from './rendering/Renderer.js';
import { PlayerController } from './player/PlayerController.js';
import { ChunkLoader } from './pcg/ChunkLoader.js';
import { ChunkManager } from './pcg/ChunkManager.js';
import { HUD } from './ui/HUD.js';
import { MainMenu } from './ui/MainMenu.js';
import { GameOverScreen } from './ui/GameOverScreen.js';
import { AudioManager } from './audio/AudioManager.js';
import { Effects } from './effects/Effects.js';

async function init() {
    // 1. Core Systems
    const gm = new GameManager();
    const loop = new GameLoop();
    const audio = new AudioManager();

    // 2. Rendering
    const canvas = document.getElementById('gameCanvas');
    const rend = new Renderer(canvas);
    const scn = new SceneManager(rend);
    rend.attach(scn);

    // 3. Player & World
    const player = new PlayerController(scn.scene, gm);
    // Efeitos cartoon (pool de sprites; só visual).
    const effects = new Effects(scn.scene);

    const loader = new ChunkLoader();
    // Quantidade de chunks por fase: 5 nas fases novas (boca/saida) e
    // 8 nas 4 fases originais (5 antigos + 3 novos).
    await loader.loadAll({
        boca: 5,
        esofago: 8,
        estomago: 8,
        intestino_delgado: 8,
        intestino_grosso: 8,
        saida: 5,
    });

    const chunks = new ChunkManager(scn.scene, loader, gm, effects);

    // Estômago: plataformas flutuantes viram o chão do jogador
    // (groundProvider), moedas do módulo contam como as dos chunks
    // e cair no ácido aciona o game over existente.
    const estomago = scn.estomagoModule;
    estomago.playerRef = player;
    estomago.isPlaying = () => gm.state === GameState.PLAYING;
    estomago.onCoin = (pos) => {
        gm.vars.addCoin();
        audio.playSFX('coin');
        effects.coinCollect(pos);
    };
    estomago.onAcidDeath = (pos) => {
        effects.splash(pos, 'drop', 14, 1.4);
        gm.onPlayerDead();
    };
    // Intestino Delgado: perfil de chão da fase (descidas e
    // quedas) vira o suporte do jogador; moedas/aglomerados do
    // módulo contam/matem como os sistemas existentes.
    const delgado = scn.delgadoModule;
    delgado.playerRef = player;
    delgado.isPlaying = () => gm.state === GameState.PLAYING;
    delgado.onCoin = (coin) => {
        gm.vars.addCoin();
        audio.playSFX('coin');
        effects.coinCollect(player.position);
    };
    delgado.onDeath = () => gm.onPlayerDead();
    player.groundProvider = (laneX, z) => {
        if (estomago.active && estomago.mechanicsActive) {
            return estomago.supportAt(laneX, z);
        }
        if (delgado.active && delgado.mechanicsActive) {
            return delgado.supportAt(laneX, z);
        }
        return null;
    };

    // 4. UI
    const hud = new HUD(gm);
    const menu = new MainMenu(gm, () => player.applySkin());
    const go = new GameOverScreen(gm);
    const pauseOverlay = document.getElementById('pause-overlay');

    // 5. Wiring Logic
    gm.on('stateChange', (state, prevState) => {
        if (state === GameState.PLAYING && prevState === GameState.PAUSED) {
            // RETOMADA de pausa: continua EXATAMENTE de onde parou.
            // Nada de player.reset()/chunks.start() aqui — era isso
            // que fazia pausar/retomar reiniciar a corrida do zero
            // (distância, pontuação, moedas e fase zerados).
            hud.show();
            hud.setPaused(false);
            pauseOverlay.classList.add('hidden');
            audio.resumeBGM();
        } else if (state === GameState.PLAYING) {
            // Corrida NOVA (menu → jogar, game over → tentar de novo,
            // vitória → jogar de novo): reset completo.
            hud.show();
            hud.setPaused(false);
            pauseOverlay.classList.add('hidden');
            // O jogador precisa voltar ao início (posição, pista e escala):
            // player.reset() existia mas nunca era chamado — sem isso, após
            // uma morte (ou vitória) o milho reiniciava achatado e longe
            // da origem. Resetar antes de gerar as fases, que partem de z=0.
            // A skin/acessório selecionados no menu também são aplicados
            // aqui (o mesh é montado no init, antes da escolha no menu).
            player.reset();
            player.applySkin();
            chunks.start(player.position.z);
            audio.init();
            audio.playBGM();
        } else if (state === GameState.PAUSED) {
            // Congela tudo: o update do loop já retorna em PAUSED
            // (jogador, mundo, chunks, efeitos e timers de fase não
            // avançam); aqui param também BGM e timers do HUD
            // (banner/dica), que rodam por setTimeout fora do loop.
            pauseOverlay.classList.remove('hidden');
            hud.setPaused(true);
            audio.pauseBGM();
        } else if (state === GameState.DEAD) {
            pauseOverlay.classList.add('hidden');
            audio.playSFX('death');
            audio.stopAll();
            player.playDeathAnimation('squish');
        } else if (state === GameState.WON) {
            // Vitória: sem animação de morte — o milho escapou.
            pauseOverlay.classList.add('hidden');
            audio.stopAll();
            audio.playSFX('win');
        }
    });

    // Pause shortcuts
    window.addEventListener('keydown', e => {
        if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
            if (gm.state === GameState.PLAYING || gm.state === GameState.PAUSED) {
                gm.togglePause();
            }
        }
    });

    // Botão de pausa no HUD (mobile): só 'click' — usar click + touchend
    // juntos dispararia togglePause() duas vezes no celular.
    const btnPause = document.getElementById('btn-pause');
    btnPause?.addEventListener('click', () => {
        if (gm.state === GameState.PLAYING || gm.state === GameState.PAUSED) {
            gm.togglePause();
        }
    });

    // Tap overlay to resume
    pauseOverlay.addEventListener('click', () => {
        if (gm.state === GameState.PAUSED) gm.togglePause();
    });
    pauseOverlay.addEventListener('touchend', (e) => {
        e.preventDefault();
        if (gm.state === GameState.PAUSED) gm.togglePause();
    });

    // Pausa automática ao trocar de aba/app: sem isso o rAF para,
    // mas timers do HUD/BGM seguiriam e o retorno poderia dar
    // salto. Pausa (não retoma sozinho — quem retoma é o jogador).
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && gm.state === GameState.PLAYING) {
            gm.togglePause();
        }
    });

    // Transição suave entre fases: ~2,4 s antes da fronteira o
    // próximo bioma é pré-ativado à frente (passagem orgânica +
    // costura de cenário) e a janela de segurança de obstáculos
    // é marcada — a troca nunca mata por surpresa.
    const TRANSITION_LEAD_SECONDS = 2.4;
    const SAFE_WINDOW_METERS = 30;
    let preparedForBiome = null;

    gm.on('biomeChange', ({ biome, prevBiome }) => {
        scn.setBiome(biome, player.position.z);
        preparedForBiome = null;
        if (prevBiome) {
            // Janela de segurança a partir da fronteira real e
            // pouso garantido em bioma de chão contínuo (ex.:
            // cruzar caindo sobre o ácido para o Intestino).
            // No Estômago quem garante é a plataforma de entrada
            // longa, mesmo cruzando no ar.
            chunks.setSafeWindow(player.position.z, SAFE_WINDOW_METERS);
            chunks.setGateClearWindow(player.position.z);
            if (biome !== 'estomago') player.ensureSafeLanding();
        }
        audio.playSFX('biome');
    });

    player.on('jump', () => { audio.playSFX('jump'); effects.jump(player.position); });
    player.on('coin', () => audio.playSFX('coin'));
    player.on('hit', () => audio.playSFX('hit'));
    // Efeitos cartoon por evento do jogador (só visual).
    player.on('land', () => effects.land(player.position, gm.biome));
    player.on('step', () => effects.step(player.position));
    player.on('slide', () => effects.slide(player.position));
    let lastLaneIdx = 1;
    player.on('laneChange', (idx) => {
        // Poeira empurrada para o lado oposto ao do movimento na
        // tela (direita da tela = -X de mundo; ver PlayerController).
        effects.laneChange(player.position, idx < lastLaneIdx ? -1 : 1);
        lastLaneIdx = idx;
    });
    gm.on('playerDead', () => effects.deathBurst(player.position));

    // Contexto reutilizado dos obstáculos dinâmicos (sem alocação/frame).
    const obstacleContext = { dt: 0, time: 0, biome: 'boca', chew: null, playerZ: 0, squeeze: null, estomago: scn.estomagoModule, delgado: scn.delgadoModule };

    // 6. Registration with Loop
    loop.register({
        update: (dt) => {
            if (gm.state === GameState.PAUSED) return;

            // Prepara a transição ANTES da fronteira: estima o z
            // dela (velocidade atual + rampa do DDA) e pré-ativa o
            // próximo bioma à frente + janela de segurança.
            if (gm.state === GameState.PLAYING && gm.nextBiome
                && preparedForBiome !== gm.nextBiome
                && gm.phaseTimeRemaining <= TRANSITION_LEAD_SECONDS) {
                const remain = gm.phaseTimeRemaining;
                const speed = gm.vars.peristaticSpeed;
                const accel = speed < 22 ? 14 / 120 : 0;
                const boundaryZ = player.position.z
                    + speed * remain + 0.5 * accel * remain * remain;
                if (scn.prepareTransition(
                    gm.nextBiome, boundaryZ, player.position.z)) {
                    chunks.setSafeWindow(boundaryZ, SAFE_WINDOW_METERS);
                    // Vista livre pela passagem: sem obstáculo
                    // alto/pendurado nos metros finais.
                    chunks.setGateClearWindow(boundaryZ);
                    preparedForBiome = gm.nextBiome;
                }
            }

            gm.update(dt);
            player.update(dt);
            // Cenário antes dos chunks: o estado da mastigação da Boca
            // (chewState) já está atualizado quando os obstáculos do
            // frame são movidos/colididos.
            scn.updateCamera(player.position, dt, gm.vars.peristaticSpeed);
            scn.updateTunnel(player.position.z, dt, gm.vars.peristaticSpeed);
            obstacleContext.dt = dt;
            obstacleContext.time += dt;
            obstacleContext.biome = gm.biome;
            obstacleContext.chew = scn.bocaModule.chewState;
            obstacleContext.playerZ = player.position.z;
            obstacleContext.squeeze = scn.esofagoModule.squeezeState;
            chunks.update(player.position.z, player, obstacleContext);
            hud.tick();
            // Efeitos atualizam também fora do PLAYING (a explosão
            // de estrelas da morte precisa terminar de tocar); no
            // PAUSED o update inteiro já retornou acima.
            effects.update(dt, player.position.z);
        },
        render: () => {
            rend.render();
        }
    });

    loop.start();

    // Debug access
    window.game = { gm, player, chunks, rend, scn, effects };
}

init().catch(console.error);
