import React, { useCallback, useEffect, useState } from 'react';
import type { AuthUser, ChatFontSize, ChatWallpaperId, ConversationSummary, DisappearingHours, GroupChatSettings, UserChatSettings } from '../../shared/types';
import { ApiError, apiRequest, getAuthRequestHeaders } from '../lib/api';
import { Icons } from './Icons';

const WALLPAPERS: ChatWallpaperId[] = ['default', 'islamic-geo', 'midnight', 'warm-parchment', 'emerald'];
const WALLPAPER_LABELS: Record<ChatWallpaperId, string> = {
  default: 'الافتراضي',
  'islamic-geo': 'هندسي',
  midnight: 'ليلي',
  'warm-parchment': 'ورقي',
  emerald: 'زمردي',
};

const FONT_SIZES: ChatFontSize[] = ['small', 'medium', 'large'];
const FONT_LABELS: Record<ChatFontSize, string> = {
  small: 'صغير',
  medium: 'متوسط',
  large: 'كبير',
};

const DISAPPEARING_LABELS: Record<DisappearingHours, string> = {
  0: 'متوقف',
  24: '24 ساعة',
  168: '7 أيام',
  720: '30 يومًا',
};

type ChatSettingsPayload = {
  userSettings: UserChatSettings;
  groupSettings: GroupChatSettings;
};

type ChatGroupPreference = {
  id: string;
  name: string;
  community_name: string;
  status: string | null;
  role: string | null;
  muted: number;
  archived: number;
};

function Toggle({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full relative transition-colors ${checked ? 'bg-[var(--accent)]' : 'bg-[var(--bg-surface)] border border-[var(--divider)]'} disabled:opacity-50`}
    >
      <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-all ${checked ? 'right-1' : 'right-6'}`} />
    </button>
  );
}

function SettingRow({
  title,
  description,
  control,
}: {
  title: string;
  description: string;
  control: React.ReactNode;
}) {
  return (
    <div className="min-h-[58px] px-3 py-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-card)] flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-[var(--text-primary)]">{title}</p>
        <p className="text-[11px] text-[var(--text-secondary)] leading-5 mt-0.5">{description}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

export function ChatSettingsHome({ user, onToast }: { user: AuthUser; onToast: (text: string, error?: boolean) => void }) {
  const [payload, setPayload] = useState<ChatSettingsPayload | null>(null);
  const [chatGroups, setChatGroups] = useState<ChatGroupPreference[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState('');
  const [conversationDraft, setConversationDraft] = useState({ title: '', description: '' });
  const [groupInfoDraft, setGroupInfoDraft] = useState({ groupName: '', groupDescription: '', groupRules: '' });
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [settings, groupsRes, conversationsRes] = await Promise.all([
        apiRequest<ChatSettingsPayload>('/api/chat/settings'),
        apiRequest<{ groups: ChatGroupPreference[] }>('/api/groups'),
        apiRequest<{ conversations: ConversationSummary[] }>('/api/chat/conversations'),
      ]);
      setPayload(settings);
      setGroupInfoDraft({
        groupName: settings.groupSettings.groupName,
        groupDescription: settings.groupSettings.groupDescription,
        groupRules: settings.groupSettings.groupRules,
      });
      const approvedGroups = groupsRes.groups.filter((group) => group.status === 'approved');
      setChatGroups(approvedGroups);
      setSelectedGroupId((current) =>
        approvedGroups.some((group) => group.id === current) ? current : approvedGroups[0]?.id ?? ''
      );
      setConversations(conversationsRes.conversations);
      setSelectedConversationId((current) => {
        const next = conversationsRes.conversations.some((conversation) => conversation.id === current)
          ? current
          : conversationsRes.conversations[0]?.id ?? '';
        const selected = conversationsRes.conversations.find((conversation) => conversation.id === next);
        setConversationDraft({ title: selected?.title ?? '', description: selected?.description ?? '' });
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل إعدادات المحادثات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateUserSettings = async (patch: Partial<UserChatSettings>) => {
    if (!payload) return;
    setPayload({ ...payload, userSettings: { ...payload.userSettings, ...patch } });
    try {
      const res = await apiRequest<{ userSettings: UserChatSettings }>('/api/chat/settings/me', {
        method: 'PUT',
        body: patch,
      });
      setPayload((current) => current && { ...current, userSettings: res.userSettings });
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حفظ الإعداد', true);
      void load();
    }
  };

  const updateSelectedGroup = async (patch: { muted?: boolean; archived?: boolean }) => {
    if (!selectedGroupId) return;
    setChatGroups((current) =>
      current.map((group) =>
        group.id === selectedGroupId
          ? {
              ...group,
              muted: patch.muted === undefined ? group.muted : Number(patch.muted),
              archived: patch.archived === undefined ? group.archived : Number(patch.archived),
            }
          : group
      )
    );
    try {
      await apiRequest(`/api/groups/${encodeURIComponent(selectedGroupId)}/preferences`, {
        method: 'PATCH',
        body: patch,
      });
      onToast('تم حفظ إعدادات الجروب');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حفظ إعدادات الجروب', true);
      void load();
    }
  };

  const saveCommunityInfo = async () => {
    const groupName = groupInfoDraft.groupName.trim();
    if (groupName.length < 2) {
      onToast('اكتب اسم مجتمع من حرفين على الأقل', true);
      return;
    }
    setBusyAction('community-info');
    try {
      await updateBatchSettings({
        groupName,
        groupDescription: groupInfoDraft.groupDescription.trim(),
        groupRules: groupInfoDraft.groupRules.trim(),
      });
    } finally {
      setBusyAction('');
    }
  };

  const selectConversation = (conversationId: string) => {
    setSelectedConversationId(conversationId);
    const selected = conversations.find((conversation) => conversation.id === conversationId);
    setConversationDraft({ title: selected?.title ?? '', description: selected?.description ?? '' });
  };

  const updateSelectedConversation = async (patch: Partial<Pick<ConversationSummary, 'title' | 'description' | 'onlyAdminsSend' | 'disappearingHours'>>) => {
    if (!selectedConversationId) return;
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === selectedConversationId ? { ...conversation, ...patch } : conversation
      )
    );
    try {
      const res = await apiRequest<{ conversation: ConversationSummary }>(`/api/chat/conversations/${encodeURIComponent(selectedConversationId)}`, {
        method: 'PATCH',
        body: patch,
      });
      setConversations((current) =>
        current.map((conversation) => conversation.id === res.conversation.id ? res.conversation : conversation)
      );
      onToast('تم حفظ إعدادات المحادثة');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حفظ إعدادات المحادثة', true);
      void load();
    }
  };

  const saveSelectedConversationInfo = async () => {
    const title = conversationDraft.title.trim();
    if (title.length < 2) {
      onToast('اكتب اسم المجموعة من حرفين على الأقل', true);
      return;
    }
    await updateSelectedConversation({ title, description: conversationDraft.description.trim() });
  };

  const toggleSelectedConversationMute = async (muted: boolean) => {
    if (!selectedConversationId) return;
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === selectedConversationId ? { ...conversation, mutedNotifications: muted } : conversation
      )
    );
    try {
      await apiRequest(`/api/chat/conversations/${encodeURIComponent(selectedConversationId)}/mute`, {
        method: 'POST',
        body: { muted },
      });
      onToast(muted ? 'تم كتم إشعارات المحادثة' : 'تم تفعيل إشعارات المحادثة');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تحديث الإشعارات', true);
      void load();
    }
  };

  const updateBatchSettings = async (patch: Partial<GroupChatSettings>) => {
    if (!payload) return;
    setPayload({ ...payload, groupSettings: { ...payload.groupSettings, ...patch } });
    try {
      const res = await apiRequest<{ groupSettings: GroupChatSettings }>('/api/chat/settings/group', {
        method: 'PATCH',
        body: patch,
      });
      setPayload((current) => current && { ...current, groupSettings: res.groupSettings });
      onToast('تم حفظ إعدادات المجتمع');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حفظ إعدادات المجتمع', true);
      void load();
    }
  };

  const exportGeneral = async () => {
    setBusyAction('export');
    try {
      const res = await fetch('/api/chat/channels/general/export', {
        credentials: 'include',
        headers: getAuthRequestHeaders(),
      });
      if (!res.ok) throw new ApiError('تعذر تصدير الدردشة العامة', res.status);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'rahhala-general-chat.txt';
      link.click();
      URL.revokeObjectURL(url);
      onToast('تم تجهيز ملف الدردشة العامة');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذر تصدير الدردشة العامة', true);
    } finally {
      setBusyAction('');
    }
  };

  const clearGeneralForMe = async () => {
    setBusyAction('clear');
    try {
      await apiRequest('/api/chat/channels/general/mine', { method: 'DELETE' });
      onToast('تم مسح الدردشة العامة من شاشتك فقط');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذر مسح الدردشة', true);
    } finally {
      setBusyAction('');
    }
  };

  if (loading && !payload) {
    return <div className="h-full min-h-0 flex items-center justify-center text-sm text-[var(--text-secondary)]">جارٍ تحميل الإعدادات...</div>;
  }

  if (!payload) {
    return (
      <div className="h-full min-h-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
        <p className="text-sm text-[var(--error)]">{error || 'تعذر تحميل الإعدادات'}</p>
        <button type="button" className="rahhala-btn-secondary" onClick={() => void load()}>إعادة المحاولة</button>
      </div>
    );
  }

  const selectedGroup = chatGroups.find((group) => group.id === selectedGroupId) ?? null;
  const selectedConversation = conversations.find((conversation) => conversation.id === selectedConversationId) ?? null;
  const canEditSelectedConversation = Boolean(
    selectedConversation && (selectedConversation.kind === 'dm' || selectedConversation.myRole === 'admin')
  );

  return (
    <div className="h-full min-h-0 overflow-y-auto p-3 sm:p-4 space-y-4">
      <div className="rahhala-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[var(--text-primary)]">إعدادات المحادثات</h2>
            <p className="text-xs text-[var(--text-secondary)] leading-6 mt-1">
              تفضيلاتك الشخصية، وإعدادات مجتمع الدفعة المتاحة لدورك الحالي.
            </p>
          </div>
          <button
            type="button"
            aria-label="تحديث الإعدادات"
            onClick={() => void load()}
            className="min-w-[44px] min-h-[44px] rounded-full bg-[var(--bg-surface)] border border-[var(--divider)] flex items-center justify-center text-[var(--text-primary)]"
          >
            <Icons.Refresh className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-extrabold text-[var(--text-primary)] px-1">تفضيلاتك</h3>
        <SettingRow
          title="خلفية الدردشة"
          description="تغيّر خلفية منطقة الرسائل على هذا الجهاز."
          control={
            <div className="flex items-center gap-2">
              {WALLPAPERS.map((wallpaper) => (
                <button
                  key={wallpaper}
                  type="button"
                  title={WALLPAPER_LABELS[wallpaper]}
                  onClick={() => void updateUserSettings({ wallpaper })}
                  className={`w-8 h-8 rounded-full border-2 chat-wallpaper-${wallpaper} ${payload.userSettings.wallpaper === wallpaper ? 'border-[var(--accent)]' : 'border-[var(--divider)]'}`}
                />
              ))}
            </div>
          }
        />
        <SettingRow
          title="خط المحادثة"
          description="اختر شكل الخط داخل الرسائل."
          control={
            <select
              aria-label="خط المحادثة"
              value={payload.userSettings.fontSize}
              onChange={(event) => void updateUserSettings({ fontSize: event.target.value as ChatFontSize })}
              className="rahhala-input !w-auto !min-h-[40px] text-xs"
            >
              {FONT_SIZES.map((font) => <option key={font} value={font}>{FONT_LABELS[font]}</option>)}
            </select>
          }
        />
        <SettingRow
          title="إيصالات القراءة"
          description="إظهار مؤشر القراءة في الدردشات الخاصة."
          control={<Toggle label="إيصالات القراءة" checked={payload.userSettings.readReceiptsEnabled} onChange={(value) => void updateUserSettings({ readReceiptsEnabled: value })} />}
        />
        <SettingRow
          title="أصوات المحادثة"
          description="تشغيل صوت خفيف عند إرسال الرسائل أو استقبالها."
          control={<Toggle label="أصوات المحادثة" checked={payload.userSettings.chatSoundsEnabled} onChange={(value) => void updateUserSettings({ chatSoundsEnabled: value })} />}
        />
        <SettingRow
          title="Enter للإرسال"
          description="اضغط Enter لإرسال الرسالة بدلًا من إضافة سطر جديد."
          control={<Toggle label="Enter للإرسال" checked={payload.userSettings.enterToSend} onChange={(value) => void updateUserSettings({ enterToSend: value })} />}
        />
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-extrabold text-[var(--text-primary)] px-1">إعدادات الجروبات</h3>
        {selectedGroup ? (
          <>
            <SettingRow
              title="اختيار الجروب"
              description="اختر جروب مادة أو جروبًا مخصصًا لتعديل إعداداته على حسابك."
              control={
                <select
                  aria-label="اختيار الجروب"
                  value={selectedGroupId}
                  onChange={(event) => setSelectedGroupId(event.target.value)}
                  className="rahhala-input !w-auto !min-h-[40px] max-w-[220px] text-xs"
                >
                  {chatGroups.map((group) => (
                    <option key={group.id} value={group.id}>{group.community_name} · {group.name}</option>
                  ))}
                </select>
              }
            />
            <SettingRow
              title="كتم إشعارات الجروب"
              description={`يخص ${selectedGroup.community_name} · ${selectedGroup.name} على حسابك فقط.`}
              control={<Toggle label="كتم إشعارات الجروب" checked={Boolean(selectedGroup.muted)} onChange={(value) => void updateSelectedGroup({ muted: value })} />}
            />
            <SettingRow
              title="أرشفة الجروب"
              description="يخفي الجروب من قوائمك بدون حذف رسائله أو عضويتك."
              control={<Toggle label="أرشفة الجروب" checked={Boolean(selectedGroup.archived)} onChange={(value) => void updateSelectedGroup({ archived: value })} />}
            />
          </>
        ) : (
          <div className="p-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-card)] text-xs text-[var(--text-secondary)]">
            لا توجد جروبات متاحة لهذا الحساب.
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-extrabold text-[var(--text-primary)] px-1">إعدادات محادثة محددة</h3>
        {selectedConversation ? (
          <>
            <SettingRow
              title="اختيار المحادثة"
              description="اختر محادثة خاصة أو مجموعة مخصصة لتعديل إعداداتها."
              control={
                <select
                  aria-label="اختيار المحادثة"
                  value={selectedConversationId}
                  onChange={(event) => selectConversation(event.target.value)}
                  className="rahhala-input !w-auto !min-h-[40px] max-w-[220px] text-xs"
                >
                  {conversations.map((conversation) => (
                    <option key={conversation.id} value={conversation.id}>
                      {conversation.kind === 'group' ? 'مجموعة' : 'خاصة'} · {conversation.title}
                    </option>
                  ))}
                </select>
              }
            />
            <SettingRow
              title="كتم إشعارات المحادثة"
              description={`يخص ${selectedConversation.title} على حسابك فقط.`}
              control={<Toggle label="كتم إشعارات المحادثة" checked={selectedConversation.mutedNotifications} onChange={(value) => void toggleSelectedConversationMute(value)} />}
            />
            {canEditSelectedConversation && (
              <SettingRow
                title="الرسائل ذاتية الاختفاء"
                description="تحدد مدة بقاء الرسائل الجديدة في هذه المحادثة."
                control={
                  <select
                    aria-label="الرسائل ذاتية الاختفاء"
                    value={selectedConversation.disappearingHours}
                    onChange={(event) => void updateSelectedConversation({ disappearingHours: Number(event.target.value) as DisappearingHours })}
                    className="rahhala-input !w-auto !min-h-[40px] text-xs"
                  >
                    {Object.entries(DISAPPEARING_LABELS).map(([hours, label]) => (
                      <option key={hours} value={hours}>{label}</option>
                    ))}
                  </select>
                }
              />
            )}
            {selectedConversation.kind === 'group' && selectedConversation.myRole === 'admin' && (
              <>
                <div className="p-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-card)] space-y-3">
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">بيانات المجموعة المحددة</p>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-5 mt-0.5">اسم ووصف {selectedConversation.title}.</p>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-[var(--text-secondary)]">اسم المجموعة</span>
                    <input
                      aria-label="اسم المجموعة المحددة"
                      value={conversationDraft.title}
                      onChange={(event) => setConversationDraft((current) => ({ ...current, title: event.target.value }))}
                      maxLength={60}
                      className="rahhala-input w-full !min-h-[40px] text-sm"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-[var(--text-secondary)]">وصف المجموعة</span>
                    <textarea
                      aria-label="وصف المجموعة المحددة"
                      value={conversationDraft.description}
                      onChange={(event) => setConversationDraft((current) => ({ ...current, description: event.target.value }))}
                      maxLength={240}
                      rows={2}
                      className="rahhala-input w-full text-sm resize-none"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={conversationDraft.title.trim().length < 2}
                    onClick={() => void saveSelectedConversationInfo()}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-extrabold disabled:opacity-50"
                  >
                    حفظ بيانات المجموعة
                  </button>
                </div>
                <SettingRow
                  title="الإرسال للمشرفين فقط"
                  description="تقييد إرسال الرسائل والملفات لمشرفي هذه المجموعة فقط."
                  control={<Toggle label="الإرسال للمشرفين فقط" checked={selectedConversation.onlyAdminsSend} onChange={(value) => void updateSelectedConversation({ onlyAdminsSend: value })} />}
                />
              </>
            )}
          </>
        ) : (
          <div className="p-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-card)] text-xs text-[var(--text-secondary)]">
            لا توجد محادثات خاصة أو مجموعات مخصصة بعد.
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-extrabold text-[var(--text-primary)] px-1">إعدادات مجتمع الدفعة</h3>
        {user.role === 'owner' || user.role === 'admin' ? (
          <>
            <div className="p-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-card)] space-y-3">
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">بيانات مجتمع الدفعة</p>
                <p className="text-[11px] text-[var(--text-secondary)] leading-5 mt-0.5">الاسم والوصف والقوانين التي تظهر لأعضاء الدفعة.</p>
              </div>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">اسم المجتمع</span>
                <input
                  aria-label="اسم المجتمع"
                  value={groupInfoDraft.groupName}
                  onChange={(event) => setGroupInfoDraft((current) => ({ ...current, groupName: event.target.value }))}
                  maxLength={60}
                  className="rahhala-input w-full !min-h-[40px] text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">الوصف</span>
                <textarea
                  aria-label="وصف المجتمع"
                  value={groupInfoDraft.groupDescription}
                  onChange={(event) => setGroupInfoDraft((current) => ({ ...current, groupDescription: event.target.value }))}
                  maxLength={300}
                  rows={2}
                  className="rahhala-input w-full text-sm resize-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">القوانين والضوابط</span>
                <textarea
                  aria-label="قوانين المجتمع"
                  value={groupInfoDraft.groupRules}
                  onChange={(event) => setGroupInfoDraft((current) => ({ ...current, groupRules: event.target.value }))}
                  maxLength={400}
                  rows={3}
                  className="rahhala-input w-full text-sm resize-none"
                />
              </label>
              <button
                type="button"
                disabled={busyAction !== '' || groupInfoDraft.groupName.trim().length < 2}
                onClick={() => void saveCommunityInfo()}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-extrabold disabled:opacity-50"
              >
                {busyAction === 'community-info' ? 'جارٍ الحفظ...' : 'حفظ بيانات المجتمع'}
              </button>
            </div>
            <SettingRow
              title="قفل مجتمع الدفعة"
              description="منع الأعضاء من إرسال رسائل في قنوات الدفعة."
              control={<Toggle label="قفل مجتمع الدفعة" checked={payload.groupSettings.chatLocked} onChange={(value) => void updateBatchSettings({ chatLocked: value })} />}
            />
            <SettingRow
              title="سماح الوسائط"
              description="السماح بإرفاق الصور والملفات والصوت داخل قنوات الدفعة."
              control={<Toggle label="سماح الوسائط" checked={payload.groupSettings.allowMedia} onChange={(value) => void updateBatchSettings({ allowMedia: value })} />}
            />
            <SettingRow
              title="التفاعلات"
              description="السماح بإضافة التفاعلات على الرسائل."
              control={<Toggle label="التفاعلات" checked={payload.groupSettings.allowReactions} onChange={(value) => void updateBatchSettings({ allowReactions: value })} />}
            />
            <SettingRow
              title="رسائل مؤقتة"
              description="تفعيل مؤقت اختفاء الرسائل لقنوات الدفعة."
              control={<Toggle label="رسائل مؤقتة" checked={payload.groupSettings.disappearingHours > 0} onChange={(value) => void updateBatchSettings({ disappearingHours: value ? 24 : 0 })} />}
            />
          </>
        ) : (
          <div className="p-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-card)] text-xs text-[var(--text-secondary)] leading-6">
            إعدادات المجتمع الحالية: {payload.groupSettings.chatLocked ? 'مقفل' : 'مفتوح'} · الوسائط {payload.groupSettings.allowMedia ? 'مسموحة' : 'متوقفة'} · التفاعلات {payload.groupSettings.allowReactions ? 'مسموحة' : 'متوقفة'} · الرسائل المؤقتة {payload.groupSettings.disappearingHours > 0 ? 'مفعلة' : 'متوقفة'}.
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-extrabold text-[var(--text-primary)] px-1">بيانات المحادثات</h3>
        <SettingRow
          title="تصدير الدردشة العامة"
          description="تنزيل نص الدردشة العامة على جهازك."
          control={
            <button type="button" className="rahhala-btn-secondary !w-auto !min-h-[40px] px-3 text-xs" disabled={busyAction !== ''} onClick={() => void exportGeneral()}>
              {busyAction === 'export' ? 'جارٍ التصدير...' : 'تصدير'}
            </button>
          }
        />
        <SettingRow
          title="مسح الدردشة العامة من شاشتك"
          description="يحذف النسخة الظاهرة لديك فقط ولا يمسح الرسائل لدى الآخرين."
          control={
            <button type="button" className="rahhala-btn-secondary !w-auto !min-h-[40px] px-3 text-xs" disabled={busyAction !== ''} onClick={() => void clearGeneralForMe()}>
              {busyAction === 'clear' ? 'جارٍ المسح...' : 'مسح'}
            </button>
          }
        />
      </section>
    </div>
  );
}
