import React, { useState } from 'react';
import { motion } from 'motion/react';
import type { AppPublicConfig, AuthUser } from '../../shared/types';
import { ApiError, apiRequest, setStoredSessionToken } from '../lib/api';
import { Icons, RahhalaBookMark } from './Icons';

export function GuestMajalisJoin({
  config,
  roomId,
  onAuthenticated,
  onOpenThemeModal,
}: {
  config: AppPublicConfig;
  roomId: string;
  onAuthenticated: (user: AuthUser) => void;
  onOpenThemeModal: () => void;
}) {
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{
        user: AuthUser;
        sessionToken?: string;
        room: { id: string; title: string };
      }>('/api/majalis/guest-session', {
        method: 'POST',
        body: { roomId, displayName: displayName.trim() },
        skipUnauthorizedHandler: true,
      });
      setStoredSessionToken(res.sessionToken ?? null);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر دخول المجلس كضيف');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center px-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md mx-auto"
      >
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center border border-[var(--divider)]">
              <RahhalaBookMark className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-[var(--accent)] leading-tight">
                {config.brandName}
              </h1>
              {config.institutionSubtitle && (
                <p className="text-xs text-[var(--text-secondary)]">{config.institutionSubtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenThemeModal}
            aria-label="تغيير المظهر"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-primary)] flex items-center justify-center hover:border-[var(--accent)]"
          >
            <Icons.Palette className="w-5 h-5" />
          </button>
        </div>

        <div className="rahhala-card p-6">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mb-4">
            <Icons.Video className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-extrabold text-[var(--text-primary)]">دخول مجلس كضيف</h2>
          <p className="text-sm text-[var(--text-secondary)] leading-7 mt-2">
            اكتب اسمك كما تريد أن يظهر للمضيف. سيطلب المجلس موافقة المضيف قبل الدخول، وتنتهي صلاحية دخول الضيف تلقائيًا.
          </p>

          <form onSubmit={submit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="guest-display-name" className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5">
                الاسم داخل المجلس
              </label>
              <input
                id="guest-display-name"
                name="displayName"
                type="text"
                required
                minLength={2}
                maxLength={40}
                autoComplete="name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="مثال: أحمد محمد"
                className="rahhala-input w-full px-3.5 py-2.5"
              />
            </div>

            {error && (
              <div role="alert" className="p-3.5 rounded-xl bg-[var(--error-soft)] border border-[var(--error)]/30 text-[var(--error)] text-sm font-medium flex items-start gap-2.5">
                <Icons.AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || displayName.trim().length < 2}
              className="w-full min-h-[46px] rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-sm hover:bg-[var(--accent-hi)] transition-colors disabled:opacity-60"
            >
              {busy ? 'جاري تجهيز الدخول…' : 'طلب الدخول'}
            </button>
          </form>

          <p className="mt-4 text-xs text-[var(--text-secondary)] leading-6">
            لا يحتاج الضيف إلى حساب، لكن الوصول يقتصر على هذا المجلس فقط ويمكن للمضيف قبوله أو رفضه أو إزالته.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
