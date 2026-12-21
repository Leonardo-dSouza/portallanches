import { toConversationMessage } from './prisma-assistant.repository.js';

const createdAt = new Date('2026-12-11T22:00:00.000Z');
const EMPTY = { cards: [], unverified: [], runId: null, refineOf: null };

describe('toConversationMessage', () => {
  it('converte a linha e mantém as fontes { tool, label }', () => {
    const row = {
      id: 7,
      role: 'ASSISTANT' as const,
      content: 'Você vende 42 pães por dia.',
      sources: [{ tool: 'GetSupplyConsumptionTool', label: 'Consumo de pão' }],
      ...EMPTY,
      createdAt,
    };

    expect(toConversationMessage(row)).toEqual({
      id: 7,
      role: 'ASSISTANT',
      content: 'Você vende 42 pães por dia.',
      sources: [{ tool: 'GetSupplyConsumptionTool', label: 'Consumo de pão' }],
      ...EMPTY,
      createdAt,
    });
  });

  it('descarta fonte fora do formato e jsonb que não é lista', () => {
    const odd = {
      id: 1,
      role: 'USER' as const,
      content: 'oi',
      ...EMPTY,
      createdAt,
    };

    const fromObject = toConversationMessage({
      ...odd,
      sources: { tool: 'x' },
    });
    const fromMixed = toConversationMessage({
      ...odd,
      sources: [{ tool: 'A', label: 'a' }, { tool: 3 }, 'texto', null],
    });

    expect(fromObject.sources).toEqual([]);
    expect(fromMixed.sources).toEqual([{ tool: 'A', label: 'a' }]);
  });

  it('cartões e marcas: só o que tem o formato fica', () => {
    const card = {
      kind: 'stock',
      v: 1,
      options: [],
      rows: [],
      leftOut: [],
      source: null,
    };
    const message = toConversationMessage({
      id: 2,
      role: 'ASSISTANT',
      content: 'ok',
      sources: [],
      cards: [card, { kind: 'stock' }, null],
      unverified: ['R$ 5,00', 3],
      runId: 9,
      refineOf: null,
      createdAt,
    });

    expect(message.cards).toEqual([card]);
    expect(message.unverified).toEqual(['R$ 5,00']);
    expect(message.runId).toBe(9);
  });
});
