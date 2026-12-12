// Entrada da catraca de qualidade (Tarefa 0 do assistente, 2026-12-11). Roda de dentro de cada app:
//   node ../scripts/quality/cli.ts --lint src --format "src/**/*.ts" [--update]
// Compara oxlint (.oxlintrc.quality.json, limites do CLAUDE.md) e prettier com o quality-baseline.json do app:
// achado novo ou arquivo novo sem formatação falha; melhora aperta a base sozinha.
import path from 'node:path';
import {
  JsonFileBaselineStore,
  SpawnCommandRunner,
  parseCliArgs,
} from './adapters.ts';
import { runRatchet } from './run-ratchet.ts';

const appDir = process.cwd();
const options = parseCliArgs(process.argv.slice(2), appDir);
const result = runRatchet(options, {
  runner: new SpawnCommandRunner(),
  store: new JsonFileBaselineStore(path.join(appDir, 'quality-baseline.json')),
});
for (const line of result.lines) console.log(line);
process.exitCode = result.exitCode;
