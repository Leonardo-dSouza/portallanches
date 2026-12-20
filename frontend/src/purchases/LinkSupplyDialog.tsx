import { Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApi } from '../api/api-context';
import { errorMessage } from '../api/error-message';
import type { ItemSupplyLink, LinkProduct } from '../api/purchase-types';
import { formatQuantity } from '../api/quantity';
import { createSupplyApi } from '../api/supply-api';
import type { Supply } from '../api/types';
import { Dialog } from '../components/Dialog';
import { Skeleton } from '../components/Skeleton';
import { TextField } from '../components/TextField';
import type { BasePriceChoice } from '../costs/base-price-values';
import { MeasureRow, MeasureValue } from '../costs/MeasureRow';
import {
  linkChoices,
  linkedByOtherUnit,
  MAX_PRODUCT_NAME,
} from './item-link-values';
import { DiscountedPrice } from './DiscountedPrice';
import { LinkPreviewBox } from './LinkPreviewBox';
import { formatPaidAmount, paidUnitPriceOf } from './paid-price';
import { supplyCandidates } from './supply-suggestion';
import { SupplyPickList } from './SupplyPickList';
import { useItemLinkForm } from './use-item-link-form';

/** Item da nota que se liga a um insumo (um item agrupado da nota ou uma linha da entrada). */
export interface LinkableItem {
  code: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  /** Desconto do item na nota (2026-12-19); a conta usa o unitário pago. */
  discount?: string;
  link?: ItemSupplyLink | null;
}

/** Unitário pago do item e o cheio para o riscado (null sem desconto). */
function itemPrices(item: LinkableItem): {
  paid: string;
  gross: string | null;
} {
  const paid = paidUnitPriceOf(
    item.unitPrice,
    item.quantity,
    item.discount ?? '0',
  );
  return { paid, gross: paid === item.unitPrice ? null : item.unitPrice };
}

const paidMoney = (value: string) => `R$ ${formatPaidAmount(value)}`;

/** Propriedades do diálogo de vinculação de item da nota ao insumo. */
export interface LinkSupplyDialogProps {
  vendorId: number;
  item: LinkableItem;
  onSaved(): void;
  onClose(): void;
}

interface SupplyListState {
  supplies: Supply[] | null;
  error: string | null;
}

function useSupplyList(): SupplyListState {
  const api = useApi();
  const supplyApi = useMemo(() => createSupplyApi(api), [api]);
  const [state, setState] = useState<SupplyListState>({
    supplies: null,
    error: null,
  });
  useEffect(() => {
    let active = true;
    supplyApi.listSupplies().then(
      (list) =>
        active &&
        setState({ supplies: list.filter((s) => s.active), error: null }),
      (failure) =>
        active && setState({ supplies: null, error: errorMessage(failure) }),
    );
    return () => {
      active = false;
    };
  }, [supplyApi]);
  return state;
}

/**
 * Diálogo para ligar um item da nota fiscal a um insumo do estoque. Redesenhado em 2026-11-14
 * (pedido do usuário): lista única com busca e sugestão, a conta antes de gravar, Cancelar e
 * o aviso quando a gravação falha.
 *
 * @example <LinkSupplyDialog vendorId={1} item={row} onSaved={reload} onClose={close} />
 */
export function LinkSupplyDialog(props: LinkSupplyDialogProps) {
  const { item, onClose } = props;
  const { supplies, error } = useSupplyList();
  return (
    <Dialog title="Ligar a insumo" onClose={onClose} className="link-dialog">
      <ItemSummary item={item} />
      {error && (
        <p className="form-error" role="alert">
          {`Não deu para carregar os insumos: ${error}`}
        </p>
      )}
      {!error && !supplies && (
        <Skeleton label="Carregando os insumos…" rows={4} />
      )}
      {supplies && <LinkForm {...props} supplies={supplies} />}
    </Dialog>
  );
}

function ItemSummary({ item }: { item: LinkableItem }) {
  const bought = `${formatQuantity(item.quantity)} ${item.unit} × R$ `;
  return (
    <div className="link-item">
      <p className="link-item-name">{item.description}</p>
      <p className="hint">
        {`cód. ${item.code} · na nota: ${bought}`}
        <DiscountedPrice {...itemPrices(item)} format={formatPaidAmount} />
      </p>
    </div>
  );
}

type LinkFormProps = LinkSupplyDialogProps & { supplies: Supply[] };
type ItemLinkForm = ReturnType<typeof useItemLinkForm>;

function linkFormInput({
  vendorId,
  item,
  supplies,
  onSaved,
  onClose,
}: LinkFormProps) {
  const { code, description, unit, link } = item;
  return {
    vendorId,
    code,
    description,
    unit,
    link,
    supplies,
    onSaved,
    onClose,
  };
}

/** A medida: o aviso de que o item já está ligado em outra unidade, ou a embalagem com a conta. */
function LinkMeasure({
  item,
  form,
  otherUnit,
}: {
  item: LinkableItem;
  form: ItemLinkForm;
  otherUnit: ReturnType<typeof linkedByOtherUnit>;
}) {
  if (otherUnit)
    return (
      <OtherUnitNotice
        linkUnit={otherUnit}
        lineUnit={item.unit}
        countUnit={form.supply?.countUnit ?? 'un'}
      />
    );
  if (!form.supply || !form.start) return null;
  return (
    <PackageAndPreview
      item={item}
      supply={form.supply}
      start={form.start}
      choice={form.choice}
      onChoice={form.setChoice}
    />
  );
}

function LinkForm(props: LinkFormProps) {
  const { item, supplies, onClose } = props;
  const [query, setQuery] = useState('');
  const form = useItemLinkForm(linkFormInput(props));
  const otherUnit = linkedByOtherUnit(item.link, item.unit);
  return (
    <>
      <SupplyPickList
        candidates={supplyCandidates(supplies, query, item.description)}
        selectedId={form.supply?.id ?? null}
        query={query}
        onQuery={setQuery}
        onSelect={form.selectSupply}
      />
      {form.supply && (
        <ProductNameField
          value={form.productName}
          options={form.productOptions}
          onChange={form.setProductName}
        />
      )}
      <LinkMeasure item={item} form={form} otherUnit={otherUnit} />
      {form.problem && (
        <p className="form-error" role="alert">
          {form.problem}
        </p>
      )}
      <LinkActions
        hasLink={Boolean(item.link)}
        canSave={!otherUnit && Boolean(form.supply && form.choice)}
        saving={form.saving}
        onUnlink={form.unlink}
        onCancel={onClose}
        onSave={form.save}
      />
    </>
  );
}

/**
 * Produto com a marca ("Bacon Seara kg"): o mesmo nome junta o produto de mercados diferentes no
 * insumo, em Compras → Preços → Por insumo (2026-11-18).
 */
function ProductNameField(props: {
  value: string;
  options: LinkProduct[];
  onChange(value: string): void;
}) {
  return (
    <div className="link-product">
      <TextField
        label="Produto (com a marca)"
        value={props.value}
        list="link-product-options"
        maxLength={MAX_PRODUCT_NAME}
        onChange={props.onChange}
      />
      <datalist id="link-product-options">
        {props.options.map((option) => (
          <option key={option.productName} value={option.productName} />
        ))}
      </datalist>
      <p className="hint">
        Use o mesmo nome em todo mercado: é ele que junta os preços.
      </p>
    </div>
  );
}

/** A ligação é de outra unidade da nota: esta linha conta 1 a 1 e não regrava a ligação. */
function OtherUnitNotice(props: {
  linkUnit: string;
  lineUnit: string;
  countUnit: string;
}) {
  const { linkUnit, lineUnit, countUnit } = props;
  return (
    <p className="form-notice">
      {`Este código está ligado pela unidade ${linkUnit} da nota. Nesta linha em ${lineUnit}, cada 1 conta como 1 ${countUnit}. Para mudar a ligação, abra uma linha em ${linkUnit}.`}
    </p>
  );
}

/**
 * "Na nota, 1 Un é [1,6] [kg]": a linha de medida (2026-12-05), com as embalagens do insumo
 * como atalho, e a conta contra a base logo abaixo.
 */
function PackageAndPreview({
  item,
  supply,
  start,
  choice,
  onChoice,
}: {
  item: LinkableItem;
  supply: Supply;
  start: BasePriceChoice;
  choice: BasePriceChoice | null;
  onChoice(choice: BasePriceChoice | null): void;
}) {
  const saved =
    item.link?.supplyId === supply.id
      ? { label: item.link.label, quantity: item.link.baseQuantity }
      : null;
  return (
    <>
      <MeasureRow
        key={supply.id}
        legend={`Na nota, 1 ${item.unit} é`}
        countUnit={supply.countUnit}
        initial={start}
        shortcuts={linkChoices(supply, saved)}
        onChoice={onChoice}
      >
        <MeasureValue label="Valor na nota">
          <span className="measure-fixed">
            <DiscountedPrice {...itemPrices(item)} format={paidMoney} />
          </span>
        </MeasureValue>
      </MeasureRow>
      {choice && (
        <LinkPreviewBox
          unitPrice={itemPrices(item).paid}
          unit={item.unit}
          supply={supply}
          choice={choice}
        />
      )}
    </>
  );
}

function LinkActions(props: {
  hasLink: boolean;
  canSave: boolean;
  saving: boolean;
  onUnlink(): void;
  onCancel(): void;
  onSave(): void;
}) {
  const { hasLink, canSave, saving } = props;
  return (
    <div className="dialog-actions">
      {hasLink && (
        <button
          type="button"
          className="button button-danger mr-auto"
          disabled={saving}
          onClick={props.onUnlink}
        >
          <Trash2 aria-hidden />
          Desligar
        </button>
      )}
      <button
        type="button"
        className="button button-secondary"
        onClick={props.onCancel}
      >
        Cancelar
      </button>
      <button
        type="button"
        className="button"
        disabled={!canSave || saving}
        aria-busy={saving}
        onClick={props.onSave}
      >
        {saving ? 'Gravando…' : 'Gravar'}
      </button>
    </div>
  );
}
