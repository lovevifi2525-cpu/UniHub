import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  auth,
  createMicrosoftAuthProvider,
  DEFAULT_MICROSOFT_TENANT_ID,
  googleAuthProvider,
} from '../lib/firebase';
import type { RoleCode, RoleDetail, SystemPolicies, UserProfile } from '../types';

export type AuthModalMode = 'login' | 'register' | null;
export type AuthMethod = 'microsoft' | 'email' | 'google';

// Reflects current Firebase Console Sign-in method status (Email/Password is currently disabled)
export const EMAIL_PASSWORD_AUTH_ENABLED = false;

export interface RegisterWithEmailInput {
  email: string;
  password: string;
  fullName: string;
  studentOrStaffId?: string;
  faculty?: string;
}

export interface SignInWithEmailInput {
  email: string;
  password: string;
}

export const AUTHORIZED_CLOUD_RUN_ORIGIN =
  'https://unievent-hub-491861614183.asia-southeast1.run.app';
const PENDING_AUTH_METHOD_KEY = 'unievent_pending_auth_method';

function isHostAuthorized(hostname: string, authorizedDomains: string[]): boolean {
  const cleanHost = hostname.toLowerCase();
  return authorizedDomains.some((domain) => {
    const cleanDomain = String(domain || '').trim().toLowerCase();
    if (!cleanDomain) return false;
    return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
  });
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  roles: RoleCode[];
  roleDetails: RoleDetail[];
  unreadNotifications: number;
  policies: SystemPolicies | null;
  microsoftTenantId: string;
  emailPasswordEnabled: boolean;
  authorizedAppUrl: string;
  loading: boolean;
  authError: string | null;
  authErrorMethod: AuthMethod | null;
  authModalMode: AuthModalMode;
  openAuthModal: (mode?: 'login' | 'register') => void;
  closeAuthModal: () => void;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithMicrosoft: (loginHint?: string) => Promise<void>;
  registerWithEmail: (input: RegisterWithEmailInput) => Promise<void>;
  signInWithEmail: (input: SignInWithEmailInput) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, init?: RequestInit) => Promise<T>;
  hasAnyRole: (allowed: RoleCode[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseAuthError(err: unknown, method: AuthMethod): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  const methodLabel =
    method === 'microsoft'
      ? 'บัญชี Microsoft'
      : method === 'email'
        ? 'อีเมลและรหัสผ่าน (Email/Password)'
        : 'บัญชี Google';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return `ยกเลิกหน้าต่างเข้าสู่ระบบด้วย${methodLabel}ก่อนดำเนินการเสร็จสิ้น`;
    case 'auth/popup-blocked':
      return `เบราว์เซอร์บล็อกหน้าต่าง Pop-up สำหรับ${methodLabel} กรุณาอนุญาต Pop-up สำหรับเว็บไซต์นี้แล้วลองใหม่อีกครั้ง`;
    case 'auth/operation-not-allowed':
      if (method === 'microsoft') {
        return 'เข้าสู่ระบบด้วย Microsoft ไม่สำเร็จ: ยังไม่ได้เปิดใช้งานผู้ให้บริการ Microsoft ใน Firebase Console (auth/operation-not-allowed)';
      }
      if (method === 'email') {
        return 'ใช้งานวิธีอีเมลและรหัสผ่าน (Email/Password) ไม่ได้: ยังไม่ได้เปิดใช้งานผู้ให้บริการ Email/Password ใน Firebase Console (auth/operation-not-allowed)';
      }
      return 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ: ยังไม่ได้เปิดใช้งานผู้ให้บริการ Google ใน Firebase Console (auth/operation-not-allowed)';
    case 'auth/unauthorized-domain':
      return `ไม่สามารถใช้${methodLabel}ได้: โดเมนของเว็บไซต์นี้ (${typeof window !== 'undefined' ? window.location.hostname : ''}) ยังไม่ได้รับอนุญาตใน Firebase Console (auth/unauthorized-domain)`;
    case 'auth/account-exists-with-different-credential':
      if (method === 'microsoft') {
        return 'เข้าสู่ระบบด้วย Microsoft ไม่สำเร็จ: อีเมลนี้เคยลงทะเบียนด้วยวิธีอื่นไว้แล้ว กรุณาเข้าสู่ระบบด้วยวิธีเดิม หรือเปิดการรวมบัญชีใน Firebase Console';
      }
      return `ไม่สามารถใช้${methodLabel}ได้: อีเมลนี้เคยเข้าสู่ระบบด้วยวิธีอื่นไว้แล้ว กรุณาเข้าสู่ระบบด้วยวิธีเดิม`;
    case 'auth/email-already-in-use':
      return 'สมัครสมาชิกด้วยอีเมลไม่สำเร็จ: อีเมลนี้ถูกสมัครใช้งานไว้แล้ว กรุณาเข้าสู่ระบบด้วยวิธีเดิมหรือเข้าสู่ระบบด้วยบัญชี Microsoft';
    case 'auth/invalid-email':
      return 'อีเมล/รหัสผ่านไม่ถูกต้อง: รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
    case 'auth/weak-password':
      return 'สมัครสมาชิกด้วยอีเมลไม่สำเร็จ: รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
    case 'auth/invalid-credential':
      if (method === 'microsoft') {
        return 'เข้าสู่ระบบด้วย Microsoft ไม่สำเร็จ: ข้อมูลรับรองจาก Microsoft ไม่ถูกต้อง หรือ Client Secret / Tenant ID ใน Firebase Console ไม่ตรงกับ Microsoft Entra ID (auth/invalid-credential)';
      }
      if (method === 'google') {
        return 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ: ข้อมูลรับรองไม่ถูกต้อง (auth/invalid-credential)';
      }
      return 'เข้าสู่ระบบด้วยอีเมล/รหัสผ่านไม่สำเร็จ: อีเมลหรือรหัสผ่านไม่ถูกต้อง';
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'เข้าสู่ระบบด้วยอีเมล/รหัสผ่านไม่สำเร็จ: อีเมลหรือรหัสผ่านไม่ถูกต้อง';
    case 'auth/user-disabled':
      return `${methodLabel}นี้ถูกระงับการใช้งานในระบบ`;
    case 'auth/too-many-requests':
      return `ลอง${methodLabel}หลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง`;
    case 'auth/network-request-failed':
      return `เชื่อมต่อเครือข่ายสำหรับ${methodLabel}ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง`;
    default: {
      const fallback = err instanceof Error ? err.message : 'ไม่สามารถดำเนินการได้';
      if (method === 'microsoft' && !fallback.includes('Microsoft')) {
        return `เข้าสู่ระบบด้วย Microsoft ไม่สำเร็จ: ${fallback}`;
      }
      if (method === 'email' && !fallback.includes('อีเมล')) {
        return `ดำเนินการด้วยอีเมล/รหัสผ่านไม่สำเร็จ: ${fallback}`;
      }
      return fallback;
    }
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [roles, setRoles] = useState<RoleCode[]>([]);
  const [roleDetails, setRoleDetails] = useState<RoleDetail[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [policies, setPolicies] = useState<SystemPolicies | null>(null);
  const [microsoftTenantId, setMicrosoftTenantId] = useState<string>(
    DEFAULT_MICROSOFT_TENANT_ID
  );
  const [emailPasswordEnabled, setEmailPasswordEnabled] = useState<boolean>(
    EMAIL_PASSWORD_AUTH_ENABLED
  );
  const [authorizedAppUrl, setAuthorizedAppUrl] = useState<string>(() =>
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.a.run.app')
      ? `${AUTHORIZED_CLOUD_RUN_ORIGIN}${window.location.pathname}${window.location.search}${window.location.hash}`
      : typeof window !== 'undefined'
        ? window.location.href
        : AUTHORIZED_CLOUD_RUN_ORIGIN
  );
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorMethod, setAuthErrorMethod] = useState<AuthMethod | null>(null);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const host = window.location.hostname.toLowerCase();
    if (!host.endsWith('.a.run.app')) return;
    if (
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-') ||
      host.startsWith('ais-mob-')
    ) {
      return;
    }

    fetch(
      `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(firebaseConfig.apiKey)}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list = Array.isArray(data?.authorizedDomains)
          ? (data.authorizedDomains as string[])
          : [];
        if (list.length === 0) return;

        if (isHostAuthorized(host, list)) {
          setAuthorizedAppUrl(window.location.href);
          return;
        }

        const authorizedHost = new URL(AUTHORIZED_CLOUD_RUN_ORIGIN).hostname;
        if (isHostAuthorized(authorizedHost, list)) {
          const targetUrl = `${AUTHORIZED_CLOUD_RUN_ORIGIN}${window.location.pathname}${window.location.search}${window.location.hash}`;
          setAuthorizedAppUrl(targetUrl);
          window.location.replace(targetUrl);
        }
      })
      .catch(() => {
        // Keep fallback AUTHORIZED_CLOUD_RUN_ORIGIN
      });
  }, []);

  useEffect(() => {
    fetch('/api/auth/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.microsoftTenantId) {
          setMicrosoftTenantId(String(data.microsoftTenantId));
        }
      })
      .catch(() => {
        // Keep DEFAULT_MICROSOFT_TENANT_ID fallback
      });
  }, []);

  const apiFetch = useCallback(
    async <T = unknown>(url: string, init: RequestInit = {}): Promise<T> => {
      const headers = new Headers(init.headers);
      if (
        !headers.has('Content-Type') &&
        init.body &&
        typeof init.body === 'string'
      ) {
        headers.set('Content-Type', 'application/json');
      }
      const currentUser = auth.currentUser;
      if (currentUser) {
        const token = await currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(url, { ...init, headers });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `เกิดข้อผิดพลาด (${res.status})`);
        }
        return data as T;
      }
      if (!res.ok) {
        throw new Error(`เกิดข้อผิดพลาด (${res.status})`);
      }
      return (await res.text()) as unknown as T;
    },
    []
  );

  const syncMe = useCallback(async (user: User | null) => {
    if (!user) {
      setProfile(null);
      setRoles([]);
      setRoleDetails([]);
      setUnreadNotifications(0);
      try {
        const pData = await fetch('/api/policies').then((r) => r.json());
        setPolicies(pData.policies || null);
      } catch {
        // ignore
      }
      return;
    }

    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 403) {
          await firebaseSignOut(auth);
          setProfile(null);
          setRoles([]);
          setRoleDetails([]);
          setUnreadNotifications(0);
        }
        throw new Error(err.error || 'ไม่สามารถยืนยันตัวตนได้');
      }
      const data = await res.json();
      setProfile(data.profile);
      setRoles(data.roles || []);
      setRoleDetails(data.roleDetails || []);
      setUnreadNotifications(data.unreadNotifications || 0);
      setPolicies(data.policies || null);
      setAuthError(null);
      setAuthErrorMethod(null);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อบัญชี'
      );
    }
  }, []);

  useEffect(() => {
    getRedirectResult(auth)
      .then(async (result) => {
        try {
          sessionStorage.removeItem(PENDING_AUTH_METHOD_KEY);
        } catch {
          // ignore
        }
        if (result?.user) {
          await syncMe(result.user);
          setAuthModalMode(null);
        }
      })
      .catch((err) => {
        let pendingMethod: AuthMethod = 'microsoft';
        try {
          const saved = sessionStorage.getItem(PENDING_AUTH_METHOD_KEY);
          if (saved === 'google' || saved === 'microsoft' || saved === 'email') {
            pendingMethod = saved;
          }
          sessionStorage.removeItem(PENDING_AUTH_METHOD_KEY);
        } catch {
          // ignore
        }
        const mapped = mapFirebaseAuthError(err, pendingMethod);
        setAuthErrorMethod(pendingMethod);
        setAuthError(mapped);
      });

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      await syncMe(user);
      setLoading(false);
    });
    return () => unsub();
  }, [syncMe]);

  const openAuthModal = useCallback((mode: 'login' | 'register' = 'register') => {
    setAuthError(null);
    setAuthErrorMethod(null);
    setAuthModalMode(mode);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalMode(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthErrorMethod(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      await syncMe(cred.user);
      setAuthModalMode(null);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (
        code === 'auth/unauthorized-domain' &&
        typeof window !== 'undefined' &&
        window.location.hostname.endsWith('.a.run.app')
      ) {
        window.location.replace(
          `${AUTHORIZED_CLOUD_RUN_ORIGIN}${window.location.pathname}${window.location.search}${window.location.hash}`
        );
        return;
      }
      if (
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment') &&
        typeof window !== 'undefined' &&
        window.self === window.top
      ) {
        try {
          sessionStorage.setItem(PENDING_AUTH_METHOD_KEY, 'google');
        } catch {
          // ignore
        }
        await signInWithRedirect(auth, googleAuthProvider);
        return;
      }
      const mapped = mapFirebaseAuthError(err, 'google');
      setAuthErrorMethod('google');
      setAuthError(mapped);
    }
  }, [syncMe]);

  const signInWithMicrosoft = useCallback(
    async (loginHint?: string) => {
      setAuthError(null);
      setAuthErrorMethod(null);
      const provider = createMicrosoftAuthProvider(
        microsoftTenantId,
        loginHint
      );
      try {
        const cred = await signInWithPopup(auth, provider);
        await syncMe(cred.user);
        setAuthModalMode(null);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (
          code === 'auth/unauthorized-domain' &&
          typeof window !== 'undefined' &&
          window.location.hostname.endsWith('.a.run.app')
        ) {
          window.location.replace(
            `${AUTHORIZED_CLOUD_RUN_ORIGIN}${window.location.pathname}${window.location.search}${window.location.hash}`
          );
          return;
        }
        if (
          (code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment') &&
          typeof window !== 'undefined' &&
          window.self === window.top
        ) {
          try {
            sessionStorage.setItem(PENDING_AUTH_METHOD_KEY, 'microsoft');
          } catch {
            // ignore
          }
          await signInWithRedirect(auth, provider);
          return;
        }
        const mapped = mapFirebaseAuthError(err, 'microsoft');
        setAuthErrorMethod('microsoft');
        setAuthError(mapped);
        throw new Error(mapped);
      }
    },
    [microsoftTenantId, syncMe]
  );

  const registerWithEmail = useCallback(
    async ({
      email,
      password,
      fullName,
      studentOrStaffId,
      faculty,
    }: RegisterWithEmailInput) => {
      setAuthError(null);
      setAuthErrorMethod(null);
      if (!emailPasswordEnabled) {
        const msg =
          'ยังไม่ได้เปิดใช้งานการสมัครสมาชิกด้วยอีเมลและรหัสผ่าน (Email/Password) ใน Firebase กรุณาเข้าสู่ระบบด้วย Microsoft แทน';
        setAuthErrorMethod('email');
        setAuthError(msg);
        throw new Error(msg);
      }
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = fullName.trim();
      try {
        const cred = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          password
        );
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        const token = await cred.user.getIdToken(true);
        // Ensure PostgreSQL profile exists first, then save registration details
        const meRes = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!meRes.ok) {
          const err = await meRes.json().catch(() => ({}));
          throw new Error(err.error || 'ไม่สามารถสร้างโปรไฟล์ผู้ใช้ได้');
        }

        const isUtccDomain =
          cleanEmail.endsWith('@live4.utcc.ac.th') ||
          cleanEmail.endsWith('@utcc.ac.th');

        await fetch('/api/auth/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            fullName: cleanName || cleanEmail.split('@')[0],
            studentOrStaffId: studentOrStaffId?.trim() || '',
            faculty: faculty?.trim() || '',
            accountType: isUtccDomain ? 'student' : 'external',
          }),
        });

        await syncMe(cred.user);
        setAuthModalMode(null);
      } catch (err) {
        if (
          typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          (err as { code?: unknown }).code === 'auth/operation-not-allowed'
        ) {
          setEmailPasswordEnabled(false);
        }
        const mapped = mapFirebaseAuthError(err, 'email');
        setAuthErrorMethod('email');
        setAuthError(mapped);
        throw new Error(mapped);
      }
    },
    [emailPasswordEnabled, syncMe]
  );

  const signInWithEmail = useCallback(
    async ({ email, password }: SignInWithEmailInput) => {
      setAuthError(null);
      setAuthErrorMethod(null);
      try {
        const cred = await signInWithEmailAndPassword(
          auth,
          email.trim().toLowerCase(),
          password
        );
        await syncMe(cred.user);
        setAuthModalMode(null);
      } catch (err) {
        if (
          typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          (err as { code?: unknown }).code === 'auth/operation-not-allowed'
        ) {
          setEmailPasswordEnabled(false);
        }
        const mapped = mapFirebaseAuthError(err, 'email');
        setAuthErrorMethod('email');
        setAuthError(mapped);
        throw new Error(mapped);
      }
    },
    [syncMe]
  );

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setProfile(null);
    setRoles([]);
    setRoleDetails([]);
    setUnreadNotifications(0);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthErrorMethod(null);
  }, []);

  const refreshSession = useCallback(async () => {
    await syncMe(auth.currentUser);
  }, [syncMe]);

  const hasAnyRole = useCallback(
    (allowed: RoleCode[]) => roles.some((r) => allowed.includes(r)),
    [roles]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        roles,
        roleDetails,
        unreadNotifications,
        policies,
        microsoftTenantId,
        emailPasswordEnabled,
        authorizedAppUrl,
        loading,
        authError,
        authErrorMethod,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        clearAuthError,
        signInWithGoogle,
        signInWithMicrosoft,
        registerWithEmail,
        signInWithEmail,
        signOut,
        refreshSession,
        apiFetch,
        hasAnyRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
