import { UnprocessableEntityException } from '@nestjs/common';
import { formatCents, toCents } from '../common/money.js';
import { parseNfceCode } from './nfce-access-key.js';
import type { NfceInvoice, NfceItem, NfcePage } from './nfce-invoice.js';
import { brDecimal, brMoney, generalInfoOf } from './nfce-values.js';
import { assertPageOfKey } from './page-of-key.js';

// Texto da página da nota copiado no celular, quando a SEFAZ recusa o servidor (2026-12-23). As
// quebras mudam com o aparelho: tudo vira uma linha só, lida pelos rótulos. O que vem depois da chave
// é do consumidor (CPF, nome, endereço): é cortado antes de ler e nunca aparece em erro.

const KEY_AFTER_LABEL = /Chave de acesso:?\s*(\d[\d\s]*)/i;
const DOCUMENT_TITLE = /^.*CONSUMIDOR ELETR[ÔO]NICA\s*/i;
const ISSUER = /^(.*?)\s*CNPJ:\s*([\d./-]+)/;
// Depois do endereço ("…, SAO PAULO , SP") começam os itens; só lemos nota de SP.
const END_OF_ADDRESS = /^.*,\s*SP\s+/;
const ITEM_CODE = /\(Código:/g;
const ITEM =
  /\s*(.+?)\s*\(Código:\s*([^)]*?)\s*\)\s*Qtde\.:\s*([\d.,]+)\s*UN:\s*(.*?)\s*Vl\. Unit\.:\s*([\d.,]+)\s*Vl\. Total\s*([\d.,]+)/g;
const PAYMENTS =
  /Valor pago R\$:\s*(.*?)\s*(?:Troco|Informação dos Tributos|Informações gerais|Número:)/;
const PAYMENT = /\s*(.+?)\s*(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}/g;

// Qualquer pedaço da página serve: o texto colado pode vir dividido, e nenhum vai ao assistente.
const INVOICE_MARKS =
  /DOCUMENTO AUXILIAR DA NOTA|\(Código:|Qtde\.:|Vl\. Unit|Valor a pagar R\$|Chave de acesso|Via Consumidor|CPF:\s*\d/i;

/**
 * O texto parece a página da nota (inteira ou em parte)? Decide que ele nunca vai ao assistente.
 *
 * @example looksLikePastedInvoice('quanto vendi hoje?') // false
 */
export function looksLikePastedInvoice(text: string): boolean {
  return INVOICE_MARKS.test(text.normalize('NFC'));
}

/**
 * Lê a nota do texto copiado da página da SEFAZ. O CNPJ, a série e o número têm de ser os da chave
 * e as contas têm de fechar (422 dizendo o que não bateu).
 *
 * @example readPastedInvoice(texto).amountDue // '34.88'
 */
export function readPastedInvoice(text: string): NfceInvoice {
  const { accessKey, body } = splitAtKey(oneLine(text));
  const page = readBody(body);
  assertPageOfKey(accessKey, page);
  assertTotalsMatch(page);
  return { accessKey, ...page };
}

const oneLine = (text: string): string =>
  text.normalize('NFC').replace(/\s+/g, ' ').trim();

/** Corta na chave: o consumidor vem depois dela. */
function splitAtKey(text: string): { accessKey: string; body: string } {
  const match = KEY_AFTER_LABEL.exec(text);
  if (!match) throw incompleteText('Chave de acesso');
  const { accessKey } = parseNfceCode(match[1]);
  return { accessKey, body: text.slice(0, match.index) };
}

function readBody(body: string): NfcePage {
  const totalsAt = body.indexOf('Qtd. total de itens');
  if (totalsAt < 0) throw incompleteText('Qtd. total de itens');
  const header = body.slice(0, totalsAt);
  const footer = body.slice(totalsAt);
  const generalInfo = /Número:.*?Emissão:.{0,25}/.exec(footer);
  if (!generalInfo) throw incompleteText('Emissão');
  return {
    ...readIssuer(header),
    ...generalInfoOf(generalInfo[0]),
    ...readTotals(footer),
    paymentLabel: readPaymentLabel(footer),
    items: readItems(header),
  };
}

function readIssuer(
  header: string,
): Pick<NfcePage, 'issuerName' | 'issuerCnpj'> {
  const match = ISSUER.exec(header.replace(DOCUMENT_TITLE, ''));
  if (!match?.[1]) throw incompleteText('nome e CNPJ do mercado');
  return { issuerName: match[1], issuerCnpj: match[2].replace(/\D/g, '') };
}

/** Item cortado juntaria o nome dele ao do seguinte: os lidos têm de ser todos os códigos. */
function readItems(header: string): NfceItem[] {
  const firstCode = header.search(ITEM_CODE);
  if (firstCode < 0) throw incompleteText('itens da nota');
  const address = END_OF_ADDRESS.exec(header.slice(0, firstCode));
  if (!address) throw incompleteText('endereço do mercado');
  const rows = [...header.slice(address[0].length).matchAll(ITEM)];
  const expected = header.match(ITEM_CODE)?.length ?? 0;
  if (rows.length !== expected)
    throw incompleteText(
      `todos os itens (li ${rows.length} de ${expected} itens)`,
    );
  return rows.map(readItem);
}

function readItem(row: RegExpMatchArray, index: number): NfceItem {
  const [, description, code, quantity, unit, unitPrice, total] = row;
  return {
    position: index + 1,
    code,
    description,
    quantity: brDecimal(quantity, 'Qtde.'),
    unit,
    unitPrice: brDecimal(unitPrice, 'Vl. Unit.'),
    total: brMoney(total, 'Vl. Total'),
  };
}

function readTotals(
  footer: string,
): Pick<NfcePage, 'itemsTotal' | 'discount' | 'amountDue'> {
  const due = moneyAfter(footer, 'Valor a pagar R$:');
  if (due === null) throw incompleteText('Valor a pagar');
  const discount = moneyAfter(footer, 'Descontos R$:') ?? '0.00';
  // A SEFAZ pode omitir "Valor total" em nota sem desconto (ver nfce-page-parser.ts).
  const itemsTotal =
    moneyAfter(footer, 'Valor total R$:') ??
    formatCents(toCents(due) + toCents(discount));
  return { itemsTotal, discount, amountDue: due };
}

function moneyAfter(footer: string, label: string): string | null {
  const at = footer.indexOf(label);
  if (at < 0) return null;
  const typed = /^\s*([\d.,]+)/.exec(footer.slice(at + label.length));
  if (!typed) throw incompleteText(label);
  return brMoney(typed[1], label);
}

function readPaymentLabel(footer: string): string | null {
  const paid = PAYMENTS.exec(footer)?.[1] ?? '';
  const labels = [...paid.matchAll(PAYMENT)].map((match) => match[1]);
  return labels.length > 0 ? labels.join(' + ') : null;
}

function assertTotalsMatch(page: NfcePage): void {
  const itemsCents = page.items.reduce((sum, i) => sum + toCents(i.total), 0);
  if (itemsCents !== toCents(page.itemsTotal))
    throw new UnprocessableEntityException(
      `A nota colada não fecha: os itens somam ${formatCents(itemsCents)}, esperado o total de ${page.itemsTotal}`,
    );
  const dueCents = toCents(page.itemsTotal) - toCents(page.discount);
  if (dueCents === toCents(page.amountDue)) return;
  throw new UnprocessableEntityException(
    `A nota colada não fecha: total menos desconto dá ${formatCents(dueCents)}, esperado o valor a pagar de ${page.amountDue}`,
  );
}

/** Só o nome do que faltou: o texto pode ter dados do consumidor. */
function incompleteText(missing: string): UnprocessableEntityException {
  return new UnprocessableEntityException(
    `Texto da nota incompleto, esperado ${missing}: abra a nota, selecione tudo, copie e cole aqui`,
  );
}
