import { Pin } from 'lucide-react';
import { useState } from 'react';

interface PinButtonProps {
  index: number;
  busy: boolean;
  /** Fixa o cartão como pergunta salva; verdadeiro quando gravou. */
  onPin(cardIndex: number): Promise<boolean>;
}

/**
 * "Fixar": guarda a consulta do cartão como pergunta salva (com período relativo); depois fica "Fixada".
 *
 * @example <PinButton index={0} busy={false} onPin={(i) => saved.pin(42, i)} />
 */
export function PinButton({ index, busy, onPin }: PinButtonProps) {
  const [pinned, setPinned] = useState(false);
  const pin = async () => {
    if (await onPin(index)) setPinned(true);
  };
  return (
    <button
      type="button"
      className="button-ghost button-sm"
      title="Vira um botão acima do campo da pergunta"
      disabled={busy || pinned}
      onClick={() => void pin()}
    >
      <Pin aria-hidden />
      {pinned ? 'Fixada' : 'Fixar'}
    </button>
  );
}
