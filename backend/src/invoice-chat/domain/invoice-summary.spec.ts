import type { InvoiceEntrySummary } from '../../expenses/expenses.api.js';
import type { NfceItem } from '../../nfce/nfce-invoice.js';
import { choicesOf, sampleInvoice } from '../invoice-chat-fakes.fixture.js';
import type { DraftChoices } from './draft-choices.js';
import { summaryText } from './invoice-summary.js';

const TODAY = '2026-12-23';

const itemOf = (
  position: number,
  description: string,
  quantity: string,
  total: string,
): NfceItem => ({
  position,
  code: String(position),
  description,
  quantity,
  unit: 'kg',
  unitPrice: '1',
  total,
});

const INVOICE = sampleInvoice({
  issuedAt: new Date('2026-12-22T20:14:11.000Z'),
  discount: '7.86',
  items: [
    itemOf(1, 'Bacon', '1', '32.90'),
    itemOf(2, 'Queijo prato', '2.5', '79.80'),
    itemOf(3, 'Coca 600', '12', '48.00'),
    itemOf(4, 'Pão de forma', '1', '1009.90'),
  ],
});

const SUMMARY: InvoiceEntrySummary = {
  vendorName: 'Assaí',
  businessAmount: '1376.01',
  stockCandidates: [1, 2].map((position) => ({
    position,
    supplyId: position,
    supplyName: position === 1 ? 'Bacon' : 'Queijo',
    quantity: '1',
    countUnit: 'kg',
  })),
  unlinkedPositions: [3],
};

const textOf = (
  choices: Partial<DraftChoices> = {},
  summary: Partial<InvoiceEntrySummary> = {},
  typeName: string | null = 'Mercadoria',
  invoice = INVOICE,
): string =>
  summaryText(
    { invoice, choices: choicesOf(choices) },
    { ...SUMMARY, ...summary },
    { typeName, today: TODAY },
  );

describe('summaryText', () => {
  it('segue o modelo aprovado', () => {
    expect(textOf({ outsidePositions: [4] }))
      .toBe(`Assaí · 22/12 · 4 itens · R$ 1.376,01

1. Bacon 1 kg · 32,90
2. Queijo prato 2,5 kg · 79,80
3. Coca 600 12 kg · 48,00
4. Pão de forma 1 kg · 1.009,90

Tipo: Mercadoria · Noite: hoje (23/12)
Fora da lanchonete: 4. Pão de forma
Estoque: 1. Bacon, 2. Queijo
Sem ligação, não entra no estoque: 3. Coca 600
⚠ Desconto de R$ 7,86 sem item
Para corrigir, escreva ajuda.`);
  });

  it('desconto de item aparece na linha dele, e o aviso traz só a sobra', () => {
    const text = textOf({ itemDiscounts: [{ position: 2, discount: '5.00' }] });
    expect(text).toContain('2. Queijo prato 2,5 kg · 79,80 (desconto 5,00)');
    expect(text).toContain('Desconto de R$ 2,86 sem item');
  });

  it('sem sobra de desconto não há aviso', () => {
    const text = textOf({ itemDiscounts: [{ position: 2, discount: '7.86' }] });
    expect(text).not.toContain('sem item');
  });

  it('sem tipo, pede para escolher', () => {
    expect(textOf({}, {}, null)).toContain('Escolha o tipo');
  });

  it('noite diferente de hoje mostra só a data', () => {
    expect(textOf({ businessDate: '2026-12-22' })).toContain('Noite: 22/12');
  });

  it('item tirado do estoque sai da lista; sem nenhum, diz que nada entra', () => {
    expect(textOf({ excludedStock: [1] })).toContain('Estoque: 2. Queijo\n');
    expect(textOf({ excludedStock: [1, 2] })).toContain(
      'Estoque: nenhum item\n',
    );
  });

  it('sem item de fora nem sem ligação, as linhas não aparecem', () => {
    const text = textOf({}, { unlinkedPositions: [] });
    expect(text).not.toMatch(/Fora da lanchonete|Sem ligação/);
  });

  it('nota de 60 itens: um item por linha, cortável entre linhas', () => {
    const items = Array.from({ length: 60 }, (_, index) =>
      itemOf(index + 1, 'Queijo prato', '1', '10.00'),
    );
    const lines = textOf({}, {}, 'Mercadoria', { ...INVOICE, items }).split(
      '\n',
    );
    expect(lines.filter((line) => /^\d+\. /.test(line))).toHaveLength(60);
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThan(200);
  });

  it('item no singular', () => {
    const items = INVOICE.items.slice(0, 1);
    expect(textOf({}, {}, null, { ...INVOICE, items })).toContain('· 1 item ·');
  });
});
