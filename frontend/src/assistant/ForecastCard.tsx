import { useId } from 'react';
import type { SupplyForecast } from '../api/assistant-types';
import { formatCount, forecastRows } from './forecast-rows';

function ForecastAccount({ forecast }: { forecast: SupplyForecast }) {
  return (
    <dl className="forecast-account">
      {forecastRows(forecast).map((row) => (
        <div key={row.label} className="forecast-row">
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * "Quanto pedir" no visor da caixa registradora: o total grande e a conta inteira embaixo, para o dono
 * conferir de onde saiu o número.
 *
 * @example <ForecastCard forecast={forecast} />
 */
export function ForecastCard({ forecast }: { forecast: SupplyForecast }) {
  const captionId = useId();
  return (
    <figure className="forecast-card" aria-labelledby={captionId}>
      <figcaption id={captionId} className="forecast-caption">
        Pedir de {forecast.supplyName}
      </figcaption>
      <p className="forecast-total">
        {formatCount(forecast.toOrder)}
        <span className="forecast-unit">{forecast.countUnit}</span>
      </p>
      <ForecastAccount forecast={forecast} />
    </figure>
  );
}
