import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { PrismaInvoiceLinking } from './prisma-invoice-linking.js';
import type { ChosenLink } from './purchases.api.js';

const ROOT = '11222333';
const LINK: ChosenLink = {
  code: '1003',
  unit: 'UN',
  supplyId: 20,
  supplyName: 'Copo 500ml',
  countUnit: 'un',
  baseQuantity: '50',
  deductOnSale: false,
  productName: 'COPO 500ML PP 50UN',
  replaces: null,
};

/** Uma loja, com as ligações e os "não ligar" em memória. */
class FakeLinkTables {
  readonly links = new Map<string, number>();
  readonly skips = new Set<string>();
  readonly written: unknown[] = [];

  readonly vendor = { findUniqueOrThrow: async () => ({ id: 4 }) };
  readonly vendorItemLink = {
    findUnique: async ({
      where,
    }: {
      where: { vendorId_code: { code: string } };
    }) => {
      const supplyId = this.links.get(where.vendorId_code.code);
      return supplyId === undefined ? null : { supplyId };
    },
    upsert: async ({
      create,
    }: {
      create: { code: string; supplyId: number };
    }) => {
      this.written.push(create);
      this.links.set(create.code, create.supplyId);
      return { id: 1, ...create };
    },
  };
  readonly vendorItemSkip = {
    deleteMany: async ({ where }: { where: { code: string } }) =>
      void this.skips.delete(where.code),
    createMany: async ({ data }: { data: { code: string }[] }) =>
      data.forEach(({ code }) => this.skips.add(code)),
    findMany: async ({ where }: { where: { code: { in: string[] } } }) =>
      where.code.in
        .filter((code) => this.skips.has(code))
        .map((code) => ({ code })),
  };
  readonly supply = {
    findMany: async () => [
      {
        id: 20,
        name: 'Copo 500ml',
        countUnit: 'un',
        deductOnSale: false,
        packages: [{ name: 'Pacote', quantity: 50 }],
        itemLinks: [{ productName: 'Copo Ultra' }],
      },
    ],
  };
}

function build() {
  const tables = new FakeLinkTables();
  const linking = new PrismaInvoiceLinking(tables as unknown as PrismaClient);
  const save = (links: ChosenLink[], skippedCodes: string[] = []) =>
    linking.saveAll(tables as unknown as Prisma.TransactionClient, {
      cnpjRoot: ROOT,
      userId: 1,
      links,
      skippedCodes,
    });
  return { tables, linking, save };
}

describe('PrismaInvoiceLinking', () => {
  it('grava a ligação com a unidade e o produto, e o "não ligar" do código deixa de valer', async () => {
    const { tables, save } = build();
    tables.skips.add('1003');
    await save([LINK]);
    expect(tables.written).toEqual([
      expect.objectContaining({
        vendorId: 4,
        code: '1003',
        supplyId: 20,
        baseQuantity: '50',
        unit: 'UN',
        productName: 'COPO 500ML PP 50UN',
        createdById: 1,
      }),
    ]);
    expect(tables.skips.size).toBe(0);
  });

  it('409 se o código foi ligado a outro insumo depois da escolha', async () => {
    const { tables, save } = build();
    tables.links.set('1003', 99);
    await expect(save([LINK])).rejects.toMatchObject({ status: 409 });
    expect(tables.written).toEqual([]);
  });

  it('troca pedida pela pessoa passa, e a mesma ligação feita em Compras também', async () => {
    const { tables, save } = build();
    tables.links.set('1003', 99);
    await save([{ ...LINK, replaces: 99 }]);
    await save([LINK]);
    expect(tables.links.get('1003')).toBe(20);
  });

  it('lembra o "não ligar" só dos códigos pedidos', async () => {
    const { linking, save } = build();
    await save([], ['77']);
    expect(await linking.skippedCodes(ROOT, ['77', '78'])).toEqual(['77']);
  });

  it('insumos com os produtos já ligados e as embalagens', async () => {
    expect(await build().linking.linkableSupplies()).toEqual([
      {
        id: 20,
        name: 'Copo 500ml',
        countUnit: 'un',
        deductOnSale: false,
        knownAs: ['Copo Ultra'],
        packages: [{ name: 'Pacote', quantity: '50' }],
      },
    ]);
  });
});
