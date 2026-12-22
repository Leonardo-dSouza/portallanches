import { KeyRound, UserPlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { PasswordApi, UserSummary } from '../api/password-api';
import type { UserRole } from '../api/types';
import type { UserApi } from '../api/user-api';
import { SelectField } from '../components/SelectField';
import { TextField } from '../components/TextField';
import { FormMessage, NewPasswordFields } from './NewPasswordFields';
import { usePasswordForm, type PasswordFormState } from './use-password-form';
import { roleLabel } from './user-rules';

function UserFormShell(props: {
  title: string;
  form: PasswordFormState;
  submit: ReactNode;
  children?: ReactNode;
}) {
  const { form } = props;
  return (
    <form className="card password-card" onSubmit={form.submit}>
      <h3>{props.title}</h3>
      {props.children}
      <NewPasswordFields form={form} />
      <FormMessage form={form} />
      <button
        type="submit"
        className="button"
        disabled={form.busy}
        aria-busy={form.busy}
      >
        {props.submit}
      </button>
    </form>
  );
}

interface NewUserFormProps {
  users: UserApi;
  /** Perfis que quem está logado pode criar. */
  roles: UserRole[];
  onSaved(): void;
}

/** Login novo. A própria pessoa digita a senha aqui; depois ela troca em Senhas. */
export function NewUserForm({ users, roles, onSaved }: NewUserFormProps) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<UserRole>(roles[0]);
  const create = async (password: string) => {
    await users.createUser({
      name: name.trim(),
      username: username.trim().toLowerCase(),
      password,
      role,
    });
    setName('');
    setUsername('');
    onSaved();
  };
  const form = usePasswordForm(create, 'Usuário criado.', role);
  return (
    <UserFormShell
      title="Novo usuário"
      form={form}
      submit={
        <>
          <UserPlus aria-hidden />
          Criar usuário
        </>
      }
    >
      <TextField label="Nome" value={name} onChange={setName} />
      <TextField
        label="Login (letras minúsculas, sem espaço)"
        autoComplete="off"
        value={username}
        onChange={setUsername}
      />
      <SelectField
        label="Perfil"
        value={role}
        emptyLabel={null}
        options={roles.map((value) => ({
          value,
          label: roleLabel({ role: value, superAdmin: false }),
        }))}
        onChange={(value) => setRole(value as UserRole)}
      />
    </UserFormShell>
  );
}

/** Senha nova de outro usuário, sem a atual: ele entra de novo com ela. */
export function UserPasswordForm({
  user,
  passwords,
}: {
  user: UserSummary;
  passwords: PasswordApi;
}) {
  const form = usePasswordForm(
    (password) => passwords.resetPassword(user.id, password),
    `Senha de ${user.name} trocada: as sessões abertas foram encerradas.`,
    user.role,
  );
  return (
    <UserFormShell
      title={`Senha de ${user.name}`}
      form={form}
      submit={
        <>
          <KeyRound aria-hidden />
          Trocar a senha
        </>
      }
    />
  );
}
