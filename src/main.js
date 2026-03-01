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

async function init() {
    // 1. Core Systems
    const gm = new GameManager();
    const loop = new GameLoop();
    const audio = new AudioManager();

    // 2. Rendering
    const canvas = document.getElementById('gameCanvas');
    const rend = new Renderer(canvas);
    const scn = new SceneManager(rend.renderer);
    rend.attach(scn);

    // 3. Player & World
    const player = new PlayerController(scn.scene, gm);

    const loader = new ChunkLoader();
    await loader.loadAll(['esofago', 'estomago', 'intestino_delgado', 'intestino_grosso'], 5);

    const chunks = new ChunkManager(scn.scene, loader, gm);

    // 4. UI
    const hud = new HUD(gm);
    const menu = new MainMenu(gm);
    const go = new GameOverScreen(gm);

    // 5. Wiring Logic
    gm.on('stateChange', state => {
        if (state === GameState.PLAYING) {
            hud.show();
            chunks.start(player.position.z);
            audio.init();
            audio.playBGM();
        } else if (state === GameState.DEAD) {
            audio.playSFX('death');
            audio.stopAll();
            player.playDeathAnimation('squish');
        }
    });

    gm.on('biomeChange', ({ biome }) => {
        scn.setBiome(biome);
        audio.playSFX('biome');
    });

    player.on('jump', () => audio.playSFX('jump'));
    player.on('coin', () => audio.playSFX('coin'));
    player.on('hit', () => audio.playSFX('hit'));

    // 6. Registration with Loop
    loop.register({
        update: (dt) => {
            if (gm.state === GameState.PAUSED) return;

            gm.update(dt);
            player.update(dt);
            chunks.update(player.position.z, player);
            scn.updateCamera(player.position, dt);
            scn.updateTunnel(player.position.z);
            hud.tick();
        },
        render: () => {
            rend.render();
        }
    });

    loop.start();

    // Debug access
    window.game = { gm, player, chunks, rend, scn };
}

init().catch(console.error);
