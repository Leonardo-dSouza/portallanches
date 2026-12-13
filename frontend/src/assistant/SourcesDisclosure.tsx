import type { MessageSource } from '../api/assistant-types';

/**
 * "De onde veio": as consultas que a resposta usou, fechado por padrão.
 *
 * @example <SourcesDisclosure sources={[{ tool: 'get_fiado_totals', label: 'Fiado em aberto' }]} />
 */
export function SourcesDisclosure({ sources }: { sources: MessageSource[] }) {
  if (sources.length === 0) return null;
  return (
    <details className="assistant-sources">
      <summary>De onde veio</summary>
      <ul>
        {sources.map((source) => (
          <li key={source.tool}>{source.label}</li>
        ))}
      </ul>
    </details>
  );
}
