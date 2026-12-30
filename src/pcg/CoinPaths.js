/**
 * CoinPaths.js — caminhos de moedas que guiam a rota segura
 * (pedido do Gilmar, 2026-12-27: moedas mais frequentes, como
 * um caminho a ser seguido).
 *
 * Antes cada chunk tinha 3–6 moedas soltas (~0,09/m) sem relação
 * com os obstáculos. Agora o caminho é GERADO a partir dos
 * obstáculos do próprio chunk, determinístico (mesmo chunk =
 * mesmo caminho em toda corrida) e ensinando a ação certa:
 *
 *   - obstáculo de DESVIAR (dente da Boca, parede): linha de
 *     moedas na faixa livre mais próxima da rota atual;
 *   - obstáculo de PULAR (poça/comida, crista, barreira,
 *     bactéria, gás): arco de moedas sobre ele, no formato
 *     do pulo;
 *   - obstáculo de ABAIXAR (onda de saliva, dobra pendurada):
 *     linha baixa de moedas passando por baixo.
 *
 * Entre um obstáculo e outro, segmentos de ligação interpolam a
 * faixa da rota (curva de moedas desenhando a troca de faixa) e
 * o início/fim do chunk têm linha de respiro. A rota nunca
 * aponta para a morte: moeda perto de obstáculo de desviar só
 * existe em faixa livre, e perto de obstáculo de abaixar só
 * existe baixa (validateCoinPath prova isso para todos os
 * chunks reais na suíte de regressão).
 *
 * Estômago e Delgado têm moedas dos próprios módulos (caminho
 * sobre plataformas / trilhas de queda) e não usam este gerador.
 * Delgado ficou intocado de propósito: a correção visual dele
 * está guardada aguardando ajustes do Gilmar, e as trilhas dele
 * já eram as mais densas do jogo (~0,19/m).
 *
 * Densidade resultante ~0,40 moedas/m nos biomas de chunk
 * (antes ~0,09/m): uma moeda a cada ~2,6 m seguindo o caminho,
 * em grupos com respiro, não uma parede de moedas.
 */

export const COIN_LANES = [-2, 0, 2];

/**
 * Ação que cada tipo de obstáculo ensina, por bioma. O mesmo
 * slot muda de leitura entre biomas (dente na Boca desvia;
 * dobra do Esôfago abaixa; onda da Boca abaixa; crista do
 * Esôfago pula) — espelha Biomes.js.
 */
export function obstacleAction(biome, type) {
    switch (type) {
        case 'tooth':
            return biome === 'esofago' ? 'duck' : 'dodge';
        case 'muscleWave':
            return biome === 'boca' ? 'duck' : 'jump';
        case 'tongue': // poça/comida/açúcar baixos
        case 'barrier': // barreira baixa / pilha de detritos
        case 'bacteria': // centro a 0,6 m, topo a 1,1 m: pula
        case 'villus': // aglomerado baixo do Delgado pula
        case 'gasBurst':
            // Gás = PULAR (decisão do Gilmar, 2026-12-30): a
            // nuvem tinha fundo a 0,50 m e o topo do grão
            // deslizando é 0,55 m — abaixar morria sempre
            // (margem −0,05 m, auditoria 2026-12-30). No ajuste
            // de margem do mesmo dia a nuvem desceu/encurtou
            // (0,44–1,20 m, desenho junto): deslizar continua
            // morrendo e o pulo que o arco ensina tem folga.
            return 'jump';
        case 'wall':
        case 'acidJet':
        case 'foodDebris':
        default:
            return 'dodge';
    }
}

const clampLaneIdx = i => Math.min(2, Math.max(0, i));

/**
 * Gera o caminho de moedas de um chunk.
 * @param {{length:number, obstacles?:{lane:number,z:number,type:string}[]}} chunk
 * @param {string} biome
 * @returns {{laneX:number, z:number, y:number, kind:string}[]}
 *   laneX contínuo (curvas de troca de faixa), z local do chunk,
 *   y altura lógica sobre a pista, kind = padrão que gerou.
 */
export function generateCoinPath(chunk, biome) {
    const length = chunk.length || 40;
    const obstacles = [...(chunk.obstacles || [])]
        .sort((a, b) => a.z - b.z);

    // Agrupa obstáculos da mesma fileira (z a menos de 1,5 m):
    // a leitura da fileira é uma só (ex.: dois dentes = uma
    // faixa livre).
    const rows = [];
    for (const o of obstacles) {
        const row = rows[rows.length - 1];
        if (row && o.z - row.z < 1.5) row.items.push(o);
        else rows.push({ z: o.z, items: [o] });
    }

    // Decide a faixa-guia e o padrão de cada fileira, seguindo a
    // rota: a faixa livre mais perto de onde o caminho já está.
    let guide = 1;
    for (const row of rows) {
        const actions = row.items.map(o => ({
            lane: clampLaneIdx(o.lane),
            type: o.type,
            action: obstacleAction(biome, o.type),
        }));
        const dodgeLanes = new Set(
            actions.filter(a => a.action === 'dodge').map(a => a.lane));
        if (dodgeLanes.size) {
            const safe = [0, 1, 2].filter(i => !dodgeLanes.has(i));
            // Sem faixa livre (não acontece nos chunks reais):
            // guia pela faixa de um obstáculo de pular/abaixar,
            // nunca por uma de desviar.
            const pool = safe.length ? safe
                : actions.filter(a => a.action !== 'dodge')
                    .map(a => a.lane);
            guide = pool.reduce((best, i) =>
                Math.abs(i - guide) < Math.abs(best - guide) ? i : best,
                pool[0] ?? guide);
            // A faixa livre do desvio pode ser a faixa de um
            // obstáculo de pular/abaixar da mesma fileira: o
            // padrão segue a ação DAQUELA faixa, não a do desvio.
            const guideAction = actions.find(a => a.lane === guide)?.action;
            row.guideType = actions.find(a => a.lane === guide)?.type;
            row.kind = guideAction === 'jump' ? 'jump-arc'
                : guideAction === 'duck' ? 'duck-line' : 'dodge-line';
        } else if (actions.some(a => a.action === 'jump')) {
            const jumps = actions.filter(a => a.action === 'jump');
            guide = jumps.reduce((best, a) =>
                Math.abs(a.lane - guide) < Math.abs(best - guide)
                    ? a.lane : best, jumps[0].lane);
            row.guideType = jumps.find(a => a.lane === guide)?.type;
            row.kind = 'jump-arc';
        } else {
            guide = actions[0].lane;
            row.kind = 'duck-line';
        }
        row.guide = guide;
    }

    const coins = [];
    const push = (laneX, z, y, kind) => {
        if (z < 1.2 || z > length - 1.2) return;
        coins.push({ laneX, z, y, kind });
    };

    // Padrão de cada fileira.
    for (const row of rows) {
        const laneX = COIN_LANES[row.guide];
        if (row.kind === 'jump-arc') {
            // Arco no formato do pulo (vy=8, g=18, ápice 1,78 m):
            // moedas sobem antes, coroam sobre o obstáculo e
            // descem no pouso. Coleta generosa no arco inteiro.
            // Gás (topo a 1,20 m desde o ajuste de margem de
            // 2026-12-30, fase a 21–24 m/s): arco mais largo
            // (±9 m) para ensinar a decolagem cedo e desenhar
            // o voo inteiro sobre a nuvem — com a janela nova,
            // decolar seguindo o arco passa com folga.
            const span = row.guideType === 'gasBurst' ? 9 : 5;
            for (let k = 0; k < 6; k++) {
                const t = k / 5;
                push(laneX, row.z - span + t * span * 2,
                    0.8 + Math.sin(Math.PI * t) * 1.12, 'jump-arc');
            }
        } else if (row.kind === 'duck-line') {
            // Linha baixa: passa por baixo com o grão abaixado/
            // deitado (centro lógico a 0,3 m).
            for (let k = 0; k < 5; k++) {
                push(laneX, row.z - 5.2 + k * 2.6, 0.42, 'duck-line');
            }
        } else {
            // Linha na faixa livre, atravessando a fileira.
            for (let k = 0; k < 5; k++) {
                push(laneX, row.z - 5.2 + k * 2.6, 0.8, 'dodge-line');
            }
        }
    }

    // Ligações entre fileiras (e respiros no início/fim): curva
    // de moedas interpolando a faixa-guia, para o caminho ser
    // contínuo e desenhar a troca de faixa antes dela ser
    // necessária. Só onde há vão livre de verdade entre os
    // padrões (≥ 7 m), para não virar parede de moedas.
    const anchors = [
        { z: 0, guide: rows[0]?.guide ?? 1 },
        ...rows.map(r => ({ z: r.z, guide: r.guide })),
        { z: length, guide: rows[rows.length - 1]?.guide ?? 1 },
    ];
    for (let i = 0; i < anchors.length - 1; i++) {
        const a = anchors[i];
        const b = anchors[i + 1];
        const from = a.z + (i === 0 ? 2.2 : 7.2);
        const to = b.z - (i === anchors.length - 2 ? 2.2 : 7.2);
        if (to - from < 3.5) continue;
        const n = Math.max(2, Math.round((to - from) / 2.6));
        for (let k = 0; k <= n; k++) {
            const t = k / n;
            const laneIdx = a.guide + (b.guide - a.guide)
                * (t * t * (3 - 2 * t));
            push(
                COIN_LANES[0] + laneIdx * 2,
                from + (to - from) * t,
                0.8,
                a.guide === b.guide ? 'line' : 'curve',
            );
        }
    }

    // Filtro de segurança: padrão largo (arco do gás ±9 m) pode
    // encostar na fileira seguinte — moeda que cairia na faixa
    // de um obstáculo de desviar (ou alta sob um de abaixar,
    // ou baixa sobre um de pular) não nasce. O caminho nunca
    // aponta para a morte, nem na cauda do arco.
    const safeCoins = coins.filter(c => !obstacles.some(o => {
        const action = obstacleAction(biome, o.type);
        const sameLane = Math.abs(c.laneX - COIN_LANES[clampLaneIdx(o.lane)]) < 0.9;
        if (!sameLane) return false;
        const dz = Math.abs(c.z - o.z);
        return (action === 'dodge' && dz < 2.2 && c.y < 1.6)
            || (action === 'duck' && dz < 2.2 && c.y > 0.75)
            || (action === 'jump' && dz < 1.2 && c.y < 1.1);
    }));

    // Deduplica moedas coladas (padrões vizinhos se encostando)
    // e ordena por z.
    safeCoins.sort((a, b) => a.z - b.z);
    const out = [];
    for (const c of safeCoins) {
        const prev = out[out.length - 1];
        if (prev && c.z - prev.z < 1.35
            && Math.abs(c.laneX - prev.laneX) < 0.9) continue;
        out.push(c);
    }
    return out;
}

/**
 * Prova de segurança do caminho: nenhuma moeda guia para a
 * morte. Perto de obstáculo de desviar (|dz| < 2,2 m) só há
 * moeda em faixa livre; perto de obstáculo de abaixar só há
 * moeda baixa (y ≤ 0,75) na faixa dele; perto de obstáculo de
 * pular, moeda na faixa dele só em altura de arco (y ≥ 1,1)
 * ou longe o bastante para coletar correndo antes/depois.
 * Retorna lista de violações (vazia = caminho seguro).
 */
export function validateCoinPath(chunk, biome, coins) {
    const violations = [];
    for (const o of chunk.obstacles || []) {
        const action = obstacleAction(biome, o.type);
        const laneX = COIN_LANES[clampLaneIdx(o.lane)];
        for (const c of coins) {
            const dz = Math.abs(c.z - o.z);
            const sameLane = Math.abs(c.laneX - laneX) < 0.9;
            if (!sameLane) continue;
            if (action === 'dodge' && dz < 2.2 && c.y < 1.6) {
                violations.push(
                    `${chunk.id}: moeda em faixa de desviar `
                    + `(${o.type} z=${o.z}, moeda z=${c.z.toFixed(1)})`);
            } else if (action === 'duck' && dz < 2.2 && c.y > 0.75) {
                violations.push(
                    `${chunk.id}: moeda alta sob obstáculo de abaixar `
                    + `(${o.type} z=${o.z}, moeda y=${c.y.toFixed(2)})`);
            } else if (action === 'jump' && dz < 1.2 && c.y < 1.1) {
                violations.push(
                    `${chunk.id}: moeda baixa sobre obstáculo de pular `
                    + `(${o.type} z=${o.z}, moeda y=${c.y.toFixed(2)})`);
            }
        }
    }
    return violations;
}
