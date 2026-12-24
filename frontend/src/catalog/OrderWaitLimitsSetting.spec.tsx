import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../api/api-client';
import type { SettingsApi } from '../api/settings-api';
import type { AppSettings } from '../api/types';
import {
  DEFAULT_APP_SETTINGS,
  useAppSettings,
} from '../settings/app-settings-context';
import { AppSettingsProvider } from '../settings/AppSettingsProvider';
import { OrderWaitLimitsSetting } from './OrderWaitLimitsSetting';

/** As configurações na memória; `refusal` faz o próximo salvar falhar. */
class FakeSettingsApi implements SettingsApi {
  stored: AppSettings = { ...DEFAULT_APP_SETTINGS } as AppSettings;
  readonly saved: Partial<AppSettings>[] = [];
  refusal: string | null = null;

  async readSettings() {
    return this.stored;
  }

  async saveSettings(settings: Partial<AppSettings>) {
    if (this.refusal) throw new ApiError(400, this.refusal);
    this.saved.push(settings);
    this.stored = { ...this.stored, ...settings };
    return this.stored;
  }
}

function LateInUse() {
  return <p>{`em uso: ${useAppSettings().orderWaitLimits.lateMinutes}`}</p>;
}

const slowField = () => screen.getByLabelText('Amarelo a partir de (minutos)');
const lateField = () => screen.getByLabelText('Vermelho a partir de (minutos)');

async function openSetting(settings = new FakeSettingsApi()) {
  render(
    <AppSettingsProvider settings={settings}>
      <OrderWaitLimitsSetting settings={settings} />
      <LateInUse />
    </AppSettingsProvider>,
  );
  await screen.findByDisplayValue('30');
  return settings;
}

async function save(slow: string, late: string) {
  await userEvent.clear(slowField());
  if (slow) await userEvent.type(slowField(), slow);
  await userEvent.clear(lateField());
  if (late) await userEvent.type(lateField(), late);
  await userEvent.click(screen.getByRole('button', { name: 'Salvar limites' }));
}

describe('OrderWaitLimitsSetting', () => {
  it('abre com 30 e 50 e diz onde vale', async () => {
    await openSetting();
    expect(lateField()).toHaveValue('50');
    expect(
      screen.getByText('Vale para o Quadro do layout novo.'),
    ).toBeInTheDocument();
  });

  it('salva só os limites, e o quadro deste PC já usa os novos', async () => {
    const settings = await openSetting();
    await save('25', '45');
    expect(await screen.findByText('Limites salvos.')).toBeInTheDocument();
    expect(settings.saved).toEqual([
      { orderWaitLimits: { slowMinutes: 25, lateMinutes: 45 } },
    ]);
    expect(screen.getByText('em uso: 45')).toBeInTheDocument();
  });

  it.each([
    ['50', '50', /amarelo menor que vermelho/],
    ['', '50', /Amarelo inválido/],
    ['30', 'abc', /Vermelho inválido/],
  ])('"%s" e "%s" avisam e não enviam', async (slow, late, warning) => {
    const settings = await openSetting();
    await save(slow, late);
    expect(await screen.findByText(warning)).toBeInTheDocument();
    expect(settings.saved).toEqual([]);
  });

  it('a recusa da API aparece', async () => {
    const settings = await openSetting();
    settings.refusal = 'Só um administrador muda as configurações';
    await save('25', '45');
    expect(await screen.findByText(settings.refusal)).toBeInTheDocument();
  });
});
