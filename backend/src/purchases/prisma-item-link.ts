// Gravação da ligação item da nota → insumo (saveItemLink do repositório de compras), separada em
// 2026-12-13 para as funções ficarem curtas. Mensagens de erro iguais às de antes.
import { UnprocessableEntityException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { ItemLinkInput } from './item-link-input.js';
import type { ItemLinkRecord } from './purchase-records.js';

/**
 * Falha com 422 se o mercado ou o insumo da ligação não existem (o mercado é conferido primeiro).
 *
 * @example await assertLinkTargetsExist(prisma, { vendorId: 4, supplyId: 10, ... });
 */
export async function assertLinkTargetsExist(
  prisma: PrismaClient,
  input: ItemLinkInput,
): Promise<void> {
  const vendor = await prisma.vendor.findUnique({
    where: { id: input.vendorId },
    select: { id: true },
  });
  if (!vendor) {
    throw new UnprocessableEntityException(
      `Mercado ${input.vendorId} não encontrado`,
    );
  }
  const supply = await prisma.supply.findUnique({
    where: { id: input.supplyId },
    select: { id: true },
  });
  if (!supply) {
    throw new UnprocessableEntityException(
      `Insumo ${input.supplyId} não encontrado`,
    );
  }
}

/** Campos que a criação e a troca da ligação gravam igual. */
const linkFields = (userId: number, input: ItemLinkInput) => ({
  supplyId: input.supplyId,
  baseQuantity: input.baseQuantity,
  label: input.label,
  productName: input.productName,
  unit: input.unit,
  createdById: userId,
});

/**
 * Cria ou troca a ligação do código do mercado; na troca, a data volta a ser agora. O "não ligar" dito no bot deixa de
 * valer.
 *
 * @example await upsertItemLink(prisma, 1, input);
 */
export async function upsertItemLink(
  prisma: Pick<Prisma.TransactionClient, 'vendorItemLink' | 'vendorItemSkip'>,
  userId: number,
  input: ItemLinkInput,
): Promise<ItemLinkRecord> {
  const fields = linkFields(userId, input);
  const row = await prisma.vendorItemLink.upsert({
    where: { vendorId_code: { vendorId: input.vendorId, code: input.code } },
    create: { vendorId: input.vendorId, code: input.code, ...fields },
    update: { ...fields, createdAt: new Date() },
  });
  const { vendorId, code } = input;
  await prisma.vendorItemSkip.deleteMany({ where: { vendorId, code } });
  return {
    id: row.id,
    vendorId: row.vendorId,
    code: row.code,
    supplyId: row.supplyId,
    baseQuantity: row.baseQuantity.toString(),
    label: row.label,
    productName: row.productName,
    unit: row.unit,
  };
}
