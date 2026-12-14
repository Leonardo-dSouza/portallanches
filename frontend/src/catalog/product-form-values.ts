import { toApiMoney } from '../api/money';
import type { Product, ProductInput } from '../api/types';
import { parseBundleRows, type BundleRowValues } from './bundle-form-values';
import { parseEntryName, type Parsed } from './catalog-values';
import { parsePercentValue } from './category-pv-values';

/** Mesmo limite do backend. */
const MAX_DESCRIPTION_LENGTH = 300;

export interface ProductFormValues {
  categoryId: string;
  menuNumber: string;
  name: string;
  salePrice: string;
  /** Preço no app do iFood (2026-11-23); vazio = não vende no iFood. */
  ifoodPrice: string;
  /** Meta de lucro própria em %; vazio = usa a da categoria. */
  profitPercent: string;
  description: string;
  /** Combo: itens fixos no lugar da composição, sem número no cardápio. */
  isCombo: boolean;
  bundleItems: BundleRowValues[];
}

export const EMPTY_PRODUCT_FORM: ProductFormValues = {
  categoryId: '',
  menuNumber: '',
  name: '',
  salePrice: '',
  ifoodPrice: '',
  profitPercent: '',
  description: '',
  isCombo: false,
  bundleItems: [],
};

/** Preenche o formulário com um produto cadastrado, para edição. */
export function productFormValuesOf(product: Product): ProductFormValues {
  return {
    categoryId: String(product.categoryId),
    menuNumber: product.menuNumber === null ? '' : String(product.menuNumber),
    name: product.name,
    salePrice: product.salePrice?.replace('.', ',') ?? '',
    ifoodPrice: product.ifoodPrice?.replace('.', ',') ?? '',
    profitPercent: product.profitPercent?.replace('.', ',') ?? '',
    description: product.description ?? '',
    isCombo: product.bundleItems.length > 0,
    bundleItems: product.bundleItems.map((item) => ({
      productId: String(item.productId),
      quantity: String(item.quantity),
    })),
  };
}

function parseCategory(text: string): Parsed<number> {
  const id = Number(text);
  if (Number.isInteger(id) && id > 0) return { ok: true, value: id };
  return { ok: false, error: 'Escolha a categoria do item' };
}

function parseMenuNumber(text: string): Parsed<number | null> {
  const typed = text.trim();
  if (!typed) return { ok: true, value: null };
  if (/^\d{1,3}$/.test(typed) && Number(typed) > 0)
    return { ok: true, value: Number(typed) };
  return {
    ok: false,
    error: `Número do cardápio inválido "${text}": esperado inteiro de 1 a 999 (ex.: 9)`,
  };
}

/**
 * Preço digitado (vírgula ou ponto, até 2 casas) no formato da API; em branco = sem preço.
 *
 * @example parseSalePrice('17,80') // { ok: true, value: '17.80' }
 */
export function parseSalePrice(text: string): Parsed<string | null> {
  return parsePriceText(text, 'Preço');
}

/** Preço digitado com o nome do campo no erro ("Preço iFood inválido…"). */
function parsePriceText(text: string, label: string): Parsed<string | null> {
  if (!text.trim()) return { ok: true, value: null };
  const price = toApiMoney(text);
  if (price !== null) return { ok: true, value: price };
  return {
    ok: false,
    error: `${label} inválido "${text}": digite só números, até 2 casas (ex.: 17,80)`,
  };
}

/**
 * Meta de lucro própria digitada; em branco = null (usa a da categoria).
 *
 * @example parseProfitPercent('10') // { ok: true, value: '10' }
 */
function parseProfitPercent(text: string): Parsed<string | null> {
  const typed = text.trim();
  if (!typed) return { ok: true, value: null };
  return parsePercentValue(typed, 'Percentual da meta de lucro');
}

function parseDescription(text: string): Parsed<string | null> {
  const description = text.trim();
  if (description.length <= MAX_DESCRIPTION_LENGTH)
    return { ok: true, value: description || null };
  return {
    ok: false,
    error: `A descrição passa de ${MAX_DESCRIPTION_LENGTH} caracteres: recebido ${description.length}`,
  };
}

/**
 * Valida o formulário e monta o corpo da API; `active` vem do produto (true se novo).
 *
 * @example buildProductInput({ categoryId: '1', menuNumber: '9', name: 'X Salada', salePrice: '17,80', description: '', isCombo: false, bundleItems: [] }, true)
 */
export function buildProductInput(
  values: ProductFormValues,
  active: boolean,
): Parsed<ProductInput> {
  // Combo não tem receita nem número próprios: o que ficou digitado antes não vai.
  if (values.isCombo) return buildComboInput(values, active);
  const plain = buildPlainInput(values, active);
  if (!plain.ok) return plain;
  return { ok: true, value: { ...plain.value, bundleItems: [] } };
}

function buildComboInput(
  values: ProductFormValues,
  active: boolean,
): Parsed<ProductInput> {
  // Combo não tem meta própria: o preço dele não sai do divisor.
  const comboValues = { ...values, menuNumber: '', profitPercent: '' };
  const plain = buildPlainInput(comboValues, active);
  if (!plain.ok) return plain;
  const bundleItems = parseBundleRows(values.bundleItems);
  if (!bundleItems.ok) return bundleItems;
  return {
    ok: true,
    value: { ...plain.value, bundleItems: bundleItems.value },
  };
}

/** Categoria, número no cardápio e nome, nessa ordem de aviso. */
function parseProductIdentity(
  values: ProductFormValues,
): Parsed<Pick<ProductInput, 'categoryId' | 'menuNumber' | 'name'>> {
  const categoryId = parseCategory(values.categoryId);
  if (!categoryId.ok) return categoryId;
  const menuNumber = parseMenuNumber(values.menuNumber);
  if (!menuNumber.ok) return menuNumber;
  const name = parseEntryName(values.name, 'nome do item');
  if (!name.ok) return name;
  const value = {
    categoryId: categoryId.value,
    menuNumber: menuNumber.value,
    name: name.value,
  };
  return { ok: true, value };
}

type ProductPricing = Pick<
  ProductInput,
  'salePrice' | 'ifoodPrice' | 'profitPercent' | 'description'
>;

/** Preço, preço iFood, meta de lucro e descrição, nessa ordem de aviso. */
function parseProductPricing(
  values: ProductFormValues,
): Parsed<ProductPricing> {
  const salePrice = parseSalePrice(values.salePrice);
  if (!salePrice.ok) return salePrice;
  const ifoodPrice = parsePriceText(values.ifoodPrice, 'Preço iFood');
  if (!ifoodPrice.ok) return ifoodPrice;
  const profitPercent = parseProfitPercent(values.profitPercent);
  if (!profitPercent.ok) return profitPercent;
  const description = parseDescription(values.description);
  if (!description.ok) return description;
  const value = {
    salePrice: salePrice.value,
    ifoodPrice: ifoodPrice.value,
    profitPercent: profitPercent.value,
    description: description.value,
  };
  return { ok: true, value };
}

function buildPlainInput(
  values: ProductFormValues,
  active: boolean,
): Parsed<Omit<ProductInput, 'bundleItems'>> {
  const identity = parseProductIdentity(values);
  if (!identity.ok) return identity;
  const pricing = parseProductPricing(values);
  if (!pricing.ok) return pricing;
  return { ok: true, value: { ...identity.value, ...pricing.value, active } };
}

/**
 * Produto lido de volta no formato de gravação (para ativar/desativar sem abrir o formulário).
 *
 * @example saveProduct(product.id, { ...productInputOf(product), active: false })
 */
export function productInputOf(product: Product): ProductInput {
  return {
    categoryId: product.categoryId,
    menuNumber: product.menuNumber,
    name: product.name,
    description: product.description,
    salePrice: product.salePrice,
    ifoodPrice: product.ifoodPrice,
    profitPercent: product.profitPercent,
    active: product.active,
    bundleItems: product.bundleItems.map(({ productId, quantity }) => ({
      productId,
      quantity,
    })),
  };
}
