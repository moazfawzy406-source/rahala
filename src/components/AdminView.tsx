import React, { useCallback, useEffect, useState } from 'react';
import type {
  AppPublicConfig,
  AuthUser,
  HistoryRequestRecord,
  MaterialKind,
  PendingUserRecord,
  SectionRecord,
  SubjectRecord,
} from '../../shared/types';
import { ApiError, apiRequest, getAuthRequestHeaders } from '../lib/api';
import { formatDateTime, MATERIAL_KIND_LABELS } from '../lib/formatters';
import { Icons } from './Icons';
import { FEATURE_FLAGS } from '../lib/features';
import { WavyHeroCard, WavyPillAccordion } from './WavePrimitives';
import { ErrorRetryPanel } from './UI';

export function AdminView({
  user,
  config,
  onConfigUpdated,
  onResourcesUpdated,
  onOpenMembers,
  onToast,
  onRequestsBadgeChange,
}: {
  user: AuthUser;
  config: AppPublicConfig;
  onConfigUpdated: () => void;
  onResourcesUpdated: () => void;
  onOpenMembers: () => void;
  onToast: (msg: string, isError?: boolean) => void;
  onRequestsBadgeChange: (count: number) => void;
}) {
  const [registration,setRegistration]=useState<any>(null);
  const loadRegistration=useCallback(async()=>{if(user.role!=='owner')return;try{setRegistration(await apiRequest('/api/admin/registration'));}catch{}},[user.role]);
  useEffect(()=>{void loadRegistration();},[loadRegistration]);
  const [openAcc, setOpenAcc] = useState<string>('');
  const [pendingUsers, setPendingUsers] = useState<PendingUserRecord[]>([]);
  const [pendingHistory, setPendingHistory] = useState<HistoryRequestRecord[]>([]);
  const [reqLoading, setReqLoading] = useState(true);
  const [reqError, setReqError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Subjects & sections for resource forms
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);

  // Form 1: إضافة مادة (adding a resource link inside an existing subject)
  const [matSubjectId, setMatSubjectId] = useState('');
  const [matSectionId, setMatSectionId] = useState('');
  const [matTitle, setMatTitle] = useState('');
  const [matUrl, setMatUrl] = useState('');
  const [matKind, setMatKind] = useState<MaterialKind>('pdf');
  const [matNote, setMatNote] = useState('');
  const [matBusy, setMatBusy] = useState(false);

  // Form 2: إضافة مادة دراسية جديدة
  const [newSubName, setNewSubName] = useState('');
  const [newSubColor, setNewSubColor] = useState('#E3B23C');
  const [newSubIcon, setNewSubIcon] = useState<'book-open' | 'feather' | 'scroll' | 'landmark' | 'compass' | 'layers'>('book-open');
  const [subBusy, setSubBusy] = useState(false);

  // Form 3: إضافة قسم لمادة
  const [secSubjectId, setSecSubjectId] = useState('');
  const [secLabel, setSecLabel] = useState('');
  const [secBusy, setSecBusy] = useState(false);

  // Settings form
  const [instSubtitle, setInstSubtitle] = useState(config.institutionSubtitle);
  const [meetingMode, setMeetingMode] = useState<'builtin' | 'external' | 'unconfigured'>(
    config.meetingMode
  );
  const [meetingUrl, setMeetingUrl] = useState(config.meetingExternalUrl);
  const [defaultRoomAccess, setDefaultRoomAccess] = useState<'open' | 'knock'>(
    config.defaultRoomAccessType || 'open'
  );
  const existingTurn = config.iceServers?.find((s) => {
    const first = Array.isArray(s.urls) ? s.urls[0] : s.urls;
    return typeof first === 'string' && /^turns?:/i.test(first);
  });
  const [turnUrl, setTurnUrl] = useState(
    existingTurn ? (Array.isArray(existingTurn.urls) ? existingTurn.urls[0] : existingTurn.urls) : ''
  );
  const [turnUsername, setTurnUsername] = useState(existingTurn?.username || '');
  const [turnCredential, setTurnCredential] = useState(existingTurn?.credential || '');
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);

  useEffect(() => {
    setInstSubtitle(config.institutionSubtitle);
    setMeetingMode(config.meetingMode);
    setMeetingUrl(config.meetingExternalUrl);
    setDefaultRoomAccess(config.defaultRoomAccessType || 'open');
    const turnEntry = config.iceServers?.find((s) => {
      const first = Array.isArray(s.urls) ? s.urls[0] : s.urls;
      return typeof first === 'string' && /^turns?:/i.test(first);
    });
    setTurnUrl(
      turnEntry ? (Array.isArray(turnEntry.urls) ? turnEntry.urls[0] : turnEntry.urls) : ''
    );
    setTurnUsername(turnEntry?.username || '');
    setTurnCredential(turnEntry?.credential || '');
  }, [config]);

  const loadRequests = useCallback(async () => {
    setReqLoading(true);
    setReqError(null);
    try {
      const res = await apiRequest<{
        pendingUsers: PendingUserRecord[];
        pendingHistory: HistoryRequestRecord[];
        totalPendingCount: number;
      }>('/api/admin/requests');
      setPendingUsers(res.pendingUsers);
      setPendingHistory(res.pendingHistory);
      onRequestsBadgeChange(res.totalPendingCount);
    } catch (err) {
      setReqError(err instanceof ApiError ? err.message : 'تعذر تحميل الطلبات');
    } finally {
      setReqLoading(false);
    }
  }, [onRequestsBadgeChange]);

  const loadSubjectsList = useCallback(async () => {
    try {
      const res = await apiRequest<{ subjects: SubjectRecord[] }>('/api/resources/subjects');
      setSubjects(res.subjects);
      if (res.subjects.length > 0) {
        setMatSubjectId((cur) => cur || res.subjects[0].id);
        setSecSubjectId((cur) => cur || res.subjects[0].id);
      }
    } catch {
      // handled in UI
    }
  }, []);

  useEffect(() => {
    void loadRequests();
    void loadSubjectsList();
  }, [loadRequests, loadSubjectsList]);

  useEffect(() => {
    if (!matSubjectId) {
      setSections([]);
      setMatSectionId('');
      return;
    }
    apiRequest<{ sections: SectionRecord[] }>(
      `/api/resources/subjects/${encodeURIComponent(matSubjectId)}`
    )
      .then((res) => {
        setSections(res.sections);
        setMatSectionId(res.sections[0]?.id || '');
      })
      .catch(() => {
        setSections([]);
        setMatSectionId('');
      });
  }, [matSubjectId]);

  const handleRegistrationDecision = async (id: string, approve: boolean) => {
    setBusyId(id);
    try {
      await apiRequest(
        `/api/admin/registrations/${encodeURIComponent(id)}/${approve ? 'approve' : 'reject'}`,
        { method: 'POST' }
      );
      onToast(approve ? 'تمت الموافقة على انضمام الطالب' : 'تم رفض وحذف الطلب');
      await loadRequests();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تنفيذ القرار', true);
    } finally {
      setBusyId(null);
    }
  };

  const handleHistoryDecision = async (id: string, decision: 'approved' | 'rejected') => {
    setBusyId(id);
    try {
      await apiRequest(`/api/admin/history-requests/${encodeURIComponent(id)}/decide`, {
        method: 'POST',
        body: { decision },
      });
      onToast(decision === 'approved' ? 'تم منح صلاحية الرسائل القديمة' : 'تم رفض الطلب');
      await loadRequests();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تنفيذ القرار', true);
    } finally {
      setBusyId(null);
    }
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setMatBusy(true);
    try {
      await apiRequest('/api/resources/materials', {
        method: 'POST',
        body: {
          subjectId: matSubjectId,
          sectionId: matSectionId,
          title: matTitle,
          kind: matKind,
          url: matUrl,
          note: matNote,
        },
      });
      setMatTitle('');
      setMatUrl('');
      setMatNote('');
      onResourcesUpdated();
      onToast('تمت إضافة المحتوى في أعلى القسم بنجاح');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر إضافة المحتوى', true);
    } finally {
      setMatBusy(false);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubBusy(true);
    try {
      await apiRequest('/api/resources/subjects', {
        method: 'POST',
        body: {
          name: newSubName,
          accentColor: newSubColor,
          iconName: newSubIcon,
        },
      });
      setNewSubName('');
      await loadSubjectsList();
      onResourcesUpdated();
      onToast('تم إنشاء المادة الدراسية الجديدة مع أقسامها الافتراضية');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر إنشاء المادة', true);
    } finally {
      setSubBusy(false);
    }
  };

  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secSubjectId) return;
    setSecBusy(true);
    try {
      await apiRequest(`/api/resources/subjects/${encodeURIComponent(secSubjectId)}/sections`, {
        method: 'POST',
        body: { label: secLabel },
      });
      setSecLabel('');
      if (secSubjectId === matSubjectId) {
        const res = await apiRequest<{ sections: SectionRecord[] }>(
          `/api/resources/subjects/${encodeURIComponent(matSubjectId)}`
        );
        setSections(res.sections);
      }
      onResourcesUpdated();
      onToast('تمت إضافة القسم للمادة');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر إضافة القسم', true);
    } finally {
      setSecBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsBusy(true);
    try {
      const iceServers = [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        ...(turnUrl.trim()
          ? [
              {
                urls: turnUrl.trim(),
                ...(turnUsername.trim() ? { username: turnUsername.trim() } : {}),
                ...(turnCredential.trim() ? { credential: turnCredential.trim() } : {}),
              },
            ]
          : []),
      ];

      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: {
          institutionSubtitle: instSubtitle,
          meetingMode,
          meetingProviderUrl: meetingMode === 'external' ? meetingUrl : '',
          defaultRoomAccessType: defaultRoomAccess,
          iceServers,
        },
      });
      onConfigUpdated();
      onToast('تم حفظ إعدادات المنصة ومجلس المذاكرة');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حفظ الإعدادات', true);
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleDownloadArchive = async () => {
    setArchiveBusy(true);
    try {
      const res = await fetch('/api/admin/export-archive', {
        credentials: 'include',
        headers: getAuthRequestHeaders(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'تعذر تجهيز الأرشيف');
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('zip')) {
        throw new Error('استجابة غير صالحة بدلًا من ملف الأرشيف');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'rahhala-source-sanitized.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      onToast('تم تحميل نسخة الكود المنقّاة بنجاح');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'فشل تحميل الأرشيف', true);
    } finally {
      setArchiveBusy(false);
    }
  };

  const AccordionItem = ({
    id,
    title,
    badge,
    children,
  }: {
    id: string;
    title: string;
    badge?: number;
    children: React.ReactNode;
  }) => (
    <WavyPillAccordion
      title={title}
      open={openAcc === id}
      onToggle={() => setOpenAcc(openAcc === id ? '' : id)}
      badge={badge}
    >
      {children}
    </WavyPillAccordion>
  );

  return (
    <div className="space-y-4 sm:space-y-5 max-w-4xl mx-auto rahhala-ocean-pattern rounded-[28px] p-2 sm:p-4">
      {/* Wavy Deep Cobalt Header matching Artboard 3 */}
      <WavyHeroCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-3xl font-extrabold text-white">لوحة الإدارة</h1>
            <p className="text-xs sm:text-sm text-white/85 mt-1">
              إدارة المواد الدراسية والأعضاء والمحتوى الأكاديمي وإعدادات المنصة.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenMembers}
            className="min-h-[42px] px-5 rounded-full text-xs sm:text-sm font-extrabold bg-white/15 hover:bg-white/25 text-white border border-white/25 inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Icons.Users className="w-4 h-4" />
            <span>إدارة الأعضاء</span>
          </button>
        </div>
      </WavyHeroCard>

      {/* 1. طلبات الانضمام والأعضاء */}
      <AccordionItem id="registrations" title="الأعضاء وطلبات الانضمام" badge={pendingUsers.length || undefined}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--divider)]">
            <p className="text-xs text-[var(--text-secondary)]">
              استعرض جميع الأعضاء المعتمدين، تعديل الرتب، أو إصدار أكواد استرجاع.
            </p>
            <button
              type="button"
              onClick={onOpenMembers}
              className="min-h-[38px] px-4 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icons.Users className="w-3.5 h-3.5" />
              <span>فتح قائمة الأعضاء</span>
            </button>
          </div>
        {reqLoading ? (
          <div className="h-20 rounded-xl bg-[var(--bg-surface)] animate-pulse" />
        ) : reqError ? (
          <ErrorRetryPanel message={reqError} onRetry={loadRequests} />
        ) : pendingUsers.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)] text-center py-2">
            لا توجد طلبات انضمام معلّقة حاليًا
          </p>
        ) : (
          <div className="divide-y divide-[var(--divider)]">
            {pendingUsers.map((u) => (
              <div
                key={u.id}
                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-sm text-[var(--text-primary)]">{u.displayName}</div>
                  <div className="text-xs text-[var(--text-secondary)] flex flex-wrap gap-2 mt-0.5">
                    <span dir="ltr">@{u.username}</span>
                    <span>·</span>
                    <span hidden dir="ltr">{u.email}</span>
                    <span>·</span>
                    <span>{formatDateTime(u.createdAt)}</span>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => handleRegistrationDecision(u.id, true)}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold"
                  >
                    قبول
                  </button>
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => handleRegistrationDecision(u.id, false)}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--error-soft)] text-[var(--error)] text-xs font-bold"
                  >
                    رفض
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
      </AccordionItem>

      {/* Chat history requests hidden via FEATURE_FLAGS.chat */}
      {FEATURE_FLAGS.chat && (
      <AccordionItem id="history" title="طلبات الرسائل القديمة" badge={pendingHistory.length}>
        {reqLoading ? (
          <div className="h-20 rounded-xl bg-[var(--bg-surface)] animate-pulse" />
        ) : reqError ? (
          <ErrorRetryPanel message={reqError} onRetry={loadRequests} />
        ) : pendingHistory.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)] text-center py-3">
            لا توجد طلبات جديدة
          </p>
        ) : (
          <div className="divide-y divide-[var(--divider)]">
            {pendingHistory.map((h) => (
              <div
                key={h.id}
                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-sm text-[var(--text-primary)]">
                    {h.displayName}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    <span dir="ltr">@{h.username}</span> · {formatDateTime(h.createdAt)}
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === h.id}
                    onClick={() => handleHistoryDecision(h.id, 'approved')}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold"
                  >
                    قبول
                  </button>
                  <button
                    type="button"
                    disabled={busyId === h.id}
                    onClick={() => handleHistoryDecision(h.id, 'rejected')}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--error-soft)] text-[var(--error)] text-xs font-bold"
                  >
                    رفض
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </AccordionItem>
      )}

      {/* 3. إضافة محتوى داخل مادة موجودة */}
      <AccordionItem id="add-material" title="إضافة محتوى داخل مادة">
        <p className="text-xs text-[var(--text-secondary)] mb-4">
          هنا بتضيف رابط ملخص أو محاضرة أو مرجع جوه مادة دراسية موجودة بالفعل (لإنشاء مادة دراسية جديدة استخدم القسم التالي).
        </p>
        <form onSubmit={handleAddMaterial} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                المادة
              </label>
              <select
                value={matSubjectId}
                onChange={(e) => setMatSubjectId(e.target.value)}
                required
                className="rahhala-input w-full px-3 py-2"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                القسم
              </label>
              <select
                value={matSectionId}
                onChange={(e) => setMatSectionId(e.target.value)}
                required
                className="rahhala-input w-full px-3 py-2"
              >
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                العنوان
              </label>
              <input
                type="text"
                required
                value={matTitle}
                onChange={(e) => setMatTitle(e.target.value)}
                placeholder="مثال: ملخص المحاضرة الثالثة"
                className="rahhala-input w-full px-3.5 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                نوع المحتوى
              </label>
              <select
                value={matKind}
                onChange={(e) => setMatKind(e.target.value as MaterialKind)}
                className="rahhala-input w-full px-3 py-2"
              >
                {Object.entries(MATERIAL_KIND_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              الرابط
            </label>
            <input
              type="url"
              dir="ltr"
              required
              value={matUrl}
              onChange={(e) => setMatUrl(e.target.value)}
              placeholder="https://..."
              className="rahhala-input w-full px-3.5 py-2 text-left"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              ملاحظة (اختياري)
            </label>
            <input
              type="text"
              value={matNote}
              onChange={(e) => setMatNote(e.target.value)}
              placeholder="أي توضيح للطلاب…"
              className="rahhala-input w-full px-3.5 py-2"
            />
          </div>

          <button
            type="submit"
            disabled={matBusy || !matSubjectId || !matSectionId}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold disabled:opacity-60"
          >
            {matBusy ? 'جاري الإضافة...' : 'إضافة المحتوى'}
          </button>
        </form>
      </AccordionItem>

      {/* 4. إضافة مادة دراسية جديدة */}
      <AccordionItem id="add-subject" title="إضافة مادة دراسية جديدة">
        <form onSubmit={handleAddSubject} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              اسم المادة الدراسية
            </label>
            <input
              type="text"
              required
              value={newSubName}
              onChange={(e) => setNewSubName(e.target.value)}
              placeholder="مثال: العقيدة الإسلامية"
              className="rahhala-input w-full px-3.5 py-2"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                اللون المميز
              </label>
              <input
                type="color"
                value={newSubColor}
                onChange={(e) => setNewSubColor(e.target.value)}
                className="h-11 w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] p-1 cursor-pointer"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                الأيقونة
              </label>
              <select
                value={newSubIcon}
                onChange={(e) => setNewSubIcon(e.target.value as typeof newSubIcon)}
                className="rahhala-input w-full px-3 py-2"
              >
                <option value="book-open">كتاب مفتوح</option>
                <option value="feather">قلم / بلاغة</option>
                <option value="scroll">مخطوطة</option>
                <option value="landmark">تاريخ / مؤسسة</option>
                <option value="compass">توجيه / رحلة</option>
                <option value="layers">أقسام متعددة</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={subBusy}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold disabled:opacity-60"
          >
            {subBusy ? 'جاري الإنشاء...' : 'إنشاء المادة الدراسية'}
          </button>
        </form>
      </AccordionItem>

      {/* 5. إضافة قسم لمادة */}
      <AccordionItem id="add-section" title="إضافة قسم لمادة">
        <form onSubmit={handleAddSection} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              المادة الدراسية
            </label>
            <select
              value={secSubjectId}
              onChange={(e) => setSecSubjectId(e.target.value)}
              required
              className="rahhala-input w-full px-3 py-2"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
              اسم القسم الجديد
            </label>
            <input
              type="text"
              required
              value={secLabel}
              onChange={(e) => setSecLabel(e.target.value)}
              placeholder="مثال: امتحانات سابقة أو تسجيلات"
              className="rahhala-input w-full px-3.5 py-2"
            />
          </div>
          <button
            type="submit"
            disabled={secBusy || !secSubjectId}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold disabled:opacity-60"
          >
            {secBusy ? 'جاري الإضافة...' : 'إضافة القسم'}
          </button>
        </form>
      </AccordionItem>

      {user.role==='owner'&&<AccordionItem id="signup-security" title="التسجيل وسجل الحسابات"><div className="space-y-3 text-sm"><p>دخول الحسابات الجديدة: {registration?.enabled?'مباشر بعد التحقق الأمني':'بانتظار الموافقة'}</p><p>مزامنة سجل التسجيل: {registration?.syncConfigured?'مُعدّة':'لم تُربط بعد'} · المتبقي: {registration?.outbox?.pending??'…'}</p><p className="text-xs text-[var(--text-secondary)]">السجل لا يحتوي على كلمات المرور أو أكواد الاسترجاع. حسابات الانتظار الحالية لا تتغير.</p><div className="flex gap-2"><button className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)]" onClick={()=>void loadRegistration()}>تحديث الحالة</button><button disabled={!registration?.enabled} className="min-h-[44px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] disabled:opacity-50" onClick={async()=>{try{await apiRequest('/api/admin/registration',{method:'PATCH',body:{paused:!registration?.paused}});await loadRegistration();}catch(e){onToast(e instanceof Error?e.message:'تعذر التحديث',true);}}}>{registration?.paused?'استئناف التسجيل':'إيقاف التسجيل مؤقتًا'}</button></div></div></AccordionItem>}

      {/* 6. إعدادات المنصة (without hidden Majalis settings) */}
      <AccordionItem id="settings" title="إعدادات المنصة">
        <form onSubmit={handleSaveSettings} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold mb-1" style={{ color: 'var(--illus-drawer-fg)' }}>
              العنوان الفرعي للمؤسسة (اختياري)
            </label>
            <input
              type="text"
              value={instSubtitle}
              onChange={(e) => setInstSubtitle(e.target.value)}
              placeholder="كلية الدعوة الإسلامية - الأزهر الشريف"
              className="ocean-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={settingsBusy}
            className="min-h-[42px] px-6 rounded-full text-sm font-extrabold disabled:opacity-60 shadow-sm cursor-pointer"
            style={{ backgroundColor: 'var(--ocean-pill-bg)', color: 'var(--ocean-pill-fg)' }}
          >
            {settingsBusy ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
          </button>
        </form>
      </AccordionItem>

      {/* 7. Owner-only sanitized source archive export */}
      {user.role === 'owner' && (
        <AccordionItem id="archive" title="كود التطبيق / تحميل الأرشيف (للمالك فقط)">
          <p className="text-xs text-[var(--text-secondary)] mb-3 leading-relaxed">
            تحميل نسخة منقّاة من الكود المصدري للتطبيق خالية تمامًا من قاعدة البيانات والملفات المرفوعة ومتغيرات البيئة والأسرار.
          </p>
          <button
            type="button"
            disabled={archiveBusy}
            onClick={handleDownloadArchive}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--accent)] text-[var(--accent)] text-sm font-bold inline-flex items-center gap-2 hover:bg-[var(--accent-soft)] disabled:opacity-60"
          >
            <Icons.Download className="w-4 h-4" />
            <span>{archiveBusy ? 'جاري تجهيز الأرشيف...' : 'تحميل أرشيف الكود (ZIP)'}</span>
          </button>
        </AccordionItem>
      )}
    </div>
  );
}
