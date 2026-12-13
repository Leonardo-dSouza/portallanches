import type { ConversationSummary } from '../api/assistant-types';
import { Dialog } from '../components/Dialog';
import { titleOf } from './conversation-title';

interface ActionsProps {
  onConfirm(): void;
  onClose(): void;
}

function RemoveActions({ onConfirm, onClose }: ActionsProps) {
  return (
    <footer className="dialog-actions">
      <button
        type="button"
        className="button button-secondary"
        onClick={onClose}
      >
        Cancelar
      </button>
      <button
        type="button"
        className="button button-danger"
        onClick={onConfirm}
      >
        Apagar conversa
      </button>
    </footer>
  );
}

/**
 * Confirma antes de apagar: a conversa some de vez (o registro de custo do dia fica).
 *
 * @example <RemoveConversationDialog conversation={c} onConfirm={remove} onClose={close} />
 */
export function RemoveConversationDialog({
  conversation,
  ...actions
}: ActionsProps & { conversation: ConversationSummary }) {
  return (
    <Dialog title="Apagar esta conversa?" onClose={actions.onClose}>
      <p className="hint mb-4">
        “{titleOf(conversation)}” sai da lista e não volta mais.
      </p>
      <RemoveActions {...actions} />
    </Dialog>
  );
}
