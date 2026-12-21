import type { AnswerEvidence } from '../contracts/answer-parts.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import type { CalcInput } from '../domain/calculation.js';
import { CalculateTool } from './calculate.tool.js';
import { callWith } from './tool-fakes.fixture.js';

const INPUT: CalcInput = {
  operacao: 'soma',
  unidade: 'reais',
  parcelas: [
    { rotulo: 'outubro', valor: '4943.40', sinal: '+' },
    { rotulo: 'novembro', valor: '5340.10', sinal: '+' },
  ],
};

const evidence = (parts: Partial<AnswerEvidence>): AnswerEvidence => ({
  toolOutputs: [],
  cardTexts: [],
  questions: [],
  ...parts,
});

describe('CalculateTool', () => {
  const tool = new CalculateTool();

  it('aceita valor de consulta desta resposta e de cartão gravado', async () => {
    const found = evidence({
      toolOutputs: [{ revenue: '4943.40' }],
      cardTexts: ['novembro de 2026 — R$ 5.340,10 — 130 pedidos'],
    });
    const output = await tool.handle(callWith(INPUT, found));
    expect(output.result).toBe('10283.50');
  });

  it('aceita valor dito pelo dono', async () => {
    const found = evidence({ questions: ['soma 4943,40 com 5340,10'] });
    await expect(tool.handle(callWith(INPUT, found))).resolves.toMatchObject({
      result: '10283.50',
    });
  });

  it('valor sem fonte é recusado com o valor e o rótulo', async () => {
    const input: CalcInput = {
      ...INPUT,
      parcelas: [
        ...INPUT.parcelas,
        { rotulo: 'vendas de março', valor: '999.99', sinal: '+' },
      ],
    };
    const found = evidence({ toolOutputs: [{ a: '4943.40', b: '5340.10' }] });
    const run = tool.handle(callWith(input, found));
    await expect(run).rejects.toThrow(ToolInputError);
    await expect(tool.handle(callWith(input, found))).rejects.toThrow(
      'Valor 999.99 ("vendas de março") sem fonte: use um valor devolvido por uma consulta, por um cartão da conversa ou dito pelo dono',
    );
  });
});
