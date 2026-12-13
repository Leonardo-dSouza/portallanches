import { describe, expect, it } from 'vitest';
import type { CostSheetView, SupplyRecipe } from '../api/cost-types';
import { costTabSheet } from '../test-support/cost-tab-fixture';
import {
  computeRecipeTotal,
  formatTwoDecimals,
  recipeCardFacts,
} from './recipe-card-values';

// Ficha do "Pão de hambúrguer" (id 2 da planilha do fixture): 1 lanche usa ele (o X Burguer).
const RECIPE: SupplyRecipe = {
  supplyId: 2,
  yieldQuantity: '10',
  items: [{ supplyId: 1, quantity: '1.5' }],
};

function withUnitCost(sheet: CostSheetView, unitCost: string | null) {
  const supplies = sheet.snapshot.supplies.map((s) =>
    s.id === 2 ? { ...s, unitCost } : s,
  );
  return { ...sheet, snapshot: { ...sheet.snapshot, supplies } };
}

describe('recipeCardFacts', () => {
  it('nome, unidade e uso do insumo produzido; sem mudança, nada riscado', () => {
    const sheet = costTabSheet();
    const facts = recipeCardFacts(RECIPE, sheet, sheet);
    expect(facts.supplyName).toBe('Pão de hambúrguer');
    expect(facts.countUnit).toBe('un');
    expect(facts.usageText).toMatch(/^\d+ lanches?$/);
    expect(facts.unitCost).toBe('1.4000');
    expect(facts.recordedUnitCost).toBeNull();
    expect(facts.isIncomplete).toBe(false);
  });

  it('o rascunho mudou o custo: o gravado vem para aparecer riscado', () => {
    const saved = costTabSheet();
    const facts = recipeCardFacts(RECIPE, withUnitCost(saved, '1.6000'), saved);
    expect(facts.unitCost).toBe('1.6000');
    expect(facts.recordedUnitCost).toBe('1.4000');
  });

  it('insumo fora da planilha, sem custo e incompleto', () => {
    const view = {
      ...withUnitCost(costTabSheet(), null),
      incompleteSupplyIds: [2],
    };
    const facts = recipeCardFacts(RECIPE, view, null);
    expect(facts.unitCost).toBeNull();
    expect(facts.isIncomplete).toBe(true);
    expect(
      recipeCardFacts({ ...RECIPE, supplyId: 99 }, view, null).supplyName,
    ).toBe('Insumo 99');
  });

  it('conta "1 lanche" no singular e "0 lanches" no plural', () => {
    const sheet = costTabSheet();
    const products = [
      {
        ...sheet.snapshot.products[0],
        components: [{ supplyId: 2, quantity: '1' }],
      },
    ];
    const one = { ...sheet, snapshot: { ...sheet.snapshot, products } };
    expect(recipeCardFacts(RECIPE, one, one).usageText).toBe('1 lanche');
    const none = { ...sheet, snapshot: { ...sheet.snapshot, products: [] } };
    expect(recipeCardFacts(RECIPE, none, none).usageText).toBe('0 lanches');
  });
});

describe('formatTwoDecimals e computeRecipeTotal', () => {
  it('corta em duas casas sem arredondar', () => {
    expect(formatTwoDecimals('5.9900')).toBe('5,99');
    expect(formatTwoDecimals('6.999')).toBe('6,99');
    expect(formatTwoDecimals('7')).toBe('7,00');
  });

  it('soma quantidade × custo e deixa de fora o ingrediente sem custo', () => {
    const supplies = costTabSheet().snapshot.supplies;
    expect(computeRecipeTotal(RECIPE.items, supplies)).toBe('59.85');
    expect(
      computeRecipeTotal(
        [...RECIPE.items, { supplyId: 99, quantity: '2' }],
        supplies,
      ),
    ).toBe('59.85');
  });
});
