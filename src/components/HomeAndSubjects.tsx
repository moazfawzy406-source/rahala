import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CaretRight } from '@phosphor-icons/react';
import type {
  AuthUser,
  MaterialKind,
  MaterialRecord,
  MaterialSearchResult,
  SectionRecord,
  StudyReminderRecord,
  SubjectRecord,
} from '../../shared/types';
import { formatRemainingCountdown } from '../hooks/useStudyReminders';
import { ApiError, apiRequest } from '../lib/api';
import { MATERIAL_KIND_LABELS } from '../lib/formatters';
import { ExamCountdownBanner } from './ExamCountdownBanner';
import { FEATURE_FLAGS } from '../lib/features';
import { Icons, SubjectIcon } from './Icons';
import { NumberTicker, SpotlightCard } from './MotionPrimitives';
import { SubjectStudyView } from './SubjectStudyView';
import { ConfirmDialog, EmptyState, ErrorRetryPanel, ModalShell, SubjectGridSkeleton } from './UI';

function renderMaterialKindIcon(kind: MaterialKind) {
  switch (kind) {
    case 'pdf':
      return <Icons.FileText className="w-4 h-4 text-[var(--accent)] shrink-0" />;
    case 'video':
      return <Icons.Play className="w-4 h-4 text-[var(--success)] shrink-0" />;
    case 'doc':
      return <Icons.BookOpen className="w-4 h-4 text-[var(--accent)] shrink-0" />;
    case 'telegram':
      return <Icons.Send className="w-4 h-4 text-[var(--accent)] shrink-0" />;
    default:
      return <Icons.Link className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />;
  }
}

export function HomeAndSubjects({
  user,
  selectedSubjectId,
  onSelectSubject,
  onNavigateTab,
  refreshTrigger,
  unreadChatCount,
  nextReminder,
  activeReminderCount,
  nowTick,
  getSubjectColor,
  onOpenReminders,
  onToast,
}: {
  user: AuthUser;
  selectedSubjectId: string | null;
  onSelectSubject: (id: string | null) => void;
  onNavigateTab: (tab: 'subjects' | 'dashboard' | 'majalis' | 'chat' | 'admin' | 'account') => void;
  refreshTrigger: number;
  unreadChatCount: number;
  nextReminder: StudyReminderRecord | null;
  activeReminderCount: number;
  nowTick: number;
  getSubjectColor?: (subjectId: string | null | undefined, fallbackColor?: string) => string;
  onOpenReminders: (subjectId?: string | null) => void;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [materialSearchResults, setMaterialSearchResults] = useState<MaterialSearchResult[]>([]);
  const [materialSearchLoading, setMaterialSearchLoading] = useState(false);

  const lastStudyStorageKey = `rahhala:last_study:${user.id}`;
  const [lastStudy, setLastStudy] = useState<{
    subjectId: string;
    subjectName: string;
    materialTitle?: string;
    visitedAt: number;
  } | null>(() => {
    try {
      const raw = localStorage.getItem(`rahhala:last_study:${user.id}`);
      const parsed = raw ? (JSON.parse(raw) as Partial<{ subjectId: string; subjectName: string; materialTitle?: string; visitedAt: number }>) : null;
      return parsed && typeof parsed.subjectId === 'string' && typeof parsed.subjectName === 'string'
        ? {
            subjectId: parsed.subjectId,
            subjectName: parsed.subjectName,
            materialTitle: typeof parsed.materialTitle === 'string' ? parsed.materialTitle : undefined,
            visitedAt: typeof parsed.visitedAt === 'number' ? parsed.visitedAt : Date.now(),
          }
        : null;
    } catch {
      return null;
    }
  });

  const rememberStudyVisit = useCallback(
    (subjectId: string, subjectName: string, materialTitle?: string) => {
      const entry = { subjectId, subjectName, materialTitle, visitedAt: Date.now() };
      setLastStudy(entry);
      try {
        localStorage.setItem(lastStudyStorageKey, JSON.stringify(entry));
      } catch {
        // ignore storage quota
      }
    },
    [lastStudyStorageKey]
  );

  // Subject detail state
  const [subjectDetail, setSubjectDetail] = useState<{
    subject: SubjectRecord;
    sections: SectionRecord[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [subjectSubTab, setSubjectSubTab] = useState<'lectures' | 'book' | 'summaries' | 'exams'>('lectures');
  const [adminAddMenuOpen, setAdminAddMenuOpen] = useState(false);
  const [adminActionSignal, setAdminActionSignal] = useState<{
    kind: 'unit' | 'doc' | 'import' | 'quiz';
    seq: number;
  } | null>(null);
  const [showLegacyResources, setShowLegacyResources] = useState(false);

  useEffect(() => {
    setSubjectSubTab('lectures');
    setAdminAddMenuOpen(false);
    setShowLegacyResources(false);
  }, [selectedSubjectId]);

  // Resource edit/delete/menu modals (admin/owner)
  const [editingMaterial, setEditingMaterial] = useState<MaterialRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editKind, setEditKind] = useState<MaterialKind>('link');
  const [editNote, setEditNote] = useState('');
  const [editSectionId, setEditSectionId] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  const [deletingMaterial, setDeletingMaterial] = useState<MaterialRecord | null>(null);
  const [deletingSubjectConfirm, setDeletingSubjectConfirm] = useState(false);
  const [sectionToDelete, setSectionToDelete] = useState<SectionRecord | null>(null);
  const [moveSectionTargetId, setMoveSectionTargetId] = useState<string>('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const isAdminOrOwner = user.role === 'admin' || user.role === 'owner';

  const loadSubjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ subjects?: SubjectRecord[] }>('/api/resources/subjects');
      setSubjects(Array.isArray(res?.subjects) ? res.subjects : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تحميل المواد الدراسية');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSubjectDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res = await apiRequest<{ subject?: SubjectRecord; sections?: SectionRecord[] }>(
        `/api/resources/subjects/${encodeURIComponent(id)}`
      );
      if (!res?.subject) {
        throw new Error('تعذر تحميل محتوى المادة');
      }
      const normalizedSections = (Array.isArray(res.sections) ? res.sections : []).map((sec) => ({
        ...sec,
        materials: Array.isArray(sec.materials) ? sec.materials : [],
      }));
      setSubjectDetail({ subject: res.subject, sections: normalizedSections });
      rememberStudyVisit(res.subject.id, res.subject.name);
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'تعذر تحميل محتوى المادة');
    } finally {
      setDetailLoading(false);
    }
  }, [rememberStudyVisit]);

  useEffect(() => {
    void loadSubjects();
  }, [loadSubjects, refreshTrigger]);

  useEffect(() => {
    if (selectedSubjectId) {
      void loadSubjectDetail(selectedSubjectId);
    } else {
      setSubjectDetail(null);
    }
  }, [selectedSubjectId, loadSubjectDetail, refreshTrigger]);

  useEffect(() => {
    const q = search.trim();
    if (!q) {
      setMaterialSearchResults([]);
      setMaterialSearchLoading(false);
      return;
    }
    setMaterialSearchLoading(true);
    const id = window.setTimeout(() => {
      apiRequest<{ results?: MaterialSearchResult[] }>(
        `/api/resources/search?q=${encodeURIComponent(q)}`,
        { background: true }
      )
        .then((res) => setMaterialSearchResults(Array.isArray(res?.results) ? res.results : []))
        .catch(() => setMaterialSearchResults([]))
        .finally(() => setMaterialSearchLoading(false));
    }, 200);
    return () => window.clearTimeout(id);
  }, [search]);

  const filteredSubjects = useMemo(() => {
    const list = Array.isArray(subjects) ? subjects : [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => s.name.toLowerCase().includes(q));
  }, [subjects, search]);

  const openEditModal = (m: MaterialRecord) => {
    setOpenMenuId(null);
    setEditingMaterial(m);
    setEditTitle(m.title);
    setEditUrl(m.url);
    setEditKind(m.kind);
    setEditNote(m.note);
    setEditSectionId(m.sectionId);
  };

  const handleSaveMaterialEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaterial) return;
    setEditBusy(true);
    try {
      await apiRequest(`/api/resources/materials/${encodeURIComponent(editingMaterial.id)}`, {
        method: 'PATCH',
        body: {
          title: editTitle,
          url: editUrl,
          kind: editKind,
          note: editNote,
          sectionId: editSectionId,
        },
      });
      onToast('تم تحديث المحتوى بنجاح');
      setEditingMaterial(null);
      if (selectedSubjectId) await loadSubjectDetail(selectedSubjectId);
      await loadSubjects();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تحديث المحتوى', true);
    } finally {
      setEditBusy(false);
    }
  };

  const handleReorderMaterial = async (m: MaterialRecord, direction: 'up' | 'down') => {
    setOpenMenuId(null);
    try {
      await apiRequest(`/api/resources/materials/${encodeURIComponent(m.id)}`, {
        method: 'PATCH',
        body: { direction },
      });
      if (selectedSubjectId) await loadSubjectDetail(selectedSubjectId);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تغيير الترتيب', true);
    }
  };

  const handleDeleteMaterial = async () => {
    if (!deletingMaterial) return;
    setDeleteBusy(true);
    try {
      await apiRequest(`/api/resources/materials/${encodeURIComponent(deletingMaterial.id)}`, {
        method: 'DELETE',
      });
      onToast('تم حذف المحتوى');
      setDeletingMaterial(null);
      if (selectedSubjectId) await loadSubjectDetail(selectedSubjectId);
      await loadSubjects();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حذف المحتوى', true);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleDeleteSubject = async () => {
    if (!selectedSubjectId) return;
    setDeleteBusy(true);
    try {
      await apiRequest(`/api/resources/subjects/${encodeURIComponent(selectedSubjectId)}`, {
        method: 'DELETE',
      });
      onToast('تم حذف المادة الدراسية وجميع أقسامها ومحتواها');
      setDeletingSubjectConfirm(false);
      onSelectSubject(null);
      await loadSubjects();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حذف المادة', true);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleDeleteSection = async (mode: 'move' | 'cascade') => {
    if (!sectionToDelete) return;
    setDeleteBusy(true);
    try {
      await apiRequest(`/api/resources/sections/${encodeURIComponent(sectionToDelete.id)}`, {
        method: 'DELETE',
        body:
          mode === 'move' && moveSectionTargetId
            ? { moveToSectionId: moveSectionTargetId }
            : { confirmCascade: true },
      });
      onToast('تم حذف القسم');
      setSectionToDelete(null);
      setMoveSectionTargetId('');
      if (selectedSubjectId) await loadSubjectDetail(selectedSubjectId);
      await loadSubjects();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حذف القسم', true);
    } finally {
      setDeleteBusy(false);
    }
  };

  // SUBJECT DETAIL VIEW — Exact Adobe Illustrator Blueprint (تصميم الموقع.ai)
  if (selectedSubjectId) {
    const triggerAdminAction = (kind: 'unit' | 'doc' | 'import' | 'quiz') => {
      setAdminAddMenuOpen(false);
      if (kind === 'quiz' || kind === 'import') {
        setSubjectSubTab('exams');
      }
      setAdminActionSignal({ kind, seq: Date.now() });
    };

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="rahhala-illus-shell rounded-[28px] sm:rounded-[34px] overflow-hidden min-h-[72vh] flex flex-col"
      >
        {/* Wavy Sky-Blue Header matching تصميم الموقع.ai */}
        <header className="relative pt-6 sm:pt-8 pb-14 sm:pb-16 px-4 sm:px-8 select-none">
          {/* Sky-blue fill behind wave */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{ backgroundColor: 'var(--illus-wave)' }}
          />
          {/* Organic double-crest bottom wave curving into the airy gradient */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1440 160"
            preserveAspectRatio="none"
            className="absolute bottom-[-1px] left-0 right-0 w-full h-[64px] sm:h-[82px] pointer-events-none"
          >
            <path
              d="M0,48 C90,96 200,118 320,86 C430,56 490,26 600,48 C705,70 790,114 910,94 C1030,74 1110,20 1235,38 C1325,52 1385,78 1440,86 L1440,160 L0,160 Z"
              fill="var(--illus-page-top)"
            />
          </svg>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            {/* Right side (RTL): Back Chevron + Bold Subject Title */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <motion.button
                whileTap={{ scale: 0.92 }}
                type="button"
                onClick={() => onSelectSubject(null)}
                aria-label="العودة إلى المواد"
                className="min-h-[42px] min-w-[42px] rounded-full flex items-center justify-center hover:bg-black/10 transition-colors shrink-0"
                style={{ color: 'var(--illus-header-text)' }}
              >
                <CaretRight weight="bold" className="w-6 h-6 sm:w-7 sm:h-7" />
              </motion.button>
              <h1
                className="text-lg sm:text-2xl font-extrabold truncate tracking-tight"
                style={{ color: 'var(--illus-header-text)' }}
              >
                {subjectDetail?.subject.name || 'المادة الدراسية'}
              </h1>
            </div>

            {/* Left side (RTL): Cobalt Rounded Pills */}
            <div className="flex items-center gap-2 shrink-0 relative">
              {subjectDetail && (
                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  type="button"
                  onClick={() => onOpenReminders(subjectDetail.subject.id)}
                  className="min-h-[38px] sm:min-h-[42px] px-4 sm:px-5 rounded-full text-xs sm:text-sm font-extrabold shadow-sm transition-all flex items-center gap-1.5 border"
                  style={{
                    backgroundColor: 'var(--illus-header-pill-bg)',
                    color: 'var(--illus-header-pill-fg)',
                    borderColor: 'var(--illus-header-pill-border)',
                  }}
                >
                  <span>ضبط منبه</span>
                </motion.button>
              )}

              {isAdminOrOwner && subjectDetail && (
                <>
                  <div className="relative">
                    <motion.button
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={() => setAdminAddMenuOpen((v) => !v)}
                      aria-expanded={adminAddMenuOpen}
                      className="min-h-[38px] sm:min-h-[42px] px-4 sm:px-5 rounded-full text-xs sm:text-sm font-extrabold shadow-sm transition-all flex items-center gap-1.5 border"
                      style={{
                        backgroundColor: 'var(--illus-header-pill-bg)',
                        color: 'var(--illus-header-pill-fg)',
                        borderColor: 'var(--illus-header-pill-border)',
                      }}
                    >
                      <Icons.Plus className="w-3.5 h-3.5" />
                      <span>إضافة محتوى</span>
                    </motion.button>

                    <AnimatePresence>
                      {adminAddMenuOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.97 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="absolute left-0 mt-2 w-56 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] shadow-2xl p-1.5 z-40"
                        >
                          <button
                            type="button"
                            onClick={() => triggerAdminAction('unit')}
                            className="w-full min-h-[40px] px-3 rounded-xl text-right text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] flex items-center gap-2"
                          >
                            <Icons.Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                            <span>إضافة محاضرة / وحدة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerAdminAction('doc')}
                            className="w-full min-h-[40px] px-3 rounded-xl text-right text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] flex items-center gap-2"
                          >
                            <Icons.FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
                            <span>إضافة تفريغ / ملخص / PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerAdminAction('import')}
                            className="w-full min-h-[40px] px-3 rounded-xl text-right text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] flex items-center gap-2"
                          >
                            <Icons.Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                            <span>استيراد أسئلة JSON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerAdminAction('quiz')}
                            className="w-full min-h-[40px] px-3 rounded-xl text-right text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] flex items-center gap-2"
                          >
                            <Icons.CheckCircle className="w-3.5 h-3.5 text-[var(--accent)]" />
                            <span>إنشاء اختبار بزمن</span>
                          </button>
                          <div className="my-1 border-t border-[var(--divider)]" />
                          <button
                            type="button"
                            onClick={() => {
                              setAdminAddMenuOpen(false);
                              onNavigateTab('admin');
                            }}
                            className="w-full min-h-[38px] px-3 rounded-xl text-right text-xs font-bold text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] flex items-center gap-2"
                          >
                            <Icons.Settings className="w-3.5 h-3.5" />
                            <span>لوحة الإدارة الكاملة</span>
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeletingSubjectConfirm(true)}
                    aria-label="حذف المادة الدراسية"
                    title="حذف المادة الدراسية"
                    className="min-h-[38px] min-w-[38px] rounded-full bg-red-600/15 text-red-700 dark:text-red-300 flex items-center justify-center hover:bg-red-600/25 transition-colors"
                  >
                    <Icons.Trash className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Body Content inside airy white → sky-blue gradient */}
        <div
          className="flex-1 px-4 sm:px-8 pb-8 sm:pb-10 space-y-6 sm:space-y-7"
          onClick={() => {
            if (adminAddMenuOpen) setAdminAddMenuOpen(false);
          }}
        >
          {/* 4 Exact Rounded Pill Tabs matching تصميم الموقع.ai */}
          {subjectDetail && (
            <nav
              role="tablist"
              aria-label="أقسام المادة"
              className="grid grid-cols-4 gap-2 sm:gap-5 max-w-4xl mx-auto"
            >
              {(
                [
                  { id: 'lectures', label: 'المحاضرات' },
                  { id: 'book', label: 'الكتاب' },
                  { id: 'summaries', label: 'ملخصات' },
                  { id: 'exams', label: 'امتحانات' },
                ] as const
              ).map(({ id, label }) => {
                const active = subjectSubTab === id;
                return (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={active}
                    type="button"
                    onClick={() => setSubjectSubTab(id)}
                    className="relative min-h-[42px] sm:min-h-[46px] px-2 sm:px-6 rounded-full text-[12px] sm:text-[17px] font-extrabold transition-colors flex items-center justify-center whitespace-nowrap"
                    style={{
                      backgroundColor: active ? 'transparent' : 'var(--illus-pill-idle-bg)',
                      color: active ? 'var(--illus-pill-active-fg)' : 'var(--illus-pill-idle-fg)',
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId="illus-subject-tab-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full shadow-md"
                        style={{ backgroundColor: 'var(--illus-pill-active-bg)' }}
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {detailLoading ? (
            <div className="space-y-3.5 max-w-4xl mx-auto">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-[54px] rounded-full animate-pulse opacity-60"
                  style={{ backgroundColor: 'var(--illus-pill-idle-bg)' }}
                />
              ))}
            </div>
          ) : detailError ? (
            <div className="max-w-4xl mx-auto">
              <ErrorRetryPanel message={detailError} onRetry={() => loadSubjectDetail(selectedSubjectId)} />
            </div>
          ) : subjectDetail ? (
            <div className="max-w-4xl mx-auto space-y-6">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={subjectSubTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                >
                  <SubjectStudyView
                    user={user}
                    subjectId={subjectDetail.subject.id}
                    subjectName={subjectDetail.subject.name}
                    mode={subjectSubTab}
                    adminActionSignal={adminActionSignal}
                    onToast={onToast}
                  />
                </motion.div>
              </AnimatePresence>

              {/* Subtle toggle to keep legacy resources accessible without cluttering the Illustrator design */}
              {subjectDetail.sections.length > 0 && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowLegacyResources((v) => !v)}
                    className="mx-auto flex items-center gap-1.5 text-xs font-bold opacity-75 hover:opacity-100 transition-opacity px-4 py-2 rounded-full"
                    style={{
                      color: 'var(--illus-pill-idle-fg)',
                      backgroundColor: 'var(--illus-pill-idle-bg)',
                    }}
                  >
                    <Icons.Link className="w-3.5 h-3.5" />
                    <span>
                      {showLegacyResources
                        ? 'إخفاء المصادر الإضافية'
                        : `مصادر وأقسام إضافية (${subjectDetail.sections.length})`}
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {showLegacyResources && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden mt-3 space-y-4"
                      >
                        {subjectDetail.sections.map((section) => {
                          const isCollapsed = Boolean(collapsedSections[section.id]);
                          const otherSections = subjectDetail.sections.filter((s) => s.id !== section.id);
                          return (
                            <section key={section.id} className="rahhala-card overflow-visible">
                              <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-[var(--divider)]">
                                <button
                                  type="button"
                                  aria-expanded={!isCollapsed}
                                  onClick={() =>
                                    setCollapsedSections((prev) => ({
                                      ...prev,
                                      [section.id]: !prev[section.id],
                                    }))
                                  }
                                  className="flex-1 min-h-[44px] flex items-center justify-between gap-3 text-right"
                                >
                                  <div className="flex items-center gap-2.5">
                          <span className="font-bold text-base text-[var(--accent)]">
                            {section.label}
                          </span>
                          <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                            · {section.materials.length}
                          </span>
                        </div>
                        <Icons.ChevronDown
                          className={`w-5 h-5 text-[var(--text-secondary)] transition-transform ${
                            isCollapsed ? 'rotate-90' : ''
                          }`}
                        />
                      </button>

                      {isAdminOrOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            setSectionToDelete(section);
                            setMoveSectionTargetId(otherSections[0]?.id || '');
                          }}
                          aria-label={`حذف قسم ${section.label}`}
                          className="min-h-[40px] min-w-[40px] rounded-xl text-[var(--text-secondary)] hover:text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center justify-center"
                        >
                          <Icons.Trash className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {!isCollapsed && (
                      <div className="p-4">
                        {section.materials.length === 0 ? (
                          <p className="text-sm text-[var(--text-secondary)] py-4 text-center">
                            لسه مفيش محتوى في القسم ده.
                          </p>
                        ) : (
                          <div className="divide-y divide-[var(--divider)]">
                            {section.materials.map((m, idx) => (
                              <div
                                key={m.id}
                                className="py-3.5 first:pt-1 last:pb-1 flex items-start justify-between gap-3 relative"
                              >
                                <a
                                  href={m.url}
                                  target="_blank"
                                  rel="noopener noreferrer nofollow"
                                  onClick={() =>
                                    subjectDetail &&
                                    rememberStudyVisit(
                                      subjectDetail.subject.id,
                                      subjectDetail.subject.name,
                                      m.title
                                    )
                                  }
                                  className="flex-1 min-w-0 group flex items-start gap-3"
                                >
                                  <span className="w-9 h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] flex items-center justify-center shrink-0 mt-0.5">
                                    {renderMaterialKindIcon(m.kind)}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                      <span className="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors break-words">
                                        {m.title}
                                      </span>
                                      <Icons.ExternalLink className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)] mt-1">
                                      <span>{MATERIAL_KIND_LABELS[m.kind]}</span>
                                      {m.note && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="break-words">{m.note}</span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </a>

                                {isAdminOrOwner && (
                                  <div className="relative shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenMenuId((cur) => (cur === m.id ? null : m.id))
                                      }
                                      aria-label={`إدارة ${m.title}`}
                                      className="min-h-[44px] min-w-[44px] rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] flex items-center justify-center"
                                    >
                                      <Icons.MoreVertical className="w-4 h-4" />
                                    </button>

                                    {openMenuId === m.id && (
                                      <div className="absolute left-0 top-11 z-30 w-48 rahhala-card p-1.5 shadow-xl">
                                        <button
                                          type="button"
                                          onClick={() => openEditModal(m)}
                                          className="w-full min-h-[40px] px-3 rounded-xl text-right text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] flex items-center gap-2"
                                        >
                                          <Icons.Edit className="w-4 h-4" />
                                          <span>تعديل أو نقل لقسم</span>
                                        </button>
                                        {idx > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => handleReorderMaterial(m, 'up')}
                                            className="w-full min-h-[40px] px-3 rounded-xl text-right text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] flex items-center gap-2"
                                          >
                                            <Icons.ArrowUp className="w-4 h-4" />
                                            <span>تحريك لأعلى</span>
                                          </button>
                                        )}
                                        {idx < section.materials.length - 1 && (
                                          <button
                                            type="button"
                                            onClick={() => handleReorderMaterial(m, 'down')}
                                            className="w-full min-h-[40px] px-3 rounded-xl text-right text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] flex items-center gap-2"
                                          >
                                            <Icons.ArrowDown className="w-4 h-4" />
                                            <span>تحريك لأسفل</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            setDeletingMaterial(m);
                                          }}
                                          className="w-full min-h-[40px] px-3 rounded-xl text-right text-xs font-semibold text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center gap-2"
                                        >
                                          <Icons.Trash className="w-4 h-4" />
                                          <span>حذف المحتوى</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      )}
                    </section>
                  );
                })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Edit Material Modal */}
        <ModalShell
          open={Boolean(editingMaterial)}
          onClose={() => setEditingMaterial(null)}
          title="تعديل المحتوى"
        >
          <form onSubmit={handleSaveMaterialEdit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                القسم
              </label>
              <select
                value={editSectionId}
                onChange={(e) => setEditSectionId(e.target.value)}
                className="rahhala-input w-full px-3 py-2"
              >
                {subjectDetail?.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                العنوان
              </label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="rahhala-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                نوع المحتوى
              </label>
              <select
                value={editKind}
                onChange={(e) => setEditKind(e.target.value as MaterialKind)}
                className="rahhala-input w-full px-3 py-2"
              >
                {Object.entries(MATERIAL_KIND_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                الرابط
              </label>
              <input
                type="url"
                dir="ltr"
                required
                value={editUrl}
                onChange={(e) => setEditUrl(e.target.value)}
                className="rahhala-input w-full px-3 py-2 text-left"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                ملاحظة (اختياري)
              </label>
              <input
                type="text"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                className="rahhala-input w-full px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMaterial(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface)] text-sm font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold disabled:opacity-60"
              >
                {editBusy ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
            </div>
          </form>
        </ModalShell>

        <ConfirmDialog
          open={Boolean(deletingMaterial)}
          onClose={() => setDeletingMaterial(null)}
          onConfirm={handleDeleteMaterial}
          title="حذف المحتوى"
          message={`هل تريد حذف "${deletingMaterial?.title}" من هذا القسم؟`}
          confirmLabel="حذف"
          destructive
          busy={deleteBusy}
        />

        <ConfirmDialog
          open={deletingSubjectConfirm}
          onClose={() => setDeletingSubjectConfirm(false)}
          onConfirm={handleDeleteSubject}
          title="حذف المادة الدراسية"
          message={`تحذير: حذف مادة "${subjectDetail?.subject.name}" سيحذف نهائيًا جميع أقسامها وروابطها (${subjectDetail?.subject.materialCount ?? 0} محتوى).`}
          confirmLabel="حذف المادة بالكامل"
          destructive
          busy={deleteBusy}
        />

        {/* Safe Section Delete Modal (move resources or cascade confirm) */}
        <ModalShell
          open={Boolean(sectionToDelete)}
          onClose={() => setSectionToDelete(null)}
          title={`حذف قسم "${sectionToDelete?.label}"`}
          maxWidth="max-w-md"
        >
          {sectionToDelete && (
            <div className="space-y-4">
              {sectionToDelete.materials.length > 0 ? (
                <>
                  <p className="text-sm text-[var(--text-secondary)]">
                    هذا القسم يحتوي على {sectionToDelete.materials.length} روابط دراسية. يمكنك نقلها لقسم آخر قبل الحذف أو حذفها مع القسم.
                  </p>
                  {subjectDetail && subjectDetail.sections.filter((s) => s.id !== sectionToDelete.id).length > 0 && (
                    <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] space-y-3">
                      <label className="block text-xs font-bold text-[var(--text-primary)]">
                        نقل الروابط إلى قسم آخر ثم الحذف:
                      </label>
                      <select
                        value={moveSectionTargetId}
                        onChange={(e) => setMoveSectionTargetId(e.target.value)}
                        className="rahhala-input w-full px-3 py-2"
                      >
                        {subjectDetail.sections
                          .filter((s) => s.id !== sectionToDelete.id)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={deleteBusy || !moveSectionTargetId}
                        onClick={() => handleDeleteSection('move')}
                        className="w-full min-h-[44px] rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold"
                      >
                        نقل المحتوى وحذف القسم
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => handleDeleteSection('cascade')}
                    className="w-full min-h-[44px] rounded-xl bg-[var(--error)] text-white text-sm font-bold"
                  >
                    حذف القسم مع جميع روابطه نهائيًا
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm text-[var(--text-secondary)]">
                    القسم فارغ حاليًا. هل تريد حذفه؟
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSectionToDelete(null)}
                      className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface)] text-sm font-semibold"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      disabled={deleteBusy}
                      onClick={() => handleDeleteSection('cascade')}
                      className="min-h-[44px] px-5 rounded-xl bg-[var(--error)] text-white text-sm font-bold"
                    >
                      حذف القسم
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </ModalShell>
      </motion.div>
    );
  }

  // HOME SCREEN
  return (
    <div className="space-y-6">
      {/* Bold Cobalt × Azure × Sky Bento Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 280, damping: 26 }}
      >
        <SpotlightCard
          spotlightOpacity={0.22}
          className="rahhala-hero-banner rounded-[28px] p-6 sm:p-8"
        >
        <motion.div
          aria-hidden="true"
          animate={{ x: [0, 18, 0], y: [0, -12, 0] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-24 -left-16 w-72 h-72 rounded-full blur-3xl opacity-35"
          style={{ background: '#4BB8FA' }}
        />
        <motion.div
          aria-hidden="true"
          animate={{ x: [0, -14, 0], y: [0, 16, 0] }}
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -bottom-24 -right-12 w-64 h-64 rounded-full blur-3xl opacity-25"
          style={{ background: '#C4E2F5' }}
        />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#4BB8FA]/22 border border-[#C4E2F5]/45 text-[#FFFFFF] text-[11px] font-extrabold mb-3">
              منصة الدفعة الدراسية
            </span>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#FFFFFF] leading-tight">
              أهلًا بعودتك <span className="text-[#C4E2F5]">{user.displayName}</span>
            </h1>
            <p className="text-sm sm:text-base text-[#C4E2F5] mt-1.5">
              كل محاضراتك، تفريغاتك، ملخصاتك، واختباراتك في مكان واحد
            </p>
          </div>
        </div>

        {/* Tactile Bento Quick Actions (balanced grid when Chat/Majalis hidden) */}
        <div
          className={`relative grid gap-3 mt-6 ${
            FEATURE_FLAGS.chat && FEATURE_FLAGS.majalis
              ? 'grid-cols-2 sm:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-3'
          }`}
        >
          <motion.button
            type="button"
            whileHover={{ y: -4, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 24 }}
            onClick={() => onOpenReminders(null)}
            className="min-h-[60px] px-4 py-3.5 rounded-2xl bg-white/12 hover:bg-[#4BB8FA]/28 backdrop-blur-md border border-[#C4E2F5]/30 hover:border-[#FFFFFF] flex items-center justify-between gap-2 text-right transition-colors"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icons.AlarmClock className="w-5 h-5 text-[#C4E2F5] shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold text-[#FFFFFF] truncate">
                منبه المذاكرة
              </span>
            </span>
            {activeReminderCount > 0 && (
              <NumberTicker
                value={activeReminderCount}
                className="text-xs font-extrabold text-[#FFFFFF] shrink-0"
              />
            )}
          </motion.button>

          {FEATURE_FLAGS.chat && (
            <motion.button
              type="button"
              whileHover={{ y: -4, scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 400, damping: 24 }}
              onClick={() => onNavigateTab('chat')}
              className="min-h-[60px] px-4 py-3.5 rounded-2xl bg-white/12 hover:bg-[#4BB8FA]/28 backdrop-blur-md border border-[#C4E2F5]/30 hover:border-[#FFFFFF] flex items-center justify-between gap-2 text-right transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Icons.MessageSquare className="w-5 h-5 text-[#C4E2F5] shrink-0" />
                <span className="text-xs sm:text-sm font-extrabold text-[#FFFFFF]">
                  المحادثة
                </span>
              </span>
              {unreadChatCount > 0 && (
                <NumberTicker
                  value={unreadChatCount}
                  className="text-xs font-extrabold text-[#FFFFFF]"
                />
              )}
            </motion.button>
          )}

          {FEATURE_FLAGS.majalis ? (
            <motion.button
              type="button"
              whileHover={{ y: -4, scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 400, damping: 24 }}
              onClick={() => onNavigateTab('majalis')}
              className="min-h-[60px] px-4 py-3.5 rounded-2xl bg-white/12 hover:bg-[#4BB8FA]/28 backdrop-blur-md border border-[#C4E2F5]/30 hover:border-[#FFFFFF] flex items-center gap-2.5 text-right transition-colors"
            >
              <Icons.Video className="w-5 h-5 text-[#C4E2F5] shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold text-[#FFFFFF]">
                مجالس المذاكرة
              </span>
            </motion.button>
          ) : (
            <motion.button
              type="button"
              whileHover={{ y: -4, scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 400, damping: 24 }}
              onClick={() => onNavigateTab('dashboard')}
              className="min-h-[60px] px-4 py-3.5 rounded-2xl bg-white/12 hover:bg-[#4BB8FA]/28 backdrop-blur-md border border-[#C4E2F5]/30 hover:border-[#FFFFFF] flex items-center gap-2.5 text-right transition-colors"
            >
              <Icons.BarChart className="w-5 h-5 text-[#C4E2F5] shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold text-[#FFFFFF]">
                لوحة الإنجاز
              </span>
            </motion.button>
          )}

          <motion.button
            type="button"
            whileHover={{ y: -4, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 24 }}
            onClick={() => onNavigateTab('account')}
            className="min-h-[60px] px-4 py-3.5 rounded-2xl bg-white/12 hover:bg-[#4BB8FA]/28 backdrop-blur-md border border-[#C4E2F5]/30 hover:border-[#FFFFFF] flex items-center gap-2.5 text-right transition-colors"
          >
            <Icons.User className="w-5 h-5 text-[#C4E2F5] shrink-0" />
            <span className="text-xs sm:text-sm font-extrabold text-[#FFFFFF]">
              حسابي
            </span>
          </motion.button>
        </div>

        {/* Upcoming Study Reminder Strip */}
        <div className="relative mt-5 pt-3.5 border-t border-[#C4E2F5]/22 flex flex-wrap items-center justify-between gap-2 text-xs">
          {nextReminder ? (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: getSubjectColor
                      ? getSubjectColor(nextReminder.subjectId)
                      : '#4BB8FA',
                  }}
                  aria-hidden="true"
                />
                <span className="text-[#C4E2F5]">المنبه القادم:</span>
                <span className="font-bold text-[#FFFFFF] truncate">
                  {nextReminder.subjectName}
                </span>
                <span aria-hidden="true" className="text-[#C4E2F5]/60">·</span>
                <span className="font-extrabold text-[#FFFFFF] tabular-nums">
                  {formatRemainingCountdown(nextReminder.remindAt, nowTick)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenReminders(nextReminder.subjectId)}
                className="font-bold text-[#C4E2F5] hover:text-white hover:underline whitespace-nowrap"
              >
                إدارة التذكيرات
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-[#C4E2F5]">
                <Icons.Clock className="w-4 h-4 text-[#4BB8FA] shrink-0" />
                <span>اضبط منبهاً لمادة معينة ليتم تنبيهك داخل الموقع في موعد المذاكرة.</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenReminders(null)}
                className="font-bold text-[#FFFFFF] hover:underline whitespace-nowrap"
              >
                + ضبط منبه جديد
              </button>
            </>
          )}
        </div>
        {/* Resume Last Study Quick Strip */}
        {lastStudy && subjects.some((s) => s.id === lastStudy.subjectId) && (
          <div className="relative mt-3 pt-3 border-t border-[#C4E2F5]/22 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Icons.BookOpen className="w-4 h-4 text-[#4BB8FA] shrink-0" />
              <span className="text-[#C4E2F5]">أكمل من حيث توقفت:</span>
              <span className="font-bold text-[#FFFFFF] truncate">
                {lastStudy.subjectName}
                {lastStudy.materialTitle ? ` · ${lastStudy.materialTitle}` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectSubject(lastStudy.subjectId)}
              className="font-bold text-[#FFFFFF] hover:underline whitespace-nowrap"
            >
              فتح المادة
            </button>
          </div>
        )}
        </SpotlightCard>
      </motion.section>

      {/* Live Year 2 Exam Schedule Countdown */}
      {subjects.length > 0 && (
        <ExamCountdownBanner
          subjects={subjects}
          nowTick={nowTick}
          onSelectSubject={onSelectSubject}
        />
      )}

      <div data-pinned="subjects-search" className="rahhala-sticky-toolbar flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold">المواد الدراسية</h2>
          <div className="relative w-full sm:w-72">
            <Icons.Search className="w-4 h-4 text-[var(--text-secondary)] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث في المواد والملخصات…"
              aria-label="ابحث في المواد والمحتوى الدراسي"
              className="rahhala-input w-full pr-10 pl-3.5 py-2"
            />
          </div>
      </div>
      {/* Cross-Subject Material Search Results when searching */}
      {search.trim().length > 0 && (
        <section aria-labelledby="material-search-heading" className="rahhala-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="material-search-heading" className="text-sm sm:text-base font-extrabold text-[var(--text-primary)]">
              نتائج البحث داخل الدروس والملخصات
            </h2>
            <span className="text-xs text-[var(--text-secondary)] tabular-nums">
              {materialSearchLoading ? 'جاري البحث…' : `${materialSearchResults.length} نتيجة`}
            </span>
          </div>

          {!materialSearchLoading && materialSearchResults.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-2">
              لا توجد ملخصات أو روابط مطابقة لعبارة «{search.trim()}».
            </p>
          ) : (
            <div className="divide-y divide-[var(--divider)]">
              {materialSearchResults.map((res) => (
                <div key={res.id} className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                  <a
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    onClick={() => rememberStudyVisit(res.subjectId, res.subjectName, res.title)}
                    className="flex items-center gap-3 min-w-0 flex-1 group"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] flex items-center justify-center shrink-0">
                      {renderMaterialKindIcon(res.kind)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent)] truncate">
                        {res.title}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] truncate">
                        {res.subjectName} · {res.sectionLabel} · {MATERIAL_KIND_LABELS[res.kind]}
                      </div>
                    </div>
                  </a>
                  <button
                    type="button"
                    onClick={() => onSelectSubject(res.subjectId)}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text-primary)] shrink-0 whitespace-nowrap"
                  >
                    فتح المادة
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Subjects Grid */}
      <section aria-labelledby="subjects-grid-heading">
        <div className="flex items-center justify-between mb-3 px-1">
          <h2
            id="subjects-grid-heading"
            className="text-base font-extrabold text-[var(--text-primary)]"
          >
            المواد الدراسية
          </h2>
          <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
            <NumberTicker value={filteredSubjects.length} /> مادة
          </span>
        </div>

        {loading ? (
          <SubjectGridSkeleton />
        ) : error ? (
          <ErrorRetryPanel message={error} onRetry={loadSubjects} />
        ) : filteredSubjects.length === 0 ? (
          <EmptyState
            icon={<Icons.Search className="w-6 h-6" />}
            title={search.trim() ? 'لا توجد مادة بهذا الاسم' : 'لا توجد مواد مضافة بعد'}
            subtitle={search.trim() ? 'جرّب كلمة بحث أخرى أو راجع نتائج الدروس بالأعلى' : 'سيضيف المشرف المواد قريبًا'}
          />
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {filteredSubjects.map((s, idx) => {
              const cardColor = getSubjectColor ? getSubjectColor(s.id, s.accentColor) : s.accentColor;
              return (
              <motion.button
                key={s.id}
                type="button"
                initial={{ opacity: 0, y: 20, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                whileHover={{ y: -6, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                transition={{
                  type: 'spring',
                  stiffness: 320,
                  damping: 24,
                  delay: Math.min(idx * 0.045, 0.32),
                }}
                onClick={() => onSelectSubject(s.id)}
                className="rahhala-card rahhala-card-interactive relative overflow-hidden p-4 sm:p-5 text-right flex flex-col justify-between min-h-[152px] hover:border-[var(--accent)] group"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-8 -left-8 w-24 h-24 rounded-full blur-2xl opacity-15 group-hover:opacity-30 transition-opacity"
                  style={{ backgroundColor: cardColor }}
                />
                <div className="relative flex items-start justify-between gap-2 w-full">
                  <div
                    className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border border-white/10"
                    style={{
                      backgroundColor: `${cardColor}24`,
                      color: cardColor,
                    }}
                  >
                    <SubjectIcon name={s.iconName} className="w-5 h-5" />
                  </div>
                  <Icons.ChevronLeft className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-[var(--accent)] group-hover:-translate-x-0.5 transition-transform mt-1" />
                </div>

                <div className="relative mt-4">
                  <div className="font-bold text-sm sm:text-base text-[var(--text-primary)] line-clamp-2">
                    {s.name}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-1 tabular-nums">
                    {s.materialCount} محتوى · {s.sectionCount} أقسام
                  </div>
                </div>
              </motion.button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
