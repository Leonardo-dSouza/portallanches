// Adaptadores reais da catraca e dos gates: processo (spawnSync), arquivo da base (JSON), leitura de arquivo e
// argumentos da linha de comando.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type {
  BaselineStore,
  CommandResult,
  CommandRunner,
  QualityBaseline,
  RatchetOptions,
} from './run-ratchet.ts';
import type { FileReader } from './run-test-integrity.ts';

/** Roda o comando no diretório atual (o do app) e devolve a saída padrão. */
export class SpawnCommandRunner implements CommandRunner {
  run(command: string, args: string[]): CommandResult {
    const result = spawnSync(command, args, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    if (result.error) {
      throw new Error(`não consegui rodar ${command}: ${result.error.message}`);
    }
    return { stdout: result.stdout, status: result.status ?? 1 };
  }
}

const sortedObject = <T>(record: Record<string, T>): Record<string, T> =>
  Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((key) => [key, record[key]]),
  );

/** Chaves em ordem para o diff da base ficar estável entre execuções. */
const sortedBaseline = (baseline: QualityBaseline): QualityBaseline => ({
  lint: sortedObject(
    Object.fromEntries(
      Object.entries(baseline.lint).map(([file, rules]) => [
        file,
        sortedObject(rules),
      ]),
    ),
  ),
  unformatted: [...baseline.unformatted].sort(),
});

/** Guarda a base no `quality-baseline.json` do app. */
export class JsonFileBaselineStore implements BaselineStore {
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
  }

  read(): QualityBaseline | undefined {
    if (!existsSync(this.file)) return undefined;
    return JSON.parse(readFileSync(this.file, 'utf8')) as QualityBaseline;
  }

  write(baseline: QualityBaseline): void {
    const text = JSON.stringify(sortedBaseline(baseline), null, 2);
    writeFileSync(this.file, `${text}\n`);
  }
}

/** Lê arquivos a partir do diretório atual (o do app); arquivo apagado = `undefined`. */
export class FsFileReader implements FileReader {
  read(path: string): string | undefined {
    return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
  }
}

const CLI_OPTIONS = {
  lint: { type: 'string', multiple: true },
  format: { type: 'string', multiple: true },
  update: { type: 'boolean', default: false },
} as const;

/**
 * Lê `--lint <alvo>` e `--format <glob>` (repetíveis) e `--update`.
 *
 * @example parseCliArgs(['--lint', 'src', '--format', 'src/**\/*.ts'], process.cwd());
 */
export function parseCliArgs(argv: string[], appDir: string): RatchetOptions {
  const { values } = parseArgs({ args: argv, options: CLI_OPTIONS });
  if (!values.lint?.length || !values.format?.length) {
    throw new Error(
      `faltou --lint ou --format em "${argv.join(' ')}"; esperado: --lint src --format "src/**/*.ts" [--update]`,
    );
  }
  return {
    appDir,
    lintTargets: values.lint,
    formatGlobs: values.format,
    update: values.update ?? false,
  };
}
