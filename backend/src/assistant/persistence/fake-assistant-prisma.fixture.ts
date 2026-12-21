import type { PrismaClient } from '../../generated/prisma/client.js';

type Call = { model: string; op: string; args: unknown };

/**
 * Prisma de mentira das tabelas `assistant_*`: guarda cada chamada na ordem e devolve o que o teste preparou.
 * `$transaction` roda a lista ou a função com ele mesmo como transação.
 */
export class FakeAssistantPrisma {
  readonly calls: Call[] = [];
  messageRow: unknown = null;
  stepRows: unknown[] = [];
  runRows: unknown[] = [];
  aliasRows: unknown[] = [];
  shortcutRows: unknown[] = [];
  deletedCount = 0;

  private record(model: string, op: string, args: unknown): void {
    this.calls.push({ model, op, args });
  }

  /** Argumentos das chamadas a `model.op`, na ordem. */
  argsOf(model: string, op: string): unknown[] {
    return this.calls
      .filter((call) => call.model === model && call.op === op)
      .map((call) => call.args);
  }

  ops(): string[] {
    return this.calls.map((call) => `${call.model}.${call.op}`);
  }

  private table(model: string, rows: () => unknown[]) {
    return {
      create: async (args: unknown) => {
        this.record(model, 'create', args);
        return rows()[0] ?? { id: 41 };
      },
      createMany: async (args: unknown) =>
        this.record(model, 'createMany', args),
      findFirst: async (args: unknown) => {
        this.record(model, 'findFirst', args);
        return rows()[0] ?? null;
      },
      findUnique: async (args: unknown) => {
        this.record(model, 'findUnique', args);
        return rows()[0] ?? null;
      },
      findMany: async (args: unknown) => {
        this.record(model, 'findMany', args);
        return rows();
      },
      update: async (args: unknown) => this.record(model, 'update', args),
      upsert: async (args: unknown) => {
        this.record(model, 'upsert', args);
        return rows()[0];
      },
      updateMany: async (args: unknown) => {
        this.record(model, 'updateMany', args);
        return { count: this.deletedCount };
      },
      deleteMany: async (args: unknown) => {
        this.record(model, 'deleteMany', args);
        return { count: this.deletedCount };
      },
    };
  }

  readonly assistantMessage = this.table('assistantMessage', () =>
    this.messageRow === null ? [] : [this.messageRow],
  );
  readonly assistantConversation = this.table(
    'assistantConversation',
    () => [],
  );
  readonly assistantRun = this.table('assistantRun', () => this.runRows);
  readonly assistantRunStep = this.table(
    'assistantRunStep',
    () => this.stepRows,
  );
  readonly assistantItemAlias = this.table(
    'assistantItemAlias',
    () => this.aliasRows,
  );
  readonly assistantShortcut = this.table(
    'assistantShortcut',
    () => this.shortcutRows,
  );

  $executeRaw = async (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<number> => {
    this.record('$', 'executeRaw', { sql: strings.join('?'), values });
    return 1;
  };

  $transaction = async (
    work: Promise<unknown>[] | ((tx: FakeAssistantPrisma) => Promise<unknown>),
  ): Promise<unknown> => (Array.isArray(work) ? Promise.all(work) : work(this));

  asClient(): PrismaClient {
    return this as unknown as PrismaClient;
  }
}
