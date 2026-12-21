import {useSilentPWAUpdate,useUpdateBlocker} from './hooks/useSilentPWAUpdate';
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { CaretRight, MoonStars, Sun } from '@phosphor-icons/react';
import { Toaster, toast as sonnerToast } from 'sonner';
import {
  ROLE_LABELS,
  type AppPublicConfig,
  type AuthUser,
  type ChannelId,
} from '../shared/types';
import { AuthScreens } from './components/AuthScreens';
import { CommandPalette, KeyboardShortcutsModal } from './components/CommandPalette';
import { GuestMajalisJoin } from './components/GuestMajalisJoin';
import { HomeAndSubjects } from './components/HomeAndSubjects';
import { Icons, RahhalaBookMark } from './components/Icons';
import { DoodleBackground } from './components/DoodleBackground';
import { AnimatedVerticalWave, AnimatedWaveBand } from './components/WavePrimitives';

const DashboardView = lazy(() =>
  import('./components/DashboardView').then((mod) => ({ default: mod.DashboardView }))
);
const ChatView = lazy(() =>
  import('./components/ChatView').then((mod) => ({ default: mod.ChatView }))
);
const AdminView = lazy(() =>
  import('./components/AdminView').then((mod) => ({ default: mod.AdminView }))
);
const AccountView = lazy(() =>
  import('./components/AccountView').then((mod) => ({ default: mod.AccountView }))
);
import {
  FloatingMajalisPanel,
  MajalisAudioBridge,
  MajalisView,
  useMajalisController,
} from './components/MajalisManager';
import { MembersAndMediaModal } from './components/MembersAndMediaModal';
import { PWAInstallButton, PWAStatusBanners } from './components/PWAInstallButton';
import { StudyAlarmBanner, StudyRemindersModal } from './components/StudyReminders';
import {
  Avatar,
  ErrorRetryPanel,
  ImageViewerModal,
  ThemeModal,
} from './components/UI';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useStudyReminders } from './hooks/useStudyReminders';
import { useSubjectPreferences } from './hooks/useSubjectPreferences';
import { useTheme } from './hooks/useTheme';
import { useWebSocket } from './hooks/useWebSocket';
import { ApiError, apiRequest, setStoredSessionToken, setUnauthorizedHandler } from './lib/api';
import { FEATURE_FLAGS } from './lib/features';

type NavTab = 'subjects' | 'dashboard' | 'majalis' | 'chat' | 'admin' | 'account';

const DEFAULT_CONFIG: AppPublicConfig = {
  brandName: 'رَحّالَة',
  tagline: 'كل ما تحتاجه لدراستك في مكان واحد',
  institutionSubtitle: 'كلية الدعوة الإسلامية - الأزهر الشريف',
  chatLocked: false,
  meetingMode: 'builtin',
  meetingExternalUrl: '',
  defaultRoomAccessType: 'open',
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
  emailRecoveryEnabled: false,
  previewDemoEnabled: false,
};

function parseNavHash(): { tab: NavTab; subjectId: string | null } {
  try {
    const raw = window.location.hash.replace(/^#\/?/, '').trim();
    if (!raw) return { tab: 'subjects', subjectId: null };
    if (raw.startsWith('subject/')) {
      const id = decodeURIComponent(raw.slice('subject/'.length));
      if (id) return { tab: 'subjects', subjectId: id };
    }
    if (raw === 'dashboard' || raw === 'admin' || raw === 'account' || raw === 'subjects') {
      return { tab: raw, subjectId: null };
    }
  } catch {
    // ignore malformed hash
  }
  return { tab: 'subjects', subjectId: null };
}

function buildNavHash(tab: NavTab, subjectId: string | null): string {
  if (tab === 'subjects' && subjectId) return `#/subject/${encodeURIComponent(subjectId)}`;
  if (tab === 'subjects') return '#/';
  return `#/${tab}`;
}

export default function App() {
  useSilentPWAUpdate();
  const { theme, setTheme, toggleTheme } = useTheme();
  const isOnline = useOnlineStatus();

  const [config, setConfig] = useState<AppPublicConfig>(DEFAULT_CONFIG);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const initialNav = useRef(parseNavHash()).current;
  const [activeTab, setActiveTab] = useState<NavTab>(initialNav.tab);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(initialNav.subjectId);
  const [resourcesRefreshKey, setResourcesRefreshKey] = useState(0);
  const backOverlayHandlerRef = useRef<(() => boolean) | null>(null);
  const isPopNavRef = useRef(false);
  const historyReadyRef = useRef(false);

  const registerBackHandler = useCallback((fn: (() => boolean) | null) => {
    backOverlayHandlerRef.current = fn;
  }, []);

  // Keep browser/Android hardware Back button + URL hash synced so Refresh preserves the current page
  useEffect(() => {
    if (!user || user.isGuest) return;
    const isMod = user.role === 'admin' || user.role === 'owner';
    if (!historyReadyRef.current) {
      historyReadyRef.current = true;
      const safeTab: NavTab = activeTab === 'admin' && !isMod ? 'subjects' : activeTab;
      if (safeTab !== activeTab) setActiveTab(safeTab);
      try {
        window.history.replaceState(
          { rahhala: true, tab: safeTab, subjectId: selectedSubjectId },
          '',
          buildNavHash(safeTab, selectedSubjectId)
        );
      } catch {
        // ignore history errors
      }
    }
    const onPopState = (e: PopStateEvent) => {
      // 1) If Reader or active Quiz is open, close it first and stay on the Subject page
      if (backOverlayHandlerRef.current && backOverlayHandlerRef.current()) {
        try {
          window.history.pushState(
            { rahhala: true, tab: activeTab, subjectId: selectedSubjectId },
            '',
            buildNavHash(activeTab, selectedSubjectId)
          );
        } catch {
          // ignore
        }
        return;
      }
      const st = e.state as { rahhala?: boolean; tab?: NavTab; subjectId?: string | null } | null;
      isPopNavRef.current = true;
      if (st && st.rahhala && st.tab) {
        const nextTab: NavTab = st.tab === 'admin' && !isMod ? 'subjects' : st.tab;
        setActiveTab(nextTab);
        setSelectedSubjectId(st.subjectId ?? null);
      } else {
        const parsed = parseNavHash();
        const nextTab: NavTab = parsed.tab === 'admin' && !isMod ? 'subjects' : parsed.tab;
        setActiveTab(nextTab);
        setSelectedSubjectId(parsed.subjectId);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user, activeTab, selectedSubjectId]);

  useEffect(() => {
    if (!user || user.isGuest || !historyReadyRef.current) return;
    if (isPopNavRef.current) {
      isPopNavRef.current = false;
      return;
    }
    const targetHash = buildNavHash(activeTab, selectedSubjectId);
    try {
      const cur = window.history.state as { tab?: NavTab; subjectId?: string | null } | null;
      if (
        cur?.tab === activeTab &&
        (cur?.subjectId ?? null) === selectedSubjectId &&
        window.location.hash === targetHash
      ) {
        return;
      }
      window.history.pushState(
        { rahhala: true, tab: activeTab, subjectId: selectedSubjectId },
        '',
        targetHash
      );
    } catch {
      // ignore history errors
    }
  }, [user, activeTab, selectedSubjectId]);

  const handleHeaderBack = useCallback(() => {
    if (backOverlayHandlerRef.current && backOverlayHandlerRef.current()) {
      return;
    }
    if (activeTab === 'subjects' && selectedSubjectId) {
      setSelectedSubjectId(null);
      return;
    }
    if (activeTab !== 'subjects') {
      setActiveTab('subjects');
      setSelectedSubjectId(null);
    }
  }, [activeTab, selectedSubjectId]);

  const canGoBack = !user?.isGuest && (activeTab !== 'subjects' || Boolean(selectedSubjectId));

  const [unreadCounts, setUnreadCounts] = useState<Record<ChannelId, number>>({
    announcements: 0,
    questions: 0,
    general: 0,
  });
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [adminPendingCount, setAdminPendingCount] = useState(0);

  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [membersModalOpen, setMembersModalOpen] = useState(false);
  const [remindersModalOpen, setRemindersModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [majalisTheaterMode, setMajalisTheaterMode] = useState(false);
  const [reminderSubjectId, setReminderSubjectId] = useState<string | null>(null);
  const [focusAlertSettings, setFocusAlertSettings] = useState(false);
  const [viewerImage, setViewerImage] = useState<{
    assetId: string;
    filename: string;
    caption?: string;
    byteSize?: number;
  } | null>(null);

  const showToast = useCallback((msg: string, isError = false) => {
    if (isError) {
      sonnerToast.error(msg);
    } else {
      sonnerToast.success(msg);
    }
  }, []);

  const forceLogoutWithMessage = useCallback((message: string) => {
    setStoredSessionToken(null);
    setUser(null);
    setSelectedSubjectId(null);
    setActiveTab('subjects');
    setAuthNotice(message);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      forceLogoutWithMessage(msg);
    });
    return () => setUnauthorizedHandler(null);
  }, [forceLogoutWithMessage]);

  const loadPublicConfig = useCallback(async () => {
    try {
      const cfg = await apiRequest<AppPublicConfig>('/api/config', {
        skipUnauthorizedHandler: true,
      });
      setConfig(cfg);
    } catch {
      // keep fallback config
    }
  }, []);

  const bootstrapSession = useCallback(async () => {
    setBootLoading(true);
    setBootError(null);
    try {
      const [cfgRes, meRes] = await Promise.all([
        apiRequest<AppPublicConfig>('/api/config', { skipUnauthorizedHandler: true }),
        apiRequest<{ user: AuthUser }>('/api/auth/me', { skipUnauthorizedHandler: true }).catch(
          (err) => {
            if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
              return null;
            }
            throw err;
          }
        ),
      ]);
      if (cfgRes && typeof cfgRes.brandName === 'string') {
        setConfig(cfgRes);
      }
      setUser(meRes?.user ?? null);
    } catch (err) {
      setBootError(err instanceof ApiError ? err.message : 'تعذر الاتصال بالخادم');
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  const refreshUnread = useCallback(async () => {
    if (!FEATURE_FLAGS.chat || !user || user.isGuest) {
      setUnreadCounts({ announcements: 0, questions: 0, general: 0 });
      setUnreadTotal(0);
      return;
    }
    try {
      const res = await apiRequest<{
        counts?: Record<ChannelId, number>;
        total?: number;
        totalAll?: number;
      }>('/api/chat/unread', { background: true });
      if (res?.counts) setUnreadCounts(res.counts);
      if (typeof res?.totalAll === 'number') setUnreadTotal(res.totalAll);
      else if (typeof res?.total === 'number') setUnreadTotal(res.total);
    } catch {
      // ignore background error
    }
  }, [user]);

  const refreshAdminBadge = useCallback(async () => {
    if (!user || user.isGuest || (user.role !== 'admin' && user.role !== 'owner')) {
      setAdminPendingCount(0);
      return;
    }
    try {
      const res = await apiRequest<{ totalPendingCount?: number }>('/api/admin/requests', {
        background: true,
      });
      if (typeof res?.totalPendingCount === 'number') {
        setAdminPendingCount(res.totalPendingCount);
      }
    } catch {
      // ignore
    }
  }, [user]);

  const refreshCurrentUser = useCallback(async () => {
    try {
      const res = await apiRequest<{ user?: AuthUser }>('/api/auth/me', { background: true });
      if (res?.user) setUser(res.user);
    } catch {
      // handled by unauthorized callback if expired
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void refreshUnread();
    void refreshAdminBadge();
    const refresh = () => { if(document.visibilityState === 'visible') { void refreshUnread(); void refreshAdminBadge(); } };
    document.addEventListener('visibilitychange',refresh);
    return () => document.removeEventListener('visibilitychange',refresh);
  }, [user, refreshUnread, refreshAdminBadge]);

  // Only open persistent WebSocket when live Chat or Majalis are active (saves hundreds of idle DO sockets!)
  const realtimeEnabled = Boolean(user) && (FEATURE_FLAGS.chat || FEATURE_FLAGS.majalis);
  useWebSocket(realtimeEnabled, useCallback((event) => {
    if(event.type === 'session:revoked') { forceLogoutWithMessage('انتهت الجلسة، سجل دخول من جديد'); return; }
    if(event.type === 'user:updated') void refreshCurrentUser();
    if(event.type === 'message:created' || event.type === 'chat:channel_wiped') void refreshUnread();
    if(event.type === 'admin:requests_updated') void refreshAdminBadge();
  }, [forceLogoutWithMessage,refreshCurrentUser,refreshUnread,refreshAdminBadge]));

  const majalisController = useMajalisController(config, user, activeTab === 'majalis', showToast);
  const subjectPreferences = useSubjectPreferences(user, showToast);
  const studyReminders = useStudyReminders(user, showToast, subjectPreferences.getSubjectTone);

  const [pendingInviteRoomId, setPendingInviteRoomId] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('majlis')?.trim() || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!FEATURE_FLAGS.majalis || !user || !pendingInviteRoomId) return;
    setActiveTab('majalis');
    const matched = majalisController.rooms.find((r) => r.id === pendingInviteRoomId);
    if (matched) {
      setPendingInviteRoomId(null);
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('majlis');
        window.history.replaceState({}, '', nextUrl.pathname + nextUrl.search);
      } catch {
        // ignore URL cleanup error
      }
      if (!majalisController.joined) {
        void majalisController.openPreJoin(matched.id);
      }
    }
  }, [user, pendingInviteRoomId, majalisController]);

  const openRemindersForSubject = useCallback((subjectId?: string | null) => {
    setReminderSubjectId(subjectId ?? null);
    setRemindersModalOpen(true);
  }, []);

  const openAlertSettings = useCallback(() => {
    setFocusAlertSettings(true);
    setActiveTab('account');
  }, []);

  // Clean up meeting media on logout
  const handleLoggedOut = useCallback(() => {
    if (majalisController.joined) {
      majalisController.leaveMeeting();
    }
    setStoredSessionToken(null);
    setUser(null);
    setSelectedSubjectId(null);
    setActiveTab('subjects');
    setAuthNotice(null);
  }, [majalisController]);

  const isAdminOrOwner = user?.role === 'admin' || user?.role === 'owner';

  // Ensure hidden/disabled tabs redirect cleanly back to Subjects
  useEffect(() => {
    if (!user) return;
    if (user.isGuest) return;
    if (!FEATURE_FLAGS.majalis && activeTab === 'majalis') setActiveTab('subjects');
    if (!FEATURE_FLAGS.chat && activeTab === 'chat') setActiveTab('subjects');
  }, [user, activeTab]);

  // Ensure non-admins cannot remain on admin tab if demoted immediately
  useEffect(() => {
    if (user && !isAdminOrOwner && activeTab === 'admin') {
      setActiveTab('subjects');
    }
  }, [user, isAdminOrOwner, activeTab]);

  useEffect(() => {
    if (user?.isGuest && activeTab !== 'majalis') {
      setActiveTab('majalis');
    }
  }, [user, activeTab]);

  // Reset Majalis theater mode if leaving room or switching tab
  useEffect(() => {
    if (!majalisController.joined || activeTab !== 'majalis') {
      setMajalisTheaterMode(false);
    }
  }, [majalisController.joined, activeTab]);
  useUpdateBlocker(majalisController.joined);

  // Global keyboard shortcuts: Ctrl/Cmd+K for Command Palette, ? for Shortcuts Modal
  useEffect(() => {
    if (!user) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((o) => !o);
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [user]);

  if (bootLoading) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-dvh flex items-center justify-center p-6">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto animate-pulse">
              <RahhalaBookMark className="w-7 h-7" />
            </div>
            <p className="text-sm font-bold text-[var(--text-secondary)]">جاري تحميل رَحّالَة…</p>
          </div>
        </div>
      </MotionConfig>
    );
  }

  if (bootError) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-dvh flex items-center justify-center p-4">
          <ErrorRetryPanel message={bootError} onRetry={bootstrapSession} />
        </div>
      </MotionConfig>
    );
  }

  if (!user) {
    if (pendingInviteRoomId) {
      return (
        <MotionConfig reducedMotion="user">
          <PWAStatusBanners isOnline={isOnline} />
          <GuestMajalisJoin
            config={config}
            roomId={pendingInviteRoomId}
            onAuthenticated={(authedUser) => {
              setAuthNotice(null);
              setUser(authedUser);
              setActiveTab('majalis');
            }}
            onOpenThemeModal={() => setThemeModalOpen(true)}
          />
          <ThemeModal
            open={themeModalOpen}
            onClose={() => setThemeModalOpen(false)}
            currentTheme={theme}
            onSelectTheme={setTheme}
          />
        </MotionConfig>
      );
    }

    return (
      <MotionConfig reducedMotion="user">
        <PWAStatusBanners isOnline={isOnline} />
        <AuthScreens
          config={config}
          initialNotice={authNotice}
          onAuthenticated={(authedUser) => {
            setAuthNotice(null);
            setUser(authedUser);
            setActiveTab('subjects');
          }}
          onOpenThemeModal={() => setThemeModalOpen(true)}
        />
        <ThemeModal
          open={themeModalOpen}
          onClose={() => setThemeModalOpen(false)}
          currentTheme={theme}
          onSelectTheme={setTheme}
        />
      </MotionConfig>
    );
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    mobileLabel?: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'subjects', label: 'المواد', icon: <Icons.BookOpen className="w-5 h-5" /> },
    {
      id: 'dashboard',
      label: 'لوحة الإنجاز',
      mobileLabel: 'الإنجاز',
      icon: <Icons.BarChart className="w-5 h-5" />,
    },
    ...(FEATURE_FLAGS.majalis
      ? [
          {
            id: 'majalis' as const,
            label: 'مجالس',
            icon: <Icons.Video className="w-5 h-5" />,
            badge: majalisController.knockQueue.length,
          },
        ]
      : []),
    ...(FEATURE_FLAGS.chat
      ? [
          {
            id: 'chat' as const,
            label: 'المحادثة',
            icon: <Icons.MessageSquare className="w-5 h-5" />,
            badge: unreadTotal,
          },
        ]
      : []),
    ...(isAdminOrOwner
      ? [
          {
            id: 'admin' as const,
            label: 'الإدارة',
            icon: <Icons.Shield className="w-5 h-5" />,
            badge: adminPendingCount,
          },
        ]
      : []),
    { id: 'account', label: 'حسابي', icon: <Icons.User className="w-5 h-5" /> },
  ];

  const visibleNavItems = user.isGuest
    ? navItems.filter((item) => item.id === 'majalis')
    : navItems;
  const mobileNavItems = visibleNavItems;

  const handleNavClick = (tab: NavTab) => {
    if (tab === 'subjects' && activeTab === 'subjects' && selectedSubjectId) {
      setSelectedSubjectId(null);
    }
    setActiveTab(tab);
  };

  const reminderBadgeCount =
    studyReminders.dueAlerts.length + studyReminders.activeReminders.length;

  const isTheaterActive = activeTab === 'majalis' && majalisController.joined && majalisTheaterMode;

  return (
    <MotionConfig reducedMotion="user">
      <DoodleBackground />
      <div className="relative z-10 h-dvh overflow-hidden flex flex-col rahhala-ocean-canvas text-[var(--ocean-ink)]">
        <PWAStatusBanners isOnline={isOnline} />

        {/* In-App Study Alarm Banner */}
        {!user.isGuest && (
        <StudyAlarmBanner
          alerts={studyReminders.dueAlerts}
          getSubjectColor={subjectPreferences.getSubjectColor}
          getSubjectTone={subjectPreferences.getSubjectTone}
          onOpenSubject={(sid) => {
            setActiveTab('subjects');
            setSelectedSubjectId(sid);
          }}
          onSnooze={studyReminders.snoozeReminder}
          onComplete={studyReminders.completeReminder}
        />
        )}

        {/* Top Wavy Sky-Blue Header matching Artboards 1–5 (single smooth seamless wave) */}
        {!isTheaterActive && (
        <header
          className="shrink-0 relative z-30 py-3 sm:py-3.5 px-3 sm:px-6"
          style={{ backgroundColor: 'var(--ocean-sky)' }}
        >
          <div className="relative z-10 flex items-center justify-between gap-2">
            {/* Right side (RTL): Optional Back Chevron + Ra Monogram + Brand Name + Institution Subtitle */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {canGoBack && (
                <button
                  type="button"
                  onClick={handleHeaderBack}
                  aria-label="رجوع"
                  title="رجوع"
                  className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center shrink-0 shadow-sm cursor-pointer active:scale-95 transition-transform"
                  style={{
                    backgroundColor: 'var(--ocean-pill-bg)',
                    color: 'var(--ocean-pill-fg)',
                  }}
                >
                  <CaretRight weight="bold" className="w-5 h-5" />
                </button>
              )}
              <div
                className="w-9 h-9 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-sm border"
                style={{
                  backgroundColor: 'var(--ocean-pill-bg)',
                  color: 'var(--ocean-pill-fg)',
                  borderColor: 'rgba(255,255,255,0.22)',
                }}
              >
                <RahhalaBookMark className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div className="min-w-0">
                <div
                  className="text-[19px] sm:text-[26px] font-extrabold leading-tight truncate"
                  style={{ color: 'var(--ocean-card-ink)' }}
                >
                  {config.brandName}
                </div>
                {config.institutionSubtitle && (
                  <div
                    className="text-[10px] sm:text-[12px] font-bold truncate opacity-85"
                    style={{ color: 'var(--ocean-card-muted)' }}
                  >
                    {config.institutionSubtitle}
                  </div>
                )}
              </div>
            </div>

            {/* Left side (RTL): 3 Cobalt Rounded Pills (بحث سريع | فاتح/داكن | اسم المستخدم) */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {!user.isGuest && (
                <>
                  <motion.button
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    type="button"
                    onClick={() => setCommandPaletteOpen(true)}
                    aria-label="بحث سريع"
                    title="بحث سريع"
                    className="min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:px-5 rounded-full text-[11px] sm:text-[13px] font-extrabold shadow-sm flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: 'var(--ocean-pill-bg)',
                      color: 'var(--ocean-pill-fg)',
                    }}
                  >
                    <Icons.Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span className="hidden sm:inline">بحث سريع</span>
                  </motion.button>

                  <div className="hidden lg:block">
                    <PWAInstallButton />
                  </div>
                </>
              )}

              <motion.button
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
                title={theme === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
                className="min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:px-5 rounded-full text-[11px] sm:text-[13px] font-extrabold shadow-sm flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: 'var(--ocean-pill-bg)',
                  color: 'var(--ocean-pill-fg)',
                }}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {theme === 'dark' ? (
                    <motion.span
                      key="moon"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.14 }}
                      className="flex items-center gap-1"
                    >
                      <MoonStars weight="fill" className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      <span className="hidden sm:inline">داكن</span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="sun"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.14 }}
                      className="flex items-center gap-1"
                    >
                      <Sun weight="fill" className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      <span className="hidden sm:inline">فاتح</span>
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>

              {user.isGuest ? (
                <button
                  type="button"
                  onClick={() => {
                    void apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
                    handleLoggedOut();
                  }}
                  className="min-h-[34px] sm:min-h-[38px] px-3 sm:px-5 rounded-full text-[11px] sm:text-[13px] font-extrabold shadow-sm"
                  style={{
                    backgroundColor: 'var(--ocean-pill-bg)',
                    color: 'var(--ocean-pill-fg)',
                  }}
                >
                  خروج
                </button>
              ) : (
                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.95 }}
                  type="button"
                  onClick={() => setActiveTab('account')}
                  aria-label="فتح حسابي"
                  className="min-h-[36px] sm:min-h-[38px] px-3 sm:px-5 rounded-full text-[11px] sm:text-[13px] font-extrabold shadow-sm max-w-[100px] sm:max-w-[175px] truncate cursor-pointer"
                  style={{
                    backgroundColor: 'var(--ocean-pill-bg)',
                    color: 'var(--ocean-pill-fg)',
                  }}
                >
                  {user.displayName}
                </motion.button>
              )}
            </div>
          </div>

          {/* Single smooth downward ocean wave attached seamlessly below header (stops at sidebar on desktop) */}
          <div
            className="left-0 right-0 md:right-48 lg:right-52 pointer-events-none"
            style={{ position: 'absolute', top: 'calc(100% - 2px)', zIndex: 5 }}
          >
            <div className="hidden md:block">
              <AnimatedWaveBand fill="var(--ocean-sky)" direction="down" heightPx={38} />
            </div>
            <div className="md:hidden">
              <AnimatedWaveBand fill="var(--ocean-sky)" direction="down" heightPx={28} />
            </div>
          </div>
        </header>
        )}

        {/* Main Shell: Seamless Desktop RTL Wavy Sky-Blue Sidebar + Content */}
        <div className="flex-1 flex min-h-0 relative overflow-hidden">
          {!isTheaterActive && (
          <div className="hidden md:flex relative shrink-0 z-20">
            <aside
              aria-label="التنقل الرئيسي"
              className="flex flex-col w-48 lg:w-52 h-full shrink-0 pt-10 pb-6 px-4 gap-3.5 overflow-y-auto overflow-x-hidden overscroll-contain"
              style={{ backgroundColor: 'var(--ocean-sky)' }}
            >
              {visibleNavItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className="relative z-10 min-h-[44px] px-5 rounded-full flex items-center justify-center gap-2 text-[16px] font-extrabold transition-all shadow-sm cursor-pointer"
                    style={{
                      backgroundColor: active ? 'transparent' : 'var(--ocean-pill-idle-bg)',
                      color: active ? 'var(--ocean-pill-active-fg)' : 'var(--ocean-pill-idle-fg)',
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId="desktop-nav-active"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full shadow-md"
                        style={{ backgroundColor: 'var(--ocean-pill-active-bg)' }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 truncate">{item.label}</span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className="relative z-10 text-[10px] font-extrabold tabular-nums px-1.5 py-0.5 rounded-full"
                        style={{
                          backgroundColor: 'rgba(255,255,255,0.28)',
                          color: active ? 'var(--ocean-pill-active-fg)' : 'var(--ocean-pill-idle-fg)',
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </aside>
            {/* Exact same single smooth wave gliding vertically on the sidebar's left edge */}
            <div
              className="pointer-events-none"
              style={{ position: 'absolute', top: 0, bottom: 0, left: '-36px', zIndex: 5 }}
            >
              <AnimatedVerticalWave fill="var(--ocean-sky)" widthPx={38} />
            </div>
          </div>
          )}

          <main
            className={`flex-1 min-w-0 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-6 md:pr-14 lg:pr-16 lg:pl-8 mx-auto w-full ${
              isTheaterActive
                ? 'max-w-[1520px] py-3 sm:py-4'
                : activeTab === 'chat'
                ? 'max-w-[1440px] py-2 sm:py-3 pb-24 md:pb-3'
                : 'max-w-6xl pt-11 sm:pt-12 pb-28 md:pb-10'
            }`}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab === 'subjects' ? `subjects-${selectedSubjectId ?? 'home'}` : activeTab}
                className={activeTab === 'chat' ? 'h-full min-h-0' : undefined}
                initial={{ opacity: 0, y: 16, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.99 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'subjects' && (
                  <HomeAndSubjects
                    user={user}
                    selectedSubjectId={selectedSubjectId}
                    onSelectSubject={setSelectedSubjectId}
                    onNavigateTab={setActiveTab}
                    refreshTrigger={resourcesRefreshKey}
                    unreadChatCount={unreadTotal}
                    nextReminder={studyReminders.nextReminder}
                    activeReminderCount={studyReminders.activeReminders.length}
                    nowTick={studyReminders.nowTick}
                    getSubjectColor={subjectPreferences.getSubjectColor}
                    onOpenReminders={openRemindersForSubject}
                    onRegisterBackHandler={registerBackHandler}
                    onToast={showToast}
                  />
                )}

                {activeTab === 'dashboard' && (
                  <Suspense
                    fallback={
                      <div className="rounded-2xl rahhala-glass-panel p-8 text-center text-sm font-bold text-[var(--text-secondary)]">
                        جاري تحميل لوحة الإنجاز…
                      </div>
                    }
                  >
                    <DashboardView
                      reminders={studyReminders.reminders}
                      remindersLoading={studyReminders.loading}
                      getSubjectColor={subjectPreferences.getSubjectColor}
                      onOpenReminders={openRemindersForSubject}
                      onOpenSubject={(sid) => {
                        setActiveTab('subjects');
                        setSelectedSubjectId(sid);
                      }}
                      onToast={showToast}
                    />
                  </Suspense>
                )}

                {FEATURE_FLAGS.majalis && activeTab === 'majalis' && (
                  <MajalisView
                    config={config}
                    user={user}
                    controller={majalisController}
                    onToast={showToast}
                    theaterMode={majalisTheaterMode}
                    onToggleTheaterMode={() => setMajalisTheaterMode((v) => !v)}
                  />
                )}

                {FEATURE_FLAGS.chat && activeTab === 'chat' && (
                  <Suspense fallback={<div className="rahhala-card p-6 h-72 animate-pulse" />}>
                    <ChatView
                      onCloseChat={()=>setActiveTab('subjects')}
                      user={user}
                      unreadByChannel={unreadCounts}
                      onUnreadRefresh={refreshUnread}
                      onOpenMembersAndMedia={() => setMembersModalOpen(true)}
                      onOpenImage={setViewerImage}
                      onToast={showToast}
                      onUserRefresh={refreshCurrentUser}
                      onForceLogout={forceLogoutWithMessage}
                    />
                  </Suspense>
                )}

                {activeTab === 'admin' && isAdminOrOwner && (
                  <Suspense fallback={<div className="rahhala-card p-6 h-56 animate-pulse" />}>
                    <AdminView
                      user={user}
                      config={config}
                      onConfigUpdated={loadPublicConfig}
                      onResourcesUpdated={() => setResourcesRefreshKey((k) => k + 1)}
                      onOpenMembers={() => setMembersModalOpen(true)}
                      onToast={showToast}
                      onRequestsBadgeChange={setAdminPendingCount}
                    />
                  </Suspense>
                )}

                {activeTab === 'account' && (
                  <Suspense fallback={<div className="rahhala-card p-6 h-56 animate-pulse" />}>
                    <AccountView
                      user={user}
                      onUserUpdated={setUser}
                      onLoggedOut={handleLoggedOut}
                      onToast={showToast}
                      preferencesMap={subjectPreferences.preferencesMap}
                      onSaveSubjectPreference={subjectPreferences.savePreference}
                      onResetSubjectPreference={subjectPreferences.resetPreference}
                      focusAlertSettings={focusAlertSettings}
                      onFocusHandled={() => setFocusAlertSettings(false)}
                    />
                  </Suspense>
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* Mobile Wavy Sky-Blue Bottom Navigation matching Page 5 (identical wave to top header) */}
        {!isTheaterActive && (
        <nav
          aria-label="التنقل السفلي"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 safe-bottom-nav"
          style={{ backgroundColor: 'var(--ocean-sky)' }}
        >
          <div
            className="left-0 right-0 pointer-events-none"
            style={{ position: 'absolute', bottom: 'calc(100% - 2px)' }}
          >
            <AnimatedWaveBand fill="var(--ocean-sky)" direction="up" heightPx={28} />
          </div>
          <div
            className="relative z-10 grid items-center gap-1.5 px-2.5 pt-2 pb-2.5"
            style={{ gridTemplateColumns: `repeat(${mobileNavItems.length}, minmax(0, 1fr))` }}
          >
            {mobileNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className="relative min-h-[38px] px-1.5 rounded-full flex items-center justify-center transition-colors shadow-sm"
                  style={{
                    backgroundColor: active ? 'transparent' : 'var(--ocean-pill-idle-bg)',
                    color: active ? 'var(--ocean-pill-active-fg)' : 'var(--ocean-pill-idle-fg)',
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-nav-active"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full shadow-md"
                      style={{ backgroundColor: 'var(--ocean-pill-active-bg)' }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 text-[12px] font-extrabold leading-none whitespace-nowrap truncate">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
        )}

      {/* Always-mounted remote audio bridge so Majalis audio continues across tabs & listener mode */}
      {FEATURE_FLAGS.majalis && <MajalisAudioBridge controller={majalisController} />}

      {/* Minimized Floating Majalis Panel when browsing other tabs */}
      {FEATURE_FLAGS.majalis && activeTab !== 'majalis' && (
        <FloatingMajalisPanel
          controller={majalisController}
          onExpand={() => setActiveTab('majalis')}
        />
      )}

        {/* Sleek stacked Toast Feedback (Sonner) */}
        <Toaster
          dir="rtl"
          position="bottom-center"
          mobileOffset={{ bottom: 104, left: 12, right: 12 }}
          richColors
          closeButton
          toastOptions={{
            style: {
              fontFamily: "'Cairo', system-ui, sans-serif",
              borderRadius: '14px',
              border: '1px solid var(--glass-border)',
              background: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
            },
          }}
        />

        {/* Modals */}
        <StudyRemindersModal
          open={remindersModalOpen}
          onClose={() => setRemindersModalOpen(false)}
          initialSubjectId={reminderSubjectId}
          reminders={studyReminders.reminders}
          nowTick={studyReminders.nowTick}
          getSubjectColor={subjectPreferences.getSubjectColor}
          getSubjectTone={subjectPreferences.getSubjectTone}
          onOpenSettings={openAlertSettings}
          onCreate={studyReminders.createReminder}
          onSnooze={studyReminders.snoozeReminder}
          onComplete={studyReminders.completeReminder}
          onDelete={studyReminders.deleteReminder}
          onOpenSubject={(sid) => {
            setActiveTab('subjects');
            setSelectedSubjectId(sid);
          }}
        />

        <ThemeModal
          open={themeModalOpen}
          onClose={() => setThemeModalOpen(false)}
          currentTheme={theme}
          onSelectTheme={setTheme}
        />

        <MembersAndMediaModal
          open={membersModalOpen}
          onClose={() => setMembersModalOpen(false)}
          currentUser={user}
          onOpenImage={setViewerImage}
          onToast={showToast}
        />

        <ImageViewerModal item={viewerImage} onClose={() => setViewerImage(null)} />

        <CommandPalette
          open={commandPaletteOpen}
          onClose={() => setCommandPaletteOpen(false)}
          isAdminOrOwner={isAdminOrOwner}
          onNavigateTab={setActiveTab}
          onSelectSubject={setSelectedSubjectId}
          onOpenReminders={() => openRemindersForSubject(selectedSubjectId)}
          onOpenThemeModal={() => setThemeModalOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />

        <KeyboardShortcutsModal
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />
      </div>
    </MotionConfig>
  );
}
