import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ShortcutView } from '../api/assistant-types';

/** O mesmo limite do backend (`LABEL_MAX_LENGTH`). */
const LABEL_MAX_LENGTH = 40;

interface ShortcutBarProps {
  shortcuts: ShortcutView[];
  error: string | null;
  /** Uma resposta corre: rodar fica para depois. */
  busy: boolean;
  onRun(shortcut: ShortcutView): void;
  onRename(id: number, label: string): Promise<void>;
  onRemove(id: number): Promise<void>;
}

type EditProps = Pick<ShortcutBarProps, 'onRename' | 'onRemove'> & {
  shortcut: ShortcutView;
};

/** Nome editável (Enter ou sair do campo grava, se mudou) e o botão de apagar. */
function ShortcutEditor({ shortcut, onRename, onRemove }: EditProps) {
  const [label, setLabel] = useState(shortcut.label);
  const save = () => {
    const trimmed = label.trim();
    if (trimmed && trimmed !== shortcut.label)
      void onRename(shortcut.id, trimmed);
  };
  return (
    <span className="shortcut-editor">
      <input
        aria-label={`Nome de "${shortcut.label}"`}
        maxLength={LABEL_MAX_LENGTH}
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === 'Enter' && save()}
      />
      <button
        type="button"
        className="button-ghost button-danger"
        aria-label={`Apagar "${shortcut.label}"`}
        onClick={() => void onRemove(shortcut.id)}
      >
        <Trash2 aria-hidden />
      </button>
    </span>
  );
}

/**
 * Perguntas salvas acima do campo da pergunta: um clique roda sem modelo; "Editar" renomeia e apaga. Sem
 * nenhuma e sem erro, nada aparece.
 *
 * @example <ShortcutBar shortcuts={saved} error={null} busy={false} onRun={run} onRename={rename} onRemove={remove} />
 */
export function ShortcutBar({
  shortcuts,
  error,
  busy,
  onRun,
  ...edit
}: ShortcutBarProps) {
  const [editing, setEditing] = useState(false);
  if (shortcuts.length === 0 && !error) return null;
  return (
    <div role="toolbar" aria-label="Perguntas salvas" className="shortcut-bar">
      {shortcuts.map((shortcut) =>
        editing ? (
          <ShortcutEditor key={shortcut.id} shortcut={shortcut} {...edit} />
        ) : (
          <button
            key={shortcut.id}
            type="button"
            className="toggle-key toggle-key-sm"
            disabled={busy}
            onClick={() => onRun(shortcut)}
          >
            {shortcut.label}
          </button>
        ),
      )}
      {shortcuts.length > 0 && (
        <button
          type="button"
          className="button-ghost button-sm"
          aria-label={editing ? 'Pronto' : 'Editar perguntas salvas'}
          onClick={() => setEditing(!editing)}
        >
          {editing ? 'Pronto' : <Pencil aria-hidden />}
        </button>
      )}
      {error && (
        <p role="alert" className="assistant-error">
          {error}
        </p>
      )}
    </div>
  );
}
