import { Plus, Trash2 } from 'lucide-react';
import type { ConversationSummary } from '../api/assistant-types';
import { Skeleton } from '../components/Skeleton';
import { titleOf } from './conversation-title';

interface ConversationListProps {
  conversations: ConversationSummary[] | null;
  activeId: number | null;
  onSelect(id: number): void;
  onNew(): void;
  onRemove(conversation: ConversationSummary): void;
}

type ItemProps = Omit<ConversationListProps, 'conversations' | 'onNew'> & {
  conversation: ConversationSummary;
};

const dayMonthOf = (iso: string): string =>
  new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  });

/** A data e, na conversa do celular, de onde ela veio: as da aba são o normal e não precisam de marca. */
const subtitleOf = ({ channel, lastMessageAt }: ConversationSummary): string =>
  channel === 'WHATSAPP'
    ? `${dayMonthOf(lastMessageAt)} · WhatsApp`
    : dayMonthOf(lastMessageAt);

function OpenButton({ conversation, activeId, onSelect }: ItemProps) {
  const active = conversation.id === activeId;
  return (
    <button
      type="button"
      className="assistant-conversation-open"
      aria-current={active ? 'true' : undefined}
      onClick={() => onSelect(conversation.id)}
    >
      <span className="assistant-conversation-title">
        {titleOf(conversation)}
      </span>
      <span className="hint">{subtitleOf(conversation)}</span>
    </button>
  );
}

function ConversationItem(props: ItemProps) {
  const { conversation, onRemove } = props;
  return (
    <li className="assistant-conversation">
      <OpenButton {...props} />
      <button
        type="button"
        className="button-ghost button-danger"
        aria-label={`Apagar a conversa "${titleOf(conversation)}"`}
        onClick={() => onRemove(conversation)}
      >
        <Trash2 aria-hidden />
      </button>
    </li>
  );
}

function ConversationItems(props: Omit<ConversationListProps, 'onNew'>) {
  const { conversations, ...item } = props;
  if (conversations === null) {
    return <Skeleton label="Carregando conversas" rows={3} />;
  }
  return (
    <ul className="assistant-conversations">
      {conversations.map((conversation) => (
        <ConversationItem
          key={conversation.id}
          conversation={conversation}
          {...item}
        />
      ))}
    </ul>
  );
}

/**
 * Conversas do dono (as paradas há mais de 90 dias somem sozinhas) e o botão de começar outra.
 *
 * @example <ConversationList conversations={list} activeId={3} onSelect={select} onNew={clear} onRemove={ask} />
 */
export function ConversationList({ onNew, ...items }: ConversationListProps) {
  return (
    <nav className="assistant-sidebar" aria-label="Conversas">
      <button type="button" className="button button-secondary" onClick={onNew}>
        <Plus aria-hidden />
        Nova conversa
      </button>
      <ConversationItems {...items} />
    </nav>
  );
}
