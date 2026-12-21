import { Trash2 } from 'lucide-react';
import type { AliasView } from '../api/assistant-types';

interface AliasListProps {
  aliases: AliasView[];
  onRemove(id: number): void;
}

/**
 * Apelidos que o dono ensinou ("leite ninho" → Leite em Pó), com o botão de apagar; sem nenhum, nada aparece.
 *
 * @example <AliasList aliases={aliases} onRemove={(id) => void remove(id)} />
 */
export function AliasList({ aliases, onRemove }: AliasListProps) {
  if (aliases.length === 0) return null;
  return (
    <section className="assistant-aliases">
      <h2 className="assistant-aliases-title">Apelidos</h2>
      <ul aria-label="Apelidos">
        {aliases.map((alias) => (
          <li key={alias.id}>
            <span>
              <strong>{alias.alias}</strong>
              <span className="hint">
                {alias.items.map((item) => item.name).join(', ')}
              </span>
            </span>
            <button
              type="button"
              className="button-ghost button-danger"
              aria-label={`Apagar o apelido "${alias.alias}"`}
              onClick={() => onRemove(alias.id)}
            >
              <Trash2 aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
