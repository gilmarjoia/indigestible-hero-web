/**
 * haptics.js — Vibração ao morrer (2026-12-30, pedido do Gilmar).
 *
 * Padrão da morte: pulso forte de impacto (180 ms), pausa curta
 * (70 ms) e um segundo pulso menor (90 ms) — total de 340 ms,
 * sincronizado com o som e a animação cartoon de morte. Curto o
 * bastante para não cansar nem parecer alarme; dois pulsos para a
 * leitura "morreu" ser inconfundível e diferente de qualquer
 * toquezinho de interface.
 *
 * Só a morte de verdade vibra assim. Golpe absorvido
 * (invencibilidade, Modo Pipoca), Segunda Vida salvando e modo
 * teste atravessando golpe NÃO chamam este padrão: quem chama é
 * a transição para o estado DEAD no main.js, que só acontece
 * quando nenhuma dessas saídas salvou o grão. O único outro uso
 * é o toquezinho de confirmação (30 ms) ao LIGAR a opção nas
 * OPÇÕES, para ele sentir na hora se o aparelho vibra.
 *
 * Plataforma: Vibration API (navigator.vibrate). Android/Chrome
 * entrega; Safari/iPhone costuma não expor a API para sites.
 * Sem suporte, bloqueado ou lançando erro, o jogo segue igual,
 * sem aviso e sem exceção — vibração é enfeite, nunca requisito.
 */

/** Morte: [vibra, pausa, vibra] em ms. Total 340 ms. */
export const DEATH_VIBRATION_PATTERN = Object.freeze([180, 70, 90]);

/** Confirmação ao ligar a opção nas OPÇÕES: um toque só. */
export const TOGGLE_VIBRATION_PATTERN = Object.freeze([30]);

/** O navegador expõe a Vibration API? (não garante entrega) */
export function vibrationSupported(nav = globalThis.navigator) {
    return typeof nav?.vibrate === 'function';
}

/**
 * Dispara um padrão se a opção estiver ligada e houver API.
 * Retorna true se chamou navigator.vibrate sem lançar; false
 * se desligado, sem suporte ou bloqueado com erro. Nunca lança.
 */
export function vibratePattern(pattern, {
    enabled = true,
    nav = globalThis.navigator,
} = {}) {
    if (!enabled || !vibrationSupported(nav)) return false;
    try {
        // Cópia: o padrão congelado não vaza para o navegador.
        nav.vibrate([...pattern]);
        return true;
    } catch {
        return false;
    }
}

/** Vibração da morte de verdade (obstáculo, alimento, ácido). */
export function vibrateDeath(options = {}) {
    return vibratePattern(DEATH_VIBRATION_PATTERN, options);
}

/** Toquezinho de confirmação ao ligar a opção. */
export function vibrateToggleOn(options = {}) {
    return vibratePattern(TOGGLE_VIBRATION_PATTERN, options);
}
