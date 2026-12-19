import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ConversationSummary } from '../../shared/types';
import { apiRequest } from '../lib/api';
import { formatClockTime, getDayKey } from '../lib/formatters';
import { Icons } from './Icons';
import { Avatar } from './UI';
import type { ActiveThread } from './ConversationsChatView';

function formatListTime(ts: number): string {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (getDayKey(ts) === getDayKey(now.getTime())) return formatClockTime(ts);
  if (getDayKey(ts) === getDayKey(yesterday.getTime())) return 'أمس';
  return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' }).format(new Date(ts));
}

function Row({
  title,
  subtitle,
  time,
  unreadCount,
  avatar,
  onClick,
}: {
  title: string;
  subtitle: string;
  time?: string;
  unreadCount?: number;
  avatar: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-h-[68px] px-3 sm:px-4 rounded-xl flex items-center gap-3 text-right transition-colors hover:brightness-95 dark:hover:brightness-110"
      style={{
        background: 'color-mix(in srgb, var(--accent) 18%, var(--bg-card))',
        color: 'var(--text-primary)',
      }}
    >
      {avatar}
      <span className="flex-1 min-w-0">
        <span className="block truncate text-sm font-bold">{title}</span>
        <span className="mt-1 block truncate text-xs text-[var(--text-secondary)]">
          {subtitle || 'لا توجد رسائل بعد'}
        </span>
      </span>
      <span className="shrink-0 flex flex-col items-end gap-1.5">
        {time ? (
          <span className="text-[11px] text-[var(--text-secondary)] whitespace-nowrap">{time}</span>
        ) : (
          <span className="h-4" aria-hidden="true" />
        )}
        {unreadCount ? (
          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : (
          <Icons.ChevronLeft className="w-4 h-4 text-[var(--text-secondary)]/60" />
        )}
      </span>
    </button>
  );
}

export function PrivateConversationsHome({
  onOpenThread,
  onToast,
}: {
  onOpenThread: (thread: ActiveThread) => void;
  onToast: (text: string, error?: boolean) => void;
}) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ conversations: ConversationSummary[] }>('/api/chat/conversations');
      setConversations(res.conversations);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر تحميل الدردشات الخاصة';
      setError(message);
      if (quiet) onToast(message, true);
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    return [...conversations].sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0));
  }, [conversations]);

  return (
    <div className="h-full min-h-0 overflow-y-auto px-3 sm:px-4 py-4">
      {error && (
        <div role="alert" className="mb-3 p-3 rounded-xl bg-[var(--error-soft)] border border-[var(--error)]/30 text-sm text-[var(--error)]">
          {error}
          <button type="button" className="underline mr-2" onClick={() => void load()}>
            إعادة المحاولة
          </button>
        </div>
      )}

      <div className="space-y-3">
        {loading && rows.length === 0
          ? [1, 2, 3].map((item) => (
              <div key={item} className="h-[68px] rounded-xl bg-[var(--accent-soft)] animate-pulse" />
            ))
          : rows.map((conversation) => (
              <Row
                key={conversation.id}
                title={conversation.title}
                subtitle={conversation.lastMessagePreview}
                time={conversation.lastMessageAt ? formatListTime(conversation.lastMessageAt) : undefined}
                unreadCount={conversation.unreadCount}
                avatar={
                  conversation.kind === 'dm' ? (
                    <Avatar name={conversation.peer?.displayName || conversation.title} assetId={conversation.peer?.avatarAssetId} size="md" />
                  ) : (
                    <span className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--divider)]">
                      <Icons.Users className="w-5 h-5" />
                    </span>
                  )
                }
                onClick={() => onOpenThread({ kind: 'conversation', conversationId: conversation.id })}
              />
            ))}

      </div>

      {!loading && rows.length === 0 && !error && (
        <div className="mt-6 p-6 rounded-xl text-center text-sm text-[var(--text-secondary)] border border-[var(--divider)]/60 bg-[var(--bg-card)]/55">
          لا توجد دردشات خاصة بعد.
        </div>
      )}
    </div>
  );
}
