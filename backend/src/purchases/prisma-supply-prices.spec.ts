import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client.js';
import { listLastPrices, listSupplyPrices } from './prisma-supply-prices.js';
import { RecordingPurchasePrisma } from './purchase-prisma.fixture.js';

const decimal = (value: string) => ({ toString: () => value });
const money = (value: string) => ({
  toString: () => value,
  toFixed: () => value,
});

function lastPriceLink(vendorId: number, code: string, supplyId: number) {
  return {
    vendorId,
    code,
    supplyId,
    baseQuantity: decimal('1'),
    label: null,
    productName: null,
    supply: { unitCost: decimal('10') },
  };
}

function lastPriceItem(vendorId: number, code: string, issuedAt: string) {
  return {
    code,
    description: `ITEM ${code}`,
    quantity: decimal('1'),
    unit: 'un',
    unitPrice: decimal('10'),
    discount: decimal('0'),
    invoice: {
      id: vendorId * 1000 + Number(code),
      issuedAt: new Date(issuedAt),
      vendorId,
      vendor: { nickname: `Fornecedor ${vendorId}`, legalName: 'RAZAO' },
    },
  };
}

// 2026-11-23: o OR com uma entrada por ligação (198) levava o Postgres da produção ao teto de 768 MB e a
// rota caía. O banco filtra por IN; o casamento exato fornecedor|código continua no JS.
describe('listLastPrices sem OR por ligação', () => {
  it('listLastPrices filtra por IN, sem OR', async () => {
    const fake = new RecordingPurchasePrisma({
      links: [
        lastPriceLink(1, '100', 10),
        lastPriceLink(2, '100', 20),
        lastPriceLink(1, '200', 30),
      ],
      items: [],
    });

    await listLastPrices(fake.asPrisma());

    expect(fake.itemWheres).toEqual([
      {
        outsideBusiness: false,
        code: { in: ['100', '200'] },
        invoice: { vendorId: { in: [1, 2] }, expense: { canceledAt: null } },
      },
    ]);
    expect(fake.expenseItemWheres).toEqual([
      {
        amount: { not: null },
        expense: { canceledAt: null },
      },
    ]);
  });

  it('listLastPrices ignora o código ligado só em outro fornecedor', async () => {
    const fake = new RecordingPurchasePrisma({
      links: [lastPriceLink(1, '100', 10), lastPriceLink(2, '200', 20)],
      items: [
        lastPriceItem(2, '100', '2026-11-20T10:00:00Z'),
        lastPriceItem(1, '100', '2026-11-14T10:00:00Z'),
      ],
    });

    const lastPrices = await listLastPrices(fake.asPrisma());

    expect(Object.keys(lastPrices)).toEqual(['10']);
    expect(lastPrices[10].issuedAt).toBe('2026-11-14T10:00:00.000Z');
  });

  it('listLastPrices pega a nota mais nova entre as ligações do insumo', async () => {
    const fake = new RecordingPurchasePrisma({
      links: [lastPriceLink(1, '100', 10), lastPriceLink(2, '300', 10)],
      items: [
        lastPriceItem(2, '300', '2026-11-20T10:00:00Z'),
        lastPriceItem(1, '100', '2026-11-14T10:00:00Z'),
      ],
    });

    const lastPrices = await listLastPrices(fake.asPrisma());

    expect(lastPrices[10].issuedAt).toBe('2026-11-20T10:00:00.000Z');
    expect(lastPrices[10].vendorName).toBe('Fornecedor 2');
  });

  it('listLastPrices escolhe o mais novo entre nota e item de gasto', async () => {
    const fake = new RecordingPurchasePrisma({
      links: [lastPriceLink(1, '100', 10), lastPriceLink(1, '200', 20)],
      items: [
        lastPriceItem(1, '100', '2026-11-14T10:00:00Z'),
        lastPriceItem(1, '200', '2026-11-25T10:00:00Z'),
      ],
      expenseItems: [
        {
          supplyId: 10,
          quantity: decimal('48'),
          amount: money('69.60'),
          supply: { unitCost: decimal('1.45') },
          expense: {
            createdAt: new Date('2026-11-20T10:00:00Z'),
            expenseType: { name: 'Pães e Cia' },
          },
        },
        {
          supplyId: 20,
          quantity: decimal('1'),
          amount: money('12.00'),
          supply: { unitCost: decimal('10') },
          expense: {
            createdAt: new Date('2026-11-18T10:00:00Z'),
            expenseType: { name: 'Fornecedor Gasto' },
          },
        },
      ],
    });

    const lastPrices = await listLastPrices(fake.asPrisma());

    expect(lastPrices[10]).toMatchObject({
      source: 'expense',
      issuedAt: '2026-11-20T10:00:00.000Z',
      vendorName: 'Pães e Cia',
      paidPerUnit: '1.45',
    });
    expect(lastPrices[20]).toMatchObject({
      source: 'invoice',
      issuedAt: '2026-11-25T10:00:00.000Z',
      vendorName: 'Fornecedor 1',
    });
  });

  it('listLastPrices: lata avulsa (UN) de código ligado como fardo (FD) custa o preço da lata', async () => {
    const fake = new RecordingPurchasePrisma({
      links: [
        {
          ...lastPriceLink(3, '16809', 85),
          baseQuantity: decimal('12'),
          label: 'fardo 12',
          unit: 'FD',
        },
      ],
      items: [
        {
          ...lastPriceItem(3, '16809', '2026-12-05T21:55:00Z'),
          unit: 'UN',
          unitPrice: decimal('3.09'),
          discount: decimal('0'),
        },
      ],
    });

    const lastPrices = await listLastPrices(fake.asPrisma());

    expect(lastPrices[85].paidPerUnit).toBe('3.09');
  });

  it('listLastPrices sem ligação não lê as notas', async () => {
    const fake = new RecordingPurchasePrisma({ links: [], items: [] });

    expect(await listLastPrices(fake.asPrisma())).toEqual({});
    expect(fake.itemWheres).toEqual([]);
  });
});

describe('prisma-supply-prices', () => {
  it('listSupplyPrices busca compras de nota e gasto do insumo, mais nova primeiro', async () => {
    const prisma = {
      supply: {
        findUnique: vi.fn().mockResolvedValue({
          id: 10,
          name: 'Hambúrguer 56g',
          countUnit: 'un',
          unitCost: decimal('1.2444'),
        }),
      },
      vendorItemLink: {
        findMany: vi.fn().mockResolvedValue([
          {
            vendorId: 1,
            code: '100',
            supplyId: 10,
            baseQuantity: decimal('36'),
            label: 'cx 36',
            productName: null,
            supply: { unitCost: decimal('1.2444') },
          },
        ]),
      },
      supplyCostHistory: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      purchaseInvoiceItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            description: 'HAMB FAROESTE 36X56G',
            quantity: decimal('2'),
            unit: 'cx',
            unitPrice: decimal('44.89'),
            discount: decimal('0'),
            code: '100',
            invoice: {
              id: 1,
              issuedAt: new Date('2026-11-14T10:00:00Z'),
              vendorId: 1,
              vendor: { nickname: 'Assaí', legalName: 'SENDAS DISTRIBUIDORA' },
            },
          },
        ]),
      },
      expenseItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            typedAmount: decimal('48'),
            packageName: null,
            quantity: decimal('48'),
            amount: money('69.60'),
            expense: {
              createdAt: new Date('2026-11-16T10:00:00Z'),
              expenseType: { name: 'Pães e Cia' },
            },
          },
        ]),
      },
    } as unknown as PrismaClient;

    const rows = await listSupplyPrices(prisma, 10);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      source: 'expense',
      invoiceId: null,
      issuedAt: '2026-11-16T10:00:00.000Z',
      vendorName: 'Pães e Cia',
      productName: 'Hambúrguer 56g',
      description: 'Hambúrguer 56g',
      quantity: '48',
      unit: 'un',
      unitPrice: '69.60',
      label: null,
      baseQuantity: '48',
      paidPerUnit: '1.45',
      grossPerUnit: null,
      basePerUnit: '1.2444',
      diffPercent: '16.5',
      above: true,
    });
    expect(rows[1]).toEqual({
      source: 'invoice',
      invoiceId: 1,
      issuedAt: '2026-11-14T10:00:00.000Z',
      vendorName: 'Assaí',
      // Ligação antiga sem produto: mostra a descrição da nota.
      productName: 'HAMB FAROESTE 36X56G',
      description: 'HAMB FAROESTE 36X56G',
      quantity: '2',
      unit: 'cx',
      unitPrice: '44.89',
      label: 'cx 36',
      baseQuantity: '36',
      paidPerUnit: '1.2469',
      grossPerUnit: null,
      basePerUnit: '1.2444',
      diffPercent: '0.2',
      above: true,
    });
  });

  it('listLastPrices traz compra mais recente sem N+1', async () => {
    const prisma = {
      vendorItemLink: {
        findMany: vi.fn().mockResolvedValue([
          {
            vendorId: 1,
            code: '100',
            supplyId: 10,
            baseQuantity: decimal('36'),
            label: 'cx 36',
            supply: { unitCost: decimal('1.2444') },
          },
        ]),
      },
      purchaseInvoiceItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            description: 'HAMB FAROESTE',
            quantity: decimal('2'),
            unit: 'cx',
            unitPrice: decimal('44.89'),
            discount: decimal('0'),
            code: '100',
            invoice: {
              id: 1,
              issuedAt: new Date('2026-11-14T10:00:00Z'),
              vendorId: 1,
              vendor: { nickname: null, legalName: 'SENDAS DISTRIBUIDORA' },
            },
          },
        ]),
      },
      expenseItem: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      supplyCostHistory: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaClient;

    const lastPrices = await listLastPrices(prisma);
    expect(lastPrices).toEqual({
      10: {
        source: 'invoice',
        issuedAt: '2026-11-14T10:00:00.000Z',
        vendorName: 'SENDAS DISTRIBUIDORA',
        paidPerUnit: '1.2469',
        grossPerUnit: null,
        diffPercent: '0.2',
        above: true,
      },
    });
  });

  it('insumo sem custo base: base e diferença nulas, nunca zero', async () => {
    const prisma = {
      supply: {
        findUnique: vi.fn().mockResolvedValue({
          id: 10,
          name: 'Hambúrguer 56g',
          countUnit: 'un',
          unitCost: null,
        }),
      },
      vendorItemLink: {
        findMany: vi.fn().mockResolvedValue([
          {
            vendorId: 1,
            code: '100',
            supplyId: 10,
            baseQuantity: decimal('36'),
            label: 'cx 36',
            supply: { unitCost: null },
          },
        ]),
      },
      supplyCostHistory: { findMany: vi.fn().mockResolvedValue([]) },
      purchaseInvoiceItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            description: 'HAMB FAROESTE 36X56G',
            quantity: decimal('2'),
            unit: 'cx',
            unitPrice: decimal('44.89'),
            discount: decimal('0'),
            code: '100',
            invoice: {
              id: 1,
              issuedAt: new Date('2026-11-14T10:00:00Z'),
              vendorId: 1,
              vendor: { nickname: 'Assaí', legalName: 'SENDAS DISTRIBUIDORA' },
            },
          },
        ]),
      },
      expenseItem: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaClient;

    const [row] = await listSupplyPrices(prisma, 10);

    expect(row).toMatchObject({
      paidPerUnit: '1.2469',
      basePerUnit: null,
      diffPercent: null,
      above: false,
    });
  });

  it('listSupplyPrices: lata avulsa (UN) de ligação de fardo (FD) mostra base 1 e o preço da lata', async () => {
    const prisma = {
      supply: {
        findUnique: vi.fn().mockResolvedValue({
          id: 85,
          name: 'Amstel Lata 350ml',
          countUnit: 'un',
          unitCost: decimal('3.39'),
        }),
      },
      vendorItemLink: {
        findMany: vi.fn().mockResolvedValue([
          {
            vendorId: 3,
            code: '16809',
            supplyId: 85,
            baseQuantity: decimal('12'),
            label: 'fardo 12',
            productName: 'Amstel lata 350 ml',
            unit: 'FD',
            supply: { unitCost: decimal('3.39') },
          },
        ]),
      },
      supplyCostHistory: { findMany: vi.fn().mockResolvedValue([]) },
      purchaseInvoiceItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            description: 'CERV AMSTEL LT 350ML',
            quantity: decimal('12'),
            unit: 'UN',
            unitPrice: decimal('3.09'),
            discount: decimal('0'),
            code: '16809',
            invoice: {
              id: 86,
              issuedAt: new Date('2026-12-05T21:55:00Z'),
              vendorId: 3,
              vendor: { nickname: 'Mercado', legalName: 'RAZAO' },
            },
          },
        ]),
      },
      expenseItem: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaClient;

    const [row] = await listSupplyPrices(prisma, 85);

    expect(row).toMatchObject({
      baseQuantity: '1',
      label: null,
      paidPerUnit: '3.09',
    });
  });
});

describe('preço por insumo pelo valor pago (desconto por item, 2026-12-19)', () => {
  const discountedItem = {
    ...lastPriceItem(1, '100', '2026-12-19T10:00:00Z'),
    quantity: decimal('6'),
    unitPrice: decimal('7.15'),
    discount: decimal('2.16'),
  };

  it('listLastPrices compara o pago e manda o cheio por unidade', async () => {
    const fake = new RecordingPurchasePrisma({
      links: [lastPriceLink(1, '100', 10)],
      items: [discountedItem],
    });

    const lastPrices = await listLastPrices(fake.asPrisma());

    expect(lastPrices[10]).toMatchObject({
      paidPerUnit: '6.79',
      grossPerUnit: '7.15',
      diffPercent: '-32.1',
    });
  });

  it('listLastPrices sem desconto não manda o cheio', async () => {
    const fake = new RecordingPurchasePrisma({
      links: [lastPriceLink(1, '100', 10)],
      items: [lastPriceItem(1, '100', '2026-12-19T10:00:00Z')],
    });
    const lastPrices = await listLastPrices(fake.asPrisma());
    expect(lastPrices[10].grossPerUnit).toBeNull();
  });

  it('listSupplyPrices: a compra com desconto vale o pago, com o cheio ao lado', async () => {
    const prisma = {
      supply: {
        findUnique: vi.fn().mockResolvedValue({
          name: 'Refri 1L',
          countUnit: 'un',
          unitCost: decimal('10'),
        }),
      },
      vendorItemLink: {
        findMany: vi.fn().mockResolvedValue([lastPriceLink(1, '100', 10)]),
      },
      supplyCostHistory: { findMany: vi.fn().mockResolvedValue([]) },
      purchaseInvoiceItem: {
        findMany: vi.fn().mockResolvedValue([discountedItem]),
      },
      expenseItem: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaClient;

    const [row] = await listSupplyPrices(prisma, 10);

    expect(row).toMatchObject({
      unitPrice: '7.15',
      paidPerUnit: '6.79',
      grossPerUnit: '7.15',
    });
  });
});
