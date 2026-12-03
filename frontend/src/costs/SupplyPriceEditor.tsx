import { useMemo } from 'react';
import type { CostSupply } from '../api/cost-types';
import { typedMoney } from '../api/money';
import {
  formatChoiceLabel,
  packageChoices,
  type BasePriceChoice,
} from './base-price-values';
import { activeChoiceOf } from './supply-cost-values';
import type { CostDraft } from './use-cost-draft';

interface PackageSelectProps {
  supply: CostSupply;
  activeChoice: BasePriceChoice;
  choices: BasePriceChoice[];
  onChange(choice: BasePriceChoice): void;
}

function onSelectOption(
  e: React.ChangeEvent<HTMLSelectElement>,
  choices: BasePriceChoice[],
  onChange: (c: BasePriceChoice) => void,
) {
  const found = choices.find((c) => (c.label ?? '__unit__') === e.target.value);
  onChange(found ?? choices[0]);
}

function PackageSelect(props: PackageSelectProps) {
  const { supply, activeChoice, choices, onChange } = props;
  return (
    <select
      className="cell-select rounded-control border border-line bg-surface px-2 py-1 text-sm text-ink"
      aria-label={`Embalagem de compra do ${supply.name.toLowerCase()}`}
      value={activeChoice.label ?? '__unit__'}
      onChange={(e) => onSelectOption(e, choices, onChange)}
    >
      {choices.map((c) => (
        <option key={c.label ?? '__unit__'} value={c.label ?? '__unit__'}>
          {formatChoiceLabel(c, supply.countUnit)}
        </option>
      ))}
    </select>
  );
}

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
 * "Caixa de 36 un por R$ 44,80": a embalagem e o preço base de um insumo comprado. Mora no painel
 * do insumo (2026-12-02: a lista de Custos → Insumos virou só consulta).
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
    <div className="supply-purchase">
      <PackageSelect
        supply={supply}
        activeChoice={activeChoice}
        choices={choices}
        onChange={(c) => props.onPackageChange(supply, c)}
      />
      <span className="supply-por">por R$</span>
      <PriceInput
        supply={supply}
        draftPrice={draftChange?.basePrice}
        localValue={props.localValue}
        error={props.error}
        onChange={(t) => props.onPriceChange(supply, t)}
      />
    </div>
  );
}
