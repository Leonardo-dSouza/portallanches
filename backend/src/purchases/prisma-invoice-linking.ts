import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../prisma/prisma.service.js';
import type { InvoiceSupplyLink } from './invoice-stock-entry.js';
import { findInvoiceSupplyLinks } from './invoice-supply-links.js';
import { upsertItemLink } from './prisma-item-link.js';
import type {
  ChosenLink,
  InvoiceLinking,
  ItemLinkDecisions,
  LinkableSupply,
} from './purchases.api.js';

const LINKABLE_SELECT = {
  id: true,
  name: true,
  countUnit: true,
  deductOnSale: true,
  packages: { select: { name: true, quantity: true } },
  itemLinks: {
    where: { productName: { not: null } },
    select: { productName: true },
  },
} as const satisfies Prisma.SupplySelect;

type LinkableRow = Prisma.SupplyGetPayload<{ select: typeof LINKABLE_SELECT }>;

function toLinkable({
  packages,
  itemLinks,
  ...supply
}: LinkableRow): LinkableSupply {
  return {
    ...supply,
    knownAs: itemLinks.flatMap(({ productName }) => productName ?? []),
    packages: packages.map(({ name, quantity }) => ({
      name,
      quantity: quantity.toString(),
    })),
  };
}

/** Alguém ligou o código em Compras durante a conversa: vale o que está lá, e a pessoa decide de novo. */
function assertUnchanged(link: ChosenLink, current: number | null): void {
  if (current === link.replaces || current === link.supplyId) return;
  throw new ConflictException(
    `O item de código ${link.code} foi ligado a outro insumo durante a conversa. Nada foi gravado: confira e confirme de novo`,
  );
}

@Injectable()
export class PrismaInvoiceLinking implements InvoiceLinking {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  async linkableSupplies(): Promise<LinkableSupply[]> {
    const rows = await this.prisma.supply.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
      select: LINKABLE_SELECT,
    });
    return rows.map(toLinkable);
  }

  storedLinks(cnpjRoot: string, codes: string[]): Promise<InvoiceSupplyLink[]> {
    return findInvoiceSupplyLinks(this.prisma, cnpjRoot, codes);
  }

  async skippedCodes(cnpjRoot: string, codes: string[]): Promise<string[]> {
    const rows = await this.prisma.vendorItemSkip.findMany({
      where: { vendor: { cnpjRoot }, code: { in: codes } },
      select: { code: true },
    });
    return rows.map(({ code }) => code);
  }

  /**
   * @example await linking.saveAll(tx, { cnpjRoot: '06057223', userId: 1, links, skippedCodes: ['77'] })
   */
  async saveAll(
    tx: Prisma.TransactionClient,
    { cnpjRoot, userId, links, skippedCodes }: ItemLinkDecisions,
  ): Promise<void> {
    if (links.length === 0 && skippedCodes.length === 0) return;
    const { id: vendorId } = await tx.vendor.findUniqueOrThrow({
      where: { cnpjRoot },
      select: { id: true },
    });
    for (const link of links) await this.saveLink(tx, userId, vendorId, link);
    await tx.vendorItemSkip.createMany({
      data: skippedCodes.map((code) => ({
        vendorId,
        code,
        createdById: userId,
      })),
      skipDuplicates: true,
    });
  }

  private async saveLink(
    tx: Prisma.TransactionClient,
    userId: number,
    vendorId: number,
    link: ChosenLink,
  ): Promise<void> {
    const { code, supplyId, baseQuantity, unit, productName } = link;
    const current = await tx.vendorItemLink.findUnique({
      where: { vendorId_code: { vendorId, code } },
      select: { supplyId: true },
    });
    assertUnchanged(link, current?.supplyId ?? null);
    await upsertItemLink(tx, userId, {
      vendorId,
      code,
      supplyId,
      baseQuantity,
      label: null,
      productName,
      unit,
    });
  }
}
