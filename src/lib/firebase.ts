import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, OAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DEFAULT_MICROSOFT_TENANT_ID =
  '0ecb7c82-1b84-4b36-adef-2081b5c1125b';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

export function createMicrosoftAuthProvider(
  tenantId?: string,
  loginHint?: string
) {
  const provider = new OAuthProvider('microsoft.com');
  const resolvedTenant = (
    tenantId ||
    import.meta.env.VITE_MICROSOFT_TENANT_ID ||
    DEFAULT_MICROSOFT_TENANT_ID
  ).trim();

  const customParams: Record<string, string> = {
    prompt: 'select_account',
  };
  if (resolvedTenant) {
    customParams.tenant = resolvedTenant;
  }
  if (loginHint && loginHint.trim()) {
    customParams.login_hint = loginHint.trim();
  }

  provider.setCustomParameters(customParams);
  provider.addScope('User.Read');
  return provider;
}
