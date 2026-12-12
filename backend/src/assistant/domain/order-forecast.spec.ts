import {
  FORECAST_MARGIN_PERCENT,
  forecastSupplyOrder,
} from './order-forecast.js';
import type { DailyConsumption } from './supply-consumption.js';

// Hoje: quarta 16/12. Pedido para sexta 18, sábado 19 e domingo 20.
const TODAY = '2026-12-16';
const TARGETS = ['2026-12-18', '2026-12-19', '2026-12-20'];
const units = (businessDate: string, count: number): DailyConsumption => ({
  businessDate,
  milli: count * 1000,
});
const HISTORY: DailyConsumption[] = [
  units('2026-11-13', 500), // sexta de 5 semanas atrás: fora da conta
  units('2026-11-20', 40),
  units('2026-11-27', 44),
  units('2026-12-04', 48),
  units('2026-12-11', 52),
  units('2026-11-21', 60),
  units('2026-11-28', 60),
  units('2026-12-05', 64),
  units('2026-12-12', 64),
  units('2026-11-22', 30),
  units('2026-11-29', 36),
  // domingo 06/12 sem expediente: não está no histórico
  units('2026-12-13', 42),
  units('2026-12-15', 99), // terça: outro dia da semana
];

describe('forecastSupplyOrder', () => {
  it('média de 4 semanas do mesmo dia + 10% − saldo, arredondado para cima, com a conta', () => {
    const forecast = forecastSupplyOrder({
      today: TODAY,
      targetDates: TARGETS,
      history: HISTORY,
      balanceMilli: 20_000,
    });

    expect(FORECAST_MARGIN_PERCENT).toBe(10);
    expect(forecast.days.map((day) => day.averageMilli)).toEqual([
      46_000, 62_000, 36_000,
    ]);
    expect(
      forecast.days[0].samples.map((sample) => sample.businessDate),
    ).toEqual(['2026-11-20', '2026-11-27', '2026-12-04', '2026-12-11']);
    expect(forecast.days[2].samples).toHaveLength(3);
    expect(forecast).toMatchObject({
      expectedMilli: 144_000,
      marginPercent: 10,
      withMarginMilli: 158_400,
      balanceMilli: 20_000,
      toOrderUnits: 139,
    });
  });

  it('dia sem nenhuma noite aberta nas 4 semanas fica sem média e fora da soma', () => {
    const forecast = forecastSupplyOrder({
      today: TODAY,
      targetDates: ['2026-12-21', '2026-12-18'],
      history: HISTORY,
      balanceMilli: 0,
    });

    expect(forecast.days[0]).toMatchObject({
      weekday: 1,
      samples: [],
      averageMilli: null,
    });
    expect(forecast.expectedMilli).toBe(46_000);
    expect(forecast.toOrderUnits).toBe(51);
  });

  it('saldo que cobre tudo: 0 a pedir; saldo negativo conta como zero', () => {
    const covered = forecastSupplyOrder({
      today: TODAY,
      targetDates: ['2026-12-18'],
      history: HISTORY,
      balanceMilli: 60_000,
    });
    const negative = forecastSupplyOrder({
      today: TODAY,
      targetDates: ['2026-12-18'],
      history: HISTORY,
      balanceMilli: -5_000,
    });

    expect(covered.toOrderUnits).toBe(0);
    expect(negative.balanceMilli).toBe(-5_000);
    expect(negative.toOrderUnits).toBe(51);
  });
});
