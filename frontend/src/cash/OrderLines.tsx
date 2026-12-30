import { Minus, Plus, Undo2, X } from 'lucide-react';
import { formatAmount } from '../api/money';
import type { SaleBundleItem } from '../api/types';
import {
  comboContentLabel,
  comboPartsOf,
  type ComboParts,
} from './combo-contents';
import { lineLabel, type DraftLine } from './order-lines';
import { AddonDialog } from './AddonDialog';
import { addonChoices } from './addon-lookup';
import { removalChoices } from './removal-lookup';
import { choiceOptions, choicePending, choiceSubject } from './line-choice';
import { treeOfDraft, type ItemTreeRow } from './item-tree';
import type { MenuItem } from './menu-lookup';
import type { AddonPanelState } from './use-addon-panel';
import type { OrderItemsState } from './use-order-items';
import { MenuNumberChip } from './MenuNumberChip';
import { lineMark, removedLines, type LineMark } from './edit-marks';
import { useCashShortcuts } from '../settings/app-settings-context';
import { addonKeyLabel } from './addon-key-label';

/** Unitário e total na grade da linha (sem "R$": a coluna já diz que é dinheiro). */
function PriceCells({ unit, total }: { unit: string; total: string }) {
  return (
    <>
      <span className="order-line-unit">{formatAmount(unit)}</span>
      <span className="order-line-total">{formatAmount(total)}</span>
    </>
  );
}

/** Os itens do combo aberto (2026-12-10), sem preço: estão no valor do combo. */
function ComboLines({ items }: { items: SaleBundleItem[] }) {
  return items.map((item, index) => (
    <span key={`combo-${index}`} className="order-line-combo">
      {comboContentLabel(item)}
    </span>
  ));
}

/**
 * O pão (ou o aviso de que falta, em vermelho), os adicionais com o preço deles, as retiradas e
 * a observação, nas linhas de baixo da mesma grade.
 */
function LineDetails({
  row,
  combo,
  prices,
  pending,
}: {
  row: ItemTreeRow;
  combo: ComboParts;
  prices: boolean;
  pending: string | null;
}) {
  return (
    <>
      <ComboLines items={combo.main} />
      {row.choice && (
        <span className="order-line-choice">{row.choice.name}</span>
      )}
      {pending && (
        <span className="order-line-choice" data-pending>
          {pending}
        </span>
      )}
      {row.addons.map((addon) => (
        <span key={addon.key} className="order-line-addon">
          <span className="order-line-addon-label">{addon.label}</span>
          {prices && <PriceCells unit={addon.unitPrice} total={addon.total} />}
        </span>
      ))}
      {row.removals.map((removal) => (
        <span key={removal} className="order-line-note">
          {removal}
        </span>
      ))}
      <ComboLines items={combo.rest} />
      {row.note && <span className="order-line-note">{row.note}</span>}
      {row.discountNote && (
        <span className="order-line-note order-line-discount">
          {row.discountNote}
        </span>
      )}
    </>
  );
}

const MARK_TEXT = {
  new: () => 'novo',
  changed: () => 'alterado',
  quantity: (delta: number) => (delta > 0 ? `+${delta}` : `−${-delta}`),
};

/** Etiqueta da edição ao lado do nome. */
function EditMark({ mark }: { mark?: LineMark }) {
  if (!mark) return null;
  const text =
    mark.kind === 'quantity'
      ? MARK_TEXT.quantity(mark.delta)
      : MARK_TEXT[mark.kind]();
  return (
    <span className="edit-mark" data-kind={mark.kind}>
      {text}
    </span>
  );
}

interface LineActionsProps {
  line: DraftLine;
  items: OrderItemsState;
}

function LineActions({ line, items }: LineActionsProps) {
  const change = (delta: number) => items.changeQuantity(line.id, delta);
  const label = lineLabel(items.lines, line);
  return (
    <span className="order-line-actions">
      <button
        type="button"
        className="button-ghost button-sm"
        aria-label={`Menos um ${label}`}
        tabIndex={-1}
        onClick={() => change(-1)}
      >
        <Minus aria-hidden />
      </button>
      <button
        type="button"
        className="button-ghost button-sm"
        aria-label={`Mais um ${label}`}
        tabIndex={-1}
        onClick={() => change(1)}
      >
        <Plus aria-hidden />
      </button>
      <button
        type="button"
        className="button-ghost button-sm button-danger"
        aria-label={`Tirar ${label}`}
        tabIndex={-1}
        onClick={() => change(-line.quantity)}
      >
        <X aria-hidden />
      </button>
    </span>
  );
}

interface LineRowProps {
  line: DraftLine;
  items: OrderItemsState;
  menu: MenuItem[];
  onOpenPanel(lineId: number): void;
  mark?: LineMark;
  prices: boolean;
  pending: string | null;
}

function LineAddonKey({
  line,
  items,
  menu,
  onOpenPanel,
}: Pick<LineRowProps, 'line' | 'items' | 'menu' | 'onOpenPanel'>) {
  const keyLabel = addonKeyLabel(line, menu);
  const shortcut = useCashShortcuts().addons;
  const label = lineLabel(items.lines, line);
  return (
    <button
      type="button"
      className="toggle-key toggle-key-sm order-line-addon-key"
      aria-label={`Adicionais, retiradas e observação de ${label}`}
      title={`Adicionais, retiradas e observação (${shortcut} na última linha)`}
      onClick={() => onOpenPanel(line.id)}
    >
      <Plus aria-hidden />
      {keyLabel.text}
      {keyLabel.count > 0 && (
        <span className="toggle-key-count">{keyLabel.count}</span>
      )}
    </button>
  );
}

/**
 * Uma linha da comanda em colunas (pedido do usuário, 2026-10-10): Qtd, Item, Unit., Total e
 * os botões; os adicionais, com o preço deles, a observação e a tecla de adicionais vêm embaixo,
 * na mesma grade.
 */
function LineRow(props: LineRowProps) {
  const { line, mark, prices, pending, items, menu, onOpenPanel } = props;
  const [row] = treeOfDraft([line]);
  return (
    <li className="order-line" data-mark={mark?.kind}>
      <span className="order-line-quantity">{row.quantity}×</span>
      <span className="order-line-name">
        {line.menuNumber !== null && (
          <MenuNumberChip
            number={line.menuNumber}
            categoryName={line.categoryName}
          />
        )}
        {/* O nome encolhe primeiro: a etiqueta da edição e o "art." ficam à vista. */}
        <span className="order-line-name-text" title={row.name}>
          {row.name}
        </span>
        {/* "art." como na lista: a coluna do nome ficou estreita com o Unit. Com número, a ficha
            invertida já diz que é artesanal (2026-10-15) e o espaço vai para o nome. */}
        {row.artisanal && line.menuNumber === null && (
          <span
            className="order-item-category"
            data-artisanal
            title="Artesanal"
          >
            art.
          </span>
        )}
        <EditMark mark={mark} />
      </span>
      {prices && <PriceCells unit={row.unitPrice} total={row.total} />}
      <LineActions line={line} items={items} />
      <LineDetails
        row={row}
        combo={comboPartsOf(menu, line.productId)}
        prices={prices}
        pending={pending}
      />
      <LineAddonKey
        line={line}
        items={items}
        menu={menu}
        onOpenPanel={onOpenPanel}
      />
    </li>
  );
}

interface OrderLinesProps {
  items: OrderItemsState;
  /** Cardápio do dia, para os adicionais que cada linha aceita. */
  menu: MenuItem[];
  panel: AddonPanelState;
  /** Linhas do pedido como estava salvo (edição); vazio no pedido novo. */
  saved: DraftLine[];
  /** Falso no consumo interno: sem as colunas Unit. e Total. */
  prices?: boolean;
  /** Falso no celular (2026-11-05): o painel não foca a Observação, para o teclado não abrir sozinho. */
  autoFocusNote?: boolean;
}

/** O aviso da escolha que falta na linha ("Escolha o pão"); null = nada falta. */
function pendingLabel(
  menu: MenuItem[],
  line: DraftLine,
  saved: DraftLine[],
): string | null {
  if (!choicePending(menu, line, saved)) return null;
  return `Escolha ${choiceSubject(choiceOptions(menu, line))}`;
}

/** Linhas do pedido salvo que saíram, riscadas, com Desfazer (edição, 2026-10-15). */
function RemovedLines({
  saved,
  items,
}: {
  saved: DraftLine[];
  items: OrderItemsState;
}) {
  const removed = removedLines(saved, items.lines);
  if (removed.length === 0) return null;
  return (
    <ul className="order-lines-removed" aria-label="Itens que saíram">
      {removed.map((line) => (
        <li key={line.savedId}>
          <span className="order-line-removed-name">
            {line.quantity}× {lineLabel(saved, line)}
          </span>
          <button
            type="button"
            className="button-ghost button-sm"
            aria-label={`Desfazer a saída de ${lineLabel(saved, line)}`}
            onClick={() => items.restoreLine(line)}
          >
            <Undo2 aria-hidden />
            Desfazer
          </button>
        </li>
      ))}
    </ul>
  );
}

function OrderLinesHead({ prices }: { prices: boolean }) {
  return (
    <div
      className="order-lines-head"
      data-prices={prices ? undefined : 'off'}
      aria-hidden="true"
    >
      <span>Qtd</span>
      <span>Item</span>
      {prices && (
        <>
          <span>Unit.</span>
          <span>Total</span>
        </>
      )}
    </div>
  );
}

/** A janela de adicionais da linha aberta pela tecla da linha (ou o atalho). */
function ActiveLineDialog({
  items,
  menu,
  panel,
  autoFocusNote,
}: OrderLinesProps) {
  const activeLine =
    panel.lineId !== null
      ? items.lines.find((line) => line.id === panel.lineId)
      : undefined;
  if (!activeLine) return null;
  return (
    <AddonDialog
      line={activeLine}
      choices={addonChoices(menu, activeLine)}
      removals={removalChoices(menu, activeLine)}
      choiceOptions={choiceOptions(menu, activeLine)}
      items={items}
      onClose={panel.close}
      autoFocusNote={autoFocusNote ?? true}
    />
  );
}

/**
 * Linhas da comanda, como num cupom. O −/+/× ficam fora do Tab (o "+"/"-" do bloco numérico já
 * mexe na última linha); a tecla de adicionais abre a janela modal no meio da tela.
 */
export function OrderLines(props: OrderLinesProps) {
  const { items, menu, saved } = props;
  const prices = props.prices ?? true;
  if (items.lines.length === 0)
    return (
      <>
        <p className="order-lines-empty">
          Nenhum item ainda: digite o número ou parte do nome.
        </p>
        <RemovedLines saved={saved} items={items} />
      </>
    );
  return (
    <>
      <OrderLinesHead prices={prices} />
      <ul
        className="order-lines"
        data-prices={prices ? undefined : 'off'}
        aria-label="Itens do pedido"
      >
        {items.lines.map((line) => (
          <LineRow
            key={line.id}
            line={line}
            items={items}
            menu={menu}
            onOpenPanel={props.panel.open}
            mark={lineMark(line, saved)}
            prices={prices}
            pending={pendingLabel(menu, line, saved)}
          />
        ))}
      </ul>
      <ActiveLineDialog {...props} />
      <RemovedLines saved={saved} items={items} />
    </>
  );
}
