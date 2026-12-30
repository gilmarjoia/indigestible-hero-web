/**
 * VariableManager.js — DDA tracking and difficulty control
 * Recalculates performance score every 10 s; exposes difficultyTier (1–5)
 * and peristaticSpeed (ramps 8→22 m/s over 120 s).
 */
export class VariableManager {
    constructor() {
        this.reset();
    }

    reset() {
        this.coinsCollected = 0;
        this.coinsMissed = 0;
        this.successfulDodges = 0;
        this.timeSurvived = 0;
        this.distanceTravelled = 0;
        this.difficultyTier = 1;
        this.peristaticSpeed = 8;
        // Moedas coletadas (quantidade de pickups) separada do
        // VALOR acumulado: o 2x dobra o valor sem multiplicar a
        // pontuação (spec dos power-ups).
        this.coinPickups = 0;
        // Conta do DDA separada (2026-12-29): moeda coletada
        // pelo ímã (ele a deslocou até o grão) NÃO é desempenho
        // do jogador — não entra como coletada e conta como
        // perdida, que é o que a maioria seria sem o ímã.
        // Antes, ímã cedo zerava as perdidas e o tier saltava
        // 1→5 na primeira avaliação, por sorte de pickup.
        // Moeda coletada pelo caminho normal conta como sempre.
        this.ddaCoinPickups = 0;
        this.magnetCoinPickups = 0;
        // Avanço Rápido: multiplicador temporário sobre a
        // velocidade base (rampa do DDA intacta), com teto.
        this.speedMultiplier = 1;
        this.speedCap = Infinity;
        this._ddaTimer = 0;
        this._score = 0;
    }

    get score() {
        // 20 por moeda (era 50): com caminhos frequentes há ~3x
        // mais pickups por corrida; sem recalibrar, a moeda
        // dominaria a distância no recorde.
        return Math.floor(
            this.distanceTravelled * 10 + this.coinPickups * 20
        );
    }

    /** Velocidade real de avanço (base × boost, com teto). */
    get effectiveSpeed() {
        return Math.min(
            this.peristaticSpeed * this.speedMultiplier, this.speedCap);
    }

    /**
     * @param {number} value — 1 normal, 2 com o power-up 2x.
     * @param {boolean} viaMagnet — true quando o ímã deslocou
     *   a moeda até o grão: vale moeda e pontuação iguais, mas
     *   na conta do DDA ela é perdida, não coletada (quem chama
     *   soma o missCoin correspondente).
     */
    addCoin(value = 1, viaMagnet = false) {
        this.coinsCollected += value;
        this.coinPickups++;
        if (viaMagnet) this.magnetCoinPickups++;
        else this.ddaCoinPickups++;
    }
    missCoin() { this.coinsMissed++; }
    addDodge() { this.successfulDodges++; }

    update(dt) {
        this.timeSurvived += dt;
        this.distanceTravelled += this.effectiveSpeed * dt;

        // Ramp speed: 8 → 22 m/s over 120 s
        this.peristaticSpeed = Math.min(8 + (this.timeSurvived / 120) * 14, 22);

        // DDA evaluation every 10 s
        this._ddaTimer += dt;
        if (this._ddaTimer >= 10) {
            this._ddaTimer = 0;
            this._evaluateDDA();
        }
    }

    _evaluateDDA() {
        // Denominador ×3 (2026-12-27): com caminhos frequentes,
        // pickups e perdidas dos chunks triplicaram; sem
        // normalizar, o tier saturava no máximo só por seguir
        // (ou ignorar) o caminho de moedas.
        const perf =
            (this.ddaCoinPickups * 1.5 + this.successfulDodges) /
            (this.coinsMissed * 3 + 1);

        const prev = this.difficultyTier;

        if (perf > 15) this.difficultyTier = 5;
        else if (perf > 10) this.difficultyTier = 4;
        else if (perf > 6) this.difficultyTier = 3;
        else if (perf > 3) this.difficultyTier = 2;
        else this.difficultyTier = 1;

        console.log(
            `[DDA] perf=${perf.toFixed(2)} → tier ${prev}→${this.difficultyTier}`,
            `| speed=${this.peristaticSpeed.toFixed(1)} m/s`
        );
    }
}
