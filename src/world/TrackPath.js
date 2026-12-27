/**
 * TrackPath.js — traçado da pista (pegada Subway Surfers)
 *
 * A pista deixou de ser reta e plana: o centro da pista é uma função
 * contínua e determinística da distância percorrida (z lógico):
 *
 *   centerX(z) — curvas esquerda/direita (soma de dois senos)
 *   elevationY(z) — subidas e descidas / morros (idem) + a QUEDA
 *   do Esôfago (ver abaixo)
 *
 * Amplitudes: curva ±4,9 m (comprimentos de onda 88 m e 49 m,
 * inclinação lateral máxima ≈ 0,44 m/m ≈ 24°); elevação ±2,2 m
 * (68 m e 38 m, inclinação máxima ≈ 0,25 m/m ≈ 14°). As derivadas
 * são suaves em todo o percurso (sem quinas, sem saltos na troca de
 * chunk ou de bioma) e o início é quase reto/plano para o jogador
 * se orientar. centerX(0) = elevationY(0) = 0.
 *
 * ESÔFAGO ÍNGREME (2026-12-27, pedido do Gilmar: "apesar de o milho
 * escorregar nele, ainda não parece uma descida, ele deve ser bem
 * íngreme"): o diagnóstico era o perfil — só morro senoidal, metade
 * do Esôfago era SUBIDA e o saldo da fase era +0,56 m. Agora a
 * elevação soma uma queda de tobogã ancorada nas distâncias
 * nominais da fase (Boca 0–20 s ≈ z 0–183 m; Esôfago 20–50 s ≈
 * z 183–546 m na rampa de velocidade 8→22 m/s):
 *
 *   z 155–235  rampa de entrada: inclinação 0 → −0,44 m/m
 *              (começa no fim da Boca, como a garganta inclinando;
 *              na fronteira nominal z≈183 já está a −0,10 m/m e
 *              o trecho íngreme é visível à frente)
 *   z 235–455  trecho íngreme sustentado: −0,44 m/m ≈ −23,8°
 *   z 455–545  rampa de saída: −0,44 → 0 (o tobogã nivela e
 *              entrega o grão ao Estômago já no plano, sobre a
 *              plataforma de entrada)
 *
 * Queda total ≈ 134,2 m. Os morros senoidais são amortecidos a 25%
 * dentro da queda (e voltam depois dela), senão a subida do morro
 * cancelaria o tobogã em trechos inteiros: no trecho sustentado a
 * inclinação total fica entre −0,38 e −0,51 m/m, sempre descendo.
 * Depois da queda a elevação segue com o deslocamento constante
 * (−134,2 m) — Estômago, Delgado, Grosso e Saída só mudam de
 * altitude absoluta, o perfil de cada um é o mesmo de sempre.
 *
 * A queda é função pura de z (determinística por distância, nunca
 * por frame/relógio) e NÃO muda velocidade, duração da fase, DDA,
 * espaçamentos nem pontuação: a sensação de velocidade vem de
 * câmera/FOV/filetes/spray. Avanço Rápido desloca as fronteiras de
 * fase em z (a fase é por tempo), mas o desenho tolera: com boost
 * o grão entra já no trecho íngreme e sai já nivelado; sem boost,
 * entra inclinando e nivela na saída. Nunca há degrau.
 *
 * TRANSFORMAÇÃO (gameplay preservado): toda a lógica continua em
 * coordenadas de pista — lane (-2/0/+2), distância z e altura do
 * pulo/deslize. A posição de mundo é só uma transformação:
 *
 *   worldX = centerX(z) + laneX
 *   worldY = elevationY(z) + alturaLógica
 *   worldZ = z
 *
 * Como jogador, moedas e obstáculos na mesma distância recebem o
 * MESMO deslocamento, os AABBs de mundo colidem exatamente como
 * antes: DDA, controles, chunks, pontuação, moedas, save e
 * progressão não mudam. O cenário (língua, dentes, túnel, decoração)
 * usa a mesma função para acompanhar curva e morro.
 */

const TAU = Math.PI * 2;
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth01 = v => { const t = clamp01(v); return t * t * (3 - 2 * t); };
// Integral de smooth01 de 0 a t (para a queda ser a integral
// exata da inclinação — elevação e derivada sempre coerentes).
const smooth01Integral = t => {
    const u = clamp01(t);
    return u * u * u - 0.5 * u * u * u * u;
};

// Curvas: dois senos de frequências diferentes evitam o vaivém
// metronômico de um seno só; a fase do segundo centra a amplitude.
function rawCenterX(z) {
    return 3.4 * Math.sin(z * TAU / 88)
        + 1.5 * Math.sin(z * TAU / 49 + 3.2);
}
const CENTER_X0 = rawCenterX(0);

// Morros: idem, com comprimentos de onda diferentes dos da curva
// para subida nem sempre coincidir com o mesmo lado da curva.
function rawElevationY(z) {
    return 1.5 * Math.sin(z * TAU / 68)
        + 0.7 * Math.sin(z * TAU / 38 + 3.2);
}
const ELEVATION_Y0 = rawElevationY(0);
function rawSlopeY(z) {
    return 1.5 * (TAU / 68) * Math.cos(z * TAU / 68)
        + 0.7 * (TAU / 38) * Math.cos(z * TAU / 38 + 3.2);
}

// ─── Queda do Esôfago (tobogã íngreme) ─────────────────────────
export const ESOFAGO_DESCENT = Object.freeze({
    startZ: 155,       // a garganta começa a inclinar (fim da Boca)
    steepStartZ: 235,  // trecho íngreme sustentado começa
    steepEndZ: 455,    // trecho íngreme termina, começa a nivelar
    endZ: 545,         // nivelado (fronteira nominal do Estômago)
    maxSlope: 0.44,    // m/m ≈ 23,8° no trecho sustentado
    // 0,44 × (80/2 + 220 + 90/2) — integral exata do perfil.
    totalDrop: 0.44 * (40 + 220 + 45),
});

/** Inclinação da queda em z (≤ 0; 0 fora dela). */
export function esofagoDescentSlope(z) {
    const d = ESOFAGO_DESCENT;
    if (z <= d.startZ || z >= d.endZ) return 0;
    if (z < d.steepStartZ) {
        return -d.maxSlope * smooth01(
            (z - d.startZ) / (d.steepStartZ - d.startZ));
    }
    if (z <= d.steepEndZ) return -d.maxSlope;
    return -d.maxSlope * (1 - smooth01(
        (z - d.steepEndZ) / (d.endZ - d.steepEndZ)));
}

/** Quanto já caiu até z (m, ≥ 0; integral da inclinação). */
export function esofagoDescentDrop(z) {
    const d = ESOFAGO_DESCENT;
    const inLen = d.steepStartZ - d.startZ;
    const outLen = d.endZ - d.steepEndZ;
    if (z <= d.startZ) return 0;
    if (z < d.steepStartZ) {
        return d.maxSlope * inLen
            * smooth01Integral((z - d.startZ) / inLen);
    }
    const dropIn = d.maxSlope * inLen * 0.5;
    if (z <= d.steepEndZ) {
        return dropIn + d.maxSlope * (z - d.steepStartZ);
    }
    const dropSteep = dropIn + d.maxSlope * (d.steepEndZ - d.steepStartZ);
    if (z >= d.endZ) return d.totalDrop;
    const t = (z - d.steepEndZ) / outLen;
    return dropSteep + d.maxSlope * outLen * (t - smooth01Integral(t));
}

/** 0 = plano, 1 = trecho íngreme cheio (p/ câmera/pose/efeitos). */
export function esofagoDescentAmount(z) {
    return clamp01(-esofagoDescentSlope(z) / ESOFAGO_DESCENT.maxSlope);
}

// Amortecimento dos morros dentro da queda: 1 fora, 0,25 no
// trecho íngreme, voltando a 1 na rampa de saída. Sem isso o
// morro senoidal (±0,25 m/m) cancelaria o tobogã metade do tempo.
function hillDamp(z) {
    const d = ESOFAGO_DESCENT;
    const inT = smooth01((z - d.startZ) / (d.steepStartZ - d.startZ));
    const outT = smooth01((z - d.steepEndZ) / (d.endZ - d.steepEndZ));
    return 1 - 0.75 * inT + 0.75 * outT;
}
function hillDampSlope(z) {
    const d = ESOFAGO_DESCENT;
    const deriv = (a, b) => {
        const t = (z - a) / (b - a);
        if (t <= 0 || t >= 1) return 0;
        return 6 * t * (1 - t) / (b - a); // d(smooth01)/dz
    };
    return -0.75 * deriv(d.startZ, d.steepStartZ)
        + 0.75 * deriv(d.steepEndZ, d.endZ);
}

/** Deslocamento lateral do centro da pista na distância z (m). */
export function trackCenterX(z) {
    return rawCenterX(z) - CENTER_X0;
}

/** Elevação da pista (chão) na distância z (m). */
export function trackElevationY(z) {
    return (rawElevationY(z) - ELEVATION_Y0) * hillDamp(z)
        - esofagoDescentDrop(z);
}

/** Inclinação lateral dx/dz (derivada analítica). */
export function trackSlopeX(z) {
    return 3.4 * (TAU / 88) * Math.cos(z * TAU / 88)
        + 1.5 * (TAU / 49) * Math.cos(z * TAU / 49 + 3.2);
}

/** Inclinação vertical dy/dz (derivada analítica). */
export function trackSlopeY(z) {
    return rawSlopeY(z) * hillDamp(z)
        + (rawElevationY(z) - ELEVATION_Y0) * hillDampSlope(z)
        + esofagoDescentSlope(z);
}

/** Ângulo de direção da pista no plano XZ (rad), para yaw/banking. */
export function trackHeading(z) {
    return Math.atan(trackSlopeX(z));
}

/**
 * Curvatura aproximada (variação do heading por metro), para a
 * inclinação da câmera nas curvas. Positiva = virando para +X.
 */
export function trackCurvature(z) {
    const e = 6;
    return (trackHeading(z + e) - trackHeading(z - e)) / (2 * e);
}

/**
 * Converte coordenadas de pista para mundo, escrevendo em `out`
 * (Vector3 ou objeto {x,y,z}) sem alocar.
 * @param {number} laneX offset lateral da faixa (-2, 0, +2)
 * @param {number} heightY altura lógica acima do chão da pista
 * @param {number} z distância percorrida
 */
export function trackToWorld(laneX, heightY, z, out) {
    out.x = trackCenterX(z) + laneX;
    out.y = trackElevationY(z) + heightY;
    out.z = z;
    return out;
}
