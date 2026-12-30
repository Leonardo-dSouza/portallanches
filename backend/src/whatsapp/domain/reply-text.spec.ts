import type { ChatAnswer } from '../../assistant/assistant.api.js';
import { phoneCard } from './card-layout.js';
import {
  MESSAGE_MAX_LENGTH,
  choiceRangeText,
  replyMessages,
  textParts,
} from './reply-text.js';

const SALES: ChatAnswer = {
  kind: 'answer',
  messageId: 42,
  sentence: 'Você vendeu R$ 100,00.',
  cardTexts: ['Vendas · esta semana (14/12 a 20/12)\nTotal — R$ 100,00'],
  unverified: [],
  menu: [
    { label: 'Últimas 4 semanas', cardIndex: 0, optionId: 'ultimas_4_semanas' },
    { label: 'Dezembro', cardIndex: 0, optionId: 'mes-2026-12' },
    { label: 'Novembro', cardIndex: 0, optionId: 'mes-2026-11' },
  ],
};
const WARNING = 'Aviso: o bot passou de 800.';

const tableOf = (length: number): string => {
  const line = 'Coca-Cola Lata — 12 un — R$ 72,00\n';
  return line.repeat(Math.ceil(length / line.length)).trimEnd();
};

describe('textParts', () => {
  it('cabe: uma parte só', () => {
    expect(textParts('oi')).toEqual(['oi']);
  });

  it('longo: corta em linha, sem perder nenhuma', () => {
    const text = tableOf(10_000);
    const parts = textParts(text);
    expect(parts.every((part) => part.length <= MESSAGE_MAX_LENGTH)).toBe(true);
    expect(parts.join('\n')).toBe(text);
  });

  it('o corte não separa o item da descrição em itálico, em nenhuma posição', () => {
    const item = '12) 1 un · Ovo · 11,90\n_OVO BCO EXTRA 20UN_\n';
    for (let shift = 1; shift <= item.length; shift++) {
      const text = `${'x'.repeat(shift)}\n${item.repeat(200)}`.trimEnd();
      const parts = textParts(text);
      expect(parts.length).toBeGreaterThan(1);
      expect(parts.every((part) => !part.startsWith('_'))).toBe(true);
      expect(Math.max(...parts.map((part) => part.length))).toBeLessThanOrEqual(
        MESSAGE_MAX_LENGTH,
      );
      expect(parts.join('\n')).toBe(text);
    }
  });
});

describe('replyMessages', () => {
  it('frase, cartão e menu numerado numa mensagem só', () => {
    expect(replyMessages(SALES, null)).toEqual([
      'Você vendeu R$ 100,00.\n\n*Vendas · esta semana (14/12 a 20/12)*\n\n• *Total:* R$ 100,00\n\nResponda com o número:\n1. Últimas 4 semanas\n2. Dezembro\n3. Novembro',
    ]);
  });

  it('refino não tem frase: começa pelo cartão', () => {
    const [text] = replyMessages({ ...SALES, sentence: null }, null);

    expect(text.startsWith('*Vendas · esta semana')).toBe(true);
  });

  it('valor sem fonte sai marcado, antes do menu', () => {
    const answer = { ...SALES, unverified: ['R$ 12,00', 'R$ 3,50'] };
    const [text] = replyMessages(answer, null);

    expect(text).toContain(
      '\n\n⚠ não conferido: R$ 12,00, R$ 3,50\n\nResponda',
    );
  });

  it('sem opções não convida a responder com número; o aviso fecha a mensagem', () => {
    const [text] = replyMessages({ ...SALES, menu: [] }, WARNING);

    expect(text).not.toContain('Responda com o número');
    expect(text.endsWith(`R$ 100,00\n\n${WARNING}`)).toBe(true);
  });

  it('tabela enorme: 3 mensagens no limite, com o menu inteiro no fim', () => {
    const answer = { ...SALES, cardTexts: [tableOf(20_000)] };
    const messages = replyMessages(answer, WARNING);

    expect(messages).toHaveLength(3);
    expect(messages.every((text) => text.length <= MESSAGE_MAX_LENGTH)).toBe(
      true,
    );
    expect(messages[2]).toContain('Lista completa na aba Assistente.');
    expect(messages[2].endsWith(`3. Novembro\n\n${WARNING}`)).toBe(true);
  });

  it('o corte cai em quebra de linha e não perde linha nenhuma', () => {
    const table = tableOf(6000);
    const messages = replyMessages(
      { ...SALES, sentence: null, cardTexts: [table], menu: [] },
      null,
    );

    expect(messages).toHaveLength(2);
    expect(messages.join('\n')).toBe(phoneCard(table));
  });

  it('menu que não cabe junto vai inteiro na mensagem seguinte', () => {
    const answer = { ...SALES, sentence: null, cardTexts: ['x'.repeat(4090)] };
    const messages = replyMessages(answer, null);

    expect(messages).toHaveLength(2);
    expect(messages[1].startsWith('Responda com o número:\n1.')).toBe(true);
  });

  it('linha única maior que o limite é cortada no limite, sem partir emoji', () => {
    const long = `${'x'.repeat(4095)}🍔${'y'.repeat(900)}`;
    const answer = { ...SALES, sentence: long, cardTexts: [], menu: [] };
    const messages = replyMessages(answer, null);

    expect(messages).toHaveLength(2);
    expect(messages[1].startsWith('🍔')).toBe(true);
    expect(messages.join('')).toBe(long);
  });
});

describe('choiceRangeText', () => {
  it('diz os números que valem', () => {
    expect(choiceRangeText(3)).toBe(
      'Escolha de 1 a 3, ou faça outra pergunta.',
    );
    expect(choiceRangeText(1)).toBe('Escolha 1, ou faça outra pergunta.');
  });
});
