import { useEffect, useState } from 'react';
import { errorMessage } from '../api/error-message';
import type { ProductApi } from '../api/product-api';
import type { SettingsApi } from '../api/settings-api';
import type { AppSettings } from '../api/types';

export interface TicketLoad {
  stored: AppSettings | null;
  /** Nomes do cardápio ativo, para a prévia do papel. */
  menuNames: string[];
  error: string | null;
}

/** Lê as configurações e o cardápio ativo; a falha vira a mensagem da aba. */
async function readTicketLoad(
  settings: SettingsApi,
  products: ProductApi,
): Promise<TicketLoad> {
  try {
    const [stored, menu] = await Promise.all([
      settings.readSettings(),
      products.listProducts(),
    ]);
    const menuNames = menu.filter((p) => p.active).map((p) => p.name);
    return { stored, menuNames, error: null };
  } catch (failure) {
    return { stored: null, menuNames: [], error: errorMessage(failure) };
  }
}

/**
 * O que a aba Comanda mostra ao abrir: as configurações gravadas e os nomes do cardápio.
 *
 * @example const { stored, menuNames } = useTicketLoad(settingsApi, productApi);
 */
export function useTicketLoad(
  settings: SettingsApi,
  products: ProductApi,
): TicketLoad {
  const [load, setLoad] = useState<TicketLoad>({
    stored: null,
    menuNames: [],
    error: null,
  });
  useEffect(() => {
    let current = true;
    readTicketLoad(settings, products).then((next) => current && setLoad(next));
    return () => {
      current = false;
    };
  }, [settings, products]);
  return load;
}
