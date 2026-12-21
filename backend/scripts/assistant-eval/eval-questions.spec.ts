import { TOOL_TEXTS } from '../../src/assistant/constants/tool-descriptions.js';
import { EVAL_QUESTIONS } from './eval-questions.js';

const byQuestion = (question: string) =>
  EVAL_QUESTIONS.find((item) => item.question === question);

describe('EVAL_QUESTIONS', () => {
  it('só espera ferramentas que existem no catálogo do assistente', () => {
    const known = Object.keys(TOOL_TEXTS);
    const expected = EVAL_QUESTIONS.flatMap((item) => item.expectTools ?? []);
    expect(expected.filter((name) => !known.includes(name))).toEqual([]);
  });

  it('não repete pergunta', () => {
    const questions = EVAL_QUESTIONS.map((item) => item.question);
    expect(new Set(questions).size).toBe(questions.length);
  });

  it('cobre nomes, períodos e contas da Etapa 1.5 com as ferramentas certas', () => {
    expect(byQuestion('Quantas cocas vendi?')?.expectTools).toEqual([
      'get_product_sales',
    ]);
    expect(byQuestion('Média mensal de vendas')?.expectTools).toEqual([
      'get_sales_by_month',
    ]);
    expect(
      byQuestion(
        'Quanto dá outubro mais novembro, menos os gastos de novembro?',
      )?.expectTools,
    ).toContain('calcular');
    expect(byQuestion('Quanto tenho de leite ninho?')?.expectTools).toEqual([
      'get_stock_status',
    ]);
  });

  it('a pergunta composta pede as três consultas e a soma', () => {
    const composed = byQuestion(
      'Quantas cocas e x salada vendi nas últimas 4 semanas, quanto pão pedir para sexta, e some as vendas das cocas e do x salada',
    );
    expect(composed?.expectTools).toEqual([
      'get_product_sales',
      'forecast_supply_order',
      'calcular',
    ]);
    expect(composed?.check).toContain('6 passos');
  });
});
