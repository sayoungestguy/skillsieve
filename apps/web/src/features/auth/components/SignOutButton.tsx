import { useNavigate } from 'react-router-dom';
import { Icon } from '@/components/ui/Icon';
import { useLogout, useMe } from '../hooks';

/** Clears our cookies and ends the Keycloak session without a confirm page (ADR-009). */
export const OIDC_LOGOUT = '/api/auth/oidc/logout';

interface SignOutButtonProps {
  showEmail?: boolean;
}

export function SignOutButton({ showEmail = false }: SignOutButtonProps) {
  const { data: me } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  if (!me) return null;

  // A Keycloak session would sign the user straight back in, so end it too: one navigation that
  // clears our cookies and logs out of Keycloak (ADR-009).
  const signOut = () =>
    me.viaKeycloak
      ? window.location.assign(OIDC_LOGOUT)
      : logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) });

  return (
    <div className="flex flex-col gap-2">
      {showEmail && (
        <p className="truncate px-3 text-sm text-muted" title={me.email}>
          {me.email}
          {me.role === 'DEMO' && ' · demo'}
        </p>
      )}
      <button
        type="button"
        className="nav-link w-full border-0 bg-transparent text-left"
        onClick={signOut}
        disabled={logout.isPending}
      >
        <Icon name="logout" />
        <span>Sign out</span>
      </button>
    </div>
  );
}
