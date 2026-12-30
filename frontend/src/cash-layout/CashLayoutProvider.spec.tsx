import { act, render, screen } from '@testing-library/react';
import { click } from '../test-support/render-cashier';
import { FakeMediaQueryList } from '../test-support/fake-media-query';
import { useCashLayout } from './cash-layout-context';
import { CashLayoutProvider } from './CashLayoutProvider';

function Probe() {
  const { layout, fallBack } = useCashLayout();
  return <button onClick={fallBack}>{layout}</button>;
}

function renderWith(wide: boolean) {
  const width = new FakeMediaQueryList('(min-width: 64rem)', wide);
  render(
    <CashLayoutProvider matchMediaFn={() => width}>
      <Probe />
    </CashLayoutProvider>,
  );
  return width;
}
const layout = () => screen.getByRole('button').textContent;

afterEach(() => localStorage.clear());

describe('CashLayoutProvider', () => {
  it('no PC é o Quadro, mesmo em quem tinha escolhido o antigo (arquivado em 2026-12-29)', () => {
    localStorage.setItem('portallanches.caixa.layout', 'antigo');
    renderWith(true);
    expect(layout()).toBe('board');
  });

  it('abaixo de 1024 px segue o antigo', () => {
    renderWith(false);
    expect(layout()).toBe('classic');
  });

  it('a janela encolher depois de aberta não troca o layout', () => {
    const width = renderWith(true);
    act(() => width.setMatches(false));
    expect(layout()).toBe('board');
  });

  it('se o Quadro quebrar, usa o antigo só até recarregar', async () => {
    renderWith(true);
    await click('board');
    expect(layout()).toBe('classic');
    expect(localStorage).toHaveLength(0);
  });
});
