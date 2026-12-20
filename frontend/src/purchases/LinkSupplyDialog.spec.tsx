import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiContext } from '../api/api-context';
import type { Supply } from '../api/types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { LinkSupplyDialog, type LinkableItem } from './LinkSupplyDialog';

const SUPPLIES: Supply[] = [
  {
    id: 10,
    name: 'Hambúrguer 56g',
    countUnit: 'un',
    minStock: null,
    deductOnSale: true,
    dailyCount: false,
    sectionId: 1,
    active: true,
    packages: [{ name: 'caixa', quantity: '36' }],
    saleProduct: null,
    unitCost: '1.2444',
  },
  {
    id: 20,
    name: 'Queijo Prato',
    countUnit: 'kg',
    minStock: null,
    deductOnSale: true,
    dailyCount: false,
    sectionId: 1,
    active: true,
    packages: [{ name: 'peça', quantity: '3.5' }],
    saleProduct: null,
    unitCost: null,
  },
];

const BURGER_ITEM: LinkableItem = {
  code: 'HB-01',
  description: 'HAMBURGUER BOV 56G CX36',
  quantity: '2',
  unit: 'CX',
  unitPrice: '45.79',
};

const SAVED_LINK = {
  supplyId: 10,
  supplyName: 'Hambúrguer 56g',
  baseQuantity: '36',
  label: 'caixa',
  productName: null,
  deductOnSale: true,
};

function renderDialog(item: LinkableItem = BURGER_ITEM) {
  const api = new FakeApiClient();
  // Compras é só do admin: o caixa nem recebe o preço base (unitCost).
  api.role = 'ADMIN';
  api.supplies = SUPPLIES;
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(
    <ApiContext.Provider value={api}>
      <LinkSupplyDialog
        vendorId={1}
        item={item}
        onSaved={onSaved}
        onClose={onClose}
      />
    </ApiContext.Provider>,
  );
  return { api, onSaved, onClose };
}

const supplyList = () => screen.findByRole('group', { name: 'Insumo' });

describe('LinkSupplyDialog', () => {
  it('mostra o item com o que veio na nota', async () => {
    renderDialog();
    expect(
      await screen.findByText('HAMBURGUER BOV 56G CX36'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('cód. HB-01 · na nota: 2 CX × R$ 45,79'),
    ).toBeInTheDocument();
  });

  it('sugere o insumo pelo nome do item, no topo da lista, sem escolher sozinho', async () => {
    renderDialog();
    const radios = within(await supplyList()).getAllByRole('radio');
    expect(radios[0]).toHaveAccessibleName(/Hambúrguer 56g/);
    expect(radios[0]).not.toBeChecked();
    expect(
      within(radios[0].closest('label') as HTMLElement).getByText('sugerido'),
    ).toBeInTheDocument();
  });

  it('escolhe o insumo, vê a conta contra a base e grava pelo PUT /purchases/item-links', async () => {
    const user = userEvent.setup();
    const { api, onSaved, onClose } = renderDialog();
    await user.click(
      await screen.findByRole('radio', { name: /Hambúrguer 56g/ }),
    );
    expect(
      screen.getByRole('button', { name: 'caixa de 36 un' }),
    ).toHaveAttribute('aria-pressed', 'true');
    const preview = screen.getByRole('region', { name: 'Conta' });
    expect(preview).toHaveTextContent('45,79 por CX ÷ 36 un = 1,2719 /un');
    expect(preview).toHaveTextContent('Base hoje: 1,2444 /un +2,2%');

    await user.click(screen.getByRole('button', { name: 'Gravar' }));

    expect(api.calls).toContainEqual({
      method: 'PUT',
      path: '/purchases/item-links',
      body: {
        vendorId: 1,
        code: 'HB-01',
        supplyId: 10,
        baseQuantity: '36',
        label: 'caixa',
        productName: 'Hamburguer Bov 56g Cx36',
        unit: 'CX',
      },
    });
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('trocar a embalagem refaz a conta', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(
      await screen.findByRole('radio', { name: /Hambúrguer 56g/ }),
    );
    await user.click(screen.getByRole('button', { name: 'unidade (un)' }));
    const preview = screen.getByRole('region', { name: 'Conta' });
    expect(preview).toHaveTextContent('45,79 por CX ÷ 1 un = 45,7900 /un');
    // Pente fino de 2026-12-05: base 1 numa caixa de 36 paga 36 vezes a base.
    expect(preview).toHaveTextContent(
      'Confira a quantidade: o preço por un ficou longe da base.',
    );
  });

  it('a caixa certa não mostra o aviso de conferir', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(
      await screen.findByRole('radio', { name: /Hambúrguer 56g/ }),
    );
    expect(screen.getByRole('region', { name: 'Conta' })).not.toHaveTextContent(
      'Confira a quantidade',
    );
  });

  // 2026-12-05: "seria bom colocar a forma de medida, a quantidade e o valor, tipo um excel".
  const CHEESE_ITEM: LinkableItem = {
    code: 'QJ-1',
    description: 'QUEIJO PRATO FATIADO 500G',
    quantity: '1',
    unit: 'PC',
    unitPrice: '24.90',
  };

  it('sem ligação, a quantidade vem da descrição e grava na unidade do insumo', async () => {
    const user = userEvent.setup();
    const { api } = renderDialog(CHEESE_ITEM);
    await user.click(
      await screen.findByRole('radio', { name: /Queijo Prato/ }),
    );
    const row = screen.getByRole('group', { name: 'Na nota, 1 PC é' });
    expect(within(row).getByLabelText('Quantidade')).toHaveValue('500');
    expect(within(row).getByLabelText('Medida')).toHaveValue('g');
    expect(within(row).getByText('R$ 24,90')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Gravar' }));

    expect(api.calls).toContainEqual(
      expect.objectContaining({
        method: 'PUT',
        path: '/purchases/item-links',
        body: expect.objectContaining({
          supplyId: 20,
          baseQuantity: '0.5',
          label: null,
          unit: 'PC',
        }),
      }),
    );
  });

  it('a quantidade digitada em kg vai para a conta e para a gravação', async () => {
    const user = userEvent.setup();
    const { api } = renderDialog(CHEESE_ITEM);
    await user.click(
      await screen.findByRole('radio', { name: /Queijo Prato/ }),
    );
    await user.selectOptions(screen.getByLabelText('Medida'), 'kg');
    await user.clear(screen.getByLabelText('Quantidade'));
    await user.type(screen.getByLabelText('Quantidade'), '1,6');
    expect(screen.getByRole('region', { name: 'Conta' })).toHaveTextContent(
      '24,90 por PC ÷ 1,6 kg = 15,5625 /kg',
    );

    await user.click(screen.getByRole('button', { name: 'Gravar' }));

    expect(api.calls).toContainEqual(
      expect.objectContaining({
        body: expect.objectContaining({ baseQuantity: '1.6', label: null }),
      }),
    );
  });

  it('quantidade zero não deixa gravar', async () => {
    const user = userEvent.setup();
    renderDialog(CHEESE_ITEM);
    await user.click(
      await screen.findByRole('radio', { name: /Queijo Prato/ }),
    );
    await user.clear(screen.getByLabelText('Quantidade'));
    await user.type(screen.getByLabelText('Quantidade'), '0');
    expect(screen.getByRole('button', { name: 'Gravar' })).toBeDisabled();
    expect(screen.queryByRole('region', { name: 'Conta' })).toBeNull();
  });

  it('insumo sem preço base avisa que fica sem alerta', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(
      await screen.findByRole('radio', { name: /Queijo Prato/ }),
    );
    expect(screen.getByRole('region', { name: 'Conta' })).toHaveTextContent(
      'Insumo sem preço base em Custos: este item fica sem alerta de preço.',
    );
  });

  it('a busca já vem com o foco', async () => {
    renderDialog();
    await supplyList();
    expect(
      screen.getByRole('searchbox', { name: 'Buscar insumo' }),
    ).toHaveFocus();
  });

  it('a busca filtra a lista sem acento', async () => {
    const user = userEvent.setup();
    renderDialog();
    const list = await supplyList();
    await user.type(
      screen.getByRole('searchbox', { name: 'Buscar insumo' }),
      'queijo',
    );
    expect(within(list).getAllByRole('radio')).toHaveLength(1);
    expect(within(list).getByRole('radio')).toHaveAccessibleName(
      /Queijo Prato/,
    );
  });

  it('ligação existente abre marcada e Desligar chama o DELETE', async () => {
    const user = userEvent.setup();
    const { api, onSaved, onClose } = renderDialog({
      ...BURGER_ITEM,
      link: SAVED_LINK,
    });
    expect(
      await screen.findByRole('radio', { name: /Hambúrguer 56g/ }),
    ).toBeChecked();
    expect(
      screen.getByRole('button', { name: 'caixa de 36 un' }),
    ).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Desligar' }));

    expect(api.calls).toContainEqual({
      method: 'DELETE',
      path: '/purchases/item-links/1/HB-01',
      body: undefined,
    });
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  // Amstel (2026-12-05): gravar pela linha avulsa desfaria a ligação do fardo.
  it('ligação gravada por outra unidade avisa e não deixa gravar por esta linha', async () => {
    renderDialog({
      ...BURGER_ITEM,
      unit: 'UN',
      link: { ...SAVED_LINK, unit: 'CX', baseQuantity: '1', label: null },
    });
    expect(
      await screen.findByText(
        'Este código está ligado pela unidade CX da nota. Nesta linha em UN, cada 1 conta como 1 un. Para mudar a ligação, abra uma linha em CX.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gravar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Desligar' })).toBeEnabled();
  });

  it('Cancelar fecha sem gravar', async () => {
    const user = userEvent.setup();
    const { api, onClose } = renderDialog();
    await supplyList();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalled();
    expect(api.calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('falha ao gravar mostra o motivo e deixa tentar de novo', async () => {
    const user = userEvent.setup();
    const api = new FakeApiClient();
    api.role = 'ADMIN';
    api.supplies = SUPPLIES;
    api.purchases.linkSaveRefusal = 'Insumo 10 inativo';
    const onClose = vi.fn();
    render(
      <ApiContext.Provider value={api}>
        <LinkSupplyDialog
          vendorId={1}
          item={BURGER_ITEM}
          onSaved={vi.fn()}
          onClose={onClose}
        />
      </ApiContext.Provider>,
    );
    await user.click(
      await screen.findByRole('radio', { name: /Hambúrguer 56g/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Gravar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Insumo 10 inativo',
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Gravar' })).toBeEnabled();
  });

  it('o produto com a marca vem sugerido, dá para mudar e vai no PUT', async () => {
    const user = userEvent.setup();
    const { api } = renderDialog();
    await user.click(
      await screen.findByRole('radio', { name: /Hambúrguer 56g/ }),
    );
    const product = screen.getByLabelText('Produto (com a marca)');
    expect(product).toHaveValue('Hamburguer Bov 56g Cx36');

    await user.clear(product);
    await user.type(product, 'Hambúrguer Seara 56g');
    await user.click(screen.getByRole('button', { name: 'Gravar' }));

    const put = api.calls.find((c) => c.method === 'PUT');
    expect(put?.body).toMatchObject({ productName: 'Hambúrguer Seara 56g' });
  });

  it('produto que o insumo já tem vem sugerido quando a marca bate (junta os mercados)', async () => {
    const user = userEvent.setup();
    const api = new FakeApiClient();
    api.role = 'ADMIN';
    api.supplies = SUPPLIES;
    api.purchases.links['2|SEARA-56'] = {
      supplyId: 10,
      supplyName: 'Hambúrguer 56g',
      baseQuantity: '36',
      label: 'caixa',
      productName: 'Hambúrguer Seara 56g',
      deductOnSale: true,
    };
    render(
      <ApiContext.Provider value={api}>
        <LinkSupplyDialog
          vendorId={1}
          item={{ ...BURGER_ITEM, description: 'HAMBURGUER SEARA 56G CX36' }}
          onSaved={vi.fn()}
          onClose={vi.fn()}
        />
      </ApiContext.Provider>,
    );
    await user.click(
      await screen.findByRole('radio', { name: /Hambúrguer 56g/ }),
    );
    expect(
      await screen.findByDisplayValue('Hambúrguer Seara 56g'),
    ).toBeVisible();
  });

  it('trocar de insumo descarta o produto digitado para o outro', async () => {
    const user = userEvent.setup();
    const { api } = renderDialog();
    await user.click(
      await screen.findByRole('radio', { name: /Hambúrguer 56g/ }),
    );
    const product = screen.getByLabelText('Produto (com a marca)');
    await user.clear(product);
    await user.type(product, 'Hambúrguer Seara 56g');
    await user.click(screen.getByRole('radio', { name: /Queijo Prato/ }));

    expect(screen.getByLabelText('Produto (com a marca)')).toHaveValue(
      'Hamburguer Bov 56g Cx36',
    );
    await user.click(screen.getByRole('button', { name: 'Gravar' }));
    const put = api.calls.find((c) => c.method === 'PUT');
    expect(put?.body).toMatchObject({
      supplyId: 20,
      productName: 'Hamburguer Bov 56g Cx36',
    });
  });

  it('sem o produto não grava e diz o que falta', async () => {
    const user = userEvent.setup();
    const { api } = renderDialog();
    await user.click(
      await screen.findByRole('radio', { name: /Hambúrguer 56g/ }),
    );
    await user.clear(screen.getByLabelText('Produto (com a marca)'));
    await user.click(screen.getByRole('button', { name: 'Gravar' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Escreva o produto com a marca (ex.: Bacon Seara kg)',
    );
    expect(api.calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('item com desconto: a conta usa o unitário pago e o "na nota" mostra o cheio riscado (2026-12-19)', async () => {
    const user = userEvent.setup();
    renderDialog({ ...BURGER_ITEM, discount: '1.58' });
    const summary = (await screen.findByText(/cód\. HB-01 · na nota/)).closest(
      'p',
    )!;
    expect(summary.querySelector('s')?.textContent).toBe('45,79');
    expect(summary).toHaveTextContent('2 CX × R$ 45,79 45,00');

    await user.click(screen.getByRole('radio', { name: /Hambúrguer 56g/ }));
    expect(screen.getByRole('region', { name: 'Conta' })).toHaveTextContent(
      '45,00 por CX ÷ 36 un = 1,2500 /un',
    );
  });
});
