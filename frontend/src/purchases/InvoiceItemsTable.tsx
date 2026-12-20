import type { InvoiceItem } from '../api/invoice-types';
import { centsToMoney, formatAmount, moneyToCents } from '../api/money';
import type { ItemSupplyLink, PriceAlert } from '../api/purchase-types';
import { formatQuantity } from '../api/quantity';
import {
  groupInvoiceItems,
  type InvoiceItemGroup,
} from './invoice-item-groups';
import { DiscountedPrice } from './DiscountedPrice';
import { formatBaseDiffWords, itemCountLabel } from './invoice-format';
import { discountTagText } from './outside-items';
import { formatPaidAmount, paidUnitPriceOf } from './paid-price';
import type { ItemDiscountField } from './use-item-discounts';

interface InvoiceItemsTableProps {
  items: InvoiceItem[];
  /** Posições fora da lanchonete (2026-10-25): etiqueta "Fora" e a linha apagada. */
  outside: ReadonlySet<number>;
  /** Código do produto cuja linha fica destacada (vindo do Histórico do produto). */
  highlightCode?: string;
  /** Com ela, cada linha ganha a caixinha "Fora"; sem ela, a nota é só para ler. */
  onToggle?(positions: number[]): void;
  /** Ação de ligar ou editar a ligação do item a um insumo do estoque. */
  onLink?(group: InvoiceItemGroup): void;
  /** Com ele, cada item da lanchonete ganha o campo "Desconto R$" (2026-12-19). */
  discountField?: ItemDiscountField;
}

function ItemsHead({ withToggle }: { withToggle: boolean }) {
  return (
    <thead>
      <tr>
        {withToggle && <th>Fora</th>}
        <th>Qtd</th>
        <th>Produto</th>
        <th className="num">Unit.</th>
        <th className="num">Total</th>
      </tr>
    </thead>
  );
}

/**
 * Os itens da nota em colunas: Qtd, Produto, Unit. e Total. O cupom repete o produto a cada
 * unidade passada no caixa; aqui as linhas iguais vêm juntas (2026-10-30: 8 latas em 8 linhas).
 *
 * @example <InvoiceItemsTable items={invoice.items} outside={new Set([9])} onToggle={toggle} />
 */
export function InvoiceItemsTable({
  items,
  outside,
  highlightCode,
  onToggle,
  onLink,
  discountField,
}: InvoiceItemsTableProps) {
  const groups = groupInvoiceItems(items, outside);
  const outsideGroups = groups.filter((g) => outside.has(g.positions[0]));
  const businessGroups = groups.filter((g) => !outside.has(g.positions[0]));
  const columns = onToggle ? 5 : 4;
  const actions = { onToggle, onLink, discountField };
  const rowOf = (group: InvoiceItemGroup) => (
    <InvoiceItemRow
      key={group.key}
      group={group}
      isOutside={outside.has(group.positions[0])}
      highlighted={group.code === highlightCode}
      {...actions}
    />
  );
  return (
    <div className="table-scroll">
      <table className="items-table invoice-items table-stack">
        <ItemsHead withToggle={Boolean(onToggle)} />
        <tbody>
          {outsideGroups.length > 0 && (
            <BlockHeading
              title="Da lanchonete"
              groups={businessGroups}
              columns={columns}
            />
          )}
          {businessGroups.map(rowOf)}
        </tbody>
        {outsideGroups.length > 0 && (
          <tbody className="invoice-outside-block">
            <BlockHeading
              title="Fora (compra de casa)"
              groups={outsideGroups}
              columns={columns}
            />
            {outsideGroups.map(rowOf)}
          </tbody>
        )}
      </table>
    </div>
  );
}

/**
 * Título de um bloco da nota (2026-12-02: a lista longa misturava a lanchonete com a compra de
 * casa). Só aparece quando há item de fora; sem ele a nota é um bloco só.
 */
function BlockHeading({
  title,
  groups,
  columns,
}: {
  title: string;
  groups: InvoiceItemGroup[];
  columns: number;
}) {
  // Sem soma aqui: os totais de baixo já dizem quanto é de fora e quanto é da lanchonete.
  return (
    <tr className="invoice-block-heading">
      <th colSpan={columns} scope="rowgroup">
        {`${title} · ${itemCountLabel(groups.length)}`}
      </th>
    </tr>
  );
}

interface InvoiceItemRowProps {
  group: InvoiceItemGroup;
  isOutside: boolean;
  highlighted: boolean;
  onToggle?(positions: number[]): void;
  onLink?(group: InvoiceItemGroup): void;
  discountField?: ItemDiscountField;
}

function formatLinkChoice(link: ItemSupplyLink): string {
  if (!link.label) return 'unidade';
  const lower = link.label.toLowerCase();
  if (lower.includes(' de ') || lower.includes(link.baseQuantity)) {
    return link.label;
  }
  if (link.baseQuantity !== '1') {
    return `${link.label} de ${link.baseQuantity}`;
  }
  return link.label;
}

function LinkAction({
  group,
  onLink,
}: {
  group: InvoiceItemGroup;
  onLink?(group: InvoiceItemGroup): void;
}) {
  const { link } = group;
  if (!link && !onLink) return null;
  const text = link
    ? `→ ${link.supplyName} · ${formatLinkChoice(link)}`
    : 'Ligar a insumo';
  if (!onLink) return <span className="invoice-link-tag">{text}</span>;
  return (
    <button
      type="button"
      className={link ? 'invoice-link-tag' : 'invoice-link-action'}
      onClick={(event) => {
        // Na nota de Compras a linha marca "fora"; ligar não pode marcar junto.
        event.stopPropagation();
        onLink(group);
      }}
    >
      {text}
    </button>
  );
}

/** Pago acima/abaixo da base, em palavras; "pago · base" fica de detalhe ao lado. */
function PriceAlertNote({ alert }: { alert: PriceAlert }) {
  const tone = alert.above ? 'text-danger' : 'text-success';
  return (
    <span className="invoice-alert-note">
      <span className={`${tone} font-semibold`}>
        {formatBaseDiffWords(alert.diffPercent)}
      </span>
      <span className="text-muted">
        {` (pago ${alert.paidPerUnit.replace('.', ',')}, base ${alert.basePerUnit.replace('.', ',')})`}
      </span>
    </span>
  );
}

function ItemMeta({
  group,
  isOutside,
  onLink,
}: {
  group: InvoiceItemGroup;
  isOutside: boolean;
  onLink?(group: InvoiceItemGroup): void;
}) {
  return (
    <span className="invoice-item-meta">
      <span>{`cód. ${group.code}`}</span>
      {hasDiscount(group) && (
        <span className="invoice-discount-tag">
          {discountTagText(group.discount, group.total)}
        </span>
      )}
      {!isOutside && <LinkAction group={group} onLink={onLink} />}
      {!isOutside && group.alert && <PriceAlertNote alert={group.alert} />}
    </span>
  );
}

/**
 * "Desconto R$" embaixo do nome do item (2026-12-19), digitado do cupom impresso. O clique no
 * campo não pode marcar a linha como "Fora" (a linha inteira troca a marca).
 */
function ItemDiscountInput({
  group,
  field,
}: {
  group: InvoiceItemGroup;
  field: ItemDiscountField;
}) {
  const problem = field.problemFor(group);
  return (
    <span className="invoice-discount-field">
      <label onClick={(event) => event.stopPropagation()}>
        Desconto R$
        <input
          inputMode="decimal"
          aria-label={`Desconto de ${group.description}`}
          value={field.typedFor(group)}
          onChange={(event) => field.onType(group, event.target.value)}
        />
      </label>
      {problem && (
        <span className="form-error" role="alert">
          {problem}
        </span>
      )}
    </span>
  );
}

const hasDiscount = (group: InvoiceItemGroup): boolean =>
  moneyToCents(group.discount) > 0;

/**
 * Unit. e Total da linha (2026-12-19): com desconto do item, o cheio riscado e o pago ao lado
 * (unitário pago do grupo = unitário − Σ descontos ÷ Σ quantidades); sem desconto, como antes.
 */
function PriceCells({ group }: { group: InvoiceItemGroup }) {
  const discounted = hasDiscount(group);
  const paidTotal = centsToMoney(
    moneyToCents(group.total) - moneyToCents(group.discount),
  );
  return (
    <>
      <td className="num" data-label="Unit.">
        <DiscountedPrice
          paid={paidUnitPriceOf(
            group.unitPrice,
            group.quantity,
            group.discount,
          )}
          gross={discounted ? group.unitPrice : null}
          format={formatPaidAmount}
        />
      </td>
      <td className="num" data-label="Total">
        <DiscountedPrice
          paid={paidTotal}
          gross={discounted ? group.total : null}
          format={formatAmount}
        />
      </td>
    </>
  );
}

/**
 * Uma linha da nota. Para marcar, o clique vale na linha inteira (pedido do usuário, 2026-10-25:
 * a caixinha sozinha era pequena demais); a caixinha fica como sinal e para o teclado. A marca
 * vale para todas as linhas da nota que ela junta.
 */
function InvoiceItemRow({
  group,
  isOutside,
  highlighted,
  onToggle,
  onLink,
  discountField,
}: InvoiceItemRowProps) {
  return (
    <tr
      className="items-table-item"
      data-highlight={highlighted}
      data-outside={isOutside}
      data-clickable={onToggle !== undefined}
      onClick={onToggle && (() => onToggle(group.positions))}
    >
      {onToggle && (
        <td className="invoice-outside-check">
          <input
            type="checkbox"
            checked={isOutside}
            aria-label={`Fora da lanchonete: ${group.description}`}
            onChange={() => onToggle(group.positions)}
            // O clique na caixinha já troca a marca; sem isto, a linha trocaria de novo.
            onClick={(event) => event.stopPropagation()}
          />
        </td>
      )}
      <td
        className="invoice-qty"
        data-label="Qtd"
      >{`${formatQuantity(group.quantity)} ${group.unit}`}</td>
      <td data-label="Produto">
        {group.description}
        {isOutside && <span className="invoice-outside-tag">Fora</span>}
        <ItemMeta group={group} isOutside={isOutside} onLink={onLink} />
        {discountField && !isOutside && (
          <ItemDiscountInput group={group} field={discountField} />
        )}
      </td>
      <PriceCells group={group} />
    </tr>
  );
}
