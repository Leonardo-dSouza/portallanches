import { toConversationMessage } from './prisma-assistant.repository.js';

const createdAt = new Date('2026-12-11T22:00:00.000Z');

describe('toConversationMessage', () => {
  it('converte a linha e mantém as fontes { tool, label }', () => {
    const row = {
      id: 7,
      role: 'ASSISTANT' as const,
      content: 'Você vende 42 pães por dia.',
      sources: [{ tool: 'GetSupplyConsumptionTool', label: 'Consumo de pão' }],
      createdAt,
    };

    expect(toConversationMessage(row)).toEqual({
      id: 7,
      role: 'ASSISTANT',
      content: 'Você vende 42 pães por dia.',
      sources: [{ tool: 'GetSupplyConsumptionTool', label: 'Consumo de pão' }],
      createdAt,
    });
  });

  it('descarta fonte fora do formato e jsonb que não é lista', () => {
    const odd = { id: 1, role: 'USER' as const, content: 'oi', createdAt };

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
});
