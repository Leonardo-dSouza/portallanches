import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CatalogAdminApi, ZoneUpdate } from '../api/catalog-admin-api';
import type { DeliveryZone } from '../api/types';
import type { RowContext } from './use-row-action';
import { useNewZone, useZoneEdit } from './use-zone-form';

const CENTRO: DeliveryZone = {
  id: 3,
  neighborhood: 'Centro',
  neighborhoodKey: 'centro',
  fee: '5.00',
  active: true,
  requiresDeliveryCode: false,
};

/** O servidor dos bairros: guarda cada PUT. */
class FakeZoneSaver implements Pick<CatalogAdminApi, 'updateDeliveryZone'> {
  updates: [number, ZoneUpdate][] = [];
  async updateDeliveryZone(id: number, input: ZoneUpdate) {
    this.updates.push([id, input]);
    return { ...CENTRO, ...input };
  }
}

/** A aba atrás da linha: guarda os avisos. */
class FakeRowContext implements RowContext {
  errors: string[] = [];
  onSaved = () => undefined;
  onError = (message: string) => {
    this.errors.push(message);
  };
}

describe('useZoneEdit', () => {
  it('grava nome e taxa digitados mantendo o resto do bairro', async () => {
    const admin = new FakeZoneSaver();
    const { result } = renderHook(() =>
      useZoneEdit({ zone: CENTRO, admin, context: new FakeRowContext() }),
    );
    act(() => result.current.startEditing());
    act(() => result.current.setText('fee', '6'));
    await act(() => result.current.save());
    expect(admin.updates).toEqual([
      [
        3,
        {
          neighborhood: 'Centro',
          fee: '6.00',
          active: true,
          requiresDeliveryCode: false,
        },
      ],
    ]);
  });

  it('o código de entrega e o ativo gravam na hora', async () => {
    const admin = new FakeZoneSaver();
    const { result } = renderHook(() =>
      useZoneEdit({ zone: CENTRO, admin, context: new FakeRowContext() }),
    );
    await act(() => result.current.toggleCode());
    await act(() => result.current.toggleActive());
    const body = {
      neighborhood: 'Centro',
      fee: '5.00',
      active: true,
      requiresDeliveryCode: false,
    };
    expect(admin.updates).toEqual([
      [3, { ...body, requiresDeliveryCode: true }],
      [3, { ...body, active: false }],
    ]);
  });
});

describe('useNewZone', () => {
  it('cria com a taxa no formato da API e limpa; taxa errada avisa', async () => {
    const created: [string, string][] = [];
    const context = new FakeRowContext();
    let focused = 0;
    const { result } = renderHook(() =>
      useNewZone(
        context,
        async (name, fee) => created.push([name, fee]),
        () => (focused += 1),
      ),
    );
    act(() => result.current.setText('name', 'Vila Nova'));
    act(() => result.current.setText('fee', 'x'));
    await act(() => result.current.submit());
    expect(context.errors).toHaveLength(1);

    act(() => result.current.setText('fee', '7'));
    await act(() => result.current.submit());
    expect(created).toEqual([['Vila Nova', '7.00']]);
    expect(result.current.text).toEqual({ name: '', fee: '' });
    expect(focused).toBe(1);
  });
});
