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
import { PowerUpManager } from './powerups/PowerUpManager.js';
import { PowerUpVisuals } from './powerups/PowerUpVisuals.js';
import { IncomingFood } from './events/IncomingFood.js';
import { GAME_CONFIG } from './config/GameConfig.js';
import { getSettings, updateSettings, onSettingsChange, resolveGraphics }
    from './settings.js';
import { t } from './i18n.js';
import { resolveDevMode, persistDevMode } from './devMode.js';
import { vibrateDeath } from './haptics.js';

async function init() {
    // 1. Core Systems
    const gm = new GameManager();
    // Modo teste do desenvolvedor (flag escondida, src/devMode.js):
    // ?teste=1 liga e persiste, ?teste=0 desliga, &fase=<nome|1-6>
    // começa direto na fase. Jogador comum nunca vê nada disto.
    const dev = resolveDevMode();
    gm.devTest = dev.enabled;
    gm.devStartIndex = dev.phaseIndex ?? 0;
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
    // Nível gráfico das opções: resolução do canvas (Renderer lê
    // no resize) + escala de partículas, aplicados na hora.
    const applyGraphics = () => {
        effects.particleScale =
            resolveGraphics(getSettings().graphics).particleScale;
        rend.resize();
    };
    applyGraphics();
    onSettingsChange(applyGraphics);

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

    // ─── Power-ups (2026-12-19) ────────────────────────────────
    // Manager modular (estado/timers/empilhamento) + visuais no
    // grão (aura, armadura de pipoca, rastros). Spawn e coleta
    // vivem no ChunkManager; aqui ficam as regras de ligação:
    // valor da moeda, golpe absorvível e renascimento seguro.
    const powerups = new PowerUpManager();
    const puVisuals = new PowerUpVisuals(scn.scene, player, effects, powerups);
    chunks.powerups = powerups;
    // Moeda dos chunks também toca (antes era muda).
    chunks.onCoinCollect = () => audio.playSFX('coin');

    /**
     * Coleta de moeda em qualquer bioma (valor dobra com o 2x).
     * viaMagnet: só o ímã alcançou — vale igual, mas no DDA
     * conta como perdida, não coletada (2026-12-29).
     */
    const collectCoin = (pos, viaMagnet = false) => {
        const value = powerups.coinMultiplier;
        gm.vars.addCoin(value, viaMagnet);
        if (viaMagnet) gm.vars.missCoin();
        audio.playSFX('coin');
        effects.coinCollect(pos, value);
    };

    /**
     * Golpe fatal (obstáculo ou ácido): escudo/armadura absorvem
     * obstáculo; Segunda Vida absorve qualquer morte e renasce em
     * posição segura. Retorna true se absorveu (o obstáculo vira
     * atravessável); false = morte de verdade, já acionada aqui.
     */
    let lastShieldFx = 0;
    let lastDevHitFx = 0;
    const handleFatalHit = (kind) => {
        if (gm.state !== GameState.PLAYING) return false;
        if (dev.enabled) {
            // Modo teste: atravessa o golpe que mataria, sem
            // game over e sem consumir Segunda Vida/armadura
            // (power-ups seguem funcionando para o resto). O
            // selo pisca e conta, para ele saber que ali teria
            // morrido; a corrida não para.
            dev.hits++;
            dev.lastKind = kind;
            gm.runDevTest = true;
            if (kind === 'acid') {
                // Ácido não dá para atravessar andando: renasce
                // na próxima plataforma, como a Segunda Vida
                // faria, mas sem consumi-la.
                const spot = scn.estomagoModule
                    .safeRevivalSpot(player.position.z);
                scn.estomagoModule.resetAcidDeath();
                player.revive(spot.laneX, spot.z, spot.height);
                chunks.setSafeWindow(player.position.z, 14);
            }
            const now = performance.now();
            if (now - lastDevHitFx > 500) {
                lastDevHitFx = now;
                audio.playSFX('puShield');
                effects.goldSpark(player.position);
                flashDevBadge(kind);
            }
            return true;
        }
        const result = powerups.tryAbsorbHit(kind);
        if (!result) {
            gm.onPlayerDead();
            return false;
        }
        if (result === 'invincible') {
            const now = performance.now();
            if (now - lastShieldFx > 400) {
                lastShieldFx = now;
                audio.playSFX('puShield');
                effects.goldSpark(player.position);
            }
        } else if (result === 'extraLife') {
            // Renasce em posição segura válida por bioma: centro
            // da próxima plataforma no Estômago, chão do perfil no
            // Delgado, chão contínuo nos demais — sempre com
            // janela sem obstáculos à frente e invulnerabilidade
            // de recuperação (2,5 s, no manager).
            let spot;
            if (gm.biome === 'estomago') {
                spot = scn.estomagoModule.safeRevivalSpot(player.position.z);
                scn.estomagoModule.resetAcidDeath();
            } else if (gm.biome === 'intestino_delgado') {
                const support = scn.delgadoModule.supportAt(0, player.position.z);
                spot = {
                    laneX: 0, z: player.position.z,
                    height: support ? support.height : 0.6,
                };
            } else {
                spot = { laneX: 0, z: player.position.z, height: 0.6 };
            }
            player.revive(spot.laneX, spot.z, spot.height);
            chunks.setSafeWindow(player.position.z, 14);
            audio.playSFX('puRevive');
            hud.showPowerUpToast(t('powerup.extraLife'), '#F22E4C');
        }
        // 'armor': som/toast/quebra visual nos eventos do manager.
        return true;
    };

    chunks.onObstacleHit = () => handleFatalHit('obstacle');
    chunks.onPowerUpCollect = (type) => {
        // Segunda Vida com uma guardada: activate recusa (sem
        // empilhar) — o pickup some do mesmo jeito, sem efeito.
        powerups.activate(type);
    };
    // Altura alcançável do pickup por bioma (plataforma/perfil).
    chunks.groundQuery = (laneX, z) => {
        if (gm.biome === 'estomago') {
            const support = scn.estomagoModule.supportAt(laneX, z);
            if (!support) return { y: 0.95, reachable: true };
            return support.supported
                ? { y: support.height + 0.35, reachable: true }
                : { y: 0.95, reachable: false }; // sobre o ácido
        }
        if (gm.biome === 'intestino_delgado') {
            const support = scn.delgadoModule.supportAt(laneX, z);
            if (support) return { y: support.height + 0.35, reachable: true };
        }
        return { y: 0.95, reachable: true };
    };
    const magnetState = () => ({
        active: powerups.magnetActive, radius: powerups.magnetRadius,
    });

    // Estômago: plataformas flutuantes viram o chão do jogador
    // (groundProvider), moedas do módulo contam como as dos chunks
    // e cair no ácido aciona o game over existente.
    const estomago = scn.estomagoModule;
    estomago.playerRef = player;
    estomago.isPlaying = () => gm.state === GameState.PLAYING;
    estomago.onCoin = collectCoin;
    estomago.magnetState = magnetState;
    // Obstáculo de chunk no Estômago só em ponto seguro do layout
    // (plataforma firme, fora da zona de pouso e da borda).
    chunks.hazardQuery = (laneX, z) => gm.biome !== 'estomago'
        ? -1 : estomago.hazardSpotSafe(laneX, z);
    // Moeda do Estômago apaga na faixa do hazard (2026-12-30):
    // o módulo lê os hazards de chunk ativos a cada frame.
    estomago.hazardProvider = () => chunks.estomagoHazardSnapshot();
    estomago.onAcidDeath = (pos) => {
        // Escudo/armadura NÃO salvam do ácido; Segunda Vida salva
        // (renasce na próxima plataforma). Sem vida: morte.
        if (!handleFatalHit('acid')) {
            effects.splash(pos, 'drop', 14, 1.4);
        }
    };
    // Intestino Delgado: perfil de chão da fase (descidas e
    // quedas) vira o suporte do jogador; moedas/aglomerados do
    // módulo contam/matem como os sistemas existentes.
    const delgado = scn.delgadoModule;
    delgado.playerRef = player;
    delgado.isPlaying = () => gm.state === GameState.PLAYING;
    // A moeda do Delgado carrega o deslocamento do ímã
    // (ms/ml/my): coletada pelo ímã quando ele a deslocou.
    delgado.onCoin = (coin) => collectCoin(player.position,
        Math.hypot(coin?.ms || 0, coin?.ml || 0,
            coin?.my || 0) > 0.25);
    delgado.magnetState = magnetState;
    delgado.onDeath = () => handleFatalHit('obstacle');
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
    hud.attachPowerUps(powerups);
    const PU_SOUNDS = {
        doubleCoins: 'puDouble', coinMagnet: 'puMagnet',
        invincibility: 'puShield', speedBoost: 'puSpeed',
        popcornArmor: 'puPopcorn', extraLife: 'puLife',
    };
    powerups.on('activate', ({ id, def }) => {
        audio.playSFX(PU_SOUNDS[id]);
        hud.showPowerUpToast(t(`powerup.${id}`), def.color);
    });
    powerups.on('expire', () => audio.playSFX('puExpire'));
    powerups.on('armorBreak', () => {
        audio.playSFX('puPopBreak');
        hud.showPowerUpToast(t('toast.armorBroke'), '#FFE9C4');
    });
    const menu = new MainMenu(gm, () => player.applySkin(), audio);

    // Selo discreto do modo teste: só existe com a flag ligada.
    // Canto inferior esquerdo, fora da pista; pisca a cada golpe
    // atravessado com a causa e a contagem da sessão.
    const devBadge = document.createElement('div');
    devBadge.id = 'dev-test-badge';
    devBadge.className = 'hidden';
    document.body.appendChild(devBadge);
    let devBadgeTimer = null;
    const paintDevBadge = () => {
        devBadge.classList.toggle('hidden', !dev.enabled);
        if (dev.enabled) {
            devBadge.textContent = dev.hits > 0
                ? `TESTE • ${dev.hits} golpe${dev.hits > 1 ? 's' : ''} atravessado${dev.hits > 1 ? 's' : ''}`
                : 'TESTE • sem morrer';
        }
    };
    const flashDevBadge = (kind) => {
        const label = kind === 'acid' ? 'ácido' : 'golpe';
        devBadge.textContent =
            `TESTE • ${label} atravessado (${dev.hits})`;
        devBadge.classList.remove('dev-badge-flash');
        void devBadge.offsetWidth;
        devBadge.classList.add('dev-badge-flash');
        clearTimeout(devBadgeTimer);
        devBadgeTimer = setTimeout(paintDevBadge, 1400);
    };
    paintDevBadge();

    // Liga/desliga sem URL: 7 toques rápidos no título do menu.
    // Difícil por acidente, nada visível para o jogador comum.
    let logoTaps = 0;
    let logoTapAt = 0;
    document.getElementById('logo')?.addEventListener('click', () => {
        const now = performance.now();
        logoTaps = now - logoTapAt < 3000 ? logoTaps + 1 : 1;
        logoTapAt = now;
        if (logoTaps >= 7) {
            logoTaps = 0;
            dev.enabled = !dev.enabled;
            gm.devTest = dev.enabled;
            if (dev.enabled && gm.state === GameState.PLAYING) {
                gm.runDevTest = true;
            }
            persistDevMode(dev.enabled);
            paintDevBadge();
            hud.showPowerUpToast(
                dev.enabled ? 'MODO TESTE LIGADO' : 'MODO TESTE DESLIGADO',
                dev.enabled ? '#2EC4B6' : '#888888');
        }
    });
    const go = new GameOverScreen(gm);
    const pauseOverlay = document.getElementById('pause-overlay');

    // Alimentos que vêm por trás (2026-12-24): evento da Boca e
    // do Esôfago com aviso de faixa; golpe pelo mesmo caminho
    // dos obstáculos fixos (invencibilidade/pipoca absorvem,
    // Segunda Vida salva). Dica ensinando na primeira vez.
    const incomingFood = new IncomingFood(scn.scene, gm, effects);
    incomingFood.obstacleProvider = () => chunks.obstacleSnapshot();
    // Moedas da faixa ocupada apagam durante o aviso (decisão
    // do Gilmar, 2026-12-28): o ChunkManager consulta o estado
    // do evento a cada frame; o planejador não muda.
    chunks.coinBlackoutProvider = () => incomingFood.coinBlackout;
    incomingFood.onWarning = (kind, first) => {
        audio.playSFX(kind === 'solid'
            ? 'incomingWarnSolid' : 'incomingWarnLiquid');
        if (first) {
            hud.showHint(t(kind === 'solid'
                ? 'event.incomingSolid' : 'event.incomingLiquid'));
        }
    };
    incomingFood.onPass = (kind) => {
        audio.playSFX(kind === 'solid'
            ? 'incomingPassSolid' : 'incomingPassLiquid');
    };
    incomingFood.onHit = () => handleFatalHit('obstacle');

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
            audio.playSFX('resume');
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
            incomingFood.startRun();
            powerups.reset();
            puVisuals.reset();
            chunks.start(player.position.z);
            audio.init();
            audio.setIntensity(0.55);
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
            incomingFood.cancel();
            pauseOverlay.classList.add('hidden');
            // Vibração da morte (2026-12-30): só aqui, na morte de
            // verdade — obstáculo, alimento e ácido chegam todos
            // a este estado, e golpe absorvido, Segunda Vida e
            // modo teste nunca chegam. Junto do som e da animação.
            // Opção desligada ou navegador sem API: nada acontece.
            vibrateDeath({ enabled: getSettings().vibrationOn });
            audio.playSFX('death');
            audio.stopAll();
            player.playDeathAnimation('squish');
        } else if (state === GameState.WON) {
            // Vitória: sem animação de morte — o milho escapou.
            incomingFood.cancel();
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
        incomingFood.onBiomeChange(biome, player.position.z);
        preparedForBiome = null;
        if (prevBiome) {
            // Janela de segurança a partir da fronteira real e
            // pouso garantido em bioma de chão contínuo (ex.:
            // cruzar caindo sobre o ácido para o Intestino).
            // No Estômago quem garante é a plataforma de entrada
            // longa, mesmo cruzando no ar.
            chunks.setSafeWindow(player.position.z, SAFE_WINDOW_METERS);
            chunks.setGateClearWindow(player.position.z);
            // Caminho de moedas além da fronteira com a leitura
            // do Esôfago (2026-12-30): cobre chunks nascidos
            // entre o preparo da transição e a travessia.
            if (prevBiome === 'boca' && biome === 'esofago') {
                chunks.regenerateCoinPathForBiome(
                    'esofago', player.position.z);
            }
            if (biome !== 'estomago') player.ensureSafeLanding();
        }
        // A trilha ganha camadas conforme a jornada avança.
        const biomeOrder = ['boca', 'esofago', 'estomago',
            'intestino_delgado', 'intestino_grosso', 'saida'];
        const idx = Math.max(0, biomeOrder.indexOf(biome));
        audio.setIntensity(0.55 + idx * 0.09);
        if (prevBiome) audio.playSFX('biome');
    });

    player.on('jump', () => { audio.playSFX('jump'); effects.jump(player.position); });
    player.on('hit', () => audio.playSFX('hit'));
    // Efeitos cartoon por evento do jogador (só visual).
    player.on('land', () => {
        effects.land(player.position, gm.biome);
        if (gm.state === GameState.PLAYING) audio.playSFX('land');
    });
    player.on('step', () => effects.step(player.position));
    player.on('tobogganSpray', () => effects.tobogganSpray(player.position));
    player.on('slide', () => {
        effects.slide(player.position);
        if (gm.state === GameState.PLAYING) audio.playSFX('slide');
    });
    let lastLaneIdx = 1;
    player.on('laneChange', (idx) => {
        // Poeira empurrada para o lado oposto ao do movimento na
        // tela (direita da tela = -X de mundo; ver PlayerController).
        effects.laneChange(player.position, idx < lastLaneIdx ? -1 : 1);
        if (gm.state === GameState.PLAYING) audio.playSFX('lane');
        lastLaneIdx = idx;
    });
    gm.on('playerDead', () => effects.deathBurst(player.position));

    // Contexto reutilizado dos obstáculos dinâmicos (sem alocação/frame).
    const obstacleContext = { dt: 0, time: 0, biome: 'boca', chew: null, playerZ: 0, squeeze: null, estomago: scn.estomagoModule, delgado: scn.delgadoModule };

    // 6. Registration with Loop
    // Performance da abertura (2026-12-22, relato do Gilmar:
    // tela inicial travada): com o menu aberto a cena 3D do jogo
    // NÃO atualiza nem renderiza atrás dele — era uma cena
    // inteira a cada frame para ninguém ver. Só renderiza
    // durante o fade de saída do menu (500 ms), para a
    // transição não revelar um canvas preto, e um frame inicial
    // abaixo. Na pausa também não renderiza: o canvas guarda o
    // último frame sob o overlay.
    const menuEl = document.getElementById('main-menu');
    window.addEventListener('resize', () => {
        if (gm.state === GameState.PAUSED) rend.render();
    });
    loop.register({
        update: (dt) => {
            if (gm.state === GameState.PAUSED) return;
            if (gm.state === GameState.MENU) return;

            // Prepara a transição ANTES da fronteira: estima o z
            // dela (velocidade atual + rampa do DDA) e pré-ativa o
            // próximo bioma à frente + janela de segurança.
            if (gm.state === GameState.PLAYING && gm.nextBiome
                && preparedForBiome !== gm.nextBiome
                && gm.phaseTimeRemaining <= TRANSITION_LEAD_SECONDS) {
                const remain = gm.phaseTimeRemaining;
                const speed = gm.vars.effectiveSpeed;
                const accel = speed < 22 ? 14 / 120 : 0;
                const boundaryZ = player.position.z
                    + speed * remain + 0.5 * accel * remain * remain;
                if (scn.prepareTransition(
                    gm.nextBiome, boundaryZ, player.position.z)) {
                    chunks.setSafeWindow(boundaryZ, SAFE_WINDOW_METERS);
                    // Vista livre pela passagem: sem obstáculo
                    // alto/pendurado nos metros finais.
                    chunks.setGateClearWindow(boundaryZ);
                    // Moedas além da fronteira estimada já nascem
                    // ensinando a leitura do Esôfago (crista =
                    // pular, dobra = deitar), não a da Boca.
                    if (gm.biome === 'boca'
                        && gm.nextBiome === 'esofago') {
                        chunks.regenerateCoinPathForBiome(
                            'esofago', boundaryZ);
                    }
                    preparedForBiome = gm.nextBiome;
                }
            }

            // Power-ups: timers por delta (pausa já retornou
            // acima — congelam e retomam certos) e multiplicador
            // de velocidade sincronizado antes do mundo andar. O
            // relógio de fases continua em tempo real: o boost
            // atravessa mais distância na mesma fase, sem encurtar
            // a duração dela; a fronteira estimada usa a velocidade
            // efetiva, então a transição continua preparada a tempo.
            if (gm.state === GameState.PLAYING) powerups.update(dt);
            gm.vars.speedMultiplier = powerups.speedMultiplier;
            // No Estômago o teto do boost é menor: a 24 m/s o arco
            // do pulo viaja ~21 m e overshoota qualquer plataforma
            // (morte sem erro). A 19 m/s o alcance (~16,9 m) pousa
            // com pista restante e o boost continua perceptível
            // sobre os 13,8–17,3 m/s da fase.
            gm.vars.speedCap = powerups.speedMultiplier > 1
                ? (gm.biome === 'estomago'
                    ? 19 : GAME_CONFIG.powerups.speedBoost.maxSpeed)
                : Infinity;

            gm.update(dt);
            player.update(dt);
            if (gm.state === GameState.PLAYING) puVisuals.update(dt);
            // Cenário antes dos chunks: o estado da mastigação da Boca
            // (chewState) já está atualizado quando os obstáculos do
            // frame são movidos/colididos.
            scn.updateCamera(player.position, dt, gm.vars.effectiveSpeed);
            scn.updateTunnel(player.position.z, dt, gm.vars.effectiveSpeed);
            obstacleContext.dt = dt;
            obstacleContext.time += dt;
            obstacleContext.biome = gm.biome;
            obstacleContext.chew = scn.bocaModule.chewState;
            obstacleContext.playerZ = player.position.z;
            obstacleContext.squeeze = scn.esofagoModule.squeezeState;
            // Alimento por trás ANTES dos chunks: o aviso que
            // começa neste frame já apaga as moedas da faixa
            // ocupada neste mesmo frame (sem um frame de caminho
            // contradizendo a seta), e o cruzamento idem. O
            // planejador lê o snapshot de obstáculos do frame
            // anterior — os chunks já nasceram, nada muda.
            if (gm.state === GameState.PLAYING) {
                incomingFood.update(dt, player);
            }
            chunks.update(player.position.z, player, obstacleContext);
            hud.tick();
            // Efeitos atualizam também fora do PLAYING (a explosão
            // de estrelas da morte precisa terminar de tocar); no
            // PAUSED o update inteiro já retornou acima.
            effects.update(dt, player.position.z);
        },
        render: () => {
            if (gm.state === GameState.PAUSED) return;
            if (gm.state === GameState.MENU
                && !menuEl?.classList.contains('fade-out')) return;
            rend.render();
        }
    });

    // Um frame da cena atrás do menu (canvas nunca preto).
    rend.render();
    loop.start();

    // Debug access
    window.game = { gm, player, chunks, rend, scn, effects, powerups, puVisuals, audio, menu, incomingFood,
        hud, dev, options: { getSettings, updateSettings, t } };
}

init().catch(console.error);
