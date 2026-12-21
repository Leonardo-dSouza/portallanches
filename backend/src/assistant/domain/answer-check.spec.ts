import type { AnswerEvidence } from '../contracts/answer-parts.js';
import { unverifiedValues } from './answer-check.js';

const evidence = (parts: Partial<AnswerEvidence> = {}): AnswerEvidence => ({
  toolOutputs: [],
  cardTexts: [],
  questions: [],
  ...parts,
});

describe('unverifiedValues', () => {
  it('R$ sem fonte é marcado; presente numa saída de ferramenta, não', () => {
    const text = 'Somando dá R$ 7.183,50.';
    expect(unverifiedValues(text, evidence(), false)).toEqual(['R$ 7.183,50']);
    expect(
      unverifiedValues(
        text,
        evidence({ toolOutputs: [{ total: '7183.50' }] }),
        false,
      ),
    ).toEqual([]);
  });

  it('R$ do texto de um cartão gravado ou da pergunta do dono vale como fonte', () => {
    const text = 'Outubro teve R$ 4.943,40 e você citou R$ 100,00.';
    const found = evidence({
      cardTexts: ['outubro de 2026 — R$ 4.943,40 — 120 pedidos'],
      questions: ['e se eu gastar R$ 100?'],
    });
    expect(unverifiedValues(text, found, false)).toEqual([]);
  });

  it('valor que só existe numa resposta anterior do modelo continua sem fonte', () => {
    // A evidência não tem campo para respostas do modelo: o runner só passa saídas, cartões e perguntas.
    const previousAnswer = 'Total no período: R$ 14.728,14';
    const text = `Como eu disse, ${previousAnswer.slice(18)}.`;
    expect(unverifiedValues(text, evidence(), false)).toEqual(['R$ 14.728,14']);
  });

  it('com cartão: quantidade do comentário confere com o cartão', () => {
    const found = evidence({ cardTexts: ['Total — 98 un — R$ 1.470,00'] });
    expect(unverifiedValues('Vendeu 98 Cocas.', found, true)).toEqual([]);
    expect(unverifiedValues('Vendeu 99 Cocas.', found, true)).toEqual(['99']);
  });

  it('com cartão: períodos, datas e anos não são conferidos', () => {
    const text =
      'Nas últimas 4 semanas, de 16/11 a 13/12/2026, em 2026, há 3 dias e 2 meses, 1 mês, 5 horas.';
    expect(unverifiedValues(text, evidence(), true)).toEqual([]);
  });

  it('com cartão: "últimas 4 sextas" é período, não quantidade', () => {
    const text =
      'Média das últimas 4 sextas e dos 2 últimos sábados: 3 terças.';
    expect(unverifiedValues(text, evidence(), true)).toEqual([]);
  });

  it('com cartão: "7 lanches na sexta" continua conferido', () => {
    expect(
      unverifiedValues('Saíram 7 lanches na sexta.', evidence(), true),
    ).toEqual(['7']);
  });

  it('sem cartão: quantidades não são conferidas', () => {
    expect(unverifiedValues('Vendeu 99 Cocas.', evidence(), false)).toEqual([]);
  });

  it('na ordem do texto e sem repetição; o número dentro do R$ não conta duas vezes', () => {
    const text = 'Foram 7 lanches, R$ 50,00, depois 7 de novo e R$ 50,00.';
    expect(unverifiedValues(text, evidence(), true)).toEqual(['7', 'R$ 50,00']);
  });
});
