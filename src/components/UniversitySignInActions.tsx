import React from 'react';
import { useAuth } from '../context/AuthContext';

interface UniversitySignInActionsProps {
  layout?: 'column' | 'row';
  onActionStart?: () => void;
  className?: string;
}

const MicrosoftLogo: React.FC<{ className?: string }> = ({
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

const GoogleLogo: React.FC<{ className?: string }> = ({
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

export const UniversitySignInActions: React.FC<UniversitySignInActionsProps> = ({
  layout = 'column',
  onActionStart,
  className = '',
}) => {
  const { signInWithGoogle, signInWithMicrosoft } = useAuth();

  return (
    <div
      className={`flex ${
        layout === 'row'
          ? 'flex-wrap items-center justify-center gap-2.5'
          : 'flex-col gap-2.5'
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => {
          onActionStart?.();
          void signInWithMicrosoft().catch(() => {});
        }}
        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#1F2937] dark:text-[#FFFFFF] bg-[#FFFFFF] dark:bg-white/[0.12] border border-[#00B5E2]/40 dark:border-[#00B5E2]/45 rounded-full hover:bg-[#E6F8FD] dark:hover:bg-white/[0.18] hover:scale-[1.01] active:scale-[0.98] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <MicrosoftLogo />
        <span>เข้าสู่ระบบด้วย Microsoft</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onActionStart?.();
          void signInWithGoogle();
        }}
        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] aurora-pill-cta rounded-full hover:scale-[1.01] active:scale-[0.98] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <span className="inline-flex items-center justify-center bg-white rounded-full p-0.5">
          <GoogleLogo className="w-3.5 h-3.5" />
        </span>
        <span>เข้าสู่ระบบด้วย Gmail</span>
      </button>
    </div>
  );
};
