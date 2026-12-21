import { useId } from 'react';
import { formatMoney } from '../../api/money';
import type { CalcTerm, CalcUnit } from '../../api/assistant-card-types';
import { formatCount } from '../forecast-rows';
import type { CardOf } from './card-props';

type CalcCard = CardOf<'calculation'>;

const valueText = (value: string, unit: CalcUnit): string =>
  unit === 'reais' ? formatMoney(value) : formatCount(Number(value));

/** Subtração: o primeiro entra e os outros saem; o sinal da parcela vale por cima (como no backend). */
function signOf(card: CalcCard, term: CalcTerm, index: number): string {
  const subtracted = card.operation === 'subtracao' && index > 0;
  const negative = term.sinal === '-';
  return subtracted !== negative ? '−' : '+';
}

const resultText = (card: CalcCard): string =>
  card.operation === 'percentual'
    ? `${formatCount(Number(card.result))}%`
    : valueText(card.result, card.unit);

/**
 * Conta feita pelo assistente com os números das consultas: cada parcela com o sinal, o resultado e a conta escrita.
 *
 * @example <CalculationCard card={card} />
 */
export function CalculationCard({ card }: { card: CalcCard }) {
  const captionId = useId();
  return (
    <figure className="calc-card" aria-labelledby={captionId}>
      <figcaption id={captionId} className="card-title">
        Conta
      </figcaption>
      <ul className="calc-terms">
        {card.terms.map((term, index) => (
          <li key={`${term.rotulo}-${index}`}>
            <span className="calc-sign">{signOf(card, term, index)}</span>
            <span>{term.rotulo}</span>
            <span className="num">{valueText(term.valor, card.unit)}</span>
          </li>
        ))}
      </ul>
      <p className="calc-result">{resultText(card)}</p>
      <p className="calc-expression">{card.expression}</p>
    </figure>
  );
}
