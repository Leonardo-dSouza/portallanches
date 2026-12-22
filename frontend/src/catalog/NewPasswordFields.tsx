import { TextField } from '../components/TextField';
import type { PasswordFormState } from './use-password-form';

/** Nova e repetir, as duas como senha (nunca aparecem na tela). */
export function NewPasswordFields({ form }: { form: PasswordFormState }) {
  return (
    <>
      <TextField
        label={`Senha nova (${form.minLength} ou mais caracteres)`}
        type="password"
        autoComplete="new-password"
        value={form.typed}
        onChange={form.setTyped}
      />
      <TextField
        label="Repita a senha nova"
        type="password"
        autoComplete="new-password"
        value={form.repeated}
        onChange={form.setRepeated}
      />
    </>
  );
}

export function FormMessage({ form }: { form: PasswordFormState }) {
  if (!form.message) return null;
  return (
    <p className="hint" role="status">
      {form.message}
    </p>
  );
}
