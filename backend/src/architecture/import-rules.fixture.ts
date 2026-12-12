// Regras de import da spec de arquitetura (Tarefa 0 do assistente, 2026-12-11; modelo: regras do Stardust).
// Fica como `.fixture.ts` para sair do build: só a spec usa. Lê os imports pela API do compilador TypeScript.
import path from 'node:path';
import ts from 'typescript';

export type ImportRef = { specifier: string; typeOnly: boolean };
export type SourceFile = { path: string; source: string };

/** Porta (token + interface) ou adaptador Prisma: o que um módulo não deveria ler de outro. */
const PORT_FILE =
  /(^prisma-|-(repository|source|lookup|ledger|catalog|stock)\.ts$)/;
/** Peças de Nest de outro módulo: ferramenta e domínio recebem isso por construtor, não por import. */
const NEST_PIECE = /\.(service|module|controller)\.ts$/;
const SHARED_MODULES = new Set(['common', 'prisma', 'generated']);

const ASSISTANT = 'src/assistant/';
const PURE_LAYERS = ['contracts/', 'domain/', 'tools/'].map(
  (layer) => ASSISTANT + layer,
);
const OUTER_LAYERS = ['runtime/', 'toolkit/', 'persistence/'].map(
  (layer) => ASSISTANT + layer,
);
const FORBIDDEN_IN_PURE =
  /^(@nestjs\/|@prisma\/|@anthropic-ai\/)|\/generated\//;
const ANTHROPIC_SDK = /^@anthropic-ai\//;
const SDK_HOME = `${ASSISTANT}runtime/anthropic/`;

function isTypeOnlyImport(node: ts.ImportDeclaration): boolean {
  const clause = node.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  const bindings = clause.namedBindings;
  if (clause.name || !bindings || !ts.isNamedImports(bindings)) return false;
  return (
    bindings.elements.length > 0 &&
    bindings.elements.every((element) => element.isTypeOnly)
  );
}

function refOf(node: ts.Statement): ImportRef | undefined {
  const specifier =
    ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
      ? node.moduleSpecifier
      : undefined;
  if (!specifier || !ts.isStringLiteral(specifier)) return undefined;
  const typeOnly = ts.isImportDeclaration(node)
    ? isTypeOnlyImport(node)
    : (node as ts.ExportDeclaration).isTypeOnly;
  return { specifier: specifier.text, typeOnly };
}

/**
 * Imports e re-exports estáticos de um arquivo, marcando os que são só de tipo.
 *
 * @example readImports("import type { A } from './a.js';"); // [{ specifier: './a.js', typeOnly: true }]
 */
export function readImports(source: string): ImportRef[] {
  const file = ts.createSourceFile('file.ts', source, ts.ScriptTarget.Latest);
  return file.statements
    .map(refOf)
    .filter((ref): ref is ImportRef => ref !== undefined);
}

/** `src/analytics/x.ts` → `analytics`; arquivos soltos em `src/` não têm módulo. */
const moduleOf = (file: string): string | undefined => {
  const parts = file.split('/');
  return parts.length > 2 ? parts[1] : undefined;
};

const resolveTarget = (from: string, specifier: string): string | undefined =>
  specifier.startsWith('.')
    ? path.posix
        .join(path.posix.dirname(from), specifier)
        .replace(/\.js$/, '.ts')
    : undefined;

function isForeign(from: string, target: string): boolean {
  const own = moduleOf(from);
  const other = moduleOf(target);
  if (!own || !other || SHARED_MODULES.has(other)) return false;
  return own !== other;
}

const isForeignPort = (from: string, target: string): boolean =>
  isForeign(from, target) && PORT_FILE.test(path.posix.basename(target));

/**
 * Pares "arquivo -> porta de outro módulo" (valor ou tipo), para a lista congelada da spec.
 *
 * @example crossModulePortImports(files); // ['src/analytics/a.ts -> src/report/report-source.ts']
 */
export function crossModulePortImports(files: SourceFile[]): string[] {
  return files.flatMap((file) =>
    readImports(file.source)
      .map((ref) => resolveTarget(file.path, ref.specifier))
      .filter((target): target is string => target !== undefined)
      .filter((target) => isForeignPort(file.path, target))
      .map((target) => `${file.path} -> ${target}`),
  );
}

function breaksPureLayer(file: string, specifier: string): boolean {
  if (FORBIDDEN_IN_PURE.test(specifier)) return true;
  const target = resolveTarget(file, specifier);
  if (!target) return false;
  if (OUTER_LAYERS.some((layer) => target.startsWith(layer))) return true;
  const base = path.posix.basename(target);
  return (
    isForeign(file, target) && (NEST_PIECE.test(base) || PORT_FILE.test(base))
  );
}

function isViolation(file: string, ref: ImportRef): boolean {
  if (ANTHROPIC_SDK.test(ref.specifier)) return !file.startsWith(SDK_HOME);
  if (ref.typeOnly) return false;
  const isPure = PURE_LAYERS.some((layer) => file.startsWith(layer));
  return isPure && breaksPureLayer(file, ref.specifier);
}

/**
 * Camadas do assistente: contratos, domínio e ferramentas sem Nest/Prisma/SDK nem peças de outros
 * módulos por valor; só `runtime/anthropic/` importa o SDK da Anthropic.
 *
 * @example assistantLayerViolations(files); // ['src/assistant/domain/x.ts importa @nestjs/common']
 */
export function assistantLayerViolations(files: SourceFile[]): string[] {
  return files.flatMap((file) =>
    readImports(file.source)
      .filter((ref) => isViolation(file.path, ref))
      .map((ref) => `${file.path} importa ${ref.specifier}`),
  );
}
