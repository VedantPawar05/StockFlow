'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthService, DataService } from '@/lib/storage';
import { useToast } from '@/components/ui/Toast';

type AuthMode = 'signin' | 'signup' | 'forgot' | 'reset';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const redirectPath = searchParams.get('redirect');
  const safeRedirect =
    redirectPath && redirectPath.startsWith('/') && !redirectPath.startsWith('//')
      ? redirectPath
      : '/dashboard';

  useEffect(() => {
    const verifyToken = searchParams.get('verifyToken');
    const urlResetToken = searchParams.get('resetToken');
    const urlInviteToken = searchParams.get('inviteToken');

    if (urlInviteToken) {
      setInviteToken(urlInviteToken);
      setInfoMsg(
        'You have a workspace team invitation. Sign in with an unassigned account or Create Account to join the team.'
      );
      setMode('signup');

      // If already signed in without a workspace, auto-accept the invite token
      fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
        .then(async (res) => {
          if (!res.ok) return;
          const ctx = await res.json().catch(() => null);
          if (ctx?.userId && !ctx?.company) {
            await DataService.acceptTeamInvite(urlInviteToken);
            showToast('Joined team workspace.');
            router.replace('/dashboard');
            router.refresh();
          }
        })
        .catch(() => {
          // Remain on login page so user can sign in or register
        });
    }

    if (urlResetToken) {
      setResetToken(urlResetToken);
      setMode('reset');
    }

    if (verifyToken) {
      setLoading(true);
      AuthService.verifyEmail(verifyToken)
        .then(() => {
          setInfoMsg('Email verified successfully. You can now sign in to StockFlow.');
          showToast('Email verified.');
          router.replace('/login');
        })
        .catch((err: unknown) => {
          setErrorMsg(err instanceof Error ? err.message : 'Email verification failed.');
        })
        .finally(() => {
          setLoading(false);
        });
    }
  }, [searchParams, router, showToast]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (mode === 'forgot') {
      if (!email.trim()) {
        setErrorMsg('Please enter your account email.');
        return;
      }
      setLoading(true);
      try {
        const res = await AuthService.forgotPassword(email.trim());
        setInfoMsg(res.message);
        setMode('signin');
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to request password reset.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'reset') {
      if (!resetToken.trim()) {
        setErrorMsg('Reset token is missing.');
        return;
      }
      if (password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const res = await AuthService.resetPassword(resetToken.trim(), password);
        setInfoMsg(res.message);
        setPassword('');
        setConfirmPassword('');
        setMode('signin');
        router.replace('/login');
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to reset password.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setErrorMsg('Email and password are required.');
      return;
    }

    if (mode === 'signup') {
      if (password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        await AuthService.login(email.trim(), password);
        if (inviteToken) {
          try {
            await DataService.acceptTeamInvite(inviteToken);
            showToast('Signed in and joined team workspace.');
          } catch (invErr: unknown) {
            setErrorMsg(
              invErr instanceof Error
                ? invErr.message
                : 'Signed in, but could not accept team invitation.'
            );
            return;
          }
        } else {
          showToast('Signed in to StockFlow.');
        }
        router.push(safeRedirect);
        router.refresh();
      } else {
        const res = await AuthService.register(
          fullName.trim(),
          email.trim(),
          password,
          inviteToken || undefined
        );
        if (res.requiresEmailVerification) {
          setInfoMsg(
            res.message || 'Account created. Check your email inbox to verify your address.'
          );
          setMode('signin');
        } else {
          showToast(
            inviteToken
              ? 'Account created and joined team workspace.'
              : 'Account created. Complete company setup next.'
          );
          router.push(safeRedirect);
          router.refresh();
        }
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-light-surface flex items-center justify-center p-gutter-md">
      <div className="w-full max-w-md bg-light-surface-container-lowest border border-border-strong rounded p-gutter-xl flex flex-col gap-gutter-lg">
        {/* Brand Header */}
        <div className="flex items-center gap-gutter-sm border-b border-border-subtle pb-gutter-md">
          <div className="w-10 h-10 rounded bg-light-primary flex items-center justify-center shrink-0">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="3" width="8" height="8" rx="1" fill="#FFFFFF" />
              <rect x="13" y="3" width="8" height="8" rx="1" fill="#FFA997" />
              <rect x="3" y="13" width="8" height="8" rx="1" fill="#FFA997" />
              <rect x="13" y="13" width="8" height="8" rx="1" fill="#FFFFFF" />
            </svg>
          </div>
          <div>
            <h1 className="font-headline text-headline-md text-light-on-surface leading-none">
              StockFlow
            </h1>
            <p className="font-label text-label-sm uppercase text-light-on-surface-variant mt-gutter-xs">
              Industrial Inventory &amp; GST Billing
            </p>
          </div>
        </div>

        {(mode === 'signin' || mode === 'signup') && (
          <div className="grid grid-cols-2 gap-gutter-xs bg-light-surface-container-low p-gutter-xs rounded border border-border-subtle">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg('');
              }}
              className={`py-gutter-xs rounded font-label text-label-md transition-colors ${
                mode === 'signin'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg('');
              }}
              className={`py-gutter-xs rounded font-label text-label-md transition-colors ${
                mode === 'signup'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {mode === 'forgot' && (
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-light-on-surface">Reset Password</h2>
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg('');
              }}
              className="font-label text-label-md text-light-primary hover:underline"
            >
              Back to Sign In
            </button>
          </div>
        )}

        {mode === 'reset' && (
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-light-on-surface">Set New Password</h2>
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg('');
              }}
              className="font-label text-label-md text-light-primary hover:underline"
            >
              Back to Sign In
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="p-gutter-sm rounded bg-danger-container text-on-danger-container font-body text-body-sm flex items-start gap-gutter-xs">
            <span className="material-symbols-outlined text-title-sm shrink-0 mt-0.5">error</span>
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-gutter-sm rounded bg-success-container text-on-success-container font-body text-body-sm flex items-start gap-gutter-xs">
            <span className="material-symbols-outlined text-title-sm shrink-0 mt-0.5">
              check_circle
            </span>
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          {mode === 'signup' && (
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="login-fullname"
                className="font-label text-label-md text-light-on-surface"
              >
                Full Name
              </label>
              <input
                id="login-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Owner or Authorized User Name"
                className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>
          )}

          {(mode === 'signin' || mode === 'signup' || mode === 'forgot') && (
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="login-email"
                className="font-label text-label-md text-light-on-surface"
              >
                Work Email *
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.in"
                className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>
          )}

          {(mode === 'signin' || mode === 'signup' || mode === 'reset') && (
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="font-label text-label-md text-light-on-surface"
                >
                  {mode === 'reset' ? 'New Password *' : 'Password *'}
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className="font-label text-label-sm text-light-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signin' ? 'Enter password' : 'Min. 8 characters'}
                className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>
          )}

          {(mode === 'signup' || mode === 'reset') && (
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="login-confirm-password"
                className="font-label text-label-md text-light-on-surface"
              >
                Confirm Password *
              </label>
              <input
                id="login-confirm-password"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-gutter-xs inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded border border-light-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
          >
            <span>
              {loading
                ? 'Please wait...'
                : mode === 'signin'
                ? 'Sign In to StockFlow'
                : mode === 'signup'
                ? 'Create Company Account'
                : mode === 'forgot'
                ? 'Send Password Reset Link'
                : 'Update Password'}
            </span>
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_forward
            </span>
          </button>
        </form>

        <footer className="pt-gutter-md border-t border-border-subtle flex items-center justify-between font-label text-label-sm text-light-on-surface-variant">
          <Link href="/" className="text-light-primary hover:underline">
            &larr; StockFlow Overview
          </Link>
          <span>PostgreSQL · Standalone Auth</span>
        </footer>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-light-surface" />}>
      <LoginContent />
    </Suspense>
  );
}
