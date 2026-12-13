import { useState } from 'react';
import type { Order } from '../api/types';

/** Passo ativo na interface de garçom do celular. */
export type PhoneOrderStep = 'build' | 'close';

export interface PhoneOrderStepControls {
  step: PhoneOrderStep;
  goToClose(): void;
  goToBuild(): void;
}

/** Qual comanda está aberta: acrescentar vence editar; null no pedido novo. */
function stepKeyOf(editing: Order | null, adding: Order | null): string | null {
  if (adding) return `add-${adding.id}`;
  if (editing) return `edit-${editing.id}`;
  return null;
}

/**
 * Controla o passo atual da comanda no celular (2026-11-05):
 * editar abre direto em 'close'; novo pedido e acrescentar item começam em 'build'.
 * Ajusta o passo durante o render se a prop `editing` ou `adding` mudar.
 *
 * @example const { step, goToClose, goToBuild } = usePhoneOrderStep(editing, adding);
 */
export function usePhoneOrderStep(
  editing: Order | null,
  adding: Order | null = null,
): PhoneOrderStepControls {
  const currentKey = stepKeyOf(editing, adding);
  const isEdit = editing !== null && !adding;
  const [currentId, setCurrentId] = useState<string | null>(currentKey);
  const [step, setStep] = useState<PhoneOrderStep>(isEdit ? 'close' : 'build');

  if (currentKey !== currentId) {
    setCurrentId(currentKey);
    setStep(isEdit ? 'close' : 'build');
  }

  return {
    step,
    goToClose: () => setStep('close'),
    goToBuild: () => setStep('build'),
  };
}
