import { useState } from 'react';
import type { TraceStep, TraceView } from '../api/assistant-types';
import { errorMessage } from '../api/error-message';
import { runSummary, runTokens, stepJson, stepSummary } from './trace-text';

type TraceState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; trace: TraceView }
  | { kind: 'failed'; message: string };

function StepItem({ step }: { step: TraceStep }) {
  return (
    <li>
      {stepSummary(step)}
      {step.kind === 'TOOL' && (
        <details className="trace-io">
          <summary>Entrada e saída</summary>
          <pre>{stepJson(step.input)}</pre>
          <pre>{stepJson(step.output)}</pre>
        </details>
      )}
    </li>
  );
}

function TraceBody({ state }: { state: TraceState }) {
  if (state.kind === 'idle' || state.kind === 'loading') {
    return <p className="hint">Carregando o rastro…</p>;
  }
  if (state.kind === 'failed') return <p role="alert">{state.message}</p>;
  const { run, steps } = state.trace;
  if (!run) return <p className="hint">Sem rastro para esta mensagem.</p>;
  return (
    <>
      <p>{runSummary(run)}</p>
      <p className="hint">{runTokens(run)}</p>
      <ol className="trace-steps" aria-label="Passos">
        {steps.map((step) => (
          <StepItem key={step.index} step={step} />
        ))}
      </ol>
    </>
  );
}

interface TracePanelProps {
  messageId: number;
  load(messageId: number): Promise<TraceView>;
}

/**
 * "Rastro" de uma resposta, fechado por padrão: ao abrir pela primeira vez busca a execução e os passos (com a
 * entrada e a saída de cada ferramenta), uma vez só.
 *
 * @example <TracePanel messageId={42} load={api.trace} />
 */
export function TracePanel({ messageId, load }: TracePanelProps) {
  const [state, setState] = useState<TraceState>({ kind: 'idle' });
  const onToggle = (open: boolean) => {
    if (!open || state.kind !== 'idle') return;
    setState({ kind: 'loading' });
    load(messageId).then(
      (trace) => setState({ kind: 'loaded', trace }),
      (error: unknown) =>
        setState({ kind: 'failed', message: errorMessage(error) }),
    );
  };
  return (
    <details
      className="assistant-sources assistant-trace"
      onToggle={(event) => onToggle(event.currentTarget.open)}
    >
      <summary>Rastro</summary>
      <TraceBody state={state} />
    </details>
  );
}
