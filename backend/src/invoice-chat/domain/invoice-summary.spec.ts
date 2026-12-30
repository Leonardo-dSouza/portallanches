import type { InvoiceEntrySummary } from '../../expenses/expenses.api.js';
import type { NfceItem } from '../../nfce/nfce-invoice.js';
import { choicesOf, sampleInvoice } from '../invoice-chat-fakes.fixture.js';
import { changeLines } from './change-lines.js';
import type { DraftChoices } from './draft-choices.js';
import { infoText, noteText } from './invoice-summary.js';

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
  unit: 'KG',
  unitPrice: '1',
  total,
});

const INVOICE = sampleInvoice({
  issuedAt: new Date('2026-12-22T20:14:11.000Z'),
  discount: '7.86',
  items: [
    itemOf(1, 'BACON FAT EXEMPLO', '1', '32.90'),
    itemOf(2, 'Queijo prato', '2.5', '79.80'),
    itemOf(3, 'Coca 600', '12', '48.00'),
    itemOf(4, 'Pão de forma', '1', '1009.90'),
    itemOf(5, 'Detergente', '2', '5.00'),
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

const noteOf = (
  choices: Partial<DraftChoices> = {},
  invoice = INVOICE,
  summary: Partial<InvoiceEntrySummary> = {},
): string =>
  noteText(
    { invoice, choices: choicesOf(choices) },
    { ...SUMMARY, ...summary },
  );

const infoOf = (
  choices: Partial<DraftChoices> = {},
  typeName: string | null = 'Mercadoria',
  summary: Partial<InvoiceEntrySummary> = {},
  changes: string[] = [],
): string =>
  infoText(
    { invoice: INVOICE, choices: choicesOf(choices) },
    { ...SUMMARY, ...summary },
    { typeName, today: TODAY },
    changes,
  );

describe('noteText', () => {
  it('agrupa os itens pelo destino, com o número da nota', () => {
    expect(noteOf({ outsidePositions: [4] })).toBe(`*Assaí · 22/12 · 5 itens*

*Entra no estoque*
1) 1 kg · Bacon · 32,90
_BACON FAT EXEMPLO_
2) 2,5 kg · Queijo · 79,80
_Queijo prato_

*Só no gasto*
5) 2 kg · Detergente · 5,00

*Sem ligação*
3) 12 kg · Coca 600 · 48,00

*Fora da lanchonete*
4) 1 kg · Pão de forma · 1.009,90`);
  });

  it('item tirado do estoque passa para "Só no gasto"', () => {
    expect(noteOf({ excludedStock: [1, 2] })).toContain(
      '*Só no gasto*\n1) 1 kg · BACON FAT EXEMPLO · 32,90\n2) ',
    );
    expect(noteOf({ excludedStock: [1, 2] })).not.toContain('Entra no estoque');
  });

  it('desconto do item aparece na linha dele', () => {
    const itemDiscounts = [{ position: 2, discount: '5.00' }];
    expect(noteOf({ itemDiscounts })).toContain(
      '2) 2,5 kg · Queijo · 79,80 (desconto 5,00)\n_Queijo prato_',
    );
  });

  it('"*" e "_" no nome não mudam a formatação', () => {
    const items = [1, 3].map((position) =>
      itemOf(position, '*OFERTA* _PAO_DE_QUEIJO_', '1', '9.90'),
    );
    const text = noteOf({}, { ...INVOICE, items });
    expect(text).toContain('1) 1 kg · Bacon · 9,90\n_OFERTA PAO DE QUEIJO_\n');
    expect(text).toContain('3) 1 kg · OFERTA PAO DE QUEIJO · 9,90');
  });

  it('descrição só de sinais: fica o insumo, sem itálico vazio', () => {
    const items = [itemOf(1, '***', '1', '9.90')];
    expect(noteOf({}, { ...INVOICE, items })).toMatch(/· Bacon · 9,90$/);
  });

  it('item no singular', () => {
    const items = INVOICE.items.slice(0, 1);
    expect(noteOf({}, { ...INVOICE, items })).toContain('· 1 item*');
  });

  it('nota de 60 itens: um item por linha, cortável entre linhas', () => {
    const items = Array.from({ length: 60 }, (_, index) =>
      itemOf(index + 1, 'Queijo prato', '1', '10.00'),
    );
    const lines = noteOf({}, { ...INVOICE, items }).split('\n');
    expect(lines.filter((line) => /^\d+\) /.test(line))).toHaveLength(60);
  });
});

describe('infoText', () => {
  it('um dado por linha, em blocos', () => {
    expect(infoOf()).toBe(`*Total: R$ 1.376,01*

Tipo: Mercadoria
Noite: hoje (23/12)

⚠ Desconto de R$ 7,86 sem item
⚠ 1 item sem ligação

Para corrigir, escreva *ajuda*`);
  });

  it('começa pelo que mudou', () => {
    const text = infoOf({}, 'Mercadoria', {}, ['Item 1: desconto de 1,60']);
    expect(text).toMatch(/^Item 1: desconto de 1,60\n\n\*Total: /);
  });

  it('sem avisos, o bloco some', () => {
    const itemDiscounts = [{ position: 2, discount: '7.86' }];
    const summary = { unlinkedPositions: [] };
    expect(infoOf({ itemDiscounts }, 'Mercadoria', summary)).toContain(
      'Noite: hoje (23/12)\n\nPara corrigir',
    );
  });

  it('o aviso de desconto traz só a sobra', () => {
    const itemDiscounts = [{ position: 2, discount: '5.00' }];
    expect(infoOf({ itemDiscounts })).toContain('Desconto de R$ 2,86 sem item');
  });

  it('conta os itens sem ligação', () => {
    const summary = { unlinkedPositions: [3, 5] };
    expect(infoOf({}, 'Mercadoria', summary)).toContain(
      '⚠ 2 itens sem ligação',
    );
  });

  it('cabe com os botões mesmo no pior caso', () => {
    const position = Array.from({ length: 60 }, (_, index) => index + 1);
    const none = choicesOf();
    const itemDiscounts = position.map((at) => ({
      position: at,
      discount: '100.00',
    }));
    const lines = changeLines(
      none,
      { ...none, itemDiscounts },
      { typeName: 'M'.repeat(60), stockPositions: [] },
    );
    expect(infoOf({}, 'M'.repeat(60), {}, lines).length).toBeLessThan(700);
  });

  it('sem tipo, pede para escolher', () => {
    expect(infoOf({}, null)).toContain('Tipo: falta escolher, escreva *tipo*');
  });

  it('noite diferente de hoje mostra só a data', () => {
    expect(infoOf({ businessDate: '2026-12-22' })).toContain('Noite: 22/12\n');
  });
});
