/**
 * TrackPath.js — traçado da pista (pegada Subway Surfers)
 *
 * A pista deixou de ser reta e plana: o centro da pista é uma função
 * contínua e determinística da distância percorrida (z lógico):
 *
 *   centerX(z) — curvas esquerda/direita (soma de dois senos)
 *   elevationY(z) — subidas e descidas / morros (idem)
 *
 * Amplitudes: curva ±4,9 m (comprimentos de onda 88 m e 49 m,
 * inclinação lateral máxima ≈ 0,44 m/m ≈ 24°); elevação ±2,2 m
 * (68 m e 38 m, inclinação máxima ≈ 0,25 m/m ≈ 14°). As derivadas
 * são suaves em todo o percurso (sem quinas, sem saltos na troca de
 * chunk ou de bioma) e o início é quase reto/plano para o jogador
 * se orientar. centerX(0) = elevationY(0) = 0.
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

/** Deslocamento lateral do centro da pista na distância z (m). */
export function trackCenterX(z) {
    return rawCenterX(z) - CENTER_X0;
}

/** Elevação da pista (chão) na distância z (m). */
export function trackElevationY(z) {
    return rawElevationY(z) - ELEVATION_Y0;
}

/** Inclinação lateral dx/dz (derivada analítica). */
export function trackSlopeX(z) {
    return 3.4 * (TAU / 88) * Math.cos(z * TAU / 88)
        + 1.5 * (TAU / 49) * Math.cos(z * TAU / 49 + 3.2);
}

/** Inclinação vertical dy/dz (derivada analítica). */
export function trackSlopeY(z) {
    return 1.5 * (TAU / 68) * Math.cos(z * TAU / 68)
        + 0.7 * (TAU / 38) * Math.cos(z * TAU / 38 + 3.2);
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
