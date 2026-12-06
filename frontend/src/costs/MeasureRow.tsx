import { useState, type ReactNode } from 'react';
import { toMilli } from '../api/quantity';
import { formatChoiceLabel, type BasePriceChoice } from './base-price-values';
import {
  displayMeasure,
  measureOptions,
  toCountQuantity,
  type MeasureUnit,
} from './measure-units';

/** O que está nos campos: o texto digitado, a medida e o nome da embalagem (null = digitada). */
interface MeasureState {
  typed: string;
  measure: MeasureUnit;
  label: string | null;
}

function stateOf(choice: BasePriceChoice, countUnit: string): MeasureState {
  return { ...displayMeasure(choice.quantity, countUnit), label: choice.label };
}

function choiceOf(state: MeasureState): BasePriceChoice | null {
  const quantity = toCountQuantity(state.typed, state.measure);
  return quantity ? { label: state.label, quantity } : null;
}

/** Digitou o tamanho de uma embalagem: fica com o nome dela (a tecla aparece apertada). */
function withTyped(
  next: Omit<MeasureState, 'label'>,
  shortcuts: BasePriceChoice[],
): MeasureState {
  const quantity = toCountQuantity(next.typed, next.measure);
  const same =
    quantity &&
    shortcuts.find((c) => toMilli(c.quantity) === toMilli(quantity));
  return { ...next, label: same ? same.label : null };
}

const sameChoice = (a: BasePriceChoice, b: BasePriceChoice | null) =>
  b !== null &&
  a.label === b.label &&
  toMilli(a.quantity) === toMilli(b.quantity);

/** Uma coluna da linha de medida com o título em cima: "Valor na nota", "Valor (R$)". */
export function MeasureValue(props: { label: string; children: ReactNode }) {
  return (
    <div className="field measure-value">
      <span>{props.label}</span>
      {props.children}
    </div>
  );
}

function MeasureSelect(props: {
  countUnit: string;
  value: MeasureUnit;
  onChange(measure: MeasureUnit): void;
}) {
  const options = measureOptions(props.countUnit);
  if (options.length === 1)
    return (
      <MeasureValue label="Medida">
        <span className="measure-fixed">{options[0]}</span>
      </MeasureValue>
    );
  return (
    <label className="field">
      Medida
      <select
        value={props.value}
        onChange={(event) => props.onChange(event.target.value as MeasureUnit)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function MeasureShortcuts(props: {
  countUnit: string;
  shortcuts: BasePriceChoice[];
  current: BasePriceChoice | null;
  onPick(choice: BasePriceChoice): void;
}) {
  if (props.shortcuts.length === 0) return null;
  return (
    <div className="measure-shortcuts">
      {props.shortcuts.map((choice) => (
        <button
          key={`${choice.label}|${choice.quantity}`}
          type="button"
          className="toggle-key"
          aria-pressed={sameChoice(choice, props.current)}
          onClick={() => props.onPick(choice)}
        >
          {formatChoiceLabel(choice, props.countUnit)}
        </button>
      ))}
    </div>
  );
}

/** Propriedades da linha "Quantidade | Medida | Valor". */
export interface MeasureRowProps {
  /** Título do grupo: "Na nota, 1 FD é". */
  legend: string;
  /** Esconde o título (fica só para leitor de tela) quando a tela já tem um. */
  hideLegend?: boolean;
  countUnit: string;
  /** Valor de partida; só é lido ao montar (troque a `key` para recomeçar). */
  initial: BasePriceChoice;
  /** Embalagens do insumo, viram teclas que preenchem a quantidade. */
  shortcuts: BasePriceChoice[];
  /** A escolha a cada mudança; null quando a quantidade não vale (bloqueia gravar). */
  onChoice(choice: BasePriceChoice | null): void;
  /** A coluna Valor: o preço da nota (só leitura) ou o campo do preço base. */
  children?: ReactNode;
}

/**
 * A linha de medida das colunas QTD | KG | VALOR da planilha do dono (2026-12-05): quantidade e
 * medida digitadas (g e ml viram kg e L), com as embalagens do insumo como atalho. A mesma em
 * "Ligar a insumo" e em Custos → "Como você compra".
 *
 * @example <MeasureRow legend="Na nota, 1 Un é" countUnit="kg" initial={{ label: null, quantity: '1.6' }} shortcuts={[]} onChoice={setChoice} />
 */
export function MeasureRow(props: MeasureRowProps) {
  const { countUnit, shortcuts, onChoice } = props;
  const [state, setState] = useState(() => stateOf(props.initial, countUnit));
  const current = choiceOf(state);
  const change = (next: MeasureState) => {
    setState(next);
    onChoice(choiceOf(next));
  };
  return (
    <fieldset className="measure-row">
      <legend className={props.hideLegend ? 'sr-only' : undefined}>
        {props.legend}
      </legend>
      <div className="measure-fields">
        <label className="field">
          Quantidade
          <input
            inputMode="decimal"
            value={state.typed}
            aria-invalid={!current}
            onChange={(event) =>
              change(
                withTyped({ ...state, typed: event.target.value }, shortcuts),
              )
            }
          />
        </label>
        <MeasureSelect
          countUnit={countUnit}
          value={state.measure}
          onChange={(measure) =>
            change(withTyped({ ...state, measure }, shortcuts))
          }
        />
        {props.children}
      </div>
      {!current && (
        <p className="form-error" role="alert">
          {`Quantidade inválida "${state.typed}": esperado número maior que zero (g e ml sem vírgula)`}
        </p>
      )}
      <MeasureShortcuts
        countUnit={countUnit}
        shortcuts={shortcuts}
        current={current}
        onPick={(choice) => change(stateOf(choice, countUnit))}
      />
    </fieldset>
  );
}
