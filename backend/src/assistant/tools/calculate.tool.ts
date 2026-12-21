import { toCents } from '../../common/money.js';
import type { CalcTerm } from '../contracts/answer-parts.js';
import type { AssistantTool, ToolCall } from '../contracts/assistant-tool.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import { evidenceNumbers } from '../domain/answer-check.js';
import {
  calculate,
  type CalcInput,
  type CalcOutput,
} from '../domain/calculation.js';

/** O valor da parcela tem de ser, ao centavo, um número com fonte (o sinal não conta). */
function assertGrounded(term: CalcTerm, grounded: readonly number[]): void {
  const cents = toCents(term.valor);
  if (grounded.some((value) => Math.round(Math.abs(value) * 100) === cents)) {
    return;
  }
  throw new ToolInputError(
    `Valor ${term.valor} ("${term.rotulo}") sem fonte: use um valor devolvido por uma consulta, por um cartão da conversa ou dito pelo dono`,
  );
}

/**
 * Soma, subtração, média, percentual e razão sobre valores com fonte: saídas desta resposta, cartões da
 * conversa ou perguntas do dono. Nunca o texto livre do modelo (risco 2).
 *
 * @example await tool.handle(call) // { result: '7183.50', expression: 'R$ 4.943,40 + R$ 5.340,10 − R$ 3.100,00 = R$ 7.183,50', ... }
 */
export class CalculateTool implements AssistantTool<CalcInput, CalcOutput> {
  readonly name = 'calcular';

  async handle(call: ToolCall<CalcInput>): Promise<CalcOutput> {
    const input = call.input();
    const grounded = evidenceNumbers(call.evidence());
    for (const term of input.parcelas) assertGrounded(term, grounded);
    return calculate(input);
  }
}
