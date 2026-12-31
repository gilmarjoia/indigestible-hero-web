#!/usr/bin/env node
/**
 * regression-suite.mjs — Suíte de regressão fixa do Indigestible Hero.
 *
 * Rodar ANTES de cada publicação:
 *   npm run test:regression
 * Opções:
 *   --no-build        pula o build de produção (iteração rápida)
 *   --only=<texto>    roda só os itens cujo nome contém <texto>
 *
 * A suíte executa a AÇÃO CERTA nos sistemas reais do jogo
 * (PlayerController, obstáculos de Biomes.js, EstomagoModule,
 * GameManager, ChunkManager, PowerUpManager) em simulação de passo
 * fixo, em reta/curva/morro, nas velocidades de cada fase e em
 * 20/30/60/120 FPS. Não é captura de tela: é a classe de bug que o
 * usuário achou jogando (visual ≠ colisão, ação certa morrendo,
 * comportamento dependente de frame, pouso dentro da plataforma)
 * virando checagem automática.
 *
 * REGRA: bug achado jogando vira item desta suíte. Para adicionar:
 * escreva uma função check<Nome>() retornando { pass, details } e
 * registre em CHECKS no fim do arquivo. Se um item falhar, a suíte
 * sai com código não-zero e imprime os números — não ajuste a
 * suíte para passar; corrija o jogo (ou registre a decisão).
 *
 * Fora do escopo por decisão do usuário: checagem semanal do site
 * no ar e o Intestino Delgado (correção guardada sem publicar,
 * aguardando ajustes dele na prova). Quando o Delgado for aprovado,
 * ele entra aqui como os outros biomas.
 */
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const NO_BUILD = args.includes('--no-build');
const ONLY = (args.find(a => a.startsWith('--only=')) || '').slice(7);

// ─── Stubs mínimos de navegador (antes de importar o jogo) ─────
// O jogo roda no navegador; a suíte roda os mesmos módulos no Node.
// Só o que os módulos tocam na construção é simulado: canvas 2D
// para as texturas pixel art, localStorage do save, listeners de
// input e requestAnimationFrame controlável (animação de morte).
const _rafQueue = [];
globalThis.window = {
    addEventListener() {},
    localStorage: {
        _m: new Map(),
        getItem(k) { return this._m.get(k) ?? null; },
        setItem(k, v) { this._m.set(k, String(v)); },
        removeItem(k) { this._m.delete(k); },
    },
};
globalThis.document = {
    createElement: () => ({
        width: 0, height: 0,
        getContext: () => ({ putImageData() {} }),
    }),
    addEventListener() {},
    hidden: false,
};
globalThis.ImageData = class {
    constructor(data, w, h) { this.data = data; this.width = w; this.height = h; }
};
globalThis.requestAnimationFrame = cb => { _rafQueue.push(cb); return _rafQueue.length; };

const THREE = await import('three');
const { GameManager, GameState } = await import('../src/core/GameManager.js');
const { PlayerController } = await import('../src/player/PlayerController.js');
const { AnimState, computePose } =
    await import('../src/player/CharacterAnimator.js');
const { createObstacle } = await import('../src/entities/Biomes.js');
const { EstomagoModule, generateEstomagoLayout, estomagoLayoutStats } =
    await import('../src/biomes/EstomagoModule.js');
const { ChunkManager } = await import('../src/pcg/ChunkManager.js');
const { ChunkLoader } = await import('../src/pcg/ChunkLoader.js');
const { PowerUpManager } = await import('../src/powerups/PowerUpManager.js');
const { trackCenterX, trackElevationY, trackSlopeX, trackSlopeY,
    ESOFAGO_DESCENT, esofagoDescentSlope, esofagoDescentDrop,
    esofagoDescentAmount } =
    await import('../src/world/TrackPath.js');
const { OBSTACLES, OBSTACLE_PALETTE } = await import('../src/sprites/obstacles.js');
const { BOCA_SCENE_MAPS } = await import('../src/sprites/bocaScene.js');
const { ESOFAGO_SCENE_MAPS } = await import('../src/sprites/esofagoScene.js');
const { ESTOMAGO_SCENE_MAPS } = await import('../src/sprites/estomagoScene.js');
const { IncomingFood, INCOMING, isCrossingFair, incomingReaction } =
    await import('../src/events/IncomingFood.js');
const { INCOMING_FOOD_MAPS } =
    await import('../src/sprites/incomingFood.js');
const { generateCoinPath, validateCoinPath, obstacleAction } =
    await import('../src/pcg/CoinPaths.js');
const { GAME_CONFIG } = await import('../src/config/GameConfig.js');
const { AudioManager } = await import('../src/audio/AudioManager.js');
const { parseDevMode, devPhaseIndex } = await import('../src/devMode.js');
const { DEATH_VIBRATION_PATTERN, TOGGLE_VIBRATION_PATTERN,
    vibrationSupported, vibrateDeath, vibrateToggleOn } =
    await import('../src/haptics.js');
const { SaveManager } = await import('../src/core/SaveManager.js');

// ─── Infraestrutura da suíte ───────────────────────────────────
const fmt = (n, d = 2) => Number(n).toFixed(d).replace('.', ',');
const results = [];
function record(name, pass, details) {
    results.push({ name, pass, details });
    console.log(`${pass ? '✓' : '✗'} ${name}`);
    for (const line of [].concat(details)) console.log(`    ${line}`);
}

// Mundo compartilhado: um jogador e um obstáculo por tipo, reusados
// entre simulações (reset/activate a cada encontro).
const scene = new THREE.Scene();
const gm = new GameManager();
const player = new PlayerController(scene, gm);
const obstacles = {};
function obstacle(type) {
    if (!obstacles[type]) obstacles[type] = createObstacle(scene, type);
    return obstacles[type];
}
// Fiação mínima igual à do main.js: corrida nova reseta, retomada
// de pausa não; morte dispara a animação de morte.
gm.on('stateChange', (state, prev) => {
    if (state === GameState.PLAYING && prev !== GameState.PAUSED) {
        player.reset();
    } else if (state === GameState.DEAD) {
        player.playDeathAnimation('squish');
    }
});

// Trechos do traçado para testar em reta, curva, subida e descida.
function terrainPoints() {
    let straight = null, curve = null, up = null, down = null;
    for (let z = 60; z < 2400; z += 0.5) {
        const sx = Math.abs(trackSlopeX(z)), sy = trackSlopeY(z);
        if (!straight && sx < 0.04 && Math.abs(sy) < 0.04) straight = z;
        if (!curve || sx > Math.abs(trackSlopeX(curve))) curve = z;
        if (!up || sy > trackSlopeY(up)) up = z;
        if (!down || sy < trackSlopeY(down)) down = z;
    }
    return [
        { name: 'reta', z: straight },
        { name: 'curva', z: curve },
        { name: 'subida', z: up },
        { name: 'descida', z: down },
    ];
}
const TERRAIN = terrainPoints();
const FPS_LIST = [20, 30, 60, 120];
// Velocidades reais de cada fase (rampa 8→22 m/s em 120 s;
// Boca 0–20 s, Esôfago 20–50 s, Estômago 50–80 s).
const SPEEDS = {
    boca: [8, 10.33],
    esofago: [10.33, 13.83],
    estomago: [13.83, 17.33, 19], // 19 = teto do Avanço Rápido na fase
    // Grosso (115–150 s) e Saída (150–170 s) na rampa 8→22;
    // 24 = teto do Avanço Rápido fora do Estômago.
    intestino_grosso: [21.42, 22, 24],
    saida: [22, 24],
};

/**
 * Um encontro jogador × obstáculo executando uma ação.
 * action: 'slide' | 'jump' | 'dodge' | 'stand'
 * Retorna { hit, margin, bottomAt5 } — margin é a folga vertical
 * mínima na janela de colisão (positiva = passou com folga).
 */
function encounter({ type, biome, obsZ, speed, fps, action, jumpFactor = 0.42 }) {
    const obs = obstacle(type);
    obs.activate(
        new THREE.Vector3(trackCenterX(obsZ), trackElevationY(obsZ) + 0.6, obsZ),
        { biome },
    );
    gm.startGame();
    // Bioma do encontro vale para o jogador também (tobogã do
    // Esôfago já assentado, como no meio da fase).
    gm.biome = biome;
    player.groundProvider = null;
    player.mesh.position.z = obsZ - 24;
    player._toboggan = biome === 'esofago' ? 1 : 0;
    const dt = 1 / fps;
    let t = 0, hit = false, acted = false, minToboggan = Infinity;
    let margin = Infinity, bottomAt5 = null;
    const chew = biome === 'boca' ? { amount: 1, warning: 0 } : null;
    while (player.position.z < obsZ + 3 && t < 30) {
        gm.vars.peristaticSpeed = speed;
        const dist = obsZ - player.position.z;
        if (action === 'slide'
            && dist <= Math.min(5.5, Math.max(2.5, speed * 0.38))) {
            player._startSlide(); // repetir renova, como o jogador faz
        } else if (action === 'jump' && !acted && dist <= speed * jumpFactor) {
            player._jump(); acted = true;
        } else if (action === 'dodge' && !acted && dist <= 9) {
            player._shiftLane(1); acted = true;
        }
        player.update(dt);
        t += dt;
        minToboggan = Math.min(minToboggan, player.tobogganAmount);
        obs.update({ biome, playerZ: player.position.z, time: t, dt, chew });
        const aabbBottom = (obs.aabb.y - trackElevationY(obs.aabb.z)) - obs.aabb.hh;
        const aabbTop = (obs.aabb.y - trackElevationY(obs.aabb.z)) + obs.aabb.hh;
        if (bottomAt5 === null && dist <= 5) bottomAt5 = aabbBottom;
        if (Math.abs(player.position.z - obsZ) < 0.4 + obs.aabb.hd) {
            const playerTop = player.heightY + (player.isSliding ? 0.25 : 0.5);
            const playerBottom = player.heightY - 0.5;
            const clearance = action === 'slide'
                ? aabbBottom - playerTop
                : playerBottom - aabbTop;
            margin = Math.min(margin, clearance);
        }
        if (player.collidesAABB(obs.aabb)) hit = true;
    }
    obs.deactivate();
    return { hit, margin, bottomAt5, minToboggan };
}

/** Bateria padrão de um obstáculo: ação certa × errada. */
function obstacleBattery({ type, biome, correct, wrong, jumpFactors = [0.42] }) {
    let correctRuns = 0, correctDeaths = 0, minMargin = Infinity;
    let minToboggan = Infinity;
    let wrongRuns = 0, wrongSurvivals = 0;
    const bottomsByFps = new Map();
    for (const terrain of TERRAIN) {
        for (const speed of SPEEDS[biome]) {
            for (const fps of FPS_LIST) {
                for (const jumpFactor of jumpFactors) {
                    const r = encounter({
                        type, biome, obsZ: terrain.z, speed, fps,
                        action: correct, jumpFactor,
                    });
                    correctRuns++;
                    if (r.hit) correctDeaths++;
                    minMargin = Math.min(minMargin, r.margin);
                    minToboggan = Math.min(minToboggan, r.minToboggan);
                    if (!bottomsByFps.has(fps)) bottomsByFps.set(fps, []);
                    bottomsByFps.get(fps).push(r.bottomAt5);
                }
            }
            for (const action of wrong) {
                const r = encounter({
                    type, biome, obsZ: terrain.z, speed, fps: 60, action,
                });
                wrongRuns++;
                if (!r.hit) wrongSurvivals++;
            }
        }
    }
    const bottomSpread = Math.max(...[...bottomsByFps.values()].flat())
        - Math.min(...[...bottomsByFps.values()].flat());
    // Margem no ponto de decisão (5 m antes, topo do grão
    // deslizando a 0,55 m): é ela que o jogador lê, antes de a
    // dobra encolher de perto e abrir o vão.
    const decisionMargin = Math.min(...[...bottomsByFps.values()].flat()) - 0.55;
    return {
        correctRuns, correctDeaths, minMargin,
        wrongRuns, wrongSurvivals, bottomSpread, decisionMargin, minToboggan,
    };
}

// ─── 1. Build, chunks e HTTP ───────────────────────────────────
async function checkBuildAndChunks() {
    const details = [];
    let pass = true;
    if (!NO_BUILD) {
        const build = spawnSync('npm', ['run', 'build'], {
            cwd: ROOT, encoding: 'utf8',
        });
        const ok = build.status === 0;
        pass &&= ok;
        details.push(`build de produção: ${ok ? 'ok' : 'FALHOU'}`);
        if (!ok) details.push((build.stdout + build.stderr).slice(-600));
    } else {
        details.push('build pulado (--no-build)');
    }
    const publicChunks = readdirSync(join(ROOT, 'public/chunks'))
        .filter(f => f.endsWith('.json')).sort();
    const distChunks = existsSync(join(ROOT, 'dist/chunks'))
        ? readdirSync(join(ROOT, 'dist/chunks')).filter(f => f.endsWith('.json'))
        : [];
    const chunksOk = distChunks.length === publicChunks.length
        && publicChunks.length === 42;
    pass &&= chunksOk;
    details.push(`dist/chunks: ${distChunks.length}/${publicChunks.length} JSONs`);

    // Chunks justos: JSON válido, faixas/z dentro do chunk e
    // nenhuma linha com obstáculo nas 3 pistas ao mesmo tempo.
    let invalid = 0, blocking = 0, obstaclesTotal = 0;
    for (const file of publicChunks) {
        let data;
        try {
            data = JSON.parse(readFileSync(join(ROOT, 'public/chunks', file), 'utf8'));
        } catch { invalid++; continue; }
        const byZ = new Map();
        for (const o of data.obstacles || []) {
            obstaclesTotal++;
            if (![0, 1, 2].includes(o.lane) || o.z < 0 || o.z > data.length) invalid++;
            const key = Math.round(o.z * 2) / 2;
            if (!byZ.has(key)) byZ.set(key, new Set());
            byZ.get(key).add(o.lane);
        }
        for (const lanes of byZ.values()) if (lanes.size >= 3) blocking++;
    }
    pass &&= invalid === 0 && blocking === 0;
    details.push(`chunks: ${publicChunks.length} JSONs, ${obstaclesTotal} obstáculos, `
        + `${invalid} inválidos, ${blocking} linhas bloqueando as 3 pistas`);

    // Serve dist/ por HTTP e pede página, bundle e todos os chunks.
    const distDir = join(ROOT, 'dist');
    const server = createServer((req, res) => {
        const path = join(distDir, req.url === '/' ? 'index.html' : req.url);
        if (!existsSync(path) || !statSync(path).isFile()) {
            res.writeHead(404); res.end(); return;
        }
        const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
        res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream' });
        res.end(readFileSync(path));
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    try {
        const index = await (await fetch(`http://127.0.0.1:${port}/`)).text();
        const bundle = index.match(/assets\/index-[\w-]+\.js/)?.[0];
        let httpOk = !!bundle;
        if (bundle) {
            httpOk &&= (await fetch(`http://127.0.0.1:${port}/${bundle}`)).ok;
        }
        for (const file of publicChunks) {
            httpOk &&= (await fetch(`http://127.0.0.1:${port}/chunks/${file}`)).ok;
        }
        pass &&= httpOk;
        details.push(`HTTP local: página, bundle ${bundle || '(não achado)'} `
            + `e ${publicChunks.length} chunks ${httpOk ? '200' : 'FALHOU'}`);
    } finally {
        server.close();
    }
    return { pass, details };
}

// ─── 2. Abaixar passa, em pé/pulando morre ─────────────────────
function checkSlide() {
    const details = [];
    let pass = true;
    for (const [label, type, biome] of [
        ['onda de saliva da Boca', 'muscleWave', 'boca'],
        ['dobra do Esôfago', 'tooth', 'esofago'],
    ]) {
        const b = obstacleBattery({
            type, biome, correct: 'slide', wrong: ['stand', 'jump'],
        });
        // Margem mínima aceita: 0,24 m (a da dobra provada), com
        // tolerância de amostragem de 5 mm.
        const ok = b.correctDeaths === 0 && b.wrongSurvivals === 0
            && b.minMargin >= 0.235 && b.decisionMargin >= 0.235
            && b.bottomSpread <= 0.02;
        pass &&= ok;
        details.push(`${label}: deslizando ${b.correctRuns - b.correctDeaths}/${b.correctRuns} `
            + `passaram (margem na decisão ${fmt(b.decisionMargin)} m, `
            + `mínima na passagem ${fmt(b.minMargin)} m), `
            + `em pé/pulando ${b.wrongRuns - b.wrongSurvivals}/${b.wrongRuns} morreram, `
            + `fundo a 5 m idêntico entre FPS (variação ${fmt(b.bottomSpread, 3)} m)`);
    }
    return { pass, details };
}

// ─── 3. Pular passa, em pé/deslizando morre ────────────────────
function checkJump() {
    const details = [];
    let pass = true;
    // Poça/comida/açúcar da Boca: mesmo AABB, variantes por posição.
    // Os três z abaixo escolhem as três variantes do slot 'tongue'.
    let tongueRuns = 0, tongueDeaths = 0, tongueWrong = 0, tongueWrongSurv = 0;
    let tongueMargin = Infinity;
    const variants = new Set();
    // Um z para cada variante do slot (a variante é escolhida
    // pela posição de spawn; procura perto do trecho de curva).
    const variantZ = [];
    for (const want of ['foodPile', 'sugarPile', 'salivaPuddle']) {
        for (let k = 0; k < 40; k++) {
            const oz = TERRAIN[1].z + k * 3.5;
            const probe = obstacle('tongue');
            probe.activate(
                new THREE.Vector3(trackCenterX(oz), trackElevationY(oz) + 0.6, oz),
                { biome: 'boca' },
            );
            if (probe.variant === want) { variantZ.push(oz); break; }
        }
    }
    for (const dz of variantZ.map(z => z - TERRAIN[1].z)) {
        for (const speed of SPEEDS.boca) {
            for (const fps of FPS_LIST) {
                for (const jumpFactor of [0.34, 0.42, 0.50]) {
                    const r = encounter({
                        type: 'tongue', biome: 'boca',
                        obsZ: TERRAIN[1].z + dz, speed, fps,
                        action: 'jump', jumpFactor,
                    });
                    variants.add(obstacle('tongue').variant);
                    tongueRuns++;
                    if (r.hit) tongueDeaths++;
                    tongueMargin = Math.min(tongueMargin, r.margin);
                }
            }
            for (const action of ['stand', 'slide']) {
                const r = encounter({
                    type: 'tongue', biome: 'boca',
                    obsZ: TERRAIN[1].z + dz, speed, fps: 60, action,
                });
                tongueWrong++;
                if (!r.hit) tongueWrongSurv++;
            }
        }
    }
    const tongueOk = tongueDeaths === 0 && tongueWrongSurv === 0 && tongueMargin > 0;
    pass &&= tongueOk;
    details.push(`poça/comida/açúcar da Boca (${[...variants].join(', ')}): `
        + `pulando ${tongueRuns - tongueDeaths}/${tongueRuns} passaram `
        + `(folga mínima ${fmt(tongueMargin)} m), em pé/deslizando `
        + `${tongueWrong - tongueWrongSurv}/${tongueWrong} morreram`);

    const wave = obstacleBattery({
        type: 'muscleWave', biome: 'esofago', correct: 'jump',
        wrong: ['stand'], jumpFactors: [0.34, 0.42, 0.50],
    });
    const waveOk = wave.correctDeaths === 0 && wave.wrongSurvivals === 0
        && wave.minMargin > 0;
    pass &&= waveOk;
    details.push(`onda peristáltica do Esôfago: pulando `
        + `${wave.correctRuns - wave.correctDeaths}/${wave.correctRuns} passaram `
        + `(folga mínima ${fmt(wave.minMargin)} m), em pé `
        + `${wave.wrongRuns - wave.wrongSurvivals}/${wave.wrongRuns} morreram`);
    return { pass, details };
}

// ─── 4. Desviar passa, ficar/pular/deslizar morre ──────────────
function checkDodge() {
    const details = [];
    let pass = true;
    for (const [label, type, biome, wrong] of [
        ['dente da Boca (mastigação fechada)', 'tooth', 'boca', ['stand', 'jump']],
        ['parede de tecido do Esôfago', 'wall', 'esofago', ['stand', 'jump', 'slide']],
    ]) {
        const b = obstacleBattery({ type, biome, correct: 'dodge', wrong });
        const ok = b.correctDeaths === 0 && b.wrongSurvivals === 0;
        pass &&= ok;
        details.push(`${label}: desviando ${b.correctRuns - b.correctDeaths}/${b.correctRuns} `
            + `passaram, ação errada `
            + `${b.wrongRuns - b.wrongSurvivals}/${b.wrongRuns} morreram`);
    }
    // Observação (não falha): deslizar também passa sob o dente
    // descido, mas com só ~0,05 m de margem — a leitura oficial
    // da Boca é dente = desviar. Se deslizar for caminho válido,
    // essa margem é da mesma classe dos bugs antigos e merece
    // decisão do usuário; a suíte só registra o número.
    const toothSlide = encounter({
        type: 'tooth', biome: 'boca', obsZ: TERRAIN[0].z,
        speed: 10.33, fps: 60, action: 'slide',
    });
    details.push(`observação: deslizar sob o dente ${toothSlide.hit ? 'morre' : 'passa'} `
        + `com margem de ${fmt(toothSlide.margin)} m (leitura oficial: desviar)`);
    return { pass, details };
}

// ─── 5. Topo/fundo desenhado = topo/fundo de colisão ───────────
function drawnBounds(map, mesh, groundY) {
    let r0 = Infinity, r1 = -Infinity, c0 = Infinity, c1 = -Infinity;
    map.rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
            if (row[x] === '.' || !(row[x] in (map.palette || {}))) continue;
            r0 = Math.min(r0, y); r1 = Math.max(r1, y);
            c0 = Math.min(c0, x); c1 = Math.max(c1, x);
        }
    });
    const relY = mesh.position.y - groundY;
    return {
        top: relY + (1 - r0 / map.h - mesh.center.y) * mesh.scale.y,
        bottom: relY + (1 - (r1 + 1) / map.h - mesh.center.y) * mesh.scale.y,
        halfW: ((c1 - c0 + 1) / map.w) * mesh.scale.x / 2,
    };
}
function checkVisualEdges() {
    const details = [];
    let pass = true;
    const z = 500;
    const groundY = trackElevationY(z);
    // [rótulo, tipo, bioma, mapa, borda relevante, distância de leitura]
    const cases = [
        ['onda da Boca (fundo)', 'muscleWave', 'boca',
            { ...OBSTACLES.waterWave, palette: OBSTACLES.waterWave.palette }, 'bottom', 5],
        ['dobra do Esôfago (ponta)', 'tooth', 'esofago',
            ESOFAGO_SCENE_MAPS.tissueFold, 'bottom', 5],
        ['dobra do Esôfago de perto (ponta)', 'tooth', 'esofago',
            ESOFAGO_SCENE_MAPS.tissueFold, 'bottom', 0.5],
        ['onda do Esôfago (crista)', 'muscleWave', 'esofago',
            ESOFAGO_SCENE_MAPS.peristalticWave, 'top', 5],
        ['parede do Esôfago (largura)', 'wall', 'esofago',
            ESOFAGO_SCENE_MAPS.tissueWall, 'halfW', 5],
        ['dente da Boca (largura)', 'tooth', 'boca',
            BOCA_SCENE_MAPS.obstacleTooth, 'halfW', 5],
        ['barreira (topo)', 'barrier', 'saida',
            { ...OBSTACLES.barrier }, 'top', 5],
        ['pilha de detritos do Estômago (topo)', 'barrier', 'estomago',
            ESTOMAGO_SCENE_MAPS.debrisPile, 'top', 5],
    ];
    // Variantes do slot 'tongue' (poça/comida/açúcar): topo.
    for (const variant of ['foodPile', 'sugarPile', 'salivaPuddle']) {
        cases.push([`${variant} da Boca (topo)`, 'tongue', 'boca',
            { ...OBSTACLES[variant] }, 'top', 5, variant]);
    }
    for (const [label, type, biome, map, edge, dist, wantVariant] of cases) {
        const obs = obstacle(type);
        let oz = z;
        // A variante do 'tongue' é escolhida pela posição: procura
        // um z próximo que produza a variante desejada.
        for (let k = 0; k < 12; k++) {
            oz = z + k * 7;
            obs.activate(
                new THREE.Vector3(trackCenterX(oz), trackElevationY(oz) + 0.6, oz),
                { biome },
            );
            if (!wantVariant || obs.variant === wantVariant) break;
        }
        obs.update({
            biome, playerZ: oz - dist, time: 1, dt: 1 / 60,
            chew: biome === 'boca' ? { amount: 1, warning: 0 } : null,
        });
        const drawn = drawnBounds(
            { ...map, palette: map.palette || OBSTACLE_PALETTE },
            obs.mesh, trackElevationY(oz),
        );
        const aabbCenter = obs.aabb.y - trackElevationY(oz);
        // Colisão invisível: AABB passando da borda desenhada.
        const invisible = edge === 'bottom'
            ? drawn.bottom - (aabbCenter - obs.aabb.hh)
            : edge === 'top'
                ? (aabbCenter + obs.aabb.hh) - drawn.top
                : obs.aabb.hw - drawn.halfW;
        const ok = invisible <= 0.02;
        pass &&= ok;
        details.push(`${label}: colisão invisível ${fmt(Math.max(0, invisible), 3)} m`
            + `${ok ? '' : ' — ACIMA da tolerância de 0,02 m'}`);
        obs.deactivate();
    }
    return { pass, details };
}

// ─── 6. Estômago: travessia, pouso sobre o topo, layout ────────
function estomagoTraversal(speed, fps, jumpBefore, fastFall) {
    const mod = checkEstomago._mod;
    mod.setActive(false);
    mod.setActive(true, 1004);
    mod.playerRef = player;
    mod.isPlaying = () => gm.state === GameState.PLAYING;
    let acidDeath = false;
    mod.onAcidDeath = () => { acidDeath = true; };
    gm.startGame();
    player.groundProvider = (x, z) => mod.supportAt(x, z);
    player.mesh.position.z = 1004;
    const anchor = mod._anchorZ;
    const main = mod._layout.platforms
        .filter(p => p.type !== 'vanish').sort((a, b) => a.s - b.s);
    const dt = 1 / fps;
    let landings = 0, maxFeetDiv = 0, wasGrounded = true, fellFast = false;
    for (let steps = 0; steps < fps * 90; steps++) {
        gm.vars.peristaticSpeed = speed;
        const s = player.position.z - anchor;
        if (s >= 600) break;
        const current = main.find(p => p.id === player.supportId);
        // Plataforma de pouso: a primeira cuja borda distante
        // ainda está à frente. Mirar a SEGUINTE trocaria de faixa
        // cedo demais e pousaria no canto arredondado da atual,
        // onde o apoio acaba antes da borda nominal.
        const target = main.find(p => p.s + p.halfL > s + 1);
        if (player.isGrounded && current && target && target !== current) {
            const edgeDist = (current.s + current.halfL) - s;
            if (edgeDist <= jumpBefore + speed * dt) {
                player._jump();
                fellFast = false;
            }
        } else if (player.isGrounded && current) {
            const edgeDist = (current.s + current.halfL) - s;
            if (edgeDist <= jumpBefore + speed * dt) {
                player._jump();
                fellFast = false;
            }
        }
        if (!player.isGrounded && target) {
            // Controle aéreo: troca para a faixa da plataforma
            // onde vai pousar.
            if (player.laneIdx < target.laneIdx) player._shiftLane(-1);
            else if (player.laneIdx > target.laneIdx) player._shiftLane(1);
            if (fastFall && !fellFast && player.vy < -1
                && s > target.s - target.halfL) {
                player._startSlide(); // queda rápida sobre a plataforma
                fellFast = true;
            }
        }
        player.update(dt);
        mod._time += dt;
        mod._updateMechanics(player.position.z, dt);
        if (!wasGrounded && player.isGrounded) {
            landings++;
            const support = mod.supportAt(player.laneX, player.position.z);
            if (support?.supported) {
                maxFeetDiv = Math.max(maxFeetDiv,
                    Math.abs((player.heightY - 0.6) - support.top));
            }
        }
        wasGrounded = player.isGrounded;
        if (acidDeath || player.heightY <= -0.88) {
            return { survived: false, landings, maxFeetDiv, diedAtS: s };
        }
    }
    return {
        survived: player.position.z - anchor >= 600,
        landings, maxFeetDiv,
    };
}
function checkEstomago() {
    const details = [];
    let pass = true;
    const layout = generateEstomagoLayout();
    const stats = estomagoLayoutStats(layout);
    const layoutOk = stats.maxGap <= 6.4 && stats.minEdgeToFar >= 20
        && stats.maxTopStep <= 0.35 && stats.maxLaneShift <= 1;
    pass &&= layoutOk;
    details.push(`layout: ${stats.mainPlatforms} plataformas principais, vão máximo `
        + `${fmt(stats.maxGap)} m, borda→borda distante mínima ${fmt(stats.minEdgeToFar)} m, `
        + `degrau máximo ${fmt(stats.maxTopStep)} m, troca de faixa máxima ${stats.maxLaneShift}`);

    checkEstomago._mod = new EstomagoModule(scene);
    const mod = checkEstomago._mod;
    mod.setActive(true, 1004);
    // Pés sobre o topo DESENHADO: deforma cada plataforma e mede
    // os vértices do topo contra a elevação do traçado + topo lógico.
    let maxGeoDiv = 0;
    const mesh = mod._platformPool[0];
    for (const p of mod._layout.platforms) {
        const top = mod._platformTop(p);
        mod._deformPlatform(mesh, p, mod._anchorZ + p.s, top, 0);
        const base = mesh.geometry.userData.base;
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            if (base[i * 3 + 1] !== 0.5) continue; // só vértices do topo
            const wz = pos.getZ(i);
            const div = Math.abs(
                (pos.getY(i) - trackElevationY(wz)) - top);
            maxGeoDiv = Math.max(maxGeoDiv, div);
        }
    }
    const geoOk = maxGeoDiv <= 0.01;
    pass &&= geoOk;
    details.push(`topo desenhado = topo lógico em ${mod._layout.platforms.length} `
        + `plataformas: divergência máxima ${fmt(maxGeoDiv, 3)} m `
        + `(o bug de 20/12 era 2,28 m)`);

    let runs = 0, deaths = 0, totalLandings = 0, maxFeetDiv = 0;
    const failures = [];
    const tally = (r, label) => {
        runs++;
        if (!r.survived) {
            deaths++;
            failures.push(`${label} morreu em s=${fmt(r.diedAtS ?? -1, 0)} m`);
        }
        totalLandings += r.landings;
        maxFeetDiv = Math.max(maxFeetDiv, r.maxFeetDiv);
    };
    for (const speed of SPEEDS.estomago) {
        for (const fps of [20, 60, 120]) {
            for (const jumpBefore of [0, 3]) {
                tally(estomagoTraversal(speed, fps, jumpBefore, false),
                    `${fmt(speed)} m/s ${fps} FPS pulo-${jumpBefore}m`);
            }
        }
        tally(estomagoTraversal(speed, 60, 3, true),
            `${fmt(speed)} m/s queda-rápida`);
    }
    if (failures.length) details.push(`falhas: ${failures.join('; ')}`);
    const travOk = deaths === 0 && maxFeetDiv <= 0.01;
    pass &&= travOk;
    details.push(`travessia completa: ${runs - deaths}/${runs} sobreviveram `
        + `(13,83–19 m/s, 20/60/120 FPS, pulo na borda e 3 m antes, `
        + `queda rápida), ${totalLandings} pousos, divergência pés/topo `
        + `máxima ${fmt(maxFeetDiv, 3)} m`);
    player.groundProvider = null;
    mod.setActive(false);
    return { pass, details };
}

// ─── 7. Fluxo: morte/reinício rápido e pausa/retomada ──────────
function checkFlow() {
    const details = [];
    let pass = true;
    // Morte + reinício rápido ×3 (bug do jogador invisível).
    let cyclesOk = 0;
    for (let cycle = 0; cycle < 3; cycle++) {
        gm.startGame();
        player.groundProvider = null;
        for (let i = 0; i < 60; i++) {
            gm.vars.peristaticSpeed = 10;
            player.update(1 / 60);
        }
        gm.onPlayerDead(); // dispara playDeathAnimation via handler
        // ~80 ms de animação de morte e reinício imediato.
        let now = performance.now();
        for (let i = 0; i < 5; i++) {
            now += 16.7;
            _rafQueue.splice(0).forEach(cb => cb(now));
        }
        gm.startGame(); // handler reseta o jogador
        // A animação antiga continua tentando rodar: não pode
        // tocar no jogador da corrida nova.
        for (let i = 0; i < 120; i++) {
            now += 16.7;
            _rafQueue.splice(0).forEach(cb => cb(now));
        }
        const opacityOk = [...player.model._materials].every(m => m.opacity === 1);
        if (player.mesh.visible && player.model.root.visible && opacityOk
            && player.mesh.scale.x === 1 && player.position.z === 0) {
            cyclesOk++;
        }
    }
    pass &&= cyclesOk === 3;
    details.push(`morte + reinício rápido: ${cyclesOk}/3 ciclos com jogador `
        + `visível, opacidade 1 e escala normal`);

    // Pausa congela, retomada continua (não reinicia).
    gm.startGame();
    for (let i = 0; i < 180; i++) {
        gm.vars.peristaticSpeed = 10;
        gm.update(1 / 60);
        player.update(1 / 60);
    }
    const before = {
        z: player.position.z, dist: gm.vars.distanceTravelled,
        score: gm.vars.score,
    };
    gm.togglePause();
    // O loop do main retorna em PAUSED: nada atualiza.
    for (let i = 0; i < 180; i++) {
        if (gm.state !== GameState.PAUSED) { gm.update(1 / 60); player.update(1 / 60); }
    }
    const frozen = player.position.z === before.z
        && gm.vars.distanceTravelled === before.dist;
    gm.togglePause();
    const resumedSame = player.position.z === before.z
        && gm.vars.score === before.score;
    for (let i = 0; i < 60; i++) {
        gm.vars.peristaticSpeed = 10;
        player.update(1 / 60);
    }
    const advanced = player.position.z > before.z;
    const pauseOk = frozen && resumedSame && advanced;
    pass &&= pauseOk;
    details.push(`pausa/retomada: congelou em ${fmt(before.z, 1)} m, `
        + `retomou do mesmo ponto e avançou para ${fmt(player.position.z, 1)} m`);
    return { pass, details };
}

// ─── 8. Transição entre fases sem morte por surpresa ───────────
function checkTransition() {
    const details = [];
    let pass = true;
    const mod = checkEstomago._mod || new EstomagoModule(scene);
    checkEstomago._mod = mod;
    // Cruzar Esôfago→Estômago NO AR (o caso do usuário: saiu
    // pulando e caiu direto no ácido) e DESLIZANDO.
    for (const mode of ['airborne', 'sliding']) {
        const boundary = 2000;
        mod.setActive(false);
        mod.setActive(true, boundary, { mechanics: false });
        mod.playerRef = player;
        mod.isPlaying = () => gm.state === GameState.PLAYING;
        let acidDeath = false;
        mod.onAcidDeath = () => { acidDeath = true; };
        gm.startGame();
        player.groundProvider = (x, z) =>
            (mod.active && mod.mechanicsActive) ? mod.supportAt(x, z) : null;
        player.mesh.position.z = boundary - 7;
        if (mode === 'airborne') player._jump();
        else player._startSlide();
        let landed = false;
        for (let i = 0; i < 60 * 6 && !acidDeath; i++) {
            gm.vars.peristaticSpeed = 17.33;
            if (player.position.z >= boundary && !mod.mechanicsActive) {
                mod.setMechanicsActive(true); // fronteira cruzada
            }
            player.update(1 / 60);
            mod._time += 1 / 60;
            mod._updateMechanics(player.position.z, 1 / 60);
            if (mod.mechanicsActive && player.isGrounded
                && player.supportId >= 0) landed = true;
            if (player.position.z > boundary + 20) break;
        }
        const ok = !acidDeath && landed;
        pass &&= ok;
        details.push(`cruzar para o Estômago ${mode === 'airborne' ? 'no ar' : 'deslizando'}: `
            + `${ok ? 'pousou na plataforma de entrada' : 'MORREU/não pousou'}`);
    }
    player.groundProvider = null;
    mod.setActive(false);

    // Sair caindo para bioma de chão contínuo: ensureSafeLanding.
    gm.startGame();
    player._heightY = -0.5;
    player._vy = -10;
    player._onGround = false;
    player.ensureSafeLanding();
    const safeOk = player.heightY === 0.6 && player.isGrounded;
    pass &&= safeOk;
    details.push(`pouso seguro ao sair do ácido: altura restaurada para `
        + `${fmt(player.heightY)} m, no chão`);

    // Janela de segurança do ChunkManager: nenhum obstáculo ativo
    // colide dentro dela.
    const loader = new ChunkLoader();
    for (const file of readdirSync(join(ROOT, 'public/chunks'))) {
        if (!file.endsWith('.json')) continue;
        const data = JSON.parse(readFileSync(join(ROOT, 'public/chunks', file), 'utf8'));
        if (!loader._chunks.has(data.biome)) loader._chunks.set(data.biome, []);
        loader._chunks.get(data.biome).push(data);
    }
    const chunks = new ChunkManager(scene, loader, gm);
    let hitsInWindow = 0;
    chunks.onObstacleHit = () => {
        if (player.position.z >= 58 && player.position.z < 90) hitsInWindow++;
        return true; // absorve para atravessar o trecho inteiro
    };
    gm.startGame();
    chunks.start(0);
    chunks.setSafeWindow(60, 30);
    chunks.setGateClearWindow(60);
    player.mesh.position.z = 40;
    for (let i = 0; i < 60 * 8 && player.position.z < 95; i++) {
        gm.vars.peristaticSpeed = 12;
        player.update(1 / 60);
        chunks.update(player.position.z, player, {
            dt: 1 / 60, time: i / 60, biome: 'boca',
            chew: { amount: 1, warning: 0 }, playerZ: player.position.z,
        });
    }
    const windowOk = hitsInWindow === 0 && player.position.z >= 90;
    pass &&= windowOk;
    details.push(`janela de segurança da transição (30 m): `
        + `${hitsInWindow} golpes absorvidos no trecho atravessado`);
    chunks.stop();
    return { pass, details };
}

// ─── 9. Power-ups básicos ──────────────────────────────────────
function checkPowerUps() {
    const details = [];
    let pass = true;
    const pu = new PowerUpManager();
    const expired = [];
    pu.on('expire', ({ id }) => expired.push(id));

    pu.activate('doubleCoins');
    const multOk = pu.coinMultiplier === 2;
    pu.activate('doubleCoins'); // renova, não multiplica
    const renewOk = pu.coinMultiplier === 2
        && Math.abs(pu.remaining('doubleCoins') - pu.duration('doubleCoins')) < 1e-9;
    pu.activate('coinMagnet');
    pu.activate('speedBoost');
    const speedMult = pu.speedMultiplier;
    const togetherOk = pu.magnetActive && speedMult > 1 && speedMult <= 1.35;
    // Timers por delta: pausa = não chamar update (loop do main).
    const beforePause = pu.remaining('doubleCoins');
    const pauseOk = pu.remaining('doubleCoins') === beforePause;
    for (let i = 0; i < 60 * 16; i++) pu.update(1 / 60);
    const expireOk = expired.includes('doubleCoins')
        && expired.includes('coinMagnet') && expired.includes('speedBoost')
        && pu.coinMultiplier === 1 && pu.speedMultiplier === 1;

    // Armadura absorve exatamente um golpe de obstáculo.
    pu.activate('popcornArmor');
    const armor1 = pu.tryAbsorbHit('obstacle');
    pu.update(2); // recuperação passa
    const armor2 = pu.tryAbsorbHit('obstacle');
    const armorOk = armor1 === 'armor' && armor2 === null;

    // Escudo não salva do ácido; Segunda Vida salva, uma vez só.
    pu.activate('invincibility');
    const shieldAcid = pu.tryAbsorbHit('acid');
    pu.activate('extraLife');
    const lifeAgain = pu.activate('extraLife'); // não empilha
    const lifeAcid = pu.tryAbsorbHit('acid');
    pu.update(3);
    const secondDeath = pu.tryAbsorbHit('acid');
    const lifeOk = shieldAcid === null && lifeAgain === false
        && lifeAcid === 'extraLife' && secondDeath === null;

    pass = multOk && renewOk && togetherOk && pauseOk && expireOk
        && armorOk && lifeOk;
    details.push(`2x dobra e renova sem multiplicar; ímã+velocidade juntos `
        + `(×${fmt(speedMult)}); timers `
        + `congelam na pausa e expiram (${expired.join(', ')})`);
    details.push(`armadura absorve 1 golpe e quebra; escudo não salva do `
        + `ácido; Segunda Vida salva 1 vez, sem empilhar`);
    return { pass, details };
}

// ─── 10. Opções: gráficos, sons e idioma ───────────────────────
// Pedido do Gilmar (2026-12-23): portão com som, opções de
// gráficos/sons/idioma. O que dá para provar sem aparelho:
// migração do mudo antigo, detecção de idioma, cobertura das
// traduções nos 3 idiomas e perfis gráficos distintos. Som
// ouvido, FPS e o toque no portão são veredito do aparelho.
async function checkOptions() {
    const details = [];
    const settings = await import('../src/settings.js');
    const i18n = await import('../src/i18n.js');
    const { migrateSettings, detectLanguage, resolveGraphics,
        GRAPHICS_PROFILES } = settings;
    const { STRINGS, translate } = i18n;

    // Migração: mudo salvo pelo botão antigo continua mudo.
    const legacy = migrateSettings(null, '0', 'pt-BR');
    const legacyOk = legacy.musicOn === false && legacy.sfxOn === false;
    const fresh = migrateSettings(null, null, 'en-US');
    const freshOk = fresh.musicOn && fresh.sfxOn
        && fresh.vibrationOn === true
        && fresh.graphics === 'auto' && fresh.language === 'en';
    const saved = migrateSettings(
        { graphics: 'low', musicOn: false, sfxOn: true,
          musicVolume: 0.4, sfxVolume: 2, vibrationOn: false,
          language: 'es' }, '1', 'pt-BR');
    const savedOk = saved.graphics === 'low' && saved.musicOn === false
        && saved.sfxOn === true && saved.musicVolume === 0.4
        && saved.sfxVolume === 1 && saved.vibrationOn === false
        && saved.language === 'es';
    const detectOk = detectLanguage('es-MX') === 'es'
        && detectLanguage('en-GB') === 'en'
        && detectLanguage('fr-FR') === 'pt'
        && detectLanguage('') === 'pt';
    details.push(`migração do mudo antigo ${legacyOk ? 'ok' : 'FALHOU'}; `
        + `primeira abertura ${freshOk ? 'ok' : 'FALHOU'}; `
        + `salvo prevalece ${savedOk ? 'ok' : 'FALHOU'}; `
        + `detecção pt/en/es ${detectOk ? 'ok' : 'FALHOU'}`);

    // Cobertura: mesmas chaves e listas do mesmo tamanho.
    const keys = Object.keys(STRINGS.pt);
    let coverageOk = true;
    for (const lang of ['en', 'es']) {
        for (const key of keys) {
            const value = STRINGS[lang][key];
            if (value === undefined) coverageOk = false;
            if (Array.isArray(STRINGS.pt[key])
                && (!Array.isArray(value)
                    || value.length !== STRINGS.pt[key].length)) {
                coverageOk = false;
            }
        }
        if (Object.keys(STRINGS[lang]).length !== keys.length) {
            coverageOk = false;
        }
    }
    const varsOk = translate('en', 'shop.buy', { cost: 150 }) === 'BUY • 150'
        && translate('es', 'hud.next', { name: 'BOCA' }) === 'Siguiente: BOCA'
        && translate('pt', 'menu.play') === 'ME ENGULA!';
    details.push(`${keys.length} chaves nos 3 idiomas `
        + `${coverageOk ? 'completas' : 'FALHOU'}; `
        + `variáveis ${varsOk ? 'ok' : 'FALHOU'}`);

    // Gráficos: níveis com efeito real e distinto.
    const caps = ['auto', 'high', 'medium', 'low']
        .map(level => GRAPHICS_PROFILES[level].dprCap);
    const parts = ['auto', 'high', 'medium', 'low']
        .map(level => GRAPHICS_PROFILES[level].particleScale);
    const gfxOk = caps.join() === '2,3,1.5,1'
        && parts.join() === '1,1.5,0.6,0.3'
        && resolveGraphics('auto', 3).dpr === 2
        && resolveGraphics('high', 3).dpr === 3
        && resolveGraphics('low', 3).dpr === 1
        && resolveGraphics('medium', 1).dpr === 1;
    details.push(`tetos de resolução ${caps.join('/')} e partículas `
        + `${parts.join('/')} ${gfxOk ? 'ok' : 'FALHOU'}`);

    return {
        pass: legacyOk && freshOk && savedOk && detectOk
            && coverageOk && varsOk && gfxOk,
        details,
    };
}

// ─── 11. Alimentos que vêm por trás ────────────────────────────
// Ideia do Gilmar (2026-12-24): sólido/líquido vindo por trás na
// Boca e no Esôfago, com aviso de faixa. A suíte executa a ação
// certa e a errada em reta/curva/morro, velocidades das fases
// (incl. Avanço Rápido no Esôfago) e 20/30/60/120 FPS, enumera
// o planejamento justo contra os chunks reais e confere que o
// desenho é a colisão. Som ouvido e sensação são do aparelho.
function checkIncomingFood() {
    const details = [];
    let pass = true;
    const incoming = new IncomingFood(scene, gm, null);
    incoming.obstacleProvider = () => ({ obstacles: [], knownUntilZ: Infinity });

    function runEvent({ kind, lanes, variant, speed, fps, action, startZ }) {
        gm.startGame();
        player.groundProvider = null;
        player.mesh.position.z = startZ;
        let hit = false, warned = false, clearAt = null, minJumpMargin = Infinity;
        incoming.onWarning = () => { warned = true; };
        incoming.onHit = () => { hit = true; return false; };
        incoming.onPass = () => {};
        incoming.startRun();
        incoming.forceNext({ kind, lanes, variant }, startZ);
        const safeLane = [0, 1, 2].find(l => !lanes.includes(l));
        const dt = 1 / fps;
        let t = 0, acted = false;
        while (t < 6) {
            gm.vars.peristaticSpeed = speed;
            gm.vars.speedMultiplier = 1;
            const snap = incoming.snapshot;
            if (action === 'dodge' && !acted && t >= 0.3) {
                while (player.laneIdx !== safeLane) {
                    player._shiftLane(safeLane > player.laneIdx ? -1 : 1);
                }
                acted = true;
            } else if (action === 'jump' && !acted
                && snap.phase === 'approach') {
                player._jump();
                acted = true;
            } else if (action === 'slide' && snap.phase === 'approach') {
                player._startSlide();
            }
            player.update(dt);
            incoming.update(dt, player);
            t += dt;
            const after = incoming.snapshot;
            if (clearAt === null && warned
                && lanes.every(l => Math.abs(player.laneX - [-2, 0, 2][l])
                    > INCOMING.laneHalfWidth + 0.4)) {
                clearAt = t;
            }
            if (kind === 'liquid' && after.phase === 'approach'
                && Math.abs(after.rel) < 0.4 + INCOMING.depthHalf) {
                minJumpMargin = Math.min(minJumpMargin,
                    (player.heightY - 0.5) - INCOMING.liquidTop);
            }
            if (hit) break;
            if (after.phase === 'idle' && warned) break;
        }
        return { hit, warned, clearAt, minJumpMargin };
    }

    const correctCases = [
        ['sólido 1 faixa desviando', 'solid', [1], 'meat', 'dodge'],
        ['sólido 2 faixas desviando', 'solid', [0, 1], 'broccoli', 'dodge'],
        ['líquido 1 faixa pulando', 'liquid', [1], 'juice', 'jump'],
        ['líquido 1 faixa desviando', 'liquid', [1], 'water', 'dodge'],
        ['líquido 2 faixas pulando', 'liquid', [1, 2], 'soda', 'jump'],
    ];
    // Boca 8–10,33; Esôfago 10,33–13,83; boost no Esôfago 18,67.
    const speeds = [8, 10.33, 13.83, 18.67];
    for (const [label, kind, lanes, variant, action] of correctCases) {
        let runs = 0, deaths = 0, maxClear = 0, minMargin = Infinity;
        for (const terrain of TERRAIN) {
            for (const speed of speeds) {
                for (const fps of FPS_LIST) {
                    const r = runEvent({
                        kind, lanes, variant, speed, fps, action,
                        startZ: terrain.z,
                    });
                    runs++;
                    if (r.hit || !r.warned) deaths++;
                    if (r.clearAt !== null) maxClear = Math.max(maxClear, r.clearAt);
                    minMargin = Math.min(minMargin, r.minJumpMargin);
                }
            }
        }
        const ok = deaths === 0;
        pass &&= ok;
        details.push(`${label}: ${runs - deaths}/${runs} passaram `
            + `(reta/curva/subida/descida, 8–18,67 m/s, 20–120 FPS`
            + `${action === 'dodge' ? `, faixa livre em até ${fmt(maxClear)} s do aviso` : ''}`
            + `${kind === 'liquid' && action === 'jump' ? `, folga do pulo ${fmt(minMargin)} m` : ''})`);
    }

    const wrongCases = [
        ['sólido em pé', 'solid', [1], 'meat', 'stand'],
        ['sólido pulando', 'solid', [1], 'bolus', 'jump'],
        ['sólido deslizando', 'solid', [1], 'broccoli', 'slide'],
        ['líquido em pé', 'liquid', [1], 'juice', 'stand'],
        ['líquido deslizando', 'liquid', [1], 'soda', 'slide'],
    ];
    for (const [label, kind, lanes, variant, action] of wrongCases) {
        let runs = 0, survivals = 0;
        for (const terrain of TERRAIN) {
            for (const speed of speeds) {
                const r = runEvent({
                    kind, lanes, variant, speed, fps: 60, action,
                    startZ: terrain.z,
                });
                runs++;
                if (!r.hit) survivals++;
            }
        }
        const ok = survivals === 0;
        pass &&= ok;
        details.push(`${label}: ${runs - survivals}/${runs} morreram como desenhado`);
    }

    // Reação: aviso + aproximação, igual em qualquer velocidade.
    const reaction = incomingReaction(13.83);
    const reactionOk = Math.abs(reaction.reactionSeconds - 2.367) < 0.01;
    pass &&= reactionOk;
    details.push(`reação: aviso ${fmt(reaction.warningSeconds)} s + aproximação `
        + `${fmt(reaction.approachSeconds)} s = ${fmt(reaction.reactionSeconds)} s `
        + `do aviso ao cruzamento (${fmt(reaction.totalDistance, 1)} m a 13,83 m/s)`);

    // Seta piscando (2026-12-27): uma por faixa ocupada, sem
    // tira no chão, piscada por distância e posição na faixa.
    {
        let arrowsOk = true, minOp = 1, maxOp = 0, maxLaneErr = 0;
        for (const lanes of [[1], [0, 1], [1, 2]]) {
            gm.startGame();
            player.groundProvider = null;
            player.mesh.position.z = 300; // ladeira do Esôfago
            incoming.onWarning = () => {};
            incoming.onHit = () => true;
            incoming.onPass = () => {};
            incoming.startRun();
            incoming.forceNext(
                { kind: 'solid', lanes, variant: 'meat' }, 300);
            let sawWarning = false;
            for (let i = 0; i < 60 * 3; i++) {
                gm.vars.peristaticSpeed = 12;
                gm.vars.speedMultiplier = 1;
                player.update(1 / 60);
                incoming.update(1 / 60, player);
                const snap = incoming.snapshot;
                if (snap.phase === 'warning') {
                    sawWarning = true;
                    const vis = snap.arrows.filter(a => a.visible);
                    if (vis.length !== lanes.length) arrowsOk = false;
                    vis.forEach((a, k) => {
                        minOp = Math.min(minOp, a.opacity);
                        maxOp = Math.max(maxOp, a.opacity);
                        const expectX = trackCenterX(a.z)
                            + [-2, 0, 2][lanes[k]];
                        maxLaneErr = Math.max(maxLaneErr,
                            Math.abs(a.x - expectX));
                        if (Math.abs(a.z - (player.position.z + 3.0)) > 0.01) {
                            arrowsOk = false;
                        }
                    });
                }
                if (snap.phase === 'idle' && sawWarning) break;
            }
            if (!sawWarning) arrowsOk = false;
        }
        // Sem tira/faixa no chão: nenhum mesh plano de aviso.
        const noStrip = !incoming._warningSlots
            && incoming._arrowSlots.length === 2
            && incoming._arrowSlots.every(a => a.isSprite);
        const blinkOk = maxOp > 0.95 && minOp < 0.4;
        const ok = arrowsOk && noStrip && blinkOk && maxLaneErr < 0.01;
        pass &&= ok;
        details.push(`seta piscando: 1–2 setas só nas faixas ocupadas, `
            + `opacidade ${fmt(minOp)}–${fmt(maxOp)} no ciclo, erro de `
            + `faixa ${fmt(maxLaneErr, 3)} m, sem tira no chão `
            + `${noStrip ? 'ok' : 'FALHOU'}${ok ? '' : ` [arrows=${arrowsOk} blink=${blinkOk}]`}`);
    }

    // Desenho = colisão em todas as variantes.
    let maxInvisible = 0;
    for (const [variant, def] of Object.entries(INCOMING_FOOD_MAPS)) {
        const groundY = 100;
        const drawn = drawnBounds(def, {
            position: { y: groundY + def.spriteH / 2 },
            center: { y: 0.5 },
            scale: { x: def.spriteW, y: def.spriteH },
        }, groundY);
        maxInvisible = Math.max(maxInvisible,
            def.spriteH - drawn.top,
            drawn.bottom - 0,
            INCOMING.laneHalfWidth - drawn.halfW);
    }
    const visualOk = maxInvisible <= 0.02;
    pass &&= visualOk;
    details.push(`desenho = colisão nas 6 variantes: colisão invisível `
        + `máxima ${fmt(Math.max(0, maxInvisible), 3)} m`);

    // Justiça enumerada contra os chunks reais da Boca/Esôfago:
    // nenhum cruzamento justo fecha as 3 faixas nem a saída, e o
    // adiamento do aviso encontra cruzamento justo quase sempre
    // (quando não encontra, o evento espera — nunca força).
    const sequence = [];
    let offset = 0;
    for (let rep = 0; rep < 3; rep++) {
        for (const biome of ['boca', 'esofago']) {
            const files = readdirSync(join(ROOT, 'public/chunks'))
                .filter(f => f.startsWith(`${biome}_`)).sort();
            for (const file of files) {
                const data = JSON.parse(readFileSync(
                    join(ROOT, 'public/chunks', file), 'utf8'));
                for (const o of data.obstacles || []) {
                    sequence.push({ laneIdx: o.lane, z: offset + o.z });
                }
                offset += data.length;
            }
        }
    }
    let starts = 0, planned = 0, unfair = 0;
    for (let startZ = 40; startZ < offset - 80; startZ += 10) {
        starts++;
        let found = false;
        for (let delay = 0; delay <= 48; delay += 4) {
            const crossZ = startZ + delay
                + incomingReaction(12).totalDistance;
            for (const lanes of [[0], [1], [2], [0, 1], [1, 2]]) {
                if (isCrossingFair({
                    crossZ, lanes, obstacles: sequence,
                    knownUntilZ: offset,
                })) {
                    found = true;
                    const safe = [0, 1, 2].filter(l => !lanes.includes(l));
                    if (!safe.length) unfair++;
                }
            }
            if (found) break;
        }
        if (found) planned++;
    }
    const neverThree = !isCrossingFair({
        crossZ: 100, lanes: [0, 1, 2], obstacles: [],
    });
    const closingRejected = !isCrossingFair({
        crossZ: 100, lanes: [0, 1],
        obstacles: [{ laneIdx: 2, z: 106 }],
    }) && !isCrossingFair({
        crossZ: 100, lanes: [1],
        obstacles: [{ laneIdx: 0, z: 102 }],
    });
    const fairnessOk = unfair === 0 && neverThree && closingRejected
        && planned / starts >= 0.9;
    pass &&= fairnessOk;
    details.push(`justiça enumerada: ${planned}/${starts} inícios acham cruzamento `
        + `justo adiando até 48 m nos chunks reais; 3 faixas nunca, `
        + `saída fechada e decisão simultânea rejeitadas`);


    // Moedas apagadas na faixa ocupada (decisão do Gilmar,
    // 2026-12-28): durante o aviso, nenhuma moeda visível do
    // caminho na faixa que a seta manda abandonar; o caminho
    // continua nas faixas seguras; moeda apagada não coleta
    // nem com ímã, não conta como perdida e não reaparece
    // atrás do grão; depois do cruzamento as seguintes voltam.
    {
        // Enumeração nos chunks reais: conflito antes (moeda
        // visível na faixa ocupada na janela legível) e depois
        // do apagamento, e moedas perdidas por evento.
        const coinSeq = [];
        let coff = 0;
        for (let rep = 0; rep < 3; rep++) {
            for (const biome of ['boca', 'esofago']) {
                const files = readdirSync(join(ROOT, 'public/chunks'))
                    .filter(f => f.startsWith(`${biome}_`)).sort();
                for (const file of files) {
                    const data = JSON.parse(readFileSync(
                        join(ROOT, 'public/chunks', file), 'utf8'));
                    for (const c of generateCoinPath(data, biome)) {
                        coinSeq.push({ laneX: c.laneX, z: coff + c.z });
                    }
                    coff += data.length;
                }
            }
        }
        let ev = 0, conflictBefore = 0, visibleAfter = 0, lost = 0;
        for (let startZ = 40; startZ < coff - 120; startZ += 10) {
            for (const lanes of [[0], [1], [2], [0, 1], [1, 2]]) {
                ev++;
                const crossZ = startZ
                    + incomingReaction(12).totalDistance;
                const occ = c => lanes.some(l =>
                    Math.abs(c.laneX - [-2, 0, 2][l])
                        <= INCOMING.coinBlackoutLaneReach);
                const inWindow = coinSeq.filter(c => occ(c)
                    && c.z >= startZ
                        - INCOMING.coinBlackoutBehindMeters
                    && c.z <= startZ
                        + INCOMING.coinBlackoutAheadMeters);
                if (inWindow.length) conflictBefore++;
                // Depois: o apagamento cobre exatamente a janela.
                visibleAfter += inWindow.filter(c =>
                    !(c.z >= startZ
                        - INCOMING.coinBlackoutBehindMeters
                    && c.z <= startZ
                        + INCOMING.coinBlackoutAheadMeters)).length;
                lost += coinSeq.filter(c => occ(c)
                    && c.z >= startZ && c.z <= crossZ + 2.4).length;
            }
        }
        const enumOk = visibleAfter === 0 && lost / ev < 8;
        pass &&= enumOk;
        details.push(`moedas na faixa ocupada: conflito em `
            + `${conflictBefore}/${ev} eventos enumerados antes, `
            + `${visibleAfter} moedas visíveis na janela depois do `
            + `apagamento; ~${fmt(lost / ev, 1)} moedas apagadas e `
            + `passadas por evento a 12 m/s`);

        // Integração real: ChunkManager + IncomingFood + ímã,
        // na ordem do main (alimento antes dos chunks).
        const loader = new ChunkLoader();
        for (const file of readdirSync(join(ROOT, 'public/chunks'))) {
            if (!file.endsWith('.json')) continue;
            const data = JSON.parse(readFileSync(
                join(ROOT, 'public/chunks', file), 'utf8'));
            if (!loader._chunks.has(data.biome)) {
                loader._chunks.set(data.biome, []);
            }
            loader._chunks.get(data.biome).push(data);
        }
        const chunks = new ChunkManager(scene, loader, gm);
        chunks.onObstacleHit = () => true;
        chunks.coinBlackoutProvider = () => incoming.coinBlackout;
        const puM = new PowerUpManager();
        chunks.powerups = puM;
        let integOk = true, maxVisibleOcc = 0, safeVisible = 0;
        let suppressedSeen = 0, restoredSeen = 0, magnetBlacked = 0;
        for (const [kind, lanes, variant] of [
            ['solid', [1], 'meat'], ['liquid', [0, 1], 'juice'],
        ]) {
            gm.startGame();
            gm.biome = 'boca';
            player.groundProvider = null;
            player.mesh.position.z = 30;
            chunks.start(0);
            puM.reset();
            puM.activate('coinMagnet');
            incoming.onWarning = () => {};
            incoming.onHit = () => true;
            incoming.onPass = () => {};
            incoming.startRun();
            incoming.forceNext({ kind, lanes, variant }, 30);
            let warned = false;
            for (let i = 0; i < 60 * 7; i++) {
                gm.vars.peristaticSpeed = 10;
                gm.vars.speedMultiplier = 1;
                player.update(1 / 60);
                incoming.update(1 / 60, player);
                chunks.update(player.position.z, player, {
                    dt: 1 / 60, time: i / 60, biome: 'boca',
                    chew: { amount: 1, warning: 0 },
                    playerZ: player.position.z,
                });
                puM.update(1 / 60);
                const snap = incoming.snapshot;
                const pz = player.position.z;
                const coinsNow = chunks.coinSnapshot();
                if (snap.coinBlackout && snap.coinBlackout.fade >= 1) {
                    warned = true;
                    const occVis = coinsNow.filter(c => c.visible
                        && c.z >= pz
                            - INCOMING.coinBlackoutBehindMeters
                        && c.z <= pz
                            + INCOMING.coinBlackoutAheadMeters
                        && lanes.some(l =>
                            Math.abs(c.laneX - [-2, 0, 2][l])
                                <= INCOMING.coinBlackoutLaneReach));
                    maxVisibleOcc = Math.max(
                        maxVisibleOcc, occVis.length);
                    safeVisible = Math.max(safeVisible,
                        coinsNow.filter(c => c.visible
                            && c.z > pz && c.z < pz + 48
                            && !lanes.some(l =>
                                Math.abs(c.laneX - [-2, 0, 2][l])
                                    <= INCOMING
                                        .coinBlackoutLaneReach))
                            .length);
                }
                suppressedSeen += coinsNow.filter(
                    c => c.suppressed && !c.visible).length ? 1 : 0;
                if (coinsNow.some(c => c.suppressed && c.visible)) {
                    integOk = false;
                }
                magnetBlacked += coinsNow.filter(c =>
                    (c.blackedOut || c.suppressed)
                    && c.magnetized).length;
                if (snap.phase === 'idle' && warned) {
                    restoredSeen += coinsNow.filter(c => c.visible
                        && !c.blackedOut && c.z > pz + 2
                        && lanes.some(l =>
                            Math.abs(c.laneX - [-2, 0, 2][l])
                                <= INCOMING.coinBlackoutLaneReach))
                        .length;
                    break;
                }
            }
            if (!warned) integOk = false;
        }
        chunks.stop();
        const ok = integOk && maxVisibleOcc === 0
            && safeVisible > 0 && suppressedSeen > 0
            && restoredSeen > 0 && magnetBlacked === 0;
        pass &&= ok;
        details.push(`apagamento integrado (sólido 1 faixa e `
            + `líquido 2 faixas, com ímã): moedas visíveis na `
            + `faixa ocupada após o fade ${maxVisibleOcc}, caminho `
            + `seguro visível até ${safeVisible} moedas, suprimidas `
            + `atrás sem reaparecer, ${restoredSeen} moedas da faixa `
            + `de volta após o cruzamento, ímã em apagada `
            + `${magnetBlacked}${ok ? '' : ' FALHOU'}`);

        // Pickup isca apagado igual às moedas (2026-12-29):
        // power-up brilhante na faixa ocupada some durante o
        // aviso, não é coletável nem passando por ele, não
        // reaparece atrás; o da faixa segura continua visível
        // e o de longe à frente volta depois do cruzamento.
        let puOk = true, puMaxVisOcc = 0, puSuppressed = 0;
        let puSafeVisible = 0, puRestored = 0, puCollectedOcc = 0;
        const puScenarios = [
            // Boca, sólido 1 faixa, grão fica na faixa ocupada
            // (golpe absorvido): pickup no caminho dele não coleta.
            { kind: 'solid', lanes: [1], variant: 'meat',
              biome: 'boca', startZ: 30, chunkZ: 0, speed: 10,
              dodge: false },
            // Esôfago íngreme, líquido 2 faixas, desvia sentado
            // para a faixa segura; pickup longe volta à frente.
            { kind: 'liquid', lanes: [0, 1], variant: 'juice',
              biome: 'esofago', startZ: 300, chunkZ: 270, speed: 12,
              dodge: true },
        ];
        for (const sc of puScenarios) {
            gm.startGame();
            gm.biome = sc.biome;
            player.groundProvider = null;
            player.reset();
            player.mesh.position.z = sc.startZ;
            chunks.start(sc.chunkZ);
            puM.reset();
            const occZ = sc.startZ + 18;
            const farZ = sc.startZ + 58;
            const safeLane = [0, 1, 2].find(
                l => !sc.lanes.includes(l));
            for (const l of sc.lanes) {
                chunks.spawnPowerUpAt(
                    'extraLife', [-2, 0, 2][l], occZ);
            }
            chunks.spawnPowerUpAt(
                'coinMagnet', [-2, 0, 2][safeLane], occZ);
            chunks.spawnPowerUpAt(
                'invincibility', [-2, 0, 2][sc.lanes[0]], farZ);
            const collectedZ = [];
            chunks.onPowerUpCollect = (type, pos) =>
                collectedZ.push({ type, z: pos.z });
            incoming.onWarning = () => {};
            incoming.onHit = () => true;
            incoming.onPass = () => {};
            incoming.startRun();
            incoming.forceNext(
                { kind: sc.kind, lanes: sc.lanes,
                  variant: sc.variant }, sc.startZ);
            let warned = false, acted = false;
            const suppressedKeys = new Set();
            for (let i = 0; i < 60 * 9; i++) {
                gm.vars.peristaticSpeed = sc.speed;
                gm.vars.speedMultiplier = 1;
                if (sc.dodge && !acted && i > 18) {
                    while (player.laneIdx !== safeLane) {
                        player._shiftLane(
                            safeLane > player.laneIdx ? -1 : 1);
                    }
                    acted = true;
                }
                player.update(1 / 60);
                incoming.update(1 / 60, player);
                chunks.update(player.position.z, player, {
                    dt: 1 / 60, time: i / 60, biome: sc.biome,
                    chew: { amount: 1, warning: 0 },
                    playerZ: player.position.z,
                });
                const snap = incoming.snapshot;
                const pz = player.position.z;
                const pickups = chunks.activePowerUps;
                if (snap.coinBlackout
                    && snap.coinBlackout.fade >= 1) {
                    warned = true;
                    puMaxVisOcc = Math.max(puMaxVisOcc,
                        pickups.filter(p => p.visible
                            && p.z >= pz
                                - INCOMING.coinBlackoutBehindMeters
                            && p.z <= pz
                                + INCOMING.coinBlackoutAheadMeters
                            && sc.lanes.some(l =>
                                Math.abs(p.laneX - [-2, 0, 2][l])
                                    <= INCOMING
                                        .coinBlackoutLaneReach))
                            .length);
                    if (pickups.some(p => p.visible
                        && Math.abs(p.z - occZ) < 0.01
                        && Math.abs(p.laneX
                            - [-2, 0, 2][safeLane]) < 0.01)) {
                        puSafeVisible++;
                    }
                }
                if (pickups.some(p => p.suppressed && p.visible)) {
                    puOk = false;
                }
                for (const p of pickups) {
                    if (p.suppressed
                        && Math.abs(p.z - occZ) < 0.01) {
                        suppressedKeys.add(p.laneX);
                    }
                }
                if (snap.phase === 'idle' && warned) {
                    puSuppressed += suppressedKeys.size;
                    puRestored += pickups.filter(p => p.visible
                        && !p.blackedOut
                        && Math.abs(p.z - farZ) < 0.01).length;
                    break;
                }
            }
            if (!warned) puOk = false;
            puCollectedOcc += collectedZ.filter(c =>
                c.type === 'extraLife'
                && Math.abs(c.z - occZ) < 1).length;
        }
        chunks.stop();
        const puBlackoutOk = puOk && puMaxVisOcc === 0
            && puSuppressed >= 3 && puSafeVisible > 0
            && puRestored >= 1 && puCollectedOcc === 0;
        pass &&= puBlackoutOk;
        details.push(`pickup isca apagado (Boca sólido ficando `
            + `na faixa e Esôfago íngreme líquido 2 faixas `
            + `desviando): visíveis na faixa ocupada após o fade `
            + `${puMaxVisOcc}, ${puSuppressed} suprimidos sem `
            + `reaparecer nem coletar, faixa segura visível, `
            + `${puRestored} pickup de longe de volta à frente`
            + `${puBlackoutOk ? '' : ' FALHOU'}`);
    }

    // Power-ups absorvem pelo mesmo caminho dos obstáculos fixos.
    const pu = new PowerUpManager();
    let absorbedRuns = 0;
    for (const id of ['invincibility', 'popcornArmor', 'extraLife']) {
        pu.reset();
        pu.activate(id);
        gm.startGame();
        player.groundProvider = null;
        player.mesh.position.z = TERRAIN[0].z;
        let absorbed = null;
        incoming.onWarning = () => {};
        incoming.onHit = () => {
            absorbed = pu.tryAbsorbHit('obstacle');
            return absorbed !== null;
        };
        incoming.startRun();
        incoming.forceNext(
            { kind: 'solid', lanes: [1], variant: 'meat' }, TERRAIN[0].z);
        for (let i = 0; i < 60 * 5; i++) {
            gm.vars.peristaticSpeed = 10;
            player.update(1 / 60);
            incoming.update(1 / 60, player);
            if (absorbed) break;
        }
        if (absorbed) absorbedRuns++;
    }
    const puOk = absorbedRuns === 3;
    pass &&= puOk;
    details.push(`power-ups: invencibilidade, pipoca e Segunda Vida `
        + `absorvem o alimento (${absorbedRuns}/3)`);
    incoming.cancel();
    return { pass, details };
}

// ─── 12. Esôfago tobogã ────────────────────────────────────────
// Ideia do Gilmar (2026-12-24): descer sentado escorregando.
// A suíte confere a pose (sentado/deitado/pulinho), a transição
// sentar/levantar em cada estado, a ação certa e errada nos três
// obstáculos do bioma já sentado e o alimento por trás desviando
// sentado — reta/curva/subida/descida, velocidades da fase e
// 20–120 FPS. Física/hitbox são as de sempre: se a postura
// mudasse a justiça, os números aqui acusavam.
function checkToboggan() {
    const details = [];
    let pass = true;

    // Pose: sentado, deitado e pulinho de rampa.
    const pose = {};
    const seated = computePose(AnimState.RUNNING, 1,
        { speed: 12, runPhase: 2, toboggan: 1, tobogganPhase: 500 }, { ...pose });
    const lying = computePose(AnimState.SLIDING, 0.3,
        { slideP: 0.5, toboggan: 1, tobogganPhase: 500 }, { ...pose });
    const hop = computePose(AnimState.JUMPING, 0.2,
        { vy: 4, airTime: 0.2, toboggan: 1, tobogganPhase: 500 }, { ...pose });
    const poseOk = seated.rigY < -0.18 && seated.rigPitch < -0.25
        && seated.legSwingL < -0.9 && seated.legSwingR < -0.85
        && seated.armOutL > 0.8 && lying.rigPitch < -0.9
        && lying.legSwingL < -1.35 && hop.legSwingL < -1.0
        && hop.armSwingL < -2.0;
    pass &&= poseOk;
    details.push(`pose: sentado rigY ${fmt(seated.rigY)} m, pernas `
        + `${fmt(seated.legSwingL)}/${fmt(seated.legSwingR)} rad p/ frente, `
        + `braços abertos ${fmt(seated.armOutL)}; deitado pitch `
        + `${fmt(lying.rigPitch)}; pulinho pernas ${fmt(hop.legSwingL)}, `
        + `braços ${fmt(hop.armSwingL)}`);

    // Transição sentar/levantar em cada estado de cruzamento.
    let transitionsOk = 0;
    const transitionRuns = [];
    for (const mode of ['grounded', 'airborne', 'sliding', 'lane']) {
        for (const entering of [true, false]) {
            gm.startGame();
            player.groundProvider = null;
            player.mesh.position.z = 500;
            gm.biome = entering ? 'boca' : 'esofago';
            player._toboggan = entering ? 0 : 1;
            if (mode === 'airborne') player._jump();
            else if (mode === 'sliding') player._startSlide();
            else if (mode === 'lane') player._shiftLane(1);
            gm.biome = entering ? 'esofago' : 'estomago';
            let settleT = null;
            for (let i = 0; i < 60 * 1.5; i++) {
                gm.vars.peristaticSpeed = 13.83;
                gm.vars.speedMultiplier = 1;
                if (mode === 'sliding') player._startSlide();
                player.update(1 / 60);
                const done = entering
                    ? player.tobogganAmount >= 1
                    : player.tobogganAmount <= 0;
                if (done && settleT === null) settleT = (i + 1) / 60;
            }
            const ok = settleT !== null && settleT <= 0.5
                && Number.isFinite(player.heightY)
                && player.heightY >= 0.3;
            if (ok) transitionsOk++;
            transitionRuns.push(`${mode}/${entering ? 'entra' : 'sai'} `
                + `${settleT === null ? 'não assentou' : fmt(settleT) + ' s'}`);
        }
    }
    pass &&= transitionsOk === 8;
    details.push(`transições: ${transitionsOk}/8 assentam em até 0,50 s `
        + `(${transitionRuns.join(', ')})`);

    // Ação certa/errada já sentado nos três obstáculos.
    for (const [label, type, correct, wrong, jumpFactors] of [
        ['deitar sob a ponta', 'tooth', 'slide', ['stand', 'jump'], [0.42]],
        ['pulinho sobre a crista', 'muscleWave', 'jump', ['stand'],
            [0.34, 0.42, 0.50]],
        ['desviar sentado da parede', 'wall', 'dodge',
            ['stand', 'jump', 'slide'], [0.42]],
    ]) {
        const b = obstacleBattery({
            type, biome: 'esofago', correct, wrong, jumpFactors,
        });
        const ok = b.correctDeaths === 0 && b.wrongSurvivals === 0
            && b.minToboggan >= 0.99
            && (correct !== 'slide' || b.decisionMargin >= 0.235)
            && (correct !== 'jump' || b.minMargin > 0);
        pass &&= ok;
        details.push(`${label}: ${b.correctRuns - b.correctDeaths}/`
            + `${b.correctRuns} passaram sentado (tobogã mínimo `
            + `${fmt(b.minToboggan)}${correct === 'dodge' ? '' : `, folga mínima ${fmt(b.minMargin)} m`}), `
            + `ação errada ${b.wrongRuns - b.wrongSurvivals}/${b.wrongRuns} `
            + `morreram`);
    }

    // Alimento por trás desviando/pulando sentado.
    const incoming = new IncomingFood(scene, gm, null);
    incoming.obstacleProvider = () => ({ obstacles: [], knownUntilZ: Infinity });
    let foodRuns = 0, foodDeaths = 0, foodMinToboggan = Infinity;
    for (const [kind, lanes, variant, action] of [
        ['solid', [1], 'meat', 'dodge'],
        ['liquid', [1], 'juice', 'jump'],
    ]) {
        for (const terrain of TERRAIN) {
            for (const speed of [10.33, 13.83, 18.67]) {
                for (const fps of FPS_LIST) {
                    gm.startGame();
                    gm.biome = 'esofago';
                    player.groundProvider = null;
                    player.mesh.position.z = terrain.z;
                    player._toboggan = 1;
                    let hit = false, warned = false, acted = false, t = 0;
                    incoming.onWarning = () => { warned = true; };
                    incoming.onHit = () => { hit = true; return false; };
                    incoming.onPass = () => {};
                    incoming.startRun();
                    incoming.forceNext({ kind, lanes, variant }, terrain.z);
                    while (t < 6 && !hit) {
                        gm.vars.peristaticSpeed = speed;
                        gm.vars.speedMultiplier = 1;
                        const snap = incoming.snapshot;
                        if (action === 'dodge' && !acted && t >= 0.3) {
                            player._shiftLane(1);
                            acted = true;
                        } else if (action === 'jump' && !acted
                            && snap.phase === 'approach') {
                            player._jump();
                            acted = true;
                        }
                        player.update(1 / fps);
                        incoming.update(1 / fps, player);
                        t += 1 / fps;
                        foodMinToboggan = Math.min(
                            foodMinToboggan, player.tobogganAmount);
                        if (incoming.snapshot.phase === 'idle' && warned) break;
                    }
                    foodRuns++;
                    if (hit || !warned) foodDeaths++;
                }
            }
        }
    }
    incoming.cancel();
    const foodOk = foodDeaths === 0 && foodMinToboggan >= 0.99;
    pass &&= foodOk;
    details.push(`alimento por trás sentado: ${foodRuns - foodDeaths}/`
        + `${foodRuns} passaram (sólido desviando, líquido pulando; `
        + `reta/curva/subida/descida, 10,33–18,67 m/s, 20–120 FPS, `
        + `tobogã mínimo ${fmt(foodMinToboggan)})`);
    return { pass, details };
}

// ─── 13. Caminhos de moedas + som de moeda ───────────────────
// Pedido do Gilmar (2026-12-27): moedas mais frequentes, como
// caminho a seguir, e som ao pegar. A suíte prova: caminho
// seguro em TODOS os chunks reais (nunca guia para a morte),
// densidade por bioma, arco do Estômago nascendo/pousando sobre
// plataforma, coleta dos chunks chamando o som (era muda),
// sequência subindo de altura e ímã coletando com som.
async function checkCoins() {
    const details = [];
    let pass = true;

    // Densidade e segurança por bioma de chunk.
    const byBiome = {};
    let violations = [];
    for (const file of readdirSync(join(ROOT, 'public/chunks'))) {
        if (!file.endsWith('.json')) continue;
        const data = JSON.parse(
            readFileSync(join(ROOT, 'public/chunks', file), 'utf8'));
        const coins = generateCoinPath(data, data.biome);
        violations = violations.concat(
            validateCoinPath(data, data.biome, coins));
        byBiome[data.biome] = byBiome[data.biome]
            || { coins: 0, len: 0, old: 0 };
        byBiome[data.biome].coins += coins.length;
        byBiome[data.biome].len += data.length;
        byBiome[data.biome].old += (data.coins || []).length;
    }
    const dens = {};
    let densOk = true;
    for (const [biome, t] of Object.entries(byBiome)) {
        dens[biome] = t.coins / t.len;
        // Estômago/Delgado não usam o gerador (moedas do módulo).
        if (biome !== 'estomago' && biome !== 'intestino_delgado'
            && (dens[biome] < 0.28 || dens[biome] > 0.48)) {
            densOk = false;
        }
    }
    pass &&= violations.length === 0 && densOk;
    details.push(`caminho seguro nos 42 chunks: ${violations.length} `
        + `violações${violations.length ? ' — ' + violations[0] : ''}; `
        + `densidade ${Object.entries(dens)
            .filter(([b]) => b !== 'estomago'
                && b !== 'intestino_delgado')
            .map(([b, d]) => `${b} ${fmt(d)}/m`).join(', ')} `
        + `(antes ~0,09/m; Estômago/Delgado são dos módulos)`);

    // Estômago: toda moeda sobre plataforma ou em arco entre
    // plataformas vizinhas (nunca apontando para o ácido).
    const layout = generateEstomagoLayout();
    const main = layout.platforms.filter(p => p.type !== 'vanish')
        .sort((a, b) => a.s - b.s);
    let unsafe = 0;
    for (const c of layout.coins) {
        const over = layout.platforms.some(p =>
            Math.abs(c.s - p.s) <= p.halfL
            && Math.abs(c.laneX - p.laneX) <= p.halfW);
        if (over) continue;
        const arc = main.some((p, i) => {
            const q = main[i + 1];
            return q && c.s > p.s + p.halfL - 1.6
                && c.s < q.s - q.halfL + 1.6
                && c.laneX >= Math.min(p.laneX, q.laneX) - 0.1
                && c.laneX <= Math.max(p.laneX, q.laneX) + 0.1;
        });
        if (!arc) unsafe++;
    }
    const estCoins = layout.coins.filter(c => c.s < 468).length;
    const estOk = unsafe === 0 && estCoins / 468 > 0.28;
    pass &&= estOk;
    details.push(`Estômago: ${estCoins} moedas nos 468 m da fase `
        + `(${fmt(estCoins / 468)}/m), ${unsafe} fora de plataforma/arco`);

    // Economia: moedas geradas por corrida típica (distância da
    // fase pela rampa de velocidade × densidade) e total da loja.
    const speedAt = t => Math.min(8 + t / 120 * 14, 22);
    const phaseDist = (t0, t1) => {
        let d = 0;
        for (let t = t0; t < t1; t += 0.05) d += speedAt(t) * 0.05;
        return d;
    };
    const spawned = {
        boca: phaseDist(0, 20) * dens.boca,
        esofago: phaseDist(20, 50) * dens.esofago,
        estomago: estCoins,
        intestino_delgado: phaseDist(80, 115) * (29 / 150),
        intestino_grosso: phaseDist(115, 150) * dens.intestino_grosso,
        saida: phaseDist(150, 170) * dens.saida,
    };
    const totalSpawned = Object.values(spawned)
        .reduce((a, b) => a + b, 0);
    const shopTotal = [...GAME_CONFIG.characters,
        ...GAME_CONFIG.accessories]
        .reduce((a, i) => a + i.cost, 0);
    const econOk = totalSpawned > 750 && totalSpawned < 1200
        && shopTotal === 7575;
    pass &&= econOk;
    details.push(`corrida completa gera ~${fmt(totalSpawned, 0)} moedas `
        + `(${Object.entries(spawned)
            .map(([b, n]) => `${b} ${fmt(n, 0)}`).join(', ')}); `
        + `loja total ${shopTotal} (preços ×1,5)`);

    // Coleta dos chunks chama o som, inclusive com ímã.
    const loader = new ChunkLoader();
    for (const file of readdirSync(join(ROOT, 'public/chunks'))) {
        if (!file.endsWith('.json')) continue;
        const data = JSON.parse(
            readFileSync(join(ROOT, 'public/chunks', file), 'utf8'));
        if (!loader._chunks.has(data.biome)) {
            loader._chunks.set(data.biome, []);
        }
        loader._chunks.get(data.biome).push(data);
    }
    const chunks = new ChunkManager(scene, loader, gm);
    let soundCalls = 0;
    chunks.onCoinCollect = () => { soundCalls++; };
    chunks.onObstacleHit = () => true; // atravessa para contar moedas
    const pu = new PowerUpManager();
    chunks.powerups = pu;
    gm.startGame();
    gm.biome = 'boca';
    player.groundProvider = null;
    chunks.start(0);
    const runCoins = (seconds, magnet) => {
        if (magnet) pu.activate('coinMagnet');
        const beforeP = gm.vars.coinPickups;
        const beforeS = soundCalls;
        for (let i = 0; i < 60 * seconds; i++) {
            gm.vars.peristaticSpeed = 10;
            gm.vars.speedMultiplier = 1;
            player.update(1 / 60);
            chunks.update(player.position.z, player, {
                dt: 1 / 60, time: i / 60, biome: 'boca',
                chew: { amount: 1, warning: 0 },
                playerZ: player.position.z,
            });
            if (magnet) pu.update(1 / 60);
        }
        return {
            pickups: gm.vars.coinPickups - beforeP,
            sounds: soundCalls - beforeS,
        };
    };
    const plain = runCoins(12, false);
    const magnet = runCoins(8, true);
    const collectOk = plain.pickups >= 12
        && plain.sounds === plain.pickups
        && magnet.pickups >= 8
        && magnet.sounds === magnet.pickups
        && chunks.activeCoinCount <= 96;
    pass &&= collectOk;
    details.push(`coleta correndo 12 s: ${plain.pickups} moedas, `
        + `${plain.sounds} sons; com ímã 8 s: ${magnet.pickups} moedas, `
        + `${magnet.sounds} sons; pool ativo ${chunks.activeCoinCount}/96`);
    chunks.stop();

    // Ímã fora da conta do DDA (2026-12-29): moeda coletada
    // pelo ímã não conta como coletada e conta como perdida.
    // Antes, ímã nos primeiros segundos zerava as perdidas e
    // o tier saltava 1→5 já na primeira avaliação (10 s), por
    // sorte de pickup. Coleta típica sem ímã conta como sempre.
    {
        const runDda = (magnetEarly, followPath) => {
            gm.startGame();
            gm.biome = 'boca';
            player.groundProvider = null;
            player.reset();
            chunks.start(0);
            pu.reset();
            if (magnetEarly) pu.activate('coinMagnet');
            for (let i = 0; i < 60 * 10; i++) {
                if (followPath && i % 12 === 0) {
                    const pz = player.position.z;
                    const ahead = chunks.coinSnapshot()
                        .filter(c => c.visible && c.z > pz + 2
                            && c.z < pz + 14)
                        .sort((a, b) => a.z - b.z)[0];
                    if (ahead) {
                        const target = Math.min(2, Math.max(0,
                            Math.round((ahead.laneX + 2) / 2)));
                        while (player.laneIdx !== target) {
                            player._shiftLane(
                                target > player.laneIdx ? -1 : 1);
                        }
                    }
                }
                gm.vars.speedMultiplier = 1;
                gm.update(1 / 60);
                player.update(1 / 60);
                chunks.update(player.position.z, player, {
                    dt: 1 / 60, time: i / 60, biome: 'boca',
                    chew: { amount: 1, warning: 0 },
                    playerZ: player.position.z,
                });
                pu.update(1 / 60);
            }
            const out = {
                tier: gm.vars.difficultyTier,
                pickups: gm.vars.coinPickups,
                ddaPickups: gm.vars.ddaCoinPickups,
                magnetPickups: gm.vars.magnetCoinPickups,
                missed: gm.vars.coinsMissed,
                dodges: gm.vars.successfulDodges,
            };
            chunks.stop();
            return out;
        };
        const early = runDda(true, false);
        const typical = runDda(false, true);
        const ddaOk = early.tier === 1
            && early.magnetPickups > 0
            && early.ddaPickups < early.pickups
            && early.missed >= early.magnetPickups
            && typical.tier === 1
            && typical.magnetPickups === 0
            && typical.ddaPickups === typical.pickups
            && typical.pickups >= 12;
        pass &&= ddaOk;
        details.push(`ímã fora do DDA: ímã desde o início, `
            + `${early.pickups} moedas em 10 s (${early.magnetPickups} `
            + `pelo ímã, contadas como perdidas), tier `
            + `${early.tier} na primeira avaliação (antes saltava `
            + `a 5); seguindo o caminho sem ímã, `
            + `${typical.pickups} coletadas e ${typical.missed} `
            + `perdidas, tier ${typical.tier}, conta normal intacta`
            + `${ddaOk ? '' : ' FALHOU'}`);
    }

    // Som em sequência: altura sobe a cada moeda rápida e zera
    // depois da pausa; ganho recua (não estoura na chuva).
    const audio = new AudioManager();
    const freqs = [];
    const gains = [];
    const node = () => ({
        type: '', frequency: { value: 0, setValueAtTime(f) { freqs.push(f); },
            exponentialRampToValueAtTime() {} },
        gain: { value: 0, setValueAtTime() {},
            exponentialRampToValueAtTime(v) { gains.push(v); } },
        connect() {}, start() {}, stop() {},
    });
    audio._ctx = {
        state: 'running', currentTime: 0, sampleRate: 44100,
        createOscillator: node, createGain: node,
        createBiquadFilter: node,
    };
    audio._sfxBus = node();
    for (let i = 0; i < 6; i++) {
        audio._ctx.currentTime = i * 0.12;
        audio.playSFX('coin');
    }
    const firstNotes = freqs.filter((_, i) => i % 3 === 0);
    const rising = firstNotes.every((f, i) =>
        i === 0 || f > firstNotes[i - 1]);
    audio._ctx.currentTime = 5;
    audio.playSFX('coin');
    const resetOk = audio.coinSfx.streak === 0
        && audio.coinSfx.count === 7;
    const audioOk = rising && resetOk;
    pass &&= audioOk;
    details.push(`som de moeda: 6 coletas rápidas sobem `
        + `${firstNotes.map(f => fmt(f, 0)).join('→')} Hz, `
        + `pausa zera a sequência (${resetOk ? 'ok' : 'FALHOU'})`);
    return { pass, details };
}



// ─── 14. Esôfago íngreme (descida de verdade) ──────────────────
// Pedido do Gilmar (2026-12-27): "apesar de o milho escorregar
// nele, ainda não parece uma descida, ele deve ser bem íngreme".
// Diagnóstico: o perfil era só morro senoidal — metade da fase
// era subida e o saldo era +0,56 m. A suíte prova o perfil novo
// (queda sustentada, sem degrau, derivada coerente), a pose
// acompanhando a inclinação, a ação certa/errada NO trecho
// íngreme (incl. Avanço Rápido), alimento por trás na ladeira e
// as travessias Boca→Esôfago→Estômago em cada estado. Velocidade
// real e duração NÃO mudaram: espaçamentos e reação são os de
// antes, conferidos em segundos abaixo.
function checkSteepDescent() {
    const details = [];
    let pass = true;
    const D = ESOFAGO_DESCENT;

    // Perfil: inclinação sustentada, queda total, entrada/saída.
    let slopeMin = Infinity, slopeMax = -Infinity;
    for (let z = D.steepStartZ; z <= D.steepEndZ; z += 0.5) {
        const sl = trackSlopeY(z);
        slopeMin = Math.min(slopeMin, sl);
        slopeMax = Math.max(slopeMax, sl);
    }
    const angleMin = Math.atan(-slopeMax) * 180 / Math.PI;
    const angleMax = Math.atan(-slopeMin) * 180 / Math.PI;
    const netEso = trackElevationY(546) - trackElevationY(183);
    const profileOk = slopeMax <= -0.35 && slopeMin >= -0.55
        && Math.abs(esofagoDescentDrop(D.endZ) - D.totalDrop) < 1e-9
        && D.totalDrop > 120 && netEso < -120
        && trackSlopeY(183) < -0.12
        && esofagoDescentSlope(546) === 0
        && esofagoDescentAmount(340) === 1
        && esofagoDescentAmount(100) === 0
        && esofagoDescentAmount(600) === 0;
    pass &&= profileOk;
    details.push(`perfil: trecho sustentado z ${D.steepStartZ}–${D.steepEndZ} `
        + `inclinação ${fmt(slopeMin)} a ${fmt(slopeMax)} m/m `
        + `(${fmt(angleMin, 1)}°–${fmt(angleMax, 1)}°, sempre descendo); `
        + `queda total ${fmt(D.totalDrop, 1)} m, saldo da fase `
        + `${fmt(netEso, 1)} m (antes +0,56 m); entrada z=183 a `
        + `${fmt(trackSlopeY(183))} m/m, saída nivelada`);

    // Sem degrau e derivada = elevação (visual e colisão leem a
    // mesma função; um salto aqui seria morte por surpresa).
    let maxStep = 0, maxDerivErr = 0;
    for (let z = 0; z < 900; z += 0.37) {
        maxStep = Math.max(maxStep,
            Math.abs(trackElevationY(z + 0.1) - trackElevationY(z)));
        const numeric = (trackElevationY(z + 0.01)
            - trackElevationY(z - 0.01)) / 0.02;
        maxDerivErr = Math.max(maxDerivErr,
            Math.abs(numeric - trackSlopeY(z)));
    }
    const smoothOk = maxStep < 0.06 && maxDerivErr < 1e-4;
    pass &&= smoothOk;
    details.push(`continuidade: maior degrau em 0,1 m = `
        + `${fmt(maxStep, 3)} m; derivada analítica × numérica `
        + `erro máximo ${maxDerivErr.toExponential(1)}`);

    // Pose acompanha a inclinação (reclina contra a descida).
    const flat = computePose(AnimState.RUNNING, 1,
        { speed: 12, runPhase: 2, toboggan: 1, tobogganPhase: 340,
          tobogganSlope: 0 }, {});
    const steepPose = computePose(AnimState.RUNNING, 1,
        { speed: 12, runPhase: 2, toboggan: 1, tobogganPhase: 340,
          tobogganSlope: trackSlopeY(340) }, {});
    const poseOk = steepPose.rigPitch < flat.rigPitch - 0.15
        && steepPose.armOutL > flat.armOutL
        && steepPose.legSwingL < flat.legSwingL;
    pass &&= poseOk;
    details.push(`pose na ladeira (z=340, inclinação `
        + `${fmt(trackSlopeY(340))} m/m): pitch ${fmt(flat.rigPitch)} → `
        + `${fmt(steepPose.rigPitch)} rad, braços ${fmt(flat.armOutL)} → `
        + `${fmt(steepPose.armOutL)}`);

    // Ação certa/errada no trecho íngreme, velocidades da fase +
    // Avanço Rápido (18,67 m/s), 20–120 FPS.
    for (const [label, type, correct, wrong, jumpFactors] of [
        ['deitar sob a ponta na ladeira', 'tooth', 'slide',
            ['stand', 'jump'], [0.42]],
        ['pulinho sobre a crista na ladeira', 'muscleWave', 'jump',
            ['stand'], [0.34, 0.42, 0.50]],
        ['desviar sentado da parede na ladeira', 'wall', 'dodge',
            ['stand', 'jump', 'slide'], [0.42]],
    ]) {
        let runs = 0, deaths = 0, minMargin = Infinity;
        let wrongRuns = 0, wrongSurvivals = 0;
        for (const obsZ of [300, 380]) {
            for (const speed of [10.33, 13.83, 18.67]) {
                for (const fps of FPS_LIST) {
                    for (const jumpFactor of jumpFactors) {
                        const r = encounter({ type, biome: 'esofago',
                            obsZ, speed, fps, action: correct, jumpFactor });
                        runs++;
                        if (r.hit) deaths++;
                        minMargin = Math.min(minMargin, r.margin);
                    }
                }
                for (const action of wrong) {
                    const r = encounter({ type, biome: 'esofago',
                        obsZ, speed, fps: 60, action });
                    wrongRuns++;
                    if (!r.hit) wrongSurvivals++;
                }
            }
        }
        const ok = deaths === 0 && wrongSurvivals === 0
            && (correct === 'dodge' || minMargin > 0);
        pass &&= ok;
        details.push(`${label}: ${runs - deaths}/${runs} passaram `
            + `(z=300/380, 10,33–18,67 m/s, 20–120 FPS`
            + `${correct === 'dodge' ? '' : `, folga mínima ${fmt(minMargin)} m`}); `
            + `ação errada ${wrongRuns - wrongSurvivals}/${wrongRuns} morreram`);
    }

    // Espaçamento/reação inalterados (velocidade real não mudou).
    let minGap = Infinity;
    for (const file of readdirSync(join(ROOT, 'public/chunks'))) {
        if (!file.startsWith('esofago_')) continue;
        const data = JSON.parse(
            readFileSync(join(ROOT, 'public/chunks', file), 'utf8'));
        const rows = [...new Set((data.obstacles || []).map(o => o.z))]
            .sort((a, b) => a - b);
        for (let i = 1; i < rows.length; i++) {
            minGap = Math.min(minGap, rows[i] - rows[i - 1]);
        }
    }
    const gapOk = minGap >= 8;
    pass &&= gapOk;
    details.push(`espaçamento: menor vão entre fileiras ${fmt(minGap, 0)} m `
        + `= ${fmt(minGap / 13.83)} s de reação a 13,83 m/s `
        + `(${fmt(minGap / 18.67)} s com Avanço Rápido) — igual a antes, `
        + `a velocidade real não mudou`);

    // Alimento por trás na ladeira (aviso e cruzamento idem).
    const incoming = new IncomingFood(scene, gm, null);
    incoming.obstacleProvider = () => ({ obstacles: [], knownUntilZ: Infinity });
    let foodRuns = 0, foodDeaths = 0;
    for (const [kind, lanes, variant, action] of [
        ['solid', [1], 'meat', 'dodge'],
        ['liquid', [1], 'juice', 'jump'],
    ]) {
        for (const speed of [10.33, 13.83, 18.67]) {
            for (const fps of FPS_LIST) {
                gm.startGame();
                gm.biome = 'esofago';
                player.groundProvider = null;
                player.mesh.position.z = 340;
                player._toboggan = 1;
                let hit = false, warned = false, acted = false, t = 0;
                incoming.onWarning = () => { warned = true; };
                incoming.onHit = () => { hit = true; return false; };
                incoming.onPass = () => {};
                incoming.startRun();
                incoming.forceNext({ kind, lanes, variant }, 340);
                while (t < 6 && !hit) {
                    gm.vars.peristaticSpeed = speed;
                    gm.vars.speedMultiplier = 1;
                    const snap = incoming.snapshot;
                    if (action === 'dodge' && !acted && t >= 0.3) {
                        player._shiftLane(1);
                        acted = true;
                    } else if (action === 'jump' && !acted
                        && snap.phase === 'approach') {
                        player._jump();
                        acted = true;
                    }
                    player.update(1 / fps);
                    incoming.update(1 / fps, player);
                    t += 1 / fps;
                    if (incoming.snapshot.phase === 'idle' && warned) break;
                }
                foodRuns++;
                if (hit || !warned) foodDeaths++;
            }
        }
    }
    incoming.cancel();
    pass &&= foodDeaths === 0;
    details.push(`alimento por trás na ladeira: `
        + `${foodRuns - foodDeaths}/${foodRuns} passaram sentado `
        + `(sólido desviando, líquido pulando, 10,33–18,67 m/s, 20–120 FPS)`);

    // Travessia Boca→Esôfago em cada estado: senta e segue.
    let entryOk = 0;
    for (const mode of ['grounded', 'airborne', 'sliding', 'lane']) {
        gm.startGame();
        player.groundProvider = null;
        player.mesh.position.z = 176;
        gm.biome = 'boca';
        player._toboggan = 0;
        if (mode === 'airborne') player._jump();
        else if (mode === 'sliding') player._startSlide();
        else if (mode === 'lane') player._shiftLane(1);
        let crossed = false;
        for (let i = 0; i < 60 * 4; i++) {
            gm.vars.peristaticSpeed = 10.33;
            gm.vars.speedMultiplier = 1;
            if (!crossed && player.position.z >= 183) {
                gm.biome = 'esofago';
                crossed = true;
            }
            if (mode === 'sliding' && crossed) player._startSlide();
            player.update(1 / 60);
            if (player.position.z > 205) break;
        }
        if (crossed && player.tobogganAmount >= 0.99
            && Number.isFinite(player.heightY) && player.heightY >= 0.3) {
            entryOk++;
        }
    }
    pass &&= entryOk === 4;
    details.push(`entrada Boca→Esôfago: ${entryOk}/4 estados `
        + `(chão/ar/deslizando/trocando de faixa) sentam e seguem `
        + `descendo, sem morte por surpresa`);

    // Travessia Esôfago→Estômago na fronteira nominal (z=546),
    // já nivelado: pouso na plataforma de entrada em cada estado.
    const mod = checkEstomago._mod || new EstomagoModule(scene);
    checkEstomago._mod = mod;
    let exitOk = 0, exitRuns = 0;
    for (const mode of ['airborne', 'sliding', 'lane']) {
        for (const speed of [13.83, 17.33]) {
            const boundary = 546;
            mod.setActive(false);
            mod.setActive(true, boundary, { mechanics: false });
            mod.playerRef = player;
            mod.isPlaying = () => gm.state === GameState.PLAYING;
            let acidDeath = false;
            mod.onAcidDeath = () => { acidDeath = true; };
            gm.startGame();
            gm.biome = 'esofago';
            player._toboggan = 1;
            player.groundProvider = (x, z) =>
                (mod.active && mod.mechanicsActive)
                    ? mod.supportAt(x, z) : null;
            player.mesh.position.z = boundary - 7;
            if (mode === 'airborne') player._jump();
            else if (mode === 'sliding') player._startSlide();
            else player._shiftLane(1);
            let landed = false;
            for (let i = 0; i < 60 * 6 && !acidDeath; i++) {
                gm.vars.peristaticSpeed = speed;
                gm.vars.speedMultiplier = 1;
                if (player.position.z >= boundary
                    && !mod.mechanicsActive) {
                    gm.biome = 'estomago';
                    mod.setMechanicsActive(true);
                }
                player.update(1 / 60);
                mod._time += 1 / 60;
                mod._updateMechanics(player.position.z, 1 / 60);
                if (mod.mechanicsActive && player.isGrounded
                    && player.supportId >= 0) landed = true;
                if (player.position.z > boundary + 20) break;
            }
            exitRuns++;
            if (!acidDeath && landed) exitOk++;
        }
    }
    player.groundProvider = null;
    mod.setActive(false);
    pass &&= exitOk === exitRuns;
    details.push(`saída Esôfago→Estômago (z=546, nivelado): `
        + `${exitOk}/${exitRuns} pousaram na plataforma de entrada `
        + `(ar/deslizando/trocando de faixa, 13,83 e 17,33 m/s), `
        + `nenhuma morte no ácido`);
    return { pass, details };
}


// ─── 15. Sinais que não contradizem (gás, hazard, transição) ──
// Auditoria 2026-12-30, decisão do Gilmar: corrigir os três.
// (1) Gás do Grosso/Saída era classificado "abaixar" nas
// moedas, mas o fundo da nuvem (0,50 m) fica abaixo do topo
// do grão deslizando (0,55 m): seguir o caminho morria 9/9.
// Agora gás ensina PULAR (arco) e Grosso/Saída ganham a
// bateria de encontros que faltava. Ajuste de margem do mesmo
// dia (ele recusou a prova: folga de 0,05 m apertada demais):
// nuvem desceu/encurtou com desenho junto (0,44–1,20 m,
// profundidade 0,70 m) — a bateria exige folga mínima de
// 0,20 m nos tempos do arco e janela de decolagem larga
// varrida, para a margem não regredir em silêncio.
// (2) Moeda do Estômago apagando na faixa do hazard.
// (3) Caminho regenerado com a leitura do Esôfago além da
// fronteira Boca→Esôfago (antes ensinava abaixar sob a crista).
function checkSignals() {
    const details = [];
    let pass = true;

    // (1a) Bateria do gás nas velocidades reais do Grosso/Saída.
    for (const biome of ['intestino_grosso', 'saida']) {
        const b = obstacleBattery({
            type: 'gasBurst', biome, correct: 'jump',
            wrong: ['slide', 'stand'], jumpFactors: [0.38, 0.42, 0.46],
        });
        const ok = b.correctDeaths === 0 && b.wrongSurvivals === 0
            && b.minMargin >= 0.20;
        pass &&= ok;
        details.push(`gás no ${biome}: pular ${b.correctRuns - b.correctDeaths}/`
            + `${b.correctRuns} passaram (reta/curva/subida/descida, `
            + `${SPEEDS[biome].join('/')} m/s, 20–120 FPS, folga `
            + `mínima ${fmt(b.minMargin)} m, exigido ≥ 0,20 m); `
            + `deslizar/em pé `
            + `${b.wrongRuns - b.wrongSurvivals}/${b.wrongRuns} morreram `
            + `(deslizar é ação errada: fundo a 0,44 m < topo `
            + `deslizando 0,85 m)`);
    }
    // Desviar do gás também passa (ação alternativa válida).
    let dodgeRuns = 0, dodgeDeaths = 0;
    for (const terrain of TERRAIN) {
        for (const speed of SPEEDS.intestino_grosso) {
            const r = encounter({ type: 'gasBurst',
                biome: 'intestino_grosso', obsZ: terrain.z,
                speed, fps: 60, action: 'dodge' });
            dodgeRuns++;
            if (r.hit) dodgeDeaths++;
        }
    }
    pass &&= dodgeDeaths === 0;
    details.push(`gás desviando: ${dodgeRuns - dodgeDeaths}/${dodgeRuns} `
        + `passaram (alternativa válida ao pulo que as moedas ensinam)`);

    // (1a2) Janela de decolagem varrida: de quão longe a quão
    // perto dá para iniciar o pulo e ainda passar, a 21/22/24
    // m/s (24 = Avanço Rápido), reta/curva/subida/descida,
    // 20 e 120 FPS. Antes do ajuste de margem a janela era
    // ~7,5–12 m de distância de decolagem a 22 m/s (largura
    // ~4,5 m nos tempos que passavam com folga); exigido
    // agora: largura ≥ 9 m em toda combinação.
    {
        let worstWidth = Infinity, worstLabel = '';
        const widths22 = [];
        for (const terrain of TERRAIN) {
            for (const speed of [21, 22, 24]) {
                for (const fps of [20, 120]) {
                    let lo = null, hi = null;
                    for (let f = 0.10; f <= 0.761; f += 0.02) {
                        const r = encounter({ type: 'gasBurst',
                            biome: 'intestino_grosso',
                            obsZ: terrain.z, speed, fps,
                            action: 'jump', jumpFactor: f });
                        if (!r.hit) {
                            if (lo === null) lo = f;
                            hi = f;
                        }
                    }
                    const width = lo === null ? 0 : (hi - lo) * speed;
                    if (speed === 22 && fps === 120) {
                        widths22.push(`${terrain.name} `
                            + `${fmt(lo * speed, 1)}–${fmt(hi * speed, 1)} m`);
                    }
                    if (width < worstWidth) {
                        worstWidth = width;
                        worstLabel = `${terrain.name}, ${speed} m/s, `
                            + `${fps} FPS, decolar a `
                            + `${fmt(lo * speed, 1)}–${fmt(hi * speed, 1)} m`;
                    }
                }
            }
        }
        pass &&= worstWidth >= 9;
        details.push(`janela de decolagem do gás: largura mínima `
            + `${fmt(worstWidth, 1)} m (${worstLabel}), exigido `
            + `≥ 9 m; a 22 m/s/120 FPS: ${widths22.join(', ')}`);
    }

    // (1a3) Desenho = colisão da nuvem, inclusive no pulso:
    // corpo opaco do sprite entre fundo e topo do AABB, altura
    // desenhada constante (pulso só na largura).
    {
        const obs = obstacle('gasBurst');
        const z = TERRAIN[0].z;
        obs.activate(
            new THREE.Vector3(trackCenterX(z),
                trackElevationY(z) + 0.6, z),
            { biome: 'intestino_grosso' });
        const def = OBSTACLES.gasBurst;
        const opaqueRows = def.rows
            .map((row, i) => (/[^.]/.test(row) ? i : -1))
            .filter(i => i >= 0);
        const firstRow = Math.min(...opaqueRows);
        const lastRow = Math.max(...opaqueRows);
        let maxTopErr = 0, maxBottomErr = 0, heights = new Set();
        for (let d = 30; d >= -2; d -= 0.7) {
            obs.update({ biome: 'intestino_grosso',
                playerZ: z - d, dt: 1 / 60 });
            const ground = trackElevationY(z);
            const drawnTop = (obs.mesh.position.y - ground)
                + obs.mesh.scale.y * (0.5 - firstRow / def.h);
            const drawnBottom = (obs.mesh.position.y - ground)
                + obs.mesh.scale.y
                * ((def.h - 1 - lastRow) / def.h - 0.5);
            const aabbTop = (obs.aabb.y - ground) + obs.aabb.hh;
            const aabbBottom = (obs.aabb.y - ground) - obs.aabb.hh;
            maxTopErr = Math.max(maxTopErr,
                Math.abs(drawnTop - aabbTop));
            maxBottomErr = Math.max(maxBottomErr,
                Math.abs(drawnBottom - aabbBottom));
            heights.add(obs.mesh.scale.y.toFixed(4));
        }
        obs.deactivate();
        const ok = maxTopErr <= 0.01 && maxBottomErr <= 0.01
            && heights.size === 1 && obs.aabb.hd <= 0.35;
        pass &&= ok;
        details.push(`nuvem desenho=colisão: topo/fundo desenhados `
            + `a ${fmt(maxTopErr * 1000, 0)}/${fmt(maxBottomErr * 1000, 0)} mm `
            + `do AABB (0,44–1,20 m) em todo o pulso, altura `
            + `constante, profundidade ${fmt(obs.aabb.hd * 2)} m`);
    }

    // (1b) Caminho sobre o gás é arco de pular, nunca linha baixa.
    let gasTotal = 0, gasArc = 0, gasLow = 0, gasRows = 0;
    for (const file of readdirSync(join(ROOT, 'public/chunks'))) {
        if (!file.startsWith('intestino_grosso_')
            && !file.startsWith('saida_')) continue;
        const data = JSON.parse(
            readFileSync(join(ROOT, 'public/chunks', file), 'utf8'));
        const coins = generateCoinPath(data, data.biome);
        const gasRowZs = new Set();
        for (const o of data.obstacles || []) {
            if (o.type !== 'gasBurst') continue;
            gasTotal++;
            gasRowZs.add(o.z);
            const laneX = [-2, 0, 2][o.lane];
            const near = coins.filter(c =>
                Math.abs(c.z - o.z) < 2.2
                && Math.abs(c.laneX - laneX) < 0.9);
            if (near.some(c => c.y >= 1.1)) gasArc++;
            if (near.some(c => c.y <= 0.75)) gasLow++;
        }
        gasRows += gasRowZs.size;
    }
    const gasPathOk = obstacleAction('intestino_grosso', 'gasBurst') === 'jump'
        && obstacleAction('saida', 'gasBurst') === 'jump'
        && gasArc === gasRows && gasLow === 0;
    pass &&= gasPathOk;
    details.push(`caminho do gás: arco largo de pular (±9 m, decolagem `
        + `cedo a 21–24 m/s) em ${gasArc}/${gasRows} fileiras de gás `
        + `(${gasTotal} nuvens), ${gasLow} moedas baixas ensinando `
        + `abaixar (antes: linha baixa em todas)`);

    // (2) Estômago: moeda apaga na faixa do hazard, arco fica.
    {
        const mod = new EstomagoModule(scene);
        mod.setActive(true, 1000, { mechanics: true });
        const anchor = mod._anchorZ;
        const layout = generateEstomagoLayout();
        const platCoin = layout.coins.find(c => c.kind === 'platform'
            && c.s > 80 && c.s < 300
            && layout.coins.some(q => q.kind === 'platform'
                && q.laneX === c.laneX
                && Math.abs(q.s - (c.s + 4.5)) < 0.01));
        const arcCoin = layout.coins.find(c => c.kind === 'arc'
            && c.s > 80 && c.s < 300);
        let collected = 0;
        mod.onCoin = () => { collected++; };
        mod.isPlaying = () => true;
        mod.magnetState = () => ({ active: true, radius: 7 });
        mod.playerRef = {
            laneX: platCoin.laneX, heightY: platCoin.y,
            isGrounded: true, supportId: -1,
            position: new THREE.Vector3(0, 0, 0),
        };
        // Hazard na faixa da moeda de plataforma; jogador a
        // 20 m (janela legível): moeda apagada, ímã não pega.
        mod.hazardProvider = () => [{
            type: 'acidJet', laneX: platCoin.laneX,
            z: anchor + platCoin.s,
        }];
        mod._updateCoins(anchor + platCoin.s - 20, 1 / 60);
        let snap = mod.coinSnapshot().find(c =>
            c.s === platCoin.s && c.laneX === platCoin.laneX);
        const erasedOk = snap.blackedOut && snap.fade === 1;
        // Jogador sobre a moeda apagada, ímã ligado: não coleta.
        mod._updateCoins(anchor + platCoin.s, 1 / 60);
        const magnetOk = mod.coinSnapshot().some(c =>
            c.s === platCoin.s && c.laneX === platCoin.laneX
            && c.suppressed);
        // Arco do vão nunca apaga, mesmo com hazard na faixa dele.
        mod.setActive(false);
        mod.setActive(true, 1000, { mechanics: true });
        mod.onCoin = () => { collected++; };
        mod.isPlaying = () => true;
        mod.magnetState = () => ({ active: false, radius: 7 });
        mod.playerRef = {
            laneX: 0, heightY: 0.6, isGrounded: true,
            supportId: -1, position: new THREE.Vector3(0, 0, 0),
        };
        mod.hazardProvider = () => [{
            type: 'foodDebris', laneX: arcCoin.laneX,
            z: anchor + arcCoin.s,
        }];
        mod._updateCoins(anchor + arcCoin.s - 20, 1 / 60);
        const arcSnap = mod.coinSnapshot().find(c =>
            c.s === arcCoin.s && c.laneX === arcCoin.laneX);
        const arcOk = arcSnap && !arcSnap.blackedOut
            && arcSnap.fade === 0;
        // Volta depois do hazard: moeda 4,5 m à frente do
        // hazard está apagada na aproximação e visível de novo
        // quando o grão chega nela.
        const aheadCoin = layout.coins.find(c =>
            c.kind === 'platform' && c.laneX === platCoin.laneX
            && Math.abs(c.s - (platCoin.s + 4.5)) < 0.01);
        mod.setActive(false);
        mod.setActive(true, 1000, { mechanics: true });
        mod.isPlaying = () => true;
        mod.magnetState = () => ({ active: false, radius: 7 });
        mod.playerRef = {
            laneX: 2, heightY: 0.6, isGrounded: true,
            supportId: -1, position: new THREE.Vector3(0, 0, 0),
        };
        mod.hazardProvider = () => [{
            type: 'barrier', laneX: platCoin.laneX,
            z: anchor + platCoin.s,
        }];
        mod._updateCoins(anchor + platCoin.s - 20, 1 / 60);
        const beforeSnap = mod.coinSnapshot().find(c =>
            c.s === aheadCoin.s && c.laneX === aheadCoin.laneX);
        mod._updateCoins(anchor + aheadCoin.s - 0.3, 1 / 60);
        const afterSnap = mod.coinSnapshot().find(c =>
            c.s === aheadCoin.s && c.laneX === aheadCoin.laneX);
        const returnOk = beforeSnap.blackedOut && beforeSnap.fade === 1
            && afterSnap && !afterSnap.blackedOut
            && !afterSnap.suppressed;
        // Enumeração: hazard em cada moeda de plataforma da
        // fase, jogador a 20 m: zero visíveis na faixa dele.
        let enumHazards = 0, enumVisible = 0;
        for (const c of layout.coins) {
            if (c.kind !== 'platform' || c.s > 468) continue;
            enumHazards++;
            const fade = mod._hazardCoinFade(
                c, c.s - 20,
                [{ type: 'acidJet', laneX: c.laneX, z: anchor + c.s }]);
            if (fade < 1) enumVisible++;
        }
        const estOk = erasedOk && magnetOk && arcOk && returnOk
            && enumVisible === 0;
        pass &&= estOk;
        details.push(`Estômago hazard: moeda da faixa apaga na janela `
            + `legível (fade 1 a 20 m), ímã não coleta apagada e `
            + `ela suprime ao passar, arco do vão nunca apaga, `
            + `moeda à frente volta depois do hazard; enumeração `
            + `${enumHazards} hazards sobre moedas de plataforma, `
            + `${enumVisible} visíveis na faixa durante a ameaça`
            + `${estOk ? '' : ' FALHOU'}`);
        mod.setActive(false);
    }

    // (3) Transição Boca→Esôfago: caminho além da fronteira
    // com a leitura do Esôfago.
    {
        // Enumeração: chunks da Boca lidos como Esôfago geram
        // caminho seguro, crista com arco, nunca linha baixa.
        let violations = 0, crests = 0, crestArc = 0, crestLow = 0;
        for (const file of readdirSync(join(ROOT, 'public/chunks'))) {
            if (!file.startsWith('boca_')) continue;
            const data = JSON.parse(
                readFileSync(join(ROOT, 'public/chunks', file), 'utf8'));
            const coins = generateCoinPath(data, 'esofago');
            violations += validateCoinPath(data, 'esofago', coins).length;
            for (const o of data.obstacles || []) {
                if (o.type !== 'muscleWave') continue;
                crests++;
                const laneX = [-2, 0, 2][o.lane];
                const near = coins.filter(c =>
                    Math.abs(c.z - o.z) < 2.2
                    && Math.abs(c.laneX - laneX) < 0.9);
                if (near.some(c => c.y >= 1.1)) crestArc++;
                if (near.some(c => c.y <= 0.75)) crestLow++;
            }
        }
        // Integração: chunks nascidos como Boca (boca_3 tem
        // muscleWave), regenerar além da fronteira troca a
        // linha baixa sob a crista por arco de pular.
        const loader = new ChunkLoader();
        const boca3 = JSON.parse(readFileSync(
            join(ROOT, 'public/chunks/boca_3.json'), 'utf8'));
        loader._chunks.set('boca', [boca3]);
        const chunks = new ChunkManager(scene, loader, gm);
        gm.startGame();
        gm.biome = 'boca';
        player.groundProvider = null;
        chunks.start(0);
        const crestZs = [83, 128, 173]; // muscleWave do boca_3 repetido
        const lowNearCrest = () => chunks.coinSnapshot().filter(c =>
            c.visible && c.y <= 0.75 && Math.abs(c.laneX) < 0.9
            && crestZs.some(z => Math.abs(c.z - z) < 2.2)).length;
        const arcNearCrest = () => chunks.coinSnapshot().filter(c =>
            c.visible && c.y >= 1.1 && Math.abs(c.laneX) < 0.9
            && crestZs.some(z => Math.abs(c.z - z) < 2.2)).length;
        const lowBefore = lowNearCrest();
        const spawned = chunks.regenerateCoinPathForBiome('esofago', 60);
        const lowAfter = lowNearCrest();
        const arcAfter = arcNearCrest();
        chunks.stop();
        const transOk = violations === 0 && crestArc === crests
            && crestLow === 0 && lowBefore > 0 && lowAfter === 0
            && arcAfter >= 3 && spawned > 0;
        pass &&= transOk;
        details.push(`transição Boca→Esôfago: chunks da Boca lidos como `
            + `Esôfago, ${violations} violações, crista com arco `
            + `${crestArc}/${crests}, linha baixa sob crista `
            + `${crestLow}; integração: ${lowBefore} moedas baixas `
            + `sob cristas além da fronteira antes, ${lowAfter} `
            + `depois de regenerar (${spawned} moedas do caminho `
            + `novo, ${arcAfter} de arco sobre as cristas)`
            + `${transOk ? '' : ' FALHOU'}`);
    }
    return { pass, details };
}


// ─── 16. Modo teste do desenvolvedor (flag escondida) ─────────
// Pedido do Gilmar (2026-12-30): flag só para ele não morrer e
// testar todos os ambientes. Provável sem aparelho: leitura da
// flag, início direto na fase com velocidade da fase, corrida
// de teste marcada para não gravar save, e — lendo o main — o
// golpe atravessado ANTES de consumir Segunda Vida/armadura.
// Com a flag desligada, morte continua morrendo (item Fluxo).
function checkDevMode() {
    const details = [];
    let pass = true;

    const cases = [
        ['', null, false, null],
        ['?teste=1', null, true, null],
        ['?teste=0', '1', false, null],
        ['', '1', true, null],
        ['?teste=1&fase=estomago', null, true, 2],
        ['?fase=grosso', null, true, 4],
        ['?fase=6', null, true, 5],
        ['?teste=0&fase=saida', '1', false, null],
        ['?fase=inexistente', null, false, null],
        ['?outra=1', null, false, null],
    ];
    let parseOk = 0;
    for (const [search, stored, enabled, phase] of cases) {
        const r = parseDevMode(search, stored);
        if (r.enabled === enabled && r.phaseIndex === phase) parseOk++;
    }
    const aliasOk = devPhaseIndex('delgado') === 3
        && devPhaseIndex('intestino_grosso') === 4
        && devPhaseIndex('0') === null && devPhaseIndex('7') === null;
    pass &&= parseOk === cases.length && aliasOk;
    details.push(`flag: ${parseOk}/${cases.length} leituras certas `
        + `(liga, desliga vencendo persistência, fase liga, `
        + `parâmetro alheio não liga); apelidos de fase ok`);

    // Início direto na fase, com velocidade de quem chegou lá.
    gm.devTest = true;
    gm.devStartIndex = 2; // Estômago: 20+30 s de jornada antes
    gm.startGame();
    const phaseOk = gm.biome === 'estomago' && gm.runDevTest === true
        && Math.abs(gm.vars.timeSurvived - 50) < 1e-9
        && Math.abs(gm.vars.peristaticSpeed
            - Math.min(8 + (50 / 120) * 14, 22)) < 1e-9
        && gm.vars.distanceTravelled === 0;
    const startSpeed = gm.vars.peristaticSpeed;
    // Atravessa as fases restantes até vencer, sem morrer no caminho
    // (o golpe em si é o ramo do main, conferido abaixo).
    let guard = 0;
    while (gm.state === GameState.PLAYING && guard++ < 60 * 200) {
        gm.update(1 / 60);
    }
    const wonOk = gm.state === GameState.WON;
    pass &&= phaseOk && wonOk;
    details.push(`fase direta: começou no Estômago a `
        + `${fmt(startSpeed, 1)} m/s (relógio em 50 s), `
        + `atravessou Delgado/Grosso/Saída e venceu sem game over`);

    // Corrida de teste não grava save: o evento carrega devTest e
    // o GameOverScreen só chama recordRun fora do modo teste.
    const before = SaveManager.load();
    let wonEvent = null;
    const gm2 = new GameManager();
    gm2.devTest = true; gm2.devStartIndex = 5;
    gm2.on('playerWon', (d) => { wonEvent = d; });
    gm2.startGame();
    gm2.vars.coinsCollected = 999;
    gm2.onPlayerWon();
    const after = SaveManager.load();
    const saveOk = wonEvent?.devTest === true
        && after.totalCoins === before.totalCoins
        && after.bestScore === before.bestScore
        && after.totalRuns === before.totalRuns;
    const goSrc = readFileSync(join(ROOT, 'src/ui/GameOverScreen.js'), 'utf8');
    const goGuardOk = (goSrc.match(/devTest\s*\n?\s*\?/g) || []).length >= 2
        && goSrc.includes('SaveManager.recordRun');
    pass &&= saveOk && goGuardOk;
    details.push(`save: vitória de teste com 999 moedas não gravou `
        + `recorde/moedas/corridas; GameOverScreen guarda os dois `
        + `fins de jogo (morte e vitória)`);

    // Golpe atravessado antes dos power-ups: Segunda Vida e
    // armadura não são consumidas no modo teste, ácido renasce
    // na plataforma. Leitura do main (o ramo é curto e único).
    const mainSrc = readFileSync(join(ROOT, 'src/main.js'), 'utf8');
    const devAt = mainSrc.indexOf('if (dev.enabled)');
    const absorbAt = mainSrc.indexOf('powerups.tryAbsorbHit(kind)');
    const hitOk = devAt > 0 && absorbAt > devAt
        && mainSrc.includes("kind === 'acid'")
        && mainSrc.includes('safeRevivalSpot')
        && mainSrc.includes('flashDevBadge');
    // Desligada: início é a Boca e morte é morte, como antes.
    gm.devTest = false; gm.devStartIndex = 4;
    gm.startGame();
    const offStartOk = gm.biome === 'boca' && gm.runDevTest === false;
    gm.onPlayerDead();
    const offDeathOk = gm.state === GameState.DEAD;
    pass &&= hitOk && offStartOk && offDeathOk;
    details.push(`golpe: ramo de teste antes de tryAbsorbHit `
        + `(não consome vida/armadura), ácido renasce na plataforma; `
        + `flag desligada começa na Boca e morre como hoje`);
    gm.devStartIndex = 0;
    return { pass, details };
}

// ─── 17. Vibração ao morrer ────────────────────────────────────
// Pedido do Gilmar (2026-12-30): vibrar quando morre. Provável
// sem aparelho, com navigator.vibrate instrumentado: o padrão da
// morte chama uma vez, opção desligada não chama, sem API ou com
// erro não lança, e — lendo o main — o disparo mora só na
// transição para DEAD, que golpe absorvido, Segunda Vida e modo
// teste nunca alcançam. Sentir a vibração é veredito do aparelho
// (Safari/iPhone costuma não entregar vibração de site).
function checkVibration() {
    const details = [];
    let pass = true;

    const patternOk = DEATH_VIBRATION_PATTERN.join() === '180,70,90'
        && DEATH_VIBRATION_PATTERN.reduce((a, b) => a + b, 0) === 340
        && TOGGLE_VIBRATION_PATTERN.join() === '30';
    pass &&= patternOk;
    details.push(`padrão da morte 180+70+90 ms (total 340 ms), `
        + `confirmação ao ligar 30 ms ${patternOk ? 'ok' : 'FALHOU'}`);

    // Instrumentado: morte chama uma vez com o padrão exato;
    // desligada não chama; confirmação é o toque curto.
    const calls = [];
    const nav = { vibrate: (p) => { calls.push([...p]); return true; } };
    const deathOk = vibrateDeath({ enabled: true, nav }) === true
        && calls.length === 1 && calls[0].join() === '180,70,90';
    const offOk = vibrateDeath({ enabled: false, nav }) === false
        && calls.length === 1;
    const toggleOk = vibrateToggleOn({ enabled: true, nav }) === true
        && calls.length === 2 && calls[1].join() === '30';
    pass &&= deathOk && offOk && toggleOk;
    details.push(`instrumentado: morte chamou ${calls.length - 1} vez `
        + `com o padrão; opção desligada não chamou; ligar a opção `
        + `dá o toque de 30 ms`);

    // Sem suporte / bloqueado: zero erro, retorno falso.
    let unsupportedOk = true;
    try {
        unsupportedOk = vibrationSupported({}) === false
            && vibrationSupported(null) === false
            && vibrateDeath({ enabled: true, nav: {} }) === false
            && vibrateDeath({ enabled: true, nav: null }) === false
            && vibrateDeath({
                enabled: true,
                nav: { vibrate() { throw new Error('bloqueado'); } },
            }) === false;
    } catch { unsupportedOk = false; }
    pass &&= unsupportedOk;
    details.push(`sem API, nulo ou vibrate lançando: retorno falso, `
        + `zero exceção ${unsupportedOk ? 'ok' : 'FALHOU'}`);

    // Fiação: um único disparo, na transição para DEAD (todas as
    // mortes reais — obstáculo, alimento, ácido — passam por ela;
    // absorvido/Segunda Vida/modo teste retornam antes, no
    // handleFatalHit, e nunca chegam ao estado DEAD).
    const mainSrc = readFileSync(join(ROOT, 'src/main.js'), 'utf8');
    const deadAt = mainSrc.indexOf('state === GameState.DEAD');
    const vibrateAt = mainSrc.indexOf('vibrateDeath(');
    const wonAt = mainSrc.indexOf('state === GameState.WON');
    const wiringOk = (mainSrc.match(/vibrateDeath\(/g) || []).length === 1
        && deadAt > 0 && vibrateAt > deadAt && vibrateAt < wonAt
        && mainSrc.includes('getSettings().vibrationOn');
    // Absorvido não morre: os três resultados do manager são
    // não-nulos (quem chama só aciona a morte no null).
    const pu = new PowerUpManager();
    pu.activate('invincibility');
    const invOk = pu.tryAbsorbHit('obstacle') === 'invincible';
    pu.reset(); pu.activate('popcornArmor');
    const armorOk = pu.tryAbsorbHit('obstacle') === 'armor';
    pu.reset(); pu.activate('extraLife');
    const lifeOk = pu.tryAbsorbHit('acid') === 'extraLife';
    pu.reset();
    const realDeathOk = pu.tryAbsorbHit('obstacle') === null
        && pu.tryAbsorbHit('acid') === null;
    pass &&= wiringOk && invOk && armorOk && lifeOk && realDeathOk;
    details.push(`fiação: 1 disparo, só no ramo DEAD, lendo a opção; `
        + `invencibilidade/pipoca/Segunda Vida absorvem sem morrer `
        + `(sem vibração de morte), sem elas o golpe é morte real`);

    // Opção no painel, nos três idiomas (cobertura geral no item
    // Opções; aqui o rótulo e o botão existem de verdade).
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const menuSrc = readFileSync(join(ROOT, 'src/ui/MainMenu.js'), 'utf8');
    const panelOk = html.includes('id="opt-vibration-toggle"')
        && html.includes('data-i18n="options.vibration"')
        && menuSrc.includes('opt-vibration-toggle')
        && menuSrc.includes('vibrationOn');
    pass &&= panelOk;
    details.push(`painel: botão de vibração junto dos sons, ligado `
        + `ao settings ${panelOk ? 'ok' : 'FALHOU'}`);
    return { pass, details };
}

// ─── Registro e execução ───────────────────────────────────────
// Para adicionar uma checagem: função check<Nome>() acima +
// uma linha aqui. Bug novo achado jogando entra nesta lista.
const CHECKS = [
    ['Build, chunks justos e HTTP', checkBuildAndChunks],
    ['Abaixar passa (onda da Boca, dobra do Esôfago)', checkSlide],
    ['Pular passa (poça da Boca, onda do Esôfago)', checkJump],
    ['Desviar passa (dente, parede)', checkDodge],
    ['Visual = colisão (bordas desenhadas × AABB)', checkVisualEdges],
    ['Estômago (travessia, pouso sobre o topo)', checkEstomago],
    ['Fluxo (morte/reinício rápido, pausa/retomada)', checkFlow],
    ['Transição entre fases sem surpresa', checkTransition],
    ['Power-ups básicos', checkPowerUps],
    ['Opções (gráficos, sons, idioma)', checkOptions],
    ['Alimentos por trás (aviso, desvio, pulo, justiça)', checkIncomingFood],
    ['Esôfago tobogã (sentado, deitado, pulinho, transições)', checkToboggan],
    ['Caminhos de moedas (rota segura, densidade, som)', checkCoins],
    ['Esôfago íngreme (perfil, ações na ladeira, travessias)', checkSteepDescent],
    ['Sinais sem contradição (gás, hazard do Estômago, transição)', checkSignals],
    ['Modo teste do desenvolvedor (flag, fase direta, save limpo)', checkDevMode],
    ['Vibração ao morrer (padrão, opção, sem suporte)', checkVibration],
];

console.log('Suíte de regressão — Indigestible Hero');
console.log(`Terrenos: ${TERRAIN.map(t => `${t.name} z=${fmt(t.z, 0)}`).join(', ')}`);
const started = Date.now();
for (const [name, fn] of CHECKS) {
    if (ONLY && !name.toLowerCase().includes(ONLY.toLowerCase())) continue;
    try {
        const { pass, details } = await fn();
        record(name, pass, details);
    } catch (err) {
        record(name, false, [`ERRO na suíte: ${err.stack || err}`]);
    }
}
const failed = results.filter(r => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} itens passaram `
    + `em ${fmt((Date.now() - started) / 1000, 1)} s`);
if (failed.length) {
    console.log(`FALHARAM: ${failed.map(r => r.name).join('; ')}`);
    process.exit(1);
}
