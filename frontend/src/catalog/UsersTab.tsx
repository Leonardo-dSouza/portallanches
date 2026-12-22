import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import type { PasswordApi, UserSummary } from '../api/password-api';
import type { UserApi } from '../api/user-api';
import { useAuth } from '../auth/auth-context';
import { CatalogTab } from './CatalogTab';
import { InactiveTag } from './InactiveTag';
import { NamedEntryRow } from './NamedEntryRow';
import { NewUserForm, UserPasswordForm } from './UserForms';
import { useCatalogList } from './use-catalog-list';
import type { RowContext } from './use-row-action';
import { canManage, roleLabel, rolesToCreate } from './user-rules';

const OWN_LOGIN_REASON = 'Ninguém desativa o próprio login.';

function LoginCells({ user }: { user: UserSummary }) {
  return (
    <>
      <td>{user.username}</td>
      <td>{roleLabel(user)}</td>
    </>
  );
}

/** Admin visto por outro admin: aparece na lista, sem ações. */
function LockedUserRow({ user }: { user: UserSummary }) {
  return (
    <tr data-inactive={!user.active}>
      <td>
        {user.name}
        <InactiveTag active={user.active} />
      </td>
      <LoginCells user={user} />
      <td />
      <td />
    </tr>
  );
}

interface UserRowProps {
  user: UserSummary;
  isMe: boolean;
  users: UserApi;
  context: RowContext;
  onPassword(): void;
}

function UserRow({ user, isMe, users, context, onPassword }: UserRowProps) {
  return (
    <NamedEntryRow
      entry={user}
      what="usuário"
      fieldLabel="Nome do usuário"
      context={context}
      lockedReason={isMe ? OWN_LOGIN_REASON : undefined}
      extraCells={<LoginCells user={user} />}
      orderControls={
        isMe ? (
          <span className="hint">na aba Senhas</span>
        ) : (
          <button
            type="button"
            className="button-ghost button-sm"
            aria-label={`Trocar a senha de ${user.name}`}
            onClick={onPassword}
          >
            <KeyRound aria-hidden />
            Trocar
          </button>
        )
      }
      save={(next) => users.updateUser(user.id, { ...next, role: user.role })}
    />
  );
}

const USER_COLUMNS = (
  <>
    <th>Nome</th>
    <th>Login</th>
    <th>Perfil</th>
    <th>Senha</th>
    <th />
  </>
);

/** Cadastros → Comanda e ajustes → Usuários (2026-12-22): um login por pessoa, e o super admin cuida dos admins. */
export function UsersTab(props: { passwords: PasswordApi; users: UserApi }) {
  const { passwords, users } = props;
  const list = useCatalogList(passwords.listUsers);
  const myId = useAuth().user?.id;
  const [target, setTarget] = useState<UserSummary | null>(null);
  const me = list.items?.find((user) => user.id === myId);
  return (
    <CatalogTab
      noun="usuários"
      hint="Um login por pessoa: o histórico mostra quem fez. Desativar corta o acesso na hora, também no WhatsApp. Só o super admin cria admins ou mexe neles."
      list={list}
      labelOf={(user) => user.name}
      columns={USER_COLUMNS}
      tableClassName="user-table"
      newLabel="Novo usuário"
      editing={target !== null}
      onPanelClose={() => setTarget(null)}
      renderForm={({ onSaved }) =>
        target ? (
          <UserPasswordForm
            key={target.id}
            user={target}
            passwords={passwords}
          />
        ) : (
          <NewUserForm
            users={users}
            roles={rolesToCreate(me)}
            onSaved={onSaved}
          />
        )
      }
      renderRow={(user, context) =>
        canManage(me, user) ? (
          <UserRow
            key={user.id}
            user={user}
            isMe={user.id === myId}
            users={users}
            context={context}
            onPassword={() => setTarget(user)}
          />
        ) : (
          <LockedUserRow key={user.id} user={user} />
        )
      }
    />
  );
}
