import { UnprocessableEntityException } from '@nestjs/common';
import { formatCents, toCents } from '../common/money.js';
import type { NfceItem, NfcePage } from './nfce-invoice.js';
import {
  brDecimal,
  brMoney,
  generalInfoOf,
  pageChanged,
} from './nfce-values.js';
import { parseNfceHtml, type NfceHtmlNode } from './nfce-html-document.js';

const SEFAZ_ERROR = /spnErro\w*'\)\.html\('([\s\S]*?)'\)/;

/**
 * Lê a página da consulta pública da NFC-e (SEFAZ-SP, XSLT 2.05). Nota cancelada, denegada ou
 * não achada, e página fora do formato, viram 422 com o motivo.
 *
 * @example parseNfcePage(html).amountDue // '447.26'
 */
export function parseNfcePage(html: string): NfcePage {
  const root = parseNfceHtml(html);
  assertReadableInvoice(root, html);
  return {
    ...readIssuer(root),
    ...readGeneralInfo(root),
    ...readTotals(root),
    paymentLabel: readPaymentLabel(root),
    items: root.findAll('#tabResult tr[id^="Item"]').map(readItem),
  };
}

function assertReadableInvoice(root: NfceHtmlNode, html: string): void {
  if (root.find('#hdfNotaCancelada'))
    throw new UnprocessableEntityException(
      'Essa nota foi cancelada pelo mercado: não dá para lançar o gasto por ela',
    );
  if (root.find('#hdfNotaDenegada'))
    throw new UnprocessableEntityException(
      'Essa nota foi denegada pela SEFAZ: não dá para lançar o gasto por ela',
    );
  if (!root.find('#tabResult'))
    throw new UnprocessableEntityException(
      `A SEFAZ não achou a nota: ${sefazMessage(html) ?? 'confira o link ou a chave'}`,
    );
}

/** A página de erro escreve a mensagem por script (`$('#spnErro…').html('…')`). */
function sefazMessage(html: string): string | null {
  const match = SEFAZ_ERROR.exec(html);
  if (!match) return null;
  const text = match[1]
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
}

function readIssuer(
  root: NfceHtmlNode,
): Pick<NfcePage, 'issuerName' | 'issuerCnpj'> {
  const cnpjLine = root
    .findAll('.txtCenter .text')
    .find((line) => line.text.includes('CNPJ'));
  const issuerCnpj = (cnpjLine?.text ?? '').replace(/\D/g, '');
  if (issuerCnpj.length !== 14)
    throw pageChanged('CNPJ', cnpjLine?.text ?? null, 'CNPJ com 14 números');
  return { issuerName: requiredText(root, '#u20'), issuerCnpj };
}

function readGeneralInfo(
  root: NfceHtmlNode,
): Pick<NfcePage, 'number' | 'series' | 'issuedAt'> {
  const info = root
    .findAll('#infos li')
    .find((li) => li.text.includes('Número:'));
  return generalInfoOf(info?.text ?? null);
}

/**
 * Sem desconto, a SEFAZ pode omitir a linha "Valor total" (nota de 1 item do WMS, 2026-10-24):
 * aí o total dos itens é o valor a pagar mais o desconto.
 */
function readTotals(
  root: NfceHtmlNode,
): Pick<NfcePage, 'itemsTotal' | 'discount' | 'amountDue'> {
  const lines = new Map(
    root
      .findAll('#totalNota div')
      .map((line) => [
        line.find('label')?.text ?? '',
        line.find('.totalNumb')?.text ?? '',
      ]),
  );
  const total = (label: string): string | undefined => lines.get(label);
  const discount = brMoney(total('Descontos R$:') ?? '0', 'Descontos');
  const amountDue = brMoney(total('Valor a pagar R$:'), 'Valor a pagar');
  const itemsTotal = total('Valor total R$:');
  return {
    itemsTotal: itemsTotal
      ? brMoney(itemsTotal, 'Valor total')
      : formatCents(toCents(amountDue) + toCents(discount)),
    discount,
    amountDue,
  };
}

function readPaymentLabel(root: NfceHtmlNode): string | null {
  const methods = root
    .findAll('#totalNota label.tx')
    .map((label) => label.text)
    .filter((label) => label && !label.startsWith('Troco'));
  return methods.length > 0 ? methods.join(' + ') : null;
}

function readItem(row: NfceHtmlNode, index: number): NfceItem {
  const code = /Código:\s*(.*?)\s*\)/.exec(requiredText(row, '.RCod'));
  if (!code?.[1]) throw pageChanged('Código', row.text, '(Código: 123)');
  return {
    position: index + 1,
    code: code[1],
    description: requiredText(row, 'span.txtTit'),
    quantity: brDecimal(afterLabel(row, '.Rqtd'), 'Qtde.'),
    unit: afterLabel(row, '.RUN'),
    unitPrice: brDecimal(afterLabel(row, '.RvlUnit'), 'Vl. Unit.'),
    total: brMoney(requiredText(row, '.valor'), 'Vl. Total'),
  };
}

/** Texto depois do rótulo em negrito ("Qtde.:3,107" → "3,107"). */
function afterLabel(row: NfceHtmlNode, selector: string): string {
  const text = requiredText(row, selector);
  return text.slice(text.lastIndexOf(':') + 1).trim();
}

function requiredText(node: NfceHtmlNode, selector: string): string {
  const text = node.find(selector)?.text;
  if (!text) throw pageChanged(selector, null, 'o campo preenchido');
  return text;
}
