import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiContext } from '../../api/api-context';
import { CashLayoutProvider } from '../../cash-layout/CashLayoutProvider';
import { useCashLayout } from '../../cash-layout/cash-layout-context';
import { LayoutSwitch } from '../../cash-layout/LayoutSwitch';
import { FakeApiClient } from '../../test-support/fake-api-client';
import { click } from '../../test-support/render-cashier';
import { BoardErrorBoundary } from './BoardErrorBoundary';

/** Conta as tentativas de desenhar e quebra enquanto `broken`. */
class FakeBoardScreen {
  broken = true;
  draws = 0;

  readonly Screen = () => {
    this.draws += 1;
    if (this.broken) throw new Error('pedido sem itens');
    return <p>quadro desenhado</p>;
  };
}

function Night({ board }: { board: FakeBoardScreen }) {
  const { layout } = useCashLayout();
  if (layout === 'classic') return <p>layout antigo de pé</p>;
  return (
    <BoardErrorBoundary>
      <board.Screen />
    </BoardErrorBoundary>
  );
}

async function openBoard(board = new FakeBoardScreen()) {
  render(
    <ApiContext.Provider value={new FakeApiClient()}>
      <MemoryRouter initialEntries={['/caixa']}>
        <CashLayoutProvider>
          <LayoutSwitch />
          <Routes>
            <Route path="/caixa" element={<Night board={board} />} />
          </Routes>
        </CashLayoutProvider>
      </MemoryRouter>
    </ApiContext.Provider>,
  );
  await click('Layout novo');
  return board;
}

beforeEach(() => {
  localStorage.clear();
  // O React escreve no console o erro que a barreira segura.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BoardErrorBoundary', () => {
  it('mostra "A tela nova teve um erro" e o aviso de que o lançamento pela metade não foi salvo', async () => {
    await openBoard();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'A tela nova teve um erro',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Se havia um lançamento pela metade, ele não foi salvo.',
    );
  });

  it('"Voltar ao layout antigo" abre o antigo funcionando, e a tecla do cabeçalho também volta', async () => {
    await openBoard();
    await click('Voltar ao layout antigo');
    expect(screen.getByText('layout antigo de pé')).toBeInTheDocument();
    await click('Layout novo');
    await click('Layout antigo');
    expect(screen.getByText('layout antigo de pé')).toBeInTheDocument();
  });

  it('voltar ao layout novo tenta desenhar de novo', async () => {
    const board = await openBoard();
    await click('Voltar ao layout antigo');
    board.broken = false;
    await click('Layout novo');
    expect(screen.getByText('quadro desenhado')).toBeInTheDocument();
  });
});
