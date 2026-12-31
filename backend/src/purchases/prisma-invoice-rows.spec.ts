import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import {
  buildHistoryMap,
  buildLinksMap,
  type RawInvoiceRow,
  toInvoiceRowWithAlerts,
} from './prisma-invoice-rows.js';

describe('prisma-invoice-rows', () => {
  it('buildLinksMap monta mapa com chave vendorId|code', () => {
    const map = buildLinksMap([
      {
        vendorId: 1,
        code: '100',
        baseQuantity: new Prisma.Decimal('36'),
        label: 'cx 36',
        productName: 'Hambúrguer Seara 56g',
        unit: 'CX',
        supply: {
          id: 10,
          name: 'Hambúrguer',
          unitCost: new Prisma.Decimal('1.2444'),
          deductOnSale: true,
        },
      },
    ]);
    expect(map.get('1|100')).toEqual({
      supplyId: 10,
      supplyName: 'Hambúrguer',
      baseQuantity: '36',
      label: 'cx 36',
      productName: 'Hambúrguer Seara 56g',
      unit: 'CX',
      unitCost: '1.2444',
      deductOnSale: true,
    });
  });

  it('buildHistoryMap agrupa históricos por supplyId', () => {
    const map = buildHistoryMap([
      {
        supplyId: 10,
        oldUnitCost: new Prisma.Decimal('1.0000'),
        newUnitCost: new Prisma.Decimal('1.2444'),
        changeSet: { createdAt: new Date('2026-10-01') },
      },
    ]);
    expect(map.get(10)).toHaveLength(1);
    expect(map.get(10)?.[0].newUnitCost).toBe('1.2444');
  });

  it('toInvoiceRowWithAlerts inclui stockEnteredAt e stockEnteredByName', () => {
    const row: RawInvoiceRow = {
      id: 1,
      expenseId: 10,
      vendorId: 1,
      number: 100,
      series: 1,
      issuedAt: new Date('2026-11-14T12:00:00Z'),
      amountDue: new Prisma.Decimal('100.00'),
      stockEnteredAt: new Date('2026-11-14T14:30:00Z'),
      stockEnteredBy: { name: 'Admin Lanches' },
      vendor: { legalName: 'Mercado S/A', nickname: 'Mercado' },
      expense: {
        amount: new Prisma.Decimal('100.00'),
        closing: { businessDate: new Date('2026-11-14T00:00:00Z') },
      },
      items: [],
    };
    const res = toInvoiceRowWithAlerts(row, new Map(), new Map());
    expect(res.stockEnteredAt).toBe('2026-11-14T14:30:00.000Z');
    expect(res.stockEnteredByName).toBe('Admin Lanches');
  });
  it('cupom sem nota fiscal vai sem número nem série', () => {
    const row: RawInvoiceRow = {
      id: 1,
      expenseId: 10,
      vendorId: 1,
      number: null,
      series: null,
      issuedAt: new Date('2026-12-30T15:00:00Z'),
      amountDue: new Prisma.Decimal('95.98'),
      stockEnteredAt: null,
      stockEnteredBy: null,
      vendor: { legalName: 'Mercado S/A', nickname: null },
      expense: {
        amount: new Prisma.Decimal('95.98'),
        closing: { businessDate: new Date('2026-12-30T00:00:00Z') },
      },
      items: [],
    };
    const shown = toInvoiceRowWithAlerts(row, new Map(), new Map());
    expect(shown).toMatchObject({ number: null, series: null });
  });

  it('toInvoiceRowWithAlerts manda o id de cada item (a entrada no estoque escolhe por ele)', () => {
    const row: RawInvoiceRow = {
      id: 1,
      expenseId: 10,
      vendorId: 1,
      number: 100,
      series: 1,
      issuedAt: new Date('2026-11-14T12:00:00Z'),
      amountDue: new Prisma.Decimal('100.00'),
      stockEnteredAt: null,
      stockEnteredBy: null,
      vendor: { legalName: 'Mercado S/A', nickname: 'Mercado' },
      expense: {
        amount: new Prisma.Decimal('100.00'),
        closing: { businessDate: new Date('2026-11-14T00:00:00Z') },
      },
      items: [
        {
          id: 77,
          position: 3,
          code: '73648',
          description: 'HAMB FAROESTE 36X56G',
          quantity: new Prisma.Decimal('2'),
          unit: 'Cx',
          unitPrice: new Prisma.Decimal('44.89'),
          discount: new Prisma.Decimal('0'),
          total: new Prisma.Decimal('89.78'),
          outsideBusiness: false,
        },
      ],
    };
    const res = toInvoiceRowWithAlerts(row, new Map(), new Map());
    expect(res.items[0]).toMatchObject({ id: 77, position: 3 });
  });

  it('linha avulsa (UN) de código ligado como fardo (FD) mostra base 1 e o preço da lata', () => {
    const links = buildLinksMap([
      {
        vendorId: 3,
        code: '16809',
        baseQuantity: new Prisma.Decimal('12'),
        label: 'fardo 12',
        productName: 'Amstel lata 350 ml',
        unit: 'FD',
        supply: {
          id: 85,
          name: 'Amstel Lata 350ml',
          unitCost: new Prisma.Decimal('3.39'),
          deductOnSale: true,
        },
      },
    ]);
    const row: RawInvoiceRow = {
      id: 86,
      expenseId: 114,
      vendorId: 3,
      number: 1,
      series: 1,
      issuedAt: new Date('2026-12-05T21:55:00Z'),
      amountDue: new Prisma.Decimal('37.08'),
      stockEnteredAt: null,
      stockEnteredBy: null,
      vendor: { legalName: 'Mercado S/A', nickname: 'Mercado' },
      expense: {
        amount: new Prisma.Decimal('37.08'),
        closing: { businessDate: new Date('2026-12-05T00:00:00Z') },
      },
      items: [
        {
          id: 851,
          position: 11,
          code: '16809',
          description: 'CERV AMSTEL LT 350ML',
          quantity: new Prisma.Decimal('12'),
          unit: 'UN',
          unitPrice: new Prisma.Decimal('3.09'),
          discount: new Prisma.Decimal('0'),
          total: new Prisma.Decimal('37.08'),
          outsideBusiness: false,
        },
      ],
    };
    const [item] = toInvoiceRowWithAlerts(row, links, new Map()).items;
    // A unidade da ligação vai junto: o "Ligar a insumo" não deixa regravar pela linha UN.
    expect(item.link).toMatchObject({
      baseQuantity: '1',
      label: null,
      unit: 'FD',
    });
    expect(item.alert?.paidPerUnit).toBe('3.09');
  });
});

describe('toInvoiceRowWithAlerts com desconto por item (2026-12-19)', () => {
  it('a linha leva o desconto, o unitário pago e o alerta pelo preço pago', () => {
    const links = buildLinksMap([
      {
        vendorId: 1,
        code: '2',
        baseQuantity: new Prisma.Decimal('1'),
        label: null,
        productName: 'Refri 1L',
        unit: null,
        supply: {
          id: 30,
          name: 'Refri 1L',
          unitCost: new Prisma.Decimal('7.00'),
          deductOnSale: true,
        },
      },
    ]);
    const row: RawInvoiceRow = {
      id: 1,
      expenseId: 10,
      vendorId: 1,
      number: 100,
      series: 1,
      issuedAt: new Date('2026-12-19T12:00:00Z'),
      amountDue: new Prisma.Decimal('40.74'),
      stockEnteredAt: null,
      stockEnteredBy: null,
      vendor: { legalName: 'Mercado S/A', nickname: 'Mercado' },
      expense: {
        amount: new Prisma.Decimal('40.74'),
        closing: { businessDate: new Date('2026-12-19T00:00:00Z') },
      },
      items: [
        {
          id: 5,
          position: 2,
          code: '2',
          description: 'REF PET 1L COLA',
          quantity: new Prisma.Decimal('6'),
          unit: 'UN',
          unitPrice: new Prisma.Decimal('7.15'),
          discount: new Prisma.Decimal('2.16'),
          total: new Prisma.Decimal('42.90'),
          outsideBusiness: false,
        },
      ],
    };
    const [coca] = toInvoiceRowWithAlerts(row, links, new Map()).items;
    expect(coca).toMatchObject({
      unitPrice: '7.15',
      discount: '2.16',
      paidUnitPrice: '6.7900',
      alert: { paidPerUnit: '6.79', diffPercent: '-3.0', above: false },
    });
  });
});
