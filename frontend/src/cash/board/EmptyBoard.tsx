import { fiadoDueText } from './fiado-due-text';

/**
 * O Quadro sem nenhum pedido (começo da noite): uma mensagem só, em vez de três faixas vazias.
 *
 * @example <EmptyBoard dueCount={1} onNewOrder={openNewOrder} onShowList={showList} />
 */
export function EmptyBoard({
  dueCount,
  onNewOrder,
  onShowList,
}: {
  dueCount: number;
  onNewOrder(): void;
  onShowList(): void;
}) {
  return (
    <div className="board-nothing">
      <h2>Nenhum pedido no quadro</h2>
      <p>Nada em preparo e nada a receber.</p>
      <button type="button" className="button" onClick={onNewOrder}>
        Novo pedido
      </button>
      {dueCount > 0 && (
        <button type="button" className="board-link" onClick={onShowList}>
          {fiadoDueText(dueCount)}
        </button>
      )}
    </div>
  );
}
