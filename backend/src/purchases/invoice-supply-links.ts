import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { InvoiceSupplyLink } from './invoice-stock-entry.js';

const SUPPLY_LINK_SELECT = {
  code: true,
  supplyId: true,
  baseQuantity: true,
  unit: true,
  supply: { select: { name: true, countUnit: true, deductOnSale: true } },
} as const satisfies Prisma.VendorItemLinkSelect;

/**
 * Ligações dos códigos de uma nota (pela raiz do CNPJ do mercado) para a entrada no estoque:
 * a prévia do gasto e a edição usam a mesma consulta.
 *
 * @example await findInvoiceSupplyLinks(prisma, '06057223', ['1128810'])
 */
export async function findInvoiceSupplyLinks(
  prisma: Pick<PrismaClient, 'vendorItemLink'>,
  cnpjRoot: string,
  codes: string[],
): Promise<InvoiceSupplyLink[]> {
  if (codes.length === 0) return [];
  const rows = await prisma.vendorItemLink.findMany({
    where: { vendor: { cnpjRoot }, code: { in: codes } },
    select: SUPPLY_LINK_SELECT,
  });
  return rows.map((r) => ({
    code: r.code,
    supplyId: r.supplyId,
    supplyName: r.supply.name,
    countUnit: r.supply.countUnit,
    baseQuantity: r.baseQuantity.toString(),
    unit: r.unit,
    deductOnSale: r.supply.deductOnSale,
  }));
}
