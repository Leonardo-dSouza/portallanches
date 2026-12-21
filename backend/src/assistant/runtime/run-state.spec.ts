import { OWNER } from '../tools/tool-fakes.fixture.js';
import { RunState } from './run-state.js';

const usage = {
  inputTokens: 1000,
  outputTokens: 200,
  cacheReadTokens: 3000,
  cacheWriteTokens: 500,
};

function newState(): RunState {
  return new RunState({
    user: OWNER,
    runId: 9,
    messages: [{ role: 'USER', content: 'pão?' }],
    questions: ['pão?'],
    cardTexts: [],
    today: '2026-12-20',
    signal: new AbortController().signal,
    emit: () => undefined,
  });
}

const forecastDraft = {
  body: { kind: 'forecast' as const, rows: [] },
  options: [],
};

describe('RunState', () => {
  it('passo do modelo soma a escrita do cache na entrada, como o registro', () => {
    const state = newState();

    state.recordModelStep(usage, 812);

    expect(state.steps).toEqual([
      {
        index: 0,
        kind: 'MODEL',
        tool: null,
        input: null,
        output: null,
        outcome: null,
        durationMs: 812,
        inputTokens: 1500,
        outputTokens: 200,
        cachedTokens: 3000,
      },
    ]);
  });

  it('cartão aponta para o passo da ferramenta que acabou de rodar', () => {
    const state = newState();
    state.recordModelStep(usage, 10);
    const call = { id: 'c1', name: 'forecast_supply_order', input: {} };
    const outcome = {
      ok: true as const,
      name: call.name,
      label: 'Previsão',
      output: { rows: [] },
      card: forecastDraft,
    };
    state.record(call, outcome, 5);

    const card = state.addCard(forecastDraft);

    expect(card).toEqual({
      kind: 'forecast',
      rows: [],
      v: 1,
      options: [],
      source: { runId: 9, stepIndex: 1 },
    });
    expect(state.cards).toEqual([card]);
  });
});
