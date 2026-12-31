import { UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { PrismaPurchaseRepository } from './prisma-purchase.repository.js';
import { PrismaOutsideMarksWriter } from '../expenses/prisma-outside-marks.js';
import type { OutsideMarksWriter } from '../expenses/expenses.api.js';
import type { ItemDiscount } from '../expenses/outside-items.js';
import type { OutsideItemsChange } from './purchase-records.js';

class FakePrismaForPurchases {
  lastWhereInvoices: unknown;
  lastWhereItems: unknown;
  lastWhereHistory: unknown;
  lastWhereVendors: unknown;
  lastWhereSnapshot: unknown;
  lastUpsertArgs: unknown;
  lastDeleteArgs: unknown;

  readonly purchaseInvoice = {
    findMany: async (args: { where: unknown }) => {
      this.lastWhereInvoices = args.where;
      return [];
    },
    findUnique: async (args: { where: unknown }) => {
      this.lastWhereSnapshot = args.where;
      return null;
    },
  };

  readonly purchaseInvoiceItem = {
    findMany: async (args: { where: unknown }) => {
      this.lastWhereItems = args.where;
      this.lastWhereHistory = args.where;
      return [];
    },
  };

  readonly vendor = {
    findMany: async (args: { select: { invoices: { where: unknown } } }) => {
      this.lastWhereVendors = args.select.invoices.where;
      return [];
    },
    findUnique: async (args: { where: { id: number } }) => {
      if (args.where.id === 1) return { id: 1 };
      return null;
    },
  };

  readonly supply = {
    findUnique: async (args: { where: { id: number } }) => {
      if (args.where.id === 10) return { id: 10 };
      return null;
    },
  };

  readonly vendorItemLink = {
    findMany: async () => [],
    upsert: async (args: unknown) => {
      this.lastUpsertArgs = args;
      return {
        id: 1,
        vendorId: 1,
        code: '1128810',
        supplyId: 10,
        baseQuantity: new Prisma.Decimal('36'),
        label: 'cx 36',
      };
    },
    delete: async (args: {
      where: { vendorId_code: { vendorId: number; code: string } };
    }) => {
      this.lastDeleteArgs = args;
      if (args.where.vendorId_code.code === 'not-found') {
        throw new Prisma.PrismaClientKnownRequestError(
          'Record to delete does not exist',
          {
            code: 'P2025',
            clientVersion: '7.10.1',
          },
        );
      }
      return {};
    },
  };

  readonly vendorItemSkip = { deleteMany: async () => ({ count: 0 }) };

  readonly supplyCostHistory = {
    findMany: async () => [],
  };
}

describe('PrismaPurchaseRepository ignora gastos cancelados (2026-11-08)', () => {
  it('filtra expense: { canceledAt: null } em notas, preços, histórico e mercados', async () => {
    const fake = new FakePrismaForPurchases();
    const repo = new PrismaPurchaseRepository(
      fake as unknown as PrismaClient,
      new PrismaOutsideMarksWriter(),
    );
    const range = {
      from: new Date('2026-10-01T00:00:00Z'),
      until: new Date('2026-11-01T00:00:00Z'),
    };

    await repo.listInvoices(range);
    expect(fake.lastWhereInvoices).toMatchObject({
      expense: { canceledAt: null },
    });

    await repo.listItemPrices(range);
    expect(fake.lastWhereItems).toMatchObject({
      invoice: { expense: { canceledAt: null } },
    });

    await repo.listProductHistory(1, '1001', range);
    expect(fake.lastWhereHistory).toMatchObject({
      invoice: { expense: { canceledAt: null } },
    });

    await repo.listVendors(range);
    expect(fake.lastWhereVendors).toMatchObject({
      expense: { canceledAt: null },
    });

    await repo.findOutsideSnapshot(12);
    expect(fake.lastWhereSnapshot).toMatchObject({
      expense: { canceledAt: null },
    });
  });
});

describe('PrismaPurchaseRepository.saveItemLink e deleteItemLink', () => {
  it('lança 422 quando mercado não existe', async () => {
    const fake = new FakePrismaForPurchases();
    const repo = new PrismaPurchaseRepository(
      fake as unknown as PrismaClient,
      new PrismaOutsideMarksWriter(),
    );
    await expect(
      repo.saveItemLink(1, {
        vendorId: 999,
        code: '1128810',
        supplyId: 10,
        baseQuantity: '36',
        label: null,
        productName: 'Hambúrguer Seara 56g',
        unit: null,
      }),
    ).rejects.toThrow(
      new UnprocessableEntityException('Mercado 999 não encontrado'),
    );
  });

  it('lança 422 quando insumo não existe', async () => {
    const fake = new FakePrismaForPurchases();
    const repo = new PrismaPurchaseRepository(
      fake as unknown as PrismaClient,
      new PrismaOutsideMarksWriter(),
    );
    await expect(
      repo.saveItemLink(1, {
        vendorId: 1,
        code: '1128810',
        supplyId: 888,
        baseQuantity: '36',
        label: null,
        productName: 'Hambúrguer Seara 56g',
        unit: null,
      }),
    ).rejects.toThrow(
      new UnprocessableEntityException('Insumo 888 não encontrado'),
    );
  });

  it('persiste upsert da ligação no banco', async () => {
    const fake = new FakePrismaForPurchases();
    const repo = new PrismaPurchaseRepository(
      fake as unknown as PrismaClient,
      new PrismaOutsideMarksWriter(),
    );
    const saved = await repo.saveItemLink(1, {
      vendorId: 1,
      code: '1128810',
      supplyId: 10,
      baseQuantity: '36',
      label: 'cx 36',
      productName: 'Hambúrguer Seara 56g',
      unit: 'CX',
    });
    expect(saved).toEqual({
      id: 1,
      vendorId: 1,
      code: '1128810',
      supplyId: 10,
      baseQuantity: '36',
      label: 'cx 36',
    });
    expect(fake.lastUpsertArgs).toMatchObject({
      where: { vendorId_code: { vendorId: 1, code: '1128810' } },
      create: { unit: 'CX' },
      update: { unit: 'CX' },
    });
  });

  it('deleteItemLink devolve true quando remove e false quando não existe (P2025)', async () => {
    const fake = new FakePrismaForPurchases();
    const repo = new PrismaPurchaseRepository(
      fake as unknown as PrismaClient,
      new PrismaOutsideMarksWriter(),
    );
    await expect(repo.deleteItemLink(1, '1128810')).resolves.toBe(true);
    await expect(repo.deleteItemLink(1, 'not-found')).resolves.toBe(false);
  });
});

/** A porta dos gastos (Bloco 6): guarda cada troca de marcas da nota. */
class FakeOutsideMarksWriter implements OutsideMarksWriter {
  readonly replaced: { items: unknown; positions: number[] }[] = [];
  readonly discounted: { items: unknown; discounts: ItemDiscount[] }[] = [];

  async replace(
    _tx: Prisma.TransactionClient,
    items: Prisma.PurchaseInvoiceItemWhereInput,
    positions: number[],
  ): Promise<void> {
    this.replaced.push({ items, positions });
  }

  async replaceDiscounts(
    _tx: Prisma.TransactionClient,
    items: Prisma.PurchaseInvoiceItemWhereInput,
    discounts: ItemDiscount[],
  ): Promise<void> {
    this.discounted.push({ items, discounts });
  }
}

/** Banco de "fora da lanchonete": `matched` = quantos gastos ainda têm o valor de antes. */
class FakeOutsideItemsDb {
  readonly invoiceUpdates: unknown[] = [];

  constructor(private readonly matched: number) {}

  readonly expense = { updateMany: async () => ({ count: this.matched }) };

  readonly purchaseInvoice = {
    update: async (args: unknown) => {
      this.invoiceUpdates.push(args);
    },
  };

  async $transaction<T>(work: (tx: this) => Promise<T>): Promise<T> {
    return work(this);
  }
}

const OUTSIDE_CHANGE: OutsideItemsChange = {
  expenseId: 30,
  invoiceId: 12,
  previousAmount: '100.00',
  expenseAmount: '80.00',
  businessDiscount: '0.00',
  positions: [9, 10],
};

describe('PrismaPurchaseRepository.saveOutsideItems (marcas pela porta, Bloco 6)', () => {
  it('troca valor, desconto e marcas da nota na mesma transação', async () => {
    const db = new FakeOutsideItemsDb(1);
    const marks = new FakeOutsideMarksWriter();
    const repo = new PrismaPurchaseRepository(
      db as unknown as PrismaClient,
      marks,
    );

    await expect(repo.saveOutsideItems(OUTSIDE_CHANGE)).resolves.toBe(true);
    expect(db.invoiceUpdates).toHaveLength(1);
    expect(marks.replaced).toEqual([
      { items: { invoiceId: 12 }, positions: [9, 10] },
    ]);
    expect(marks.discounted).toEqual([]);
  });

  it('com descontos dos itens, troca os descontos pela porta (2026-12-19)', async () => {
    const db = new FakeOutsideItemsDb(1);
    const marks = new FakeOutsideMarksWriter();
    const repo = new PrismaPurchaseRepository(
      db as unknown as PrismaClient,
      marks,
    );
    const itemDiscounts = [{ position: 2, discount: '2.16' }];

    await repo.saveOutsideItems({ ...OUTSIDE_CHANGE, itemDiscounts });

    expect(marks.discounted).toEqual([
      { items: { invoiceId: 12 }, discounts: itemDiscounts },
    ]);
  });

  it('gasto mudado por outra tela no meio: false e nada gravado', async () => {
    const db = new FakeOutsideItemsDb(0);
    const marks = new FakeOutsideMarksWriter();
    const repo = new PrismaPurchaseRepository(
      db as unknown as PrismaClient,
      marks,
    );

    await expect(repo.saveOutsideItems(OUTSIDE_CHANGE)).resolves.toBe(false);
    expect(marks.replaced).toEqual([]);
  });
});

/** Itens de nota já com as colunas de preço, devolvidos a qualquer consulta. */
class FakePricedItemsDb {
  constructor(private readonly rows: unknown[]) {}

  readonly purchaseInvoiceItem = { findMany: async () => this.rows };
}

describe('PrismaPurchaseRepository pelo preço pago (desconto por item, 2026-12-19)', () => {
  const RANGE = {
    from: new Date('2026-12-01T03:00:00Z'),
    until: new Date('2026-12-20T03:00:00Z'),
  };
  const cocaRow = {
    invoiceId: 9,
    position: 2,
    code: '2',
    description: 'REF PET 1L COLA',
    quantity: new Prisma.Decimal('6'),
    unit: 'UN',
    unitPrice: new Prisma.Decimal('7.15'),
    discount: new Prisma.Decimal('2.16'),
    total: new Prisma.Decimal('42.90'),
    invoice: {
      number: 113,
      issuedAt: new Date('2026-12-19T12:00:00Z'),
      vendorId: 1,
      vendor: { nickname: 'Mercado', legalName: 'MERCADO S/A' },
    },
  };
  const repoOf = (rows: unknown[]) =>
    new PrismaPurchaseRepository(
      new FakePricedItemsDb(rows) as unknown as PrismaClient,
      new FakeOutsideMarksWriter(),
    );

  it('linha de Preços leva o unitário pago', async () => {
    const [row] = await repoOf([cocaRow]).listItemPrices(RANGE);
    expect(row).toMatchObject({ unitPrice: '7.15', paidUnitPrice: '6.7900' });
  });

  it('histórico do produto leva o unitário pago', async () => {
    const [row] = await repoOf([cocaRow]).listProductHistory(1, '2', RANGE);
    expect(row).toMatchObject({ unitPrice: '7.15', paidUnitPrice: '6.7900' });
  });
});
