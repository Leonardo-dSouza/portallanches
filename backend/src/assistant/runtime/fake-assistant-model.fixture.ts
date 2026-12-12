// Modelo de mentira com roteiro: cada passo devolve o próximo item (texto em pedaços, chamadas, parada).
import type {
  AssistantModel,
  ModelRequest,
  ModelStep,
  ModelToolResult,
  ModelTurn,
  StepOptions,
  StepStop,
} from '../contracts/assistant-model.js';
import type { TokenUsage } from '../contracts/token-usage.js';

export type ScriptedStep =
  | {
      deltas?: string[];
      calls?: { name: string; input: unknown }[];
      stop?: StepStop;
    }
  | { fails: Error }
  | { hangs: true };

export const STEP_USAGE: TokenUsage = {
  inputTokens: 1000,
  outputTokens: 100,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

/** Fica parado até o sinal abortar, como uma chamada lenta ao provedor. */
const untilAborted = (signal: AbortSignal): Promise<never> =>
  new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), {
      once: true,
    });
  });

/** `AssistantModel` com roteiro fixo; guarda o que o runner pediu e respondeu. */
export class FakeAssistantModel implements AssistantModel {
  readonly provider = 'fake';
  readonly model = 'fake-model';
  readonly requests: ModelRequest[] = [];
  readonly allowTools: boolean[] = [];
  readonly answers: ModelToolResult[][] = [];

  constructor(private readonly script: ScriptedStep[]) {}

  open(request: ModelRequest): ModelTurn {
    this.requests.push(request);
    return {
      step: (options) => this.step(options),
      answer: (results) => {
        this.answers.push([...results]);
      },
    };
  }

  private async step(options: StepOptions): Promise<ModelStep> {
    this.allowTools.push(options.allowTools);
    const next = this.script.shift() ?? { deltas: [] };
    if ('fails' in next) throw next.fails;
    if ('hangs' in next) return untilAborted(options.signal);
    (next.deltas ?? []).forEach((delta) => options.onText(delta));
    const toolCalls = (next.calls ?? []).map((call, index) => ({
      id: `call_${this.allowTools.length}_${index}`,
      ...call,
    }));
    const stop = next.stop ?? (toolCalls.length > 0 ? 'tool_use' : 'end');
    return {
      text: (next.deltas ?? []).join(''),
      toolCalls,
      stop,
      usage: STEP_USAGE,
    };
  }
}
