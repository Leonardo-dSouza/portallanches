import { Activity } from 'react';
import { useMatch } from 'react-router-dom';
import { useSwapKey } from '../components/shell-bar-context';
import { CashierPage } from './CashierPage';
import { StockPage } from './StockPage';

/**
 * Caixa e Estoque. Para quem alterna pela tecla, o Caixa fica guardado enquanto o Estoque está
 * aberto (2026-12-29, pedido do dono): ir ver um saldo apagava o pedido pela metade. Guardado, ele
 * não consulta o servidor; na volta recarrega a noite e continua de onde estava.
 *
 * @example <Route element={<CashAndStock />}><Route path="/caixa" /><Route path="/estoque" /></Route>
 */
export function CashAndStock() {
  const onStock = useMatch('/estoque') !== null;
  const keepsCash = useSwapKey();
  return (
    <>
      {(keepsCash || !onStock) && (
        <Activity mode={onStock ? 'hidden' : 'visible'}>
          <CashierPage />
        </Activity>
      )}
      {onStock && <StockPage />}
    </>
  );
}
