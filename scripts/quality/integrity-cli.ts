// Entrada do gate de integridade dos testes (refatoração de 2026-12-13). Roda de dentro de cada app:
//   node ../scripts/quality/integrity-cli.ts
// Base: QUALITY_BASE (o CI passa o sha anterior do push ou a base do PR); sem ela, origin/main.
import { FsFileReader, SpawnCommandRunner } from './adapters.ts';
import { GitCommandReader, resolveBase } from './git-changes.ts';
import { runTestIntegrity } from './run-test-integrity.ts';

const result = runTestIntegrity(resolveBase(process.env), {
  git: new GitCommandReader(new SpawnCommandRunner()),
  files: new FsFileReader(),
});
for (const line of result.lines) console.log(line);
process.exitCode = result.exitCode;
