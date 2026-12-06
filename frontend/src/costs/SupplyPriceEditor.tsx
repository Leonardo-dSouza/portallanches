import { useMemo } from 'react';
import type { CostSupply } from '../api/cost-types';
import { typedMoney } from '../api/money';
import { packageChoices, type BasePriceChoice } from './base-price-values';
import { MeasureRow, MeasureValue } from './MeasureRow';
import { activeChoiceOf } from './supply-cost-values';
import type { CostDraft } from './use-cost-draft';

function resolveDisplayPrice(
  hasChange: boolean,
  draftPrice: string | null | undefined,
  savedPrice: string | null,
  localValue: string | undefined,
): string {
  if (localValue !== undefined) return localValue;
  if (hasChange) return draftPrice ? typedMoney(draftPrice) : '';
  return savedPrice ? typedMoney(savedPrice) : '';
}

interface PriceInputProps {
  supply: CostSupply;
  draftPrice: string | null | undefined;
  localValue: string | undefined;
  error: string | undefined;
  onChange(typed: string): void;
}

function PriceInput(props: PriceInputProps) {
  const { supply, draftPrice, localValue, error, onChange } = props;
  const hasChange = draftPrice !== undefined;
  const display = resolveDisplayPrice(
    hasChange,
    draftPrice,
    supply.basePrice,
    localValue,
  );
  const inputClass = `cell-input cell-input-short ${hasChange ? 'cell-edited' : ''}`;
  return (
    <span className="supply-price">
      <input
        type="text"
        inputMode="decimal"
        className={inputClass}
        aria-label={`Preço base do ${supply.name.toLowerCase()}`}
        aria-invalid={Boolean(error)}
        value={display}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <span className="cell-error">{error}</span>}
    </span>
  );
}

/** Propriedades do editor de "como você compra" de um insumo. */
export interface SupplyPriceEditorProps {
  supply: CostSupply;
  draft: CostDraft;
  localValue: string | undefined;
  error: string | undefined;
  selectedChoice: BasePriceChoice | undefined;
  onPriceChange(supply: CostSupply, typed: string): void;
  onPackageChange(supply: CostSupply, choice: BasePriceChoice): void;
}

/**
 * "[36] [un] por R$ [44,80]": a quantidade, a medida e o preço base de um insumo comprado, na
 * linha de medida (2026-12-05), com as embalagens como atalho. Mora no painel do insumo
 * (2026-12-02: a lista de Custos → Insumos virou só consulta).
 *
 * @example <SupplyPriceEditor supply={acem} draft={draft} {...editState} />
 */
export function SupplyPriceEditor(props: SupplyPriceEditorProps) {
  const { supply, draft } = props;
  const choices = useMemo(() => packageChoices(supply), [supply]);
  const draftChange = draft.changes.basePrices.find(
    (b) => b.supplyId === supply.id,
  );
  const activeChoice = activeChoiceOf(
    props.selectedChoice,
    draftChange,
    supply,
  );
  return (
    <MeasureRow
      key={supply.id}
      legend={`Embalagem de compra do ${supply.name.toLowerCase()}`}
      hideLegend
      countUnit={supply.countUnit}
      initial={activeChoice}
      shortcuts={choices}
      // Quantidade inválida: o aviso fica na linha e o rascunho guarda a última que valia.
      onChoice={(choice) => choice && props.onPackageChange(supply, choice)}
    >
      <MeasureValue label="Valor (R$)">
        <PriceInput
          supply={supply}
          draftPrice={draftChange?.basePrice}
          localValue={props.localValue}
          error={props.error}
          onChange={(t) => props.onPriceChange(supply, t)}
        />
      </MeasureValue>
    </MeasureRow>
  );
}
