import type { OrderWaitLimits } from '../api/types';
import type { Parsed } from './catalog-values';

export interface OrderWaitForm {
  slow: string;
  late: string;
}

/** O mesmo teto do backend: 4 horas. */
const MAX_MINUTES = 240;

const minutesOf = (text: string): number | null => {
  const minutes = /^\d+$/.test(text.trim()) ? Number(text) : 0;
  return minutes >= 1 && minutes <= MAX_MINUTES ? minutes : null;
};

const invalid = (color: string, text: string) => ({
  ok: false as const,
  error: `${color} inválido: recebido "${text}", esperado número inteiro de 1 a ${MAX_MINUTES}`,
});

/**
 * Os minutos digitados para o amarelo e o vermelho do Quadro.
 *
 * @example parseOrderWaitForm({ slow: '30', late: '50' }) // { ok: true, value: { slowMinutes: 30, lateMinutes: 50 } }
 */
export function parseOrderWaitForm(
  form: OrderWaitForm,
): Parsed<OrderWaitLimits> {
  const slowMinutes = minutesOf(form.slow);
  const lateMinutes = minutesOf(form.late);
  if (slowMinutes === null) return invalid('Amarelo', form.slow);
  if (lateMinutes === null) return invalid('Vermelho', form.late);
  if (slowMinutes < lateMinutes)
    return { ok: true, value: { slowMinutes, lateMinutes } };
  return {
    ok: false,
    error: `Limites inválidos: recebido amarelo ${slowMinutes} e vermelho ${lateMinutes}, esperado amarelo menor que vermelho`,
  };
}
