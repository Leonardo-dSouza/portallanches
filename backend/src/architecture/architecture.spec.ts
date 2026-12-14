// Spec de arquitetura (Tarefa 0 do assistente, 2026-12-11). Duas regras:
// 1. Import de porta de outro módulo só se estiver em cross-module-ports.json (congelada em 11/12: nenhuma
//    nova entra; ao remover uma dependência, tire a linha da lista).
//    Vazia desde o Bloco 6 da refatoração (2026-12-14): o que um módulo publica fica no `<módulo>.api.ts`
//    (tokens, interfaces e tipos de domínio) ou num `*-rows.api.ts` (selects e mapeadores que adaptadores
//    Prisma de outros módulos usam); escrita na transação de outro módulo passa por porta injetada.
// 2. Camadas do assistente (ver import-rules.fixture.ts).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import frozenPorts from './cross-module-ports.json' with { type: 'json' };
import {
  assistantLayerViolations,
  crossModulePortImports,
  type SourceFile,
} from './import-rules.fixture.js';

const BACKEND_DIR = path.resolve(import.meta.dirname, '../..');
const SKIPPED = /\.spec\.ts$|\.fixture\.ts$|^src\/generated\//;

function readSourceFiles(): SourceFile[] {
  const srcDir = path.join(BACKEND_DIR, 'src');
  return readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .map((entry) => `src/${entry.split(path.sep).join('/')}`)
    .filter((file) => file.endsWith('.ts') && !SKIPPED.test(file))
    .map((file) => ({
      path: file,
      source: readFileSync(path.join(BACKEND_DIR, file), 'utf8'),
    }));
}

const files = readSourceFiles();
// O *.module.ts é a raiz de composição do Nest: ligar portas de outros módulos ali é o lugar certo.
const wiringFree = files.filter((file) => !file.path.endsWith('.module.ts'));
const current = new Set(crossModulePortImports(wiringFree));
const frozen = new Set<string>(frozenPorts);

describe('arquitetura do backend', () => {
  it('não cria dependência nova de porta de outro módulo', () => {
    const added = [...current].filter((pair) => !frozen.has(pair));

    expect(added).toEqual([]);
  });

  it('não deixa na lista congelada uma dependência que já saiu', () => {
    const stale = [...frozen].filter((pair) => !current.has(pair));

    expect(stale).toEqual([]);
  });

  it('respeita as camadas do assistente', () => {
    expect(assistantLayerViolations(files)).toEqual([]);
  });
});
