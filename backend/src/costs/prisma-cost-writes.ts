// Gravação do lote de Custos (saiu de prisma-cost.repository.ts em 2026-12-13): tudo numa
// transação protegida por pg_advisory_xact_lock para evitar conflitos concorrentes.
import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { ProductChangeWriter } from '../products/products.api.js';
import type { CostApplyInput } from './cost-repository.js';
import type { CostSupply } from './cost-types.js';
import { findLastChangeSetId } from './prisma-cost-queries.js';

/** Constante fixa para advisory lock de transações concorrentes de custo. */
export const COST_ADVISORY_LOCK_ID = 20261113;

/** Garante trava exclusiva e valida se o lote base confere com o último salvo. */
async function assertLockAndLatest(
  tx: Prisma.TransactionClient,
  basedOnChangeSetId: number | null,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${COST_ADVISORY_LOCK_ID})`;
  const latestId = await findLastChangeSetId(tx);
  if (latestId !== basedOnChangeSetId) {
    throw new ConflictException(
      `Os custos mudaram em outro aparelho (salvamento ${latestId}, rascunho de ${basedOnChangeSetId}); recarregue`,
    );
  }
}

/** Atualiza preços base e custos derivados dos insumos citados e recalculados. */
async function updateSupplies(
  tx: Prisma.TransactionClient,
  supplyIds: Set<number>,
  afterSuppliesById: Map<number, CostSupply>,
): Promise<void> {
  for (const id of supplyIds) {
    const after = afterSuppliesById.get(id);
    if (!after) continue;
    await tx.supply.update({
      where: { id },
      data: {
        unitCost: after.unitCost,
        basePrice: after.basePrice,
        baseQuantity: after.baseQuantity,
        baseLabel: after.baseLabel,
      },
    });
  }
}

type RecipeChange = CostApplyInput['changes']['recipes'][number];

const recipeItemsCreate = (recipe: RecipeChange) => ({
  create: recipe.items.map((i) => ({
    supplyId: i.supplyId,
    quantity: i.quantity,
  })),
});

/** Cria a ficha ou troca rendimento e itens da que já existe. */
async function saveRecipe(
  tx: Prisma.TransactionClient,
  recipe: RecipeChange,
): Promise<void> {
  const existing = await tx.supplyRecipe.findUnique({
    where: { supplyId: recipe.supplyId },
    select: { id: true },
  });
  const { yieldQuantity } = recipe;
  if (!existing) {
    await tx.supplyRecipe.create({
      data: {
        supplyId: recipe.supplyId,
        yieldQuantity,
        items: recipeItemsCreate(recipe),
      },
    });
    return;
  }
  await tx.supplyRecipeItem.deleteMany({ where: { recipeId: existing.id } });
  await tx.supplyRecipe.update({
    where: { id: existing.id },
    data: { yieldQuantity, items: recipeItemsCreate(recipe) },
  });
}

/** Remove fichas técnicas excluídas e atualiza/insere novas fichas com itens. */
async function updateRecipes(
  tx: Prisma.TransactionClient,
  input: CostApplyInput,
): Promise<void> {
  const removed = input.changes.removedRecipeSupplyIds;
  if (removed.length > 0) {
    await tx.supplyRecipe.deleteMany({ where: { supplyId: { in: removed } } });
  }
  for (const recipe of input.changes.recipes) await saveRecipe(tx, recipe);
}

/** Substitui os componentes dos produtos do cardápio citados no lote. */
async function updateComponents(
  tx: Prisma.TransactionClient,
  input: CostApplyInput,
): Promise<void> {
  for (const change of input.changes.components) {
    await tx.productComponent.deleteMany({
      where: { productId: change.productId },
    });
    if (change.components.length > 0) {
      await tx.productComponent.createMany({
        data: change.components.map((item) => ({
          productId: change.productId,
          supplyId: item.supplyId,
          quantity: item.quantity,
        })),
      });
    }
  }
}

/** Grava os novos preços de venda pelo fluxo oficial com histórico datado. */
async function updateSalePrices(
  tx: Prisma.TransactionClient,
  input: CostApplyInput,
  products: ProductChangeWriter,
): Promise<void> {
  for (const change of input.changes.salePrices) {
    await products.change(
      tx,
      change.productId,
      { salePrice: change.salePrice },
      input.today,
    );
  }
}

type OldBasePrices = Map<
  number,
  { id: number; basePrice: Prisma.Decimal | null }
>;

/** Antes e depois de um insumo do lote, para a linha do histórico. */
function historyRowOf(
  changeSetId: number,
  change: CostApplyInput['supplyChanges'][number],
  existingById: OldBasePrices,
  afterSuppliesById: Map<number, CostSupply>,
): Prisma.SupplyCostHistoryCreateManyInput {
  const existing = existingById.get(change.supplyId);
  const after = afterSuppliesById.get(change.supplyId);
  return {
    changeSetId,
    supplyId: change.supplyId,
    oldUnitCost: change.before,
    newUnitCost: change.after,
    oldBasePrice: existing?.basePrice ? existing.basePrice.toFixed(2) : null,
    newBasePrice: after?.basePrice ?? null,
    baseQuantity: after?.baseQuantity ?? null,
    baseLabel: after?.baseLabel ?? null,
  };
}

/** Cria o cabeçalho do change set e registra as linhas de histórico de custos. */
async function recordChangeSetAndHistory(
  tx: Prisma.TransactionClient,
  input: CostApplyInput,
  existingById: OldBasePrices,
  afterSuppliesById: Map<number, CostSupply>,
): Promise<number> {
  const changeSet = await tx.costChangeSet.create({
    data: {
      createdById: input.userId,
      summary: input.summary,
    },
  });
  if (input.supplyChanges.length > 0) {
    await tx.supplyCostHistory.createMany({
      data: input.supplyChanges.map((change) =>
        historyRowOf(changeSet.id, change, existingById, afterSuppliesById),
      ),
    });
  }
  return changeSet.id;
}

// Quem ganhou ficha perde o preço base mesmo sem mudar de custo: entra na gravação também.
function touchedSupplyIds(input: CostApplyInput): Set<number> {
  return new Set([
    ...input.changes.basePrices.map((b) => b.supplyId),
    ...input.changes.recipes.map((r) => r.supplyId),
    ...input.supplyChanges.map((s) => s.supplyId),
  ]);
}

/** Preço base de antes dos insumos que mudam de custo (lido antes de gravar). */
async function findOldBasePrices(
  tx: Prisma.TransactionClient,
  input: CostApplyInput,
): Promise<OldBasePrices> {
  const existingSupplies = await tx.supply.findMany({
    where: { id: { in: input.supplyChanges.map((s) => s.supplyId) } },
    select: { id: true, basePrice: true },
  });
  return new Map(existingSupplies.map((s) => [s.id, s]));
}

/**
 * Grava o lote de Custos numa transação já aberta: trava, confere o último salvamento, grava
 * insumos, fichas, componentes e preços de venda e registra o histórico. Devolve o id do lote.
 *
 * @example await prisma.$transaction((tx) => applyCostChanges(tx, input, products))
 */
export async function applyCostChanges(
  tx: Prisma.TransactionClient,
  input: CostApplyInput,
  products: ProductChangeWriter,
): Promise<number> {
  await assertLockAndLatest(tx, input.basedOnChangeSetId);
  const afterSuppliesById = new Map(input.after.supplies.map((s) => [s.id, s]));
  const existingById = await findOldBasePrices(tx, input);
  await updateSupplies(tx, touchedSupplyIds(input), afterSuppliesById);
  await updateRecipes(tx, input);
  await updateComponents(tx, input);
  await updateSalePrices(tx, input, products);
  return recordChangeSetAndHistory(tx, input, existingById, afterSuppliesById);
}
