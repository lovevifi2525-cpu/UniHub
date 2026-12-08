import React, { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { type AuthMethod, useAuth } from '../context/AuthContext';

const MicrosoftIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4 shrink-0',
}) => (
  <svg
    viewBox="0 0 21 21"
    aria-hidden="true"
    className={className}
    fill="none"
  >
    <rect x="1" y="1" width="9" height="9" fill="#F25022" />
    <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
    <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
    <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
  </svg>
);

const GoogleIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4 shrink-0',
}) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <path
      fill="#EA4335"
      d="M12 5.04c1.64 0 3.11.56 4.27 1.66l3.2-3.2C17.53 1.7 14.96.6 12 .6 7.42.6 3.47 3.23 1.56 7.06l3.73 2.9C6.17 7.16 8.84 5.04 12 5.04z"
    />
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.7 2.87c2.16-1.99 3.72-4.92 3.72-8.69z"
    />
    <path
      fill="#FBBC05"
      d="M5.29 14.04A7.19 7.19 0 0 1 4.92 12c0-.71.13-1.4.37-2.04l-3.73-2.9A11.4 11.4 0 0 0 .6 12c0 1.84.44 3.58 1.22 5.12l3.47-3.08z"
    />
    <path
      fill="#34A853"
      d="M12 23.4c3.24 0 5.95-1.07 7.93-2.9l-3.7-2.87c-1.08.73-2.47 1.16-4.23 1.16-3.16 0-5.83-2.12-6.71-4.97l-3.47 3.08C3.7 20.77 7.56 23.4 12 23.4z"
    />
  </svg>
);

function getErrorHeading(method: AuthMethod | null): string {
  switch (method) {
    case 'microsoft':
      return 'ข้อผิดพลาดจากการเข้าสู่ระบบด้วย Microsoft';
    case 'google':
      return 'ข้อผิดพลาดจากการเข้าสู่ระบบด้วย Gmail';
    case 'email':
      return 'ข้อผิดพลาดจากวิธีอีเมลและรหัสผ่าน';
    default:
      return 'ไม่สามารถดำเนินการได้';
  }
}

export const AuthModal: React.FC = () => {
  const {
    authModalMode,
    authError,
    authErrorMethod,
    closeAuthModal,
    signInWithMicrosoft,
    signInWithGoogle,
  } = useAuth();

  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localErrorMethod, setLocalErrorMethod] = useState<AuthMethod | null>(
    null
  );

  useEffect(() => {
    if (authModalMode) {
      setLocalError(null);
      setLocalErrorMethod(null);
    }
  }, [authModalMode]);

  if (!authModalMode) return null;

  const activeError = localError || authError;
  const activeErrorMethod = localError ? localErrorMethod : authErrorMethod;

  const handleMicrosoftContinue = async () => {
    setLocalError(null);
    setLocalErrorMethod(null);
    setSubmitting(true);
    try {
      await signInWithMicrosoft();
    } catch (err) {
      setLocalErrorMethod('microsoft');
      setLocalError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถเข้าสู่ระบบด้วยบัญชี Microsoft ได้'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleContinue = async () => {
    setLocalError(null);
    setLocalErrorMethod(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-sm max-h-[calc(100dvh-2rem)] flex flex-col bg-[#FFFFFF] dark:bg-[#25277A] backdrop-blur-2xl border border-[#00B5E2]/35 dark:border-[#00B5E2]/40 rounded-3xl overflow-hidden shadow-2xl my-auto">
        <div className="px-6 py-4 border-b border-[#00B5E2]/25 dark:border-white/[0.14] flex items-center justify-between shrink-0">
          <h2 className="text-sm font-semibold text-[#2E3192] dark:text-[#FFFFFF]">
            เข้าสู่ระบบ
          </h2>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 text-[#1F2937]/70 dark:text-white/80 hover:text-[#2E3192] dark:hover:text-[#FFFFFF] rounded-xl cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-3 overflow-y-auto">
          {activeError && (
            <div className="p-3.5 rounded-2xl border bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-500/40 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-300" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {getErrorHeading(activeErrorMethod)}
                </p>
                <p className="leading-relaxed">{activeError}</p>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleMicrosoftContinue}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-xs font-semibold text-[#1F2937] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.12] border border-[#00B5E2]/45 rounded-full hover:bg-[#E6F8FD] dark:hover:bg-white/[0.18] transition-all disabled:opacity-60 cursor-pointer"
          >
            <MicrosoftIcon />
            <span>เข้าสู่ระบบด้วย Microsoft</span>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleContinue}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full hover:scale-[1.01] active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
          >
            <span className="inline-flex items-center justify-center bg-white rounded-full p-0.5">
              <GoogleIcon className="w-3.5 h-3.5" />
            </span>
            <span>เข้าสู่ระบบด้วย Gmail</span>
          </button>
        </div>
      </div>
    </div>
  );
};
