interface FormErrorProps {
  message: string | null | undefined;
}

/**
 * O aviso de erro do formulário, lido pelo leitor de tela; sem mensagem, nada aparece.
 *
 * @example <FormError message={submitting.error} />
 */
export function FormError({ message }: FormErrorProps) {
  if (!message) return null;
  return (
    <p className="form-error" role="alert">
      {message}
    </p>
  );
}
