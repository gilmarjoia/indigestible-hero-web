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
        this._ddaTimer = 0;
        this._score = 0;
    }

    get score() {
        return Math.floor(
            this.distanceTravelled * 10 + this.coinsCollected * 50
        );
    }

    addCoin() { this.coinsCollected++; }
    missCoin() { this.coinsMissed++; }
    addDodge() { this.successfulDodges++; }

    update(dt) {
        this.timeSurvived += dt;
        this.distanceTravelled += this.peristaticSpeed * dt;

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
        const perf =
            (this.coinsCollected * 1.5 + this.successfulDodges) /
            (this.coinsMissed + 1);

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
