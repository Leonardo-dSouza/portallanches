// Avaliação real do assistente no banco do dev (Tarefa 9): faz as perguntas de `eval-questions.ts` direto ao
// runner (sem rota, sem conversa salva, só leitura) e imprime ferramentas, resposta, troca, tokens e custo.
// Roda dentro do contêiner, onde está a chave: `docker compose exec backend npm run assistant:eval -- --so 1`.
// Compila com tsc (tsconfig.eval.json, saída em dist-eval/): o Nest precisa dos metadados de decorator, que o
// tsx não gera (o AssistantToolSources injeta os serviços pelo tipo).
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { setTimeout as sleep } from 'node:timers/promises';
import { ASSISTANT_RUNNER } from '../../src/assistant/ask-assistant.service.js';
import { AssistantModule } from '../../src/assistant/assistant.module.js';
import {
  MODEL_PRICES,
  type ModelPricing,
} from '../../src/assistant/constants/model-prices.js';
import type { AssistantStreamEvent } from '../../src/assistant/contracts/stream-events.js';
import type { AssistantRunner } from '../../src/assistant/runtime/assistant-runner.js';
import type { SessionUser } from '../../src/auth/session-user.js';
import {
  readBusinessTimeZone,
  toBusinessDate,
} from '../../src/closing/business-date.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { PrismaModule } from '../../src/prisma/prisma.module.js';
import { DATABASE_CLIENT } from '../../src/prisma/prisma.service.js';
import { readEvalOptions, type EvalOptions } from './eval-options.js';
import { EVAL_QUESTIONS, type EvalQuestion } from './eval-questions.js';
import {
  formatUsd,
  gradeTools,
  outcomeLines,
  toOutcome,
  type EvalOutcome,
} from './eval-report.js';

@Module({ imports: [PrismaModule, AssistantModule] })
class AssistantEvalModule {}

type EvalSession = {
  runner: AssistantRunner;
  pricing: ModelPricing;
  user: SessionUser;
  today: string;
};

type EvalTally = {
  asked: number;
  passed: number;
  /** Respostas com algum valor marcado "não conferido". */
  unverified: number;
  costMicroUsd: number;
};

/** Espera de um 429 do provedor antes da única nova tentativa. */
const RATE_LIMIT_WAIT_MS = 30_000;

async function firstAdmin(app: INestApplicationContext): Promise<SessionUser> {
  const db = app.get<PrismaClient>(DATABASE_CLIENT);
  const admin = await db.user.findFirst({
    where: { role: 'ADMIN' },
    orderBy: { id: 'asc' },
    select: { id: true, name: true, role: true },
  });
  if (!admin)
    throw new Error('nenhum usuário ADMIN no banco do dev: rode o seed antes');
  return admin;
}

async function openSession(app: INestApplicationContext): Promise<EvalSession> {
  const runner = app.get<AssistantRunner | null>(ASSISTANT_RUNNER);
  if (!runner) {
    throw new Error(
      'assistente desligado: ANTHROPIC_API_KEY vazio no backend/.env',
    );
  }
  const pricing = MODEL_PRICES[runner.model.model];
  if (!pricing) {
    throw new Error(`modelo "${runner.model.model}" sem preço em MODEL_PRICES`);
  }
  const today = toBusinessDate(new Date(), readBusinessTimeZone());
  return { runner, pricing, today, user: await firstAdmin(app) };
}

async function askOnce(
  session: EvalSession,
  question: string,
): Promise<EvalOutcome> {
  let cards = 0;
  const emit = (event: AssistantStreamEvent): void => {
    if (event.type === 'card') cards += 1;
  };
  const started = Date.now();
  const result = await session.runner.run({
    user: session.user,
    // Sem registro no banco: o número só marca a origem dos cartões.
    runId: 0,
    messages: [{ role: 'USER', content: question }],
    questions: [question],
    cardTexts: [],
    today: session.today,
    signal: new AbortController().signal,
    emit,
  });
  return toOutcome(result, session.pricing, {
    cards,
    durationMs: Date.now() - started,
  });
}

/** Um 429 do provedor ganha uma nova tentativa depois de 30 s; o custo das duas entra na conta. */
async function ask(
  session: EvalSession,
  question: string,
): Promise<EvalOutcome> {
  const first = await askOnce(session, question);
  if (first.errorCode !== 'PROVIDER_LIMIT') return first;
  console.log(
    `(limite por minuto do provedor; nova tentativa em ${RATE_LIMIT_WAIT_MS / 1000} s)`,
  );
  await sleep(RATE_LIMIT_WAIT_MS);
  const retry = await askOnce(session, question);
  return { ...retry, costMicroUsd: first.costMicroUsd + retry.costMicroUsd };
}

function selectedQuestions(options: EvalOptions): [number, EvalQuestion][] {
  const numbered = EVAL_QUESTIONS.map((item, index): [number, EvalQuestion] => [
    index + 1,
    item,
  ]);
  const { only } = options;
  return only ? numbered.filter(([index]) => only.includes(index)) : numbered;
}

function record(
  tally: EvalTally,
  item: EvalQuestion,
  outcome: EvalOutcome,
): void {
  tally.asked += 1;
  tally.costMicroUsd += outcome.costMicroUsd;
  if (outcome.unverified.length) tally.unverified += 1;
  const answered = outcome.status !== 'FAILED';
  if (answered && gradeTools(item.expectTools, outcome.tools).ok)
    tally.passed += 1;
}

async function runQuestions(
  session: EvalSession,
  options: EvalOptions,
): Promise<EvalTally> {
  const tally: EvalTally = {
    asked: 0,
    passed: 0,
    unverified: 0,
    costMicroUsd: 0,
  };
  for (const [index, item] of selectedQuestions(options)) {
    if (tally.costMicroUsd >= options.capMicroUsd) {
      console.log(
        `Teto de ${formatUsd(options.capMicroUsd)} atingido: parei antes da [${index}].`,
      );
      break;
    }
    const outcome = await ask(session, item.question);
    record(tally, item, outcome);
    console.log(`${outcomeLines(index, item, outcome).join('\n')}\n`);
    if (outcome.errorCode === 'PROVIDER_NO_CREDIT') break;
    await sleep(options.pauseMs);
  }
  return tally;
}

async function main(): Promise<void> {
  const options = readEvalOptions(process.argv.slice(2), EVAL_QUESTIONS.length);
  const app = await NestFactory.createApplicationContext(AssistantEvalModule, {
    logger: ['error', 'warn'],
  });
  try {
    const session = await openSession(app);
    console.log(
      `Modelo ${session.runner.model.model}; hoje ${session.today}; teto ${formatUsd(options.capMicroUsd)}\n`,
    );
    const tally = await runQuestions(session, options);
    console.log(
      `${tally.passed}/${tally.asked} com as ferramentas certas; ${tally.unverified} com "não conferido"; gasto da rodada ${formatUsd(tally.costMicroUsd)}`,
    );
  } finally {
    await app.close();
  }
}

await main();
