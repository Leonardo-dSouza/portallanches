interface BackToTodayKeyProps {
  onBack(): void;
}

/**
 * Tira a tela do dia fixado e volta ao "hoje" do servidor.
 *
 * @example <BackToTodayKey onBack={() => onPickDate(null)} />
 */
export function BackToTodayKey({ onBack }: BackToTodayKeyProps) {
  return (
    <button type="button" className="button button-secondary" onClick={onBack}>
      Voltar para hoje
    </button>
  );
}
