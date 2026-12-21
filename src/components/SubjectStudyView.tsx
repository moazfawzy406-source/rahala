import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Warning as AlertTriangle,
  BookmarkSimple as Bookmark,
  Checks as CheckCheck,
  CaretLeft as ChevronLeft,
  CaretRight as ChevronRight,
  Clock,
  Copy,
  Headphones,
  ArrowsOut as Maximize2,
  ArrowsIn as Minimize2,
  MagnifyingGlass as Search,
  Sparkle as Sparkles,
} from '@phosphor-icons/react';
import type {
  AuthUser,
  QuestionBankRecord,
  QuizAttemptDetailRecord,
  QuizAttemptMode,
  QuizAttemptSummaryRecord,
  QuizSummaryRecord,
  StudentMistakeRecord,
  StudyDocFormat,
  StudyDocType,
  StudyDocumentRecord,
  StudyUnitRecord,
  SubjectAcademicProgress,
} from '../../shared/types';
import { ApiError } from '../lib/api';
import {
  createCuratedQuiz,
  createStudyDocument,
  createStudyUnit,
  deleteCuratedQuiz,
  deleteStudyDocument,
  deleteStudyUnit,
  fetchAttemptDetail,
  fetchMyAcademicProgress,
  fetchMyAttempts,
  fetchMyMistakes,
  fetchQuestionBank,
  fetchStudyAssetAccessUrl,
  fetchStudyDocument,
  fetchStudyDocuments,
  fetchStudyUnits,
  fetchSubjectQuizzes,
  finalizeQuizAttempt,
  importQuestionsBatch,
  setDocumentProgress,
  setUnitCompleted,
  startQuizAttempt,
  submitAttemptAnswer,
  updateStudyUnit,
  uploadStudyPdf,
} from '../lib/studyApi';
import { Icons } from './Icons';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ConfirmDialog, EmptyState, ErrorRetryPanel, ModalShell } from './UI';

const DOC_TYPE_LABELS: Record<StudyDocType, string> = {
  lecture: 'محاضرة',
  transcript: 'تفريغ',
  note: 'مذكرة',
  summary: 'ملخص',
  book: 'كتاب',
  reference: 'مرجع',
};

const MODE_LABELS: Record<QuizAttemptMode, string> = {
  practice: 'تدريب',
  exam: 'اختبار بزمن',
  mistakes_review: 'مراجعة الأخطاء',
};

const DIFF_LABELS: Record<string, string> = {
  easy: 'سهل',
  medium: 'متوسط',
  hard: 'صعب',
};

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function SubjectStudyView({
  user,
  subjectId,
  subjectName,
  mode,
  subjectQuizCount,
  adminActionSignal,
  onRegisterBackHandler,
  onToast,
}: {
  user: AuthUser;
  subjectId: string;
  subjectName: string;
  mode: 'lectures' | 'book' | 'summaries' | 'exams';
  subjectQuizCount?: number;
  adminActionSignal?: { kind: 'unit' | 'doc' | 'import' | 'quiz'; seq: number } | null;
  onRegisterBackHandler?: (fn: (() => boolean) | null) => void;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const isAdminOrOwner = user.role === 'admin' || user.role === 'owner';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Study state
  const [units, setUnits] = useState<StudyUnitRecord[]>([]);
  const [documents, setDocuments] = useState<StudyDocumentRecord[]>([]);
  const [progress, setProgress] = useState<SubjectAcademicProgress | null>(null);
  const [expandedUnitIds, setExpandedUnitIds] = useState<Record<string, boolean>>({});
  const [openBars, setOpenBars] = useState<Record<string, boolean>>({
    audio: false,
    notes: false,
    transcripts: false,
    book: false,
    summaries: false,
    timed: false,
    pastExams: false,
    attempts: false,
    weak: false,
  });
  const toggleBar = useCallback((key: string) => {
    setOpenBars((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);
  const [docTypeFilter, setDocTypeFilter] = useState<StudyDocType | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);

  // Reader modal state
  const [readerDoc, setReaderDoc] = useState<StudyDocumentRecord | null>(null);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerPdfUrl, setReaderPdfUrl] = useState<string | null>(null);
  const [readerFontSize, setReaderFontSize] = useState<'sm' | 'md' | 'lg' | 'xl'>(() => {
    try {
      const saved = window.localStorage.getItem('rahhala:reader_font_size');
      if (saved === 'sm' || saved === 'md' || saved === 'lg' || saved === 'xl') return saved;
    } catch {
      // ignore storage errors
    }
    return 'md';
  });
  const [readerFullscreen, setReaderFullscreen] = useState(false);
  const [readScrollPct, setReadScrollPct] = useState(0);
  const [copiedReaderText, setCopiedReaderText] = useState(false);
  const readerBodyRef = useRef<HTMLDivElement | null>(null);

  const lastDocStorageKey = `rahhala:last_doc:${user.id}:${subjectId}`;
  const [lastDocId, setLastDocId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(`rahhala:last_doc:${user.id}:${subjectId}`);
    } catch {
      return null;
    }
  });

  // Inline unit audio/video link editor (admin/owner)
  const [editingLinkUnit, setEditingLinkUnit] = useState<StudyUnitRecord | null>(null);
  const [editingLinkUrl, setEditingLinkUrl] = useState('');
  const [savingLink, setSavingLink] = useState(false);

  // Quizzes state
  const [quizzes, setQuizzes] = useState<QuizSummaryRecord[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptSummaryRecord[]>([]);
  const [mistakes, setMistakes] = useState<StudentMistakeRecord[]>([]);
  const [activeAttempt, setActiveAttempt] = useState<QuizAttemptDetailRecord | null>(null);
  const [attemptBusy, setAttemptBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Admin modals state
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [unitTitle, setUnitTitle] = useState('');
  const [unitNumber, setUnitNumber] = useState('');
  const [unitDesc, setUnitDesc] = useState('');
  const [unitVideoUrl, setUnitVideoUrl] = useState('');
  const [unitPublished, setUnitPublished] = useState(true);
  const [savingUnit, setSavingUnit] = useState(false);

  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docUnitId, setDocUnitId] = useState('');
  const [docType, setDocType] = useState<StudyDocType>('summary');
  const [docFormat, setDocFormat] = useState<StudyDocFormat>('markdown');
  const [docTitle, setDocTitle] = useState('');
  const [docDesc, setDocDesc] = useState('');
  const [docMarkdown, setDocMarkdown] = useState('');
  const [docExternalUrl, setDocExternalUrl] = useState('');
  const [docPdfFile, setDocPdfFile] = useState<File | null>(null);
  const [docPublished, setDocPublished] = useState(true);
  const [savingDoc, setSavingDoc] = useState(false);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importUnitId, setImportUnitId] = useState('');
  const [importJsonText, setImportJsonText] = useState('');
  const [importingQuestions, setImportingQuestions] = useState(false);

  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [quizTitle, setQuizTitle] = useState('');
  const [quizDesc, setQuizDesc] = useState('');
  const [quizUnitId, setQuizUnitId] = useState('');
  const [quizTimeLimit, setQuizTimeLimit] = useState('15');
  const [bankQuestions, setBankQuestions] = useState<QuestionBankRecord[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Record<string, boolean>>({});
  const [savingQuiz, setSavingQuiz] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'unit' | 'doc' | 'quiz';
    id: string;
    label: string;
  } | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const examsLoadedForRef = useRef<string | null>(null);

  const loadExamsData = useCallback(async (force = false) => {
    if (!force && examsLoadedForRef.current === subjectId) return;
    examsLoadedForRef.current = subjectId;
    try {
      const [qRes, aRes, mRes] = await Promise.all([
        fetchSubjectQuizzes(subjectId).catch(() => [] as QuizSummaryRecord[]),
        fetchMyAttempts(subjectId).catch(() => [] as QuizAttemptSummaryRecord[]),
        fetchMyMistakes(subjectId).catch(() => [] as StudentMistakeRecord[]),
      ]);
      setQuizzes(qRes);
      setAttempts(aRes);
      setMistakes(mRes);
    } catch {
      examsLoadedForRef.current = null;
    }
  }, [subjectId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, dRes, pRes] = await Promise.all([
        fetchStudyUnits(subjectId),
        fetchStudyDocuments(subjectId),
        fetchMyAcademicProgress(subjectId).catch(() => [] as SubjectAcademicProgress[]),
      ]);
      setUnits(uRes);
      setDocuments(dRes);
      setProgress(pRes[0] ?? null);
      if (examsLoadedForRef.current === subjectId) {
        await loadExamsData(true);
      }
      if (uRes.length > 0 && Object.keys(expandedUnitIds).length === 0) {
        setExpandedUnitIds({ [uRes[0].id]: true });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تحميل محتوى المذاكرة');
    } finally {
      setLoading(false);
    }
  }, [subjectId, loadExamsData]);

  // Lazy-fetch exam data only once per subject when entering the "امتحانات" tab
  useEffect(() => {
    if (mode === 'exams') {
      void loadExamsData(false);
    }
  }, [mode, loadExamsData]);

  useEffect(() => {
    setDocTypeFilter('all');
    setSearchQuery('');
    setBookmarkedOnly(false);
    setActiveAttempt(null);
    setExpandedUnitIds({});
    setOpenBars({
      audio: false,
      notes: false,
      transcripts: false,
      book: false,
      summaries: false,
      timed: false,
      pastExams: false,
      attempts: false,
      weak: false,
    });
    try {
      setLastDocId(window.localStorage.getItem(lastDocStorageKey));
    } catch {
      setLastDocId(null);
    }
    loadData();
  }, [loadData, lastDocStorageKey]);

  // Countdown tick for active timed exam
  useEffect(() => {
    if (!activeAttempt || activeAttempt.status !== 'in_progress' || !activeAttempt.timeLimitMinutes) {
      return;
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeAttempt]);

  // Persist reader font size
  useEffect(() => {
    try {
      window.localStorage.setItem('rahhala:reader_font_size', readerFontSize);
    } catch {
      // ignore storage errors
    }
  }, [readerFontSize]);

  const docsByUnit = useMemo(() => {
    const map = new Map<string, StudyDocumentRecord[]>();
    const loose: StudyDocumentRecord[] = [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = documents.filter((d) => {
      if (docTypeFilter !== 'all' && d.docType !== docTypeFilter) return false;
      if (bookmarkedOnly && !d.bookmarkedByMe) return false;
      if (q) {
        const hay = `${d.title} ${d.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    for (const d of filtered) {
      if (d.unitId) {
        const list = map.get(d.unitId) ?? [];
        list.push(d);
        map.set(d.unitId, list);
      } else {
        loose.push(d);
      }
    }
    return { map, loose, totalMatched: filtered.length };
  }, [documents, docTypeFilter, bookmarkedOnly, searchQuery]);

  const orderedDocs = useMemo(() => {
    const list: StudyDocumentRecord[] = [];
    for (const u of units) {
      const uDocs = docsByUnit.map.get(u.id);
      if (uDocs?.length) list.push(...uDocs);
    }
    if (docsByUnit.loose.length) list.push(...docsByUnit.loose);
    return list;
  }, [units, docsByUnit]);

  const bookmarkedCount = useMemo(
    () => documents.filter((d) => d.bookmarkedByMe).length,
    [documents]
  );

  const visibleUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q && !bookmarkedOnly && docTypeFilter === 'all') return units;
    return units.filter((u) => {
      const uDocs = docsByUnit.map.get(u.id) ?? [];
      if (uDocs.length > 0) return true;
      if (q && !bookmarkedOnly && docTypeFilter === 'all') {
        return `${u.title} ${u.description || ''}`.toLowerCase().includes(q);
      }
      return false;
    });
  }, [units, docsByUnit, searchQuery, bookmarkedOnly, docTypeFilter]);

  const readerIndex = useMemo(
    () => (readerDoc ? orderedDocs.findIndex((d) => d.id === readerDoc.id) : -1),
    [orderedDocs, readerDoc]
  );
  const prevDoc = readerIndex > 0 ? orderedDocs[readerIndex - 1] : null;
  const nextDoc =
    readerIndex >= 0 && readerIndex < orderedDocs.length - 1 ? orderedDocs[readerIndex + 1] : null;

  const estimatedMinutes = useMemo(() => {
    if (!readerDoc || readerDoc.format !== 'markdown' || !readerDoc.markdownBody) return 0;
    const words = readerDoc.markdownBody.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 180));
  }, [readerDoc]);

  const closeReader = useCallback(() => {
    setReaderDoc(null);
    setReaderPdfUrl(null);
    setReadScrollPct(0);
    setCopiedReaderText(false);
  }, []);

  // Hook Android/browser Back button so Reader or active Quiz closes before leaving the Subject
  useEffect(() => {
    if (!onRegisterBackHandler) return;
    onRegisterBackHandler(() => {
      if (readerDoc) {
        closeReader();
        return true;
      }
      if (activeAttempt) {
        setActiveAttempt(null);
        return true;
      }
      return false;
    });
    return () => {
      onRegisterBackHandler(null);
    };
  }, [onRegisterBackHandler, readerDoc, activeAttempt, closeReader]);

  const openDocument = useCallback(
    async (doc: StudyDocumentRecord) => {
      setReaderDoc(doc);
      setReaderPdfUrl(null);
      setReaderLoading(true);
      setReadScrollPct(0);
      setCopiedReaderText(false);
      setLastDocId(doc.id);
      try {
        window.localStorage.setItem(lastDocStorageKey, doc.id);
      } catch {
        // ignore storage errors
      }
      try {
        const full = await fetchStudyDocument(doc.id);
        setReaderDoc(full);
        if (readerBodyRef.current) readerBodyRef.current.scrollTop = 0;
        if (full.format === 'pdf' && full.assetId) {
          const url = await fetchStudyAssetAccessUrl(full.assetId);
          setReaderPdfUrl(url);
        }
      } catch (err) {
        onToast(err instanceof ApiError ? err.message : 'تعذر فتح المستند', true);
      } finally {
        setReaderLoading(false);
      }
    },
    [lastDocStorageKey, onToast]
  );

  // Keyboard shortcuts inside reader (Escape to close, Arrows for next/prev)
  useEffect(() => {
    if (!readerDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Escape') {
        closeReader();
      } else if (e.key === 'ArrowLeft' && nextDoc) {
        openDocument(nextDoc);
      } else if (e.key === 'ArrowRight' && prevDoc) {
        openDocument(prevDoc);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readerDoc, nextDoc, prevDoc, closeReader, openDocument]);

  const handleCopyReaderText = async () => {
    if (!readerDoc?.markdownBody) return;
    try {
      await navigator.clipboard.writeText(readerDoc.markdownBody);
      setCopiedReaderText(true);
      onToast('تم نسخ نص المستند');
      window.setTimeout(() => setCopiedReaderText(false), 2000);
    } catch {
      onToast('تعذر النسخ التلقائي', true);
    }
  };

  const handleCompleteAndNext = async () => {
    if (!readerDoc) return;
    if (!readerDoc.readCompletedByMe) {
      await handleToggleDocComplete(readerDoc);
    }
    if (nextDoc) {
      await openDocument(nextDoc);
    } else {
      closeReader();
    }
  };

  const handleSaveUnitLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLinkUnit) return;
    setSavingLink(true);
    try {
      const cleanUrl = editingLinkUrl.trim() || null;
      await updateStudyUnit(editingLinkUnit.id, { videoUrl: cleanUrl });
      setUnits((prev) =>
        prev.map((u) => (u.id === editingLinkUnit.id ? { ...u, videoUrl: cleanUrl } : u))
      );
      setEditingLinkUnit(null);
      setEditingLinkUrl('');
      onToast(cleanUrl ? 'تم حفظ رابط التسجيل/الفيديو للوحدة' : 'تمت إزالة الرابط');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حفظ الرابط', true);
    } finally {
      setSavingLink(false);
    }
  };

  const allUnitsExpanded =
    visibleUnits.length > 0 && visibleUnits.every((u) => Boolean(expandedUnitIds[u.id]));

  const toggleExpandAll = () => {
    if (allUnitsExpanded) {
      setExpandedUnitIds({});
    setOpenBars({
      audio: false,
      notes: false,
      transcripts: false,
      book: false,
      summaries: false,
      timed: false,
      pastExams: false,
      attempts: false,
      weak: false,
    });
    } else {
      const next: Record<string, boolean> = {};
      for (const u of visibleUnits) next[u.id] = true;
      setExpandedUnitIds(next);
    }
  };

  const resumeDoc = useMemo(() => {
    if (documents.length === 0) return null;
    if (lastDocId) {
      const found = documents.find((d) => d.id === lastDocId);
      if (found) return found;
    }
    return documents.find((d) => !d.readCompletedByMe) ?? documents[0];
  }, [documents, lastDocId]);

  const handleToggleDocComplete = async (doc: StudyDocumentRecord) => {
    const next = !doc.readCompletedByMe;
    try {
      await setDocumentProgress(doc.id, { completed: next });
      setDocuments((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, readCompletedByMe: next } : d))
      );
      if (readerDoc?.id === doc.id) {
        setReaderDoc({ ...readerDoc, readCompletedByMe: next });
      }
      onToast(next ? 'تم تسجيل إتمام المستند في سجلّك' : 'تم إلغاء علامة الإتمام');
      const pRes = await fetchMyAcademicProgress(subjectId).catch(() => []);
      if (pRes[0]) setProgress(pRes[0]);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تحديث التقدّم', true);
    }
  };

  const handleToggleDocBookmark = async (doc: StudyDocumentRecord) => {
    const next = !doc.bookmarkedByMe;
    try {
      await setDocumentProgress(doc.id, { bookmarked: next });
      setDocuments((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, bookmarkedByMe: next } : d))
      );
      if (readerDoc?.id === doc.id) {
        setReaderDoc({ ...readerDoc, bookmarkedByMe: next });
      }
      onToast(next ? 'أُضيف إلى المفضّلة' : 'أُزيل من المفضّلة');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تحديث المفضّلة', true);
    }
  };

  const handleToggleUnitComplete = async (unit: StudyUnitRecord) => {
    const next = !unit.completedByMe;
    try {
      await setUnitCompleted(unit.id, next);
      setUnits((prev) =>
        prev.map((u) => (u.id === unit.id ? { ...u, completedByMe: next } : u))
      );
      onToast(next ? 'تم تسجيل إتمام الوحدة' : 'تم إلغاء علامة إتمام الوحدة');
      const pRes = await fetchMyAcademicProgress(subjectId).catch(() => []);
      if (pRes[0]) setProgress(pRes[0]);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تحديث حالة الوحدة', true);
    }
  };

  const handleDownloadPdf = async (assetId: string) => {
    try {
      const url = await fetchStudyAssetAccessUrl(assetId, { download: true });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تحميل الملف', true);
    }
  };

  /* ---- Quiz actions ---- */
  const handleStartAttempt = async (opts: {
    mode: QuizAttemptMode;
    quizId?: string | null;
    unitId?: string | null;
  }) => {
    setAttemptBusy(true);
    try {
      const att = await startQuizAttempt({
        subjectId,
        mode: opts.mode,
        quizId: opts.quizId ?? null,
        unitId: opts.unitId ?? null,
        questionLimit: 20,
      });
      setActiveAttempt(att);
      setNowMs(Date.now());
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر بدء الاختبار', true);
    } finally {
      setAttemptBusy(false);
    }
  };

  const handleSelectAnswer = async (questionId: string, selectedIndex: number) => {
    if (!activeAttempt || activeAttempt.status !== 'in_progress') return;
    setActiveAttempt((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((q) =>
              q.id === questionId ? { ...q, selectedIndex } : q
            ),
          }
        : prev
    );
    try {
      const res = await submitAttemptAnswer(activeAttempt.id, questionId, selectedIndex);
      if (activeAttempt.mode !== 'exam') {
        setActiveAttempt((prev) =>
          prev
            ? {
                ...prev,
                questions: prev.questions.map((q) =>
                  q.id === questionId
                    ? {
                        ...q,
                        selectedIndex,
                        isCorrect: res.isCorrect,
                        correctIndex: res.correctIndex,
                        explanation: res.explanation,
                      }
                    : q
                ),
              }
            : prev
        );
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر حفظ الإجابة', true);
    }
  };

  const handleSubmitAttempt = async () => {
    if (!activeAttempt) return;
    setAttemptBusy(true);
    try {
      const finalized = await finalizeQuizAttempt(activeAttempt.id);
      setActiveAttempt(finalized);
      onToast(`تم تسليم الاختبار — نتيجتك: ${finalized.scorePercent}%`);
      loadData();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تسليم الاختبار', true);
    } finally {
      setAttemptBusy(false);
    }
  };

  /* ---- Admin actions ---- */
  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitTitle.trim()) return;
    setSavingUnit(true);
    try {
      await createStudyUnit({
        subjectId,
        title: unitTitle.trim(),
        description: unitDesc.trim(),
        unitNumber: unitNumber.trim() ? Number(unitNumber) : null,
        videoUrl: unitVideoUrl.trim() || null,
        isPublished: unitPublished,
      });
      setUnitModalOpen(false);
      setUnitTitle('');
      setUnitNumber('');
      setUnitDesc('');
      setUnitVideoUrl('');
      onToast('تمت إضافة الوحدة الدراسية');
      loadData();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر إضافة الوحدة', true);
    } finally {
      setSavingUnit(false);
    }
  };

  const handleCreateDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) return;
    setSavingDoc(true);
    try {
      let assetId: string | null = null;
      if (docFormat === 'pdf') {
        if (!docPdfFile) {
          onToast('يرجى اختيار ملف PDF', true);
          setSavingDoc(false);
          return;
        }
        const uploaded = await uploadStudyPdf(docPdfFile);
        assetId = uploaded.assetId;
      }
      await createStudyDocument({
        subjectId,
        unitId: docUnitId || null,
        docType,
        format: docFormat,
        title: docTitle.trim(),
        description: docDesc.trim(),
        markdownBody: docFormat === 'markdown' ? docMarkdown : '',
        assetId,
        externalUrl: docFormat === 'link' ? docExternalUrl.trim() : null,
        isPublished: docPublished,
      });
      setDocModalOpen(false);
      setDocTitle('');
      setDocDesc('');
      setDocMarkdown('');
      setDocExternalUrl('');
      setDocPdfFile(null);
      onToast('تمت إضافة المستند بنجاح');
      loadData();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر إضافة المستند', true);
    } finally {
      setSavingDoc(false);
    }
  };

  const handleImportQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportingQuestions(true);
    try {
      const parsed = JSON.parse(importJsonText);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.questions) ? parsed.questions : null;
      if (!arr || arr.length === 0) {
        onToast('صيغة JSON غير صالحة — يجب أن تحتوي على مصفوفة أسئلة', true);
        setImportingQuestions(false);
        return;
      }
      const res = await importQuestionsBatch({
        subjectId,
        unitId: importUnitId || null,
        questions: arr,
      });
      setImportModalOpen(false);
      setImportJsonText('');
      onToast(`تم استيراد ${res.importedCount} سؤالًا بنجاح`);
      loadData();
    } catch (err) {
      onToast(
        err instanceof SyntaxError
          ? 'خطأ في صيغة JSON، راجع الأقواس والفواصل'
          : err instanceof ApiError
          ? err.message
          : 'تعذر استيراد الأسئلة',
        true
      );
    } finally {
      setImportingQuestions(false);
    }
  };

  const openCreateQuizModal = useCallback(async () => {
    setQuizModalOpen(true);
    try {
      const qs = await fetchQuestionBank(subjectId);
      setBankQuestions(qs);
      const init: Record<string, boolean> = {};
      for (const q of qs.slice(0, 10)) init[q.id] = true;
      setSelectedQuestionIds(init);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر تحميل بنك الأسئلة', true);
    }
  }, [subjectId, onToast]);

  // Handle "+ إضافة محتوى" dropdown actions from the wavy header
  useEffect(() => {
    if (!adminActionSignal || !isAdminOrOwner) return;
    if (adminActionSignal.kind === 'unit') {
      setUnitModalOpen(true);
    } else if (adminActionSignal.kind === 'doc') {
      setDocUnitId(units[0]?.id ?? '');
      setDocModalOpen(true);
    } else if (adminActionSignal.kind === 'import') {
      setImportUnitId(units[0]?.id ?? '');
      setImportModalOpen(true);
    } else if (adminActionSignal.kind === 'quiz') {
      void openCreateQuizModal();
    }
  }, [adminActionSignal, isAdminOrOwner, units, openCreateQuizModal]);

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    const qIds = Object.keys(selectedQuestionIds).filter((id) => selectedQuestionIds[id]);
    if (!quizTitle.trim() || qIds.length === 0) {
      onToast('أدخل عنوان الاختبار واختر سؤالًا واحدًا على الأقل', true);
      return;
    }
    setSavingQuiz(true);
    try {
      await createCuratedQuiz({
        subjectId,
        unitId: quizUnitId || null,
        title: quizTitle.trim(),
        description: quizDesc.trim(),
        timeLimitMinutes: quizTimeLimit.trim() ? Number(quizTimeLimit) : null,
        questionIds: qIds,
      });
      setQuizModalOpen(false);
      setQuizTitle('');
      setQuizDesc('');
      onToast('تم إنشاء الاختبار بنجاح');
      loadData();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر إنشاء الاختبار', true);
    } finally {
      setSavingQuiz(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeletingBusy(true);
    try {
      if (confirmDelete.kind === 'unit') await deleteStudyUnit(confirmDelete.id);
      if (confirmDelete.kind === 'doc') await deleteStudyDocument(confirmDelete.id);
      if (confirmDelete.kind === 'quiz') await deleteCuratedQuiz(confirmDelete.id);
      onToast('تم الحذف بنجاح');
      setConfirmDelete(null);
      loadData();
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر الحذف', true);
    } finally {
      setDeletingBusy(false);
    }
  };

  /* ---- Categorized data mapped to the 4 Illustrator tabs (تصميم الموقع.ai) ---- */
  const categorized = useMemo(() => {
    const unitById = new Map(units.map((u) => [u.id, u]));
    const isReviewUnit = (unitId: string | null) => {
      if (!unitId) return false;
      const u = unitById.get(unitId);
      return Boolean(u && typeof u.unitNumber === 'number' && u.unitNumber >= 99);
    };
    const sortByUnit = (list: StudyDocumentRecord[]) =>
      [...list].sort((a, b) => {
        const ua = a.unitId ? unitById.get(a.unitId)?.unitNumber ?? 999 : 999;
        const ub = b.unitId ? unitById.get(b.unitId)?.unitNumber ?? 999 : 999;
        if (ua !== ub) return ua - ub;
        return a.sortOrder - b.sortOrder;
      });

    const lectureUnits = [...units]
      .filter(
        (u) => Boolean(u.videoUrl) || !(typeof u.unitNumber === 'number' && u.unitNumber >= 99)
      )
      .sort((a, b) => (a.unitNumber ?? 999) - (b.unitNumber ?? 999));

    const isPastExamPdf = (d: StudyDocumentRecord) =>
      d.format === 'pdf' && /امتحان|اختبار/.test(d.title);

    const organizedNoteDocs = sortByUnit(
      documents.filter(
        (d) =>
          (d.docType === 'note' || d.docType === 'lecture') &&
          d.unitId !== null &&
          !isReviewUnit(d.unitId)
      )
    );

    const verbatimTranscriptDocs = sortByUnit(
      documents.filter((d) => d.docType === 'transcript')
    );

    const bookDocs = sortByUnit(documents.filter((d) => d.docType === 'book'));

    const pastExamDocs = sortByUnit(
      documents.filter(
        (d) =>
          isPastExamPdf(d) ||
          /نص امتحان|امتحانات السنوات|ورقة امتحان/.test(d.title)
      )
    );
    const pastExamIds = new Set(pastExamDocs.map((d) => d.id));

    const summaryDocs = sortByUnit(
      documents.filter((d) => {
        if (pastExamIds.has(d.id)) return false;
        if (d.docType === 'summary' || d.docType === 'reference') return true;
        if (
          (d.docType === 'note' || d.docType === 'lecture') &&
          (d.unitId === null || isReviewUnit(d.unitId))
        ) {
          return true;
        }
        return false;
      })
    );

    return {
      unitById,
      lectureUnits,
      organizedNoteDocs,
      verbatimTranscriptDocs,
      bookDocs,
      summaryDocs,
      pastExamDocs,
    };
  }, [units, documents]);

  if (loading) {
    return (
      <div className="space-y-3.5">
        {[1, 2, 3].map((k) => (
          <div
            key={k}
            className="h-[54px] rounded-full animate-pulse opacity-60"
            style={{ backgroundColor: 'var(--illus-pill-idle-bg)' }}
          />
        ))}
      </div>
    );
  }

  if (error) {
    return <ErrorRetryPanel message={error} onRetry={loadData} />;
  }

  /* =======================================================================
   * Active Quiz Attempt Runner (shared inside Exams mode)
   * ======================================================================= */
  if (mode === 'exams' && activeAttempt) {
    const answeredCount = activeAttempt.questions.filter((q) => q.selectedIndex !== null).length;
    const isSubmitted = activeAttempt.status === 'submitted';
    const remainingSec =
      !isSubmitted && activeAttempt.timeLimitMinutes
        ? Math.floor(
            (activeAttempt.startedAt + activeAttempt.timeLimitMinutes * 60_000 - nowMs) / 1000
          )
        : null;

    const answerPct =
      activeAttempt.totalQuestions > 0
        ? Math.round((answeredCount / activeAttempt.totalQuestions) * 100)
        : 0;

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-4"
      >
        <div className="rahhala-card overflow-hidden">
          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <motion.button
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={() => setActiveAttempt(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] flex items-center justify-center hover:border-[var(--accent)]"
                aria-label="العودة إلى الاختبارات"
              >
                <Icons.ArrowRight className="w-4 h-4" />
              </motion.button>
              <div>
                <h2 className="text-base font-extrabold text-[var(--text-primary)]">
                  {activeAttempt.title}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                  {MODE_LABELS[activeAttempt.mode]} · {answeredCount}/{activeAttempt.totalQuestions}{' '}
                  إجابة ({answerPct}%)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {remainingSec !== null && (
                <span
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold tabular-nums flex items-center gap-1.5 ${
                    remainingSec <= 60
                      ? 'bg-[var(--error-soft)] text-[var(--error)] animate-pulse'
                      : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  }`}
                >
                  <Icons.AlarmClock className="w-3.5 h-3.5" />
                  <span>{remainingSec <= 0 ? 'انتهى الوقت' : formatDuration(remainingSec)}</span>
                </span>
              )}
              {isSubmitted ? (
                <span className="px-3.5 py-1.5 rounded-xl bg-[var(--success-soft)] text-[var(--success)] text-sm font-extrabold tabular-nums">
                  {activeAttempt.scorePercent}% ({activeAttempt.correctCount}/
                  {activeAttempt.totalQuestions})
                </span>
              ) : (
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  disabled={attemptBusy}
                  onClick={handleSubmitAttempt}
                  className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold hover:bg-[var(--accent-hi)] disabled:opacity-60"
                >
                  {attemptBusy ? 'جارٍ التسليم...' : 'تسليم الاختبار'}
                </motion.button>
              )}
            </div>
          </div>
          <div className="h-1 bg-[var(--bg-surface)] w-full overflow-hidden">
            <motion.div
              className="h-full bg-[var(--accent)]"
              initial={{ width: 0 }}
              animate={{ width: `${answerPct}%` }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
        </div>

        {isSubmitted && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            className="rahhala-card p-5 text-center relative overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-56 h-32 rounded-full blur-3xl opacity-25"
              style={{
                background:
                  activeAttempt.scorePercent >= 60 ? 'var(--success)' : 'var(--accent)',
              }}
            />
            <div className="relative space-y-1">
              <div className="text-3xl font-extrabold tabular-nums text-[var(--accent)]">
                {activeAttempt.scorePercent}%
              </div>
              <p className="text-sm font-bold text-[var(--text-primary)]">
                أجبت بشكل صحيح عن {activeAttempt.correctCount} من {activeAttempt.totalQuestions} سؤال
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {activeAttempt.scorePercent >= 85
                  ? 'أداء ممتاز! استمر على هذا المستوى الرائع.'
                  : activeAttempt.scorePercent >= 60
                  ? 'جيد جدًا! راجع الأخطاء لتصل للدرجة الكاملة.'
                  : 'فرصة ممتازة للتعلّم — راجع الشروحات وأعد المحاولة.'}
              </p>
            </div>
          </motion.div>
        )}

        <div className="space-y-3">
          {activeAttempt.questions.map((q, idx) => {
            const reveal = isSubmitted || (activeAttempt.mode !== 'exam' && q.correctIndex !== undefined);
            return (
              <motion.div
                key={q.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(idx * 0.03, 0.24) }}
                className="rahhala-card p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm sm:text-[15px] font-bold text-[var(--text-primary)] leading-7">
                    <span className="text-[var(--accent)] ml-1.5 tabular-nums">{idx + 1}.</span>
                    {q.prompt}
                  </p>
                  <span className="text-[11px] px-2.5 py-0.5 rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)] shrink-0">
                    {DIFF_LABELS[q.difficulty] || q.difficulty}
                  </span>
                </div>

                <div className="grid gap-2">
                  {q.options.map((opt, oi) => {
                    const isSelected = q.selectedIndex === oi;
                    const isRight = reveal && q.correctIndex === oi;
                    const isWrongSelected = reveal && isSelected && q.correctIndex !== oi;
                    let cls =
                      'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-primary)] hover:border-[var(--accent)]';
                    if (isRight) {
                      cls = 'bg-[var(--success-soft)] border-[var(--success)] text-[var(--success)] font-bold';
                    } else if (isWrongSelected) {
                      cls = 'bg-[var(--error-soft)] border-[var(--error)] text-[var(--error)] font-bold';
                    } else if (isSelected) {
                      cls = 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-bold';
                    }
                    return (
                      <motion.button
                        whileTap={isSubmitted ? undefined : { scale: 0.99 }}
                        key={oi}
                        type="button"
                        disabled={isSubmitted}
                        onClick={() => handleSelectAnswer(q.id, oi)}
                        className={`min-h-[46px] px-4 py-2.5 rounded-xl border text-right text-sm transition-colors flex items-center justify-between gap-2 ${cls}`}
                      >
                        <span>{opt}</span>
                        {isRight && <Icons.Check className="w-4 h-4 shrink-0" />}
                        {isWrongSelected && <Icons.X className="w-4 h-4 shrink-0" />}
                      </motion.button>
                    );
                  })}
                </div>

                {reveal && q.explanation && (
                  <p className="text-xs sm:text-[13px] leading-6 text-[var(--text-secondary)] bg-[var(--bg-surface)] p-3.5 rounded-xl border border-[var(--divider)]">
                    <span className="font-bold text-[var(--accent)]">الشرح: </span>
                    {q.explanation}
                  </p>
                )}
              </motion.div>
            );
          })}
        </div>
      </motion.div>
    );
  }

  /* =======================================================================
   * Reusable Diamond-Bullet Sky-Blue Pill Accordion Bar (تصميم الموقع.ai)
   * ======================================================================= */
  const renderPillBar = ({
    id,
    title,
    count,
    children,
  }: {
    id: string;
    title: string;
    count?: number;
    children: React.ReactNode;
  }) => {
    const isOpen = Boolean(openBars[id]);
    return (
      <div className="w-full">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => toggleBar(id)}
          className="rahhala-illus-bar relative z-10 w-full min-h-[54px] sm:min-h-[60px] px-5 sm:px-7 rounded-full flex items-center justify-between gap-3 cursor-pointer"
        >
          {/* Right side (RTL): Diamond bullet + Title */}
          <div className="flex items-center gap-3.5 min-w-0">
            <span
              aria-hidden="true"
              className="w-3 h-3 sm:w-3.5 sm:h-3.5 rotate-45 rounded-[2px] shrink-0"
              style={{ backgroundColor: 'var(--illus-bar-icon)' }}
            />
            <span className="text-[15px] sm:text-[19px] font-extrabold truncate tracking-tight">
              {title}
            </span>
          </div>

          {/* Left side (RTL): optional subtle count + rotating chevron */}
          <div className="flex items-center gap-2.5 shrink-0">
            {typeof count === 'number' && count > 0 && (
              <span
                className="text-[11px] sm:text-xs font-extrabold tabular-nums px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: 'rgba(255,255,255,0.22)',
                  color: 'var(--illus-bar-fg)',
                }}
              >
                {count}
              </span>
            )}
            <motion.span
              animate={{ rotate: isOpen ? -90 : 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center"
              style={{ color: 'var(--illus-bar-icon)' }}
            >
              <ChevronLeft weight="bold" className="w-5 h-5 sm:w-6 sm:h-6" />
            </motion.span>
          </div>
        </button>

        <AnimatePresence initial={false}>
          {isOpen && (
            <motion.div
              key={`${id}-drawer`}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden mx-2.5 sm:mx-5 -mt-2"
            >
              <div className="rahhala-illus-drawer rounded-b-[26px] pt-3 pb-2 shadow-inner">
                {children}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  const renderDocItemRow = (
    doc: StudyDocumentRecord,
    idx: number,
    opts?: { bullet?: 'chevron' | 'diamond'; showUnitNumber?: boolean; isLast?: boolean }
  ) => {
    const bullet = opts?.bullet ?? 'chevron';
    const unit = doc.unitId ? categorized.unitById.get(doc.unitId) : null;
    const prefix =
      opts?.showUnitNumber && unit?.unitNumber && unit.unitNumber < 99
        ? `${unit.unitNumber}. `
        : '';
    const isDirectExternal = doc.format === 'link' && Boolean(doc.externalUrl);

    const handleRowClick = () => {
      if (isDirectExternal && doc.externalUrl) {
        window.open(doc.externalUrl, '_blank', 'noopener,noreferrer');
      } else {
        void openDocument(doc);
      }
    };

    return (
      <div
        key={doc.id}
        className={`rahhala-illus-row flex items-center justify-between gap-2 px-4 sm:px-6 min-h-[50px] sm:min-h-[54px] ${
          opts?.isLast ? '' : 'border-b'
        }`}
      >
        <button
          type="button"
          onClick={handleRowClick}
          className="flex-1 min-w-0 flex items-center gap-3 text-right py-2.5 group cursor-pointer"
        >
          {bullet === 'diamond' && (
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rotate-45 rounded-[1.5px] shrink-0"
              style={{ backgroundColor: 'var(--illus-drawer-fg)' }}
            />
          )}
          <span
            className="text-[14px] sm:text-[17px] font-bold truncate group-hover:underline decoration-2 underline-offset-4"
            style={{ color: 'var(--illus-drawer-fg)' }}
          >
            {prefix}
            {doc.title}
          </span>
          {doc.format === 'pdf' && (
            <span
              className="text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0"
              style={{
                backgroundColor: 'rgba(220, 38, 38, 0.14)',
                color: '#B91C1C',
              }}
            >
              PDF
            </span>
          )}
          {doc.readCompletedByMe && (
            <span
              title="تمت القراءة"
              className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--success-soft)',
                color: 'var(--success)',
              }}
            >
              <Icons.Check className="w-3 h-3" />
            </span>
          )}
          {!doc.isPublished && isAdminOrOwner && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--error-soft)] text-[var(--error)] font-bold shrink-0">
              مسودة
            </span>
          )}
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {isAdminOrOwner && (
            <button
              type="button"
              onClick={() => setConfirmDelete({ kind: 'doc', id: doc.id, label: doc.title })}
              aria-label="حذف المستند"
              className="min-h-[32px] min-w-[32px] rounded-full text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center justify-center"
            >
              <Icons.Trash className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleRowClick}
            aria-label={`فتح ${doc.title}`}
            className="min-h-[32px] min-w-[28px] flex items-center justify-center"
            style={{ color: 'var(--illus-drawer-fg)' }}
          >
            <ChevronLeft weight="bold" className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>
    );
  };

  const renderEmptyDrawerRow = (text: string) => (
    <div
      className="px-6 py-5 text-center text-xs sm:text-sm font-bold opacity-80"
      style={{ color: 'var(--illus-drawer-muted)' }}
    >
      {text}
    </div>
  );

  const renderCompactProgressFooter = () => {
    if (!progress) return null;
    const totalItems = progress.totalDocuments + progress.totalUnits;
    const completedItems = progress.completedDocuments + progress.completedUnits;
    const pct = totalItems > 0 ? Math.min(100, Math.round((completedItems / totalItems) * 100)) : 0;
    const totalQuizzes = quizzes.length > 0 ? quizzes.length : (subjectQuizCount ?? 0);
    if (totalItems === 0 && totalQuizzes === 0 && progress.submittedAttemptsCount === 0) return null;
    return (
      <div
        className="mt-5 px-4 py-2.5 rounded-full mx-auto w-fit max-w-full flex flex-wrap items-center justify-center gap-3 text-[11px] sm:text-xs font-bold tabular-nums"
        style={{
          backgroundColor: 'var(--illus-pill-idle-bg)',
          color: 'var(--illus-pill-idle-fg)',
        }}
      >
        <span>تقدّمك الشخصي: {pct}%</span>
        <span className="opacity-50">·</span>
        <span>
          {progress.completedDocuments}/{progress.totalDocuments} مستند
        </span>
        {totalQuizzes > 0 && (
          <>
            <span className="opacity-50">·</span>
            <span>{totalQuizzes} اختبار</span>
          </>
        )}
        {progress.submittedAttemptsCount > 0 && (
          <>
            <span className="opacity-50">·</span>
            <span>متوسط الدرجات: {progress.averageScorePercent}%</span>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {mode === 'lectures' && (
        <div className="space-y-4 sm:space-y-5">
          {/* Bar 1: رابط المحاضرات الصوتية */}
          {renderPillBar({
            id: 'audio',
            title: 'رابط المحاضرات الصوتية',
            count: categorized.lectureUnits.length,
            children:
              categorized.lectureUnits.length === 0
                ? renderEmptyDrawerRow('لا توجد محاضرات مضافة في هذه المادة بعد.')
                : categorized.lectureUnits.map((u, idx) => {
                    const hasAudio = Boolean(u.videoUrl);
                    const isLast = idx === categorized.lectureUnits.length - 1;
                    const displayTitle = `${
                      u.unitNumber && u.unitNumber < 99 ? `${u.unitNumber}. ` : ''
                    }${u.title}`;
                    return (
                      <div
                        key={u.id}
                        className={`rahhala-illus-row flex items-center justify-between gap-2 px-4 sm:px-6 min-h-[50px] sm:min-h-[54px] ${
                          isLast ? '' : 'border-b'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (u.videoUrl) {
                              window.open(u.videoUrl, '_blank', 'noopener,noreferrer');
                            } else {
                              onToast('لم يُضَف رابط صوتي لهذه المحاضرة بعد', true);
                            }
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2.5 text-right py-2.5 group cursor-pointer"
                        >
                          <span
                            className={`text-[14px] sm:text-[17px] font-bold truncate group-hover:underline decoration-2 underline-offset-4 ${
                              hasAudio ? '' : 'opacity-65'
                            }`}
                            style={{ color: 'var(--illus-drawer-fg)' }}
                          >
                            {displayTitle}
                          </span>
                          {hasAudio && (
                            <Headphones
                              weight="fill"
                              className="w-4 h-4 shrink-0 opacity-75"
                              style={{ color: 'var(--illus-drawer-fg)' }}
                            />
                          )}
                          {u.completedByMe && (
                            <span
                              title="تم إتمام المحاضرة"
                              className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: 'var(--success-soft)',
                                color: 'var(--success)',
                              }}
                            >
                              <Icons.Check className="w-3 h-3" />
                            </span>
                          )}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {isAdminOrOwner && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingLinkUnit(u);
                                  setEditingLinkUrl(u.videoUrl || '');
                                }}
                                title="تعديل الرابط الصوتي"
                                aria-label="تعديل الرابط الصوتي"
                                className="min-h-[32px] min-w-[32px] rounded-full hover:bg-white/30 flex items-center justify-center"
                                style={{ color: 'var(--illus-drawer-fg)' }}
                              >
                                <Icons.Link className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({ kind: 'unit', id: u.id, label: u.title })
                                }
                                aria-label="حذف المحاضرة"
                                className="min-h-[32px] min-w-[32px] rounded-full text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center justify-center"
                              >
                                <Icons.Trash className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (u.videoUrl) {
                                window.open(u.videoUrl, '_blank', 'noopener,noreferrer');
                              } else {
                                onToast('لم يُضَف رابط صوتي لهذه المحاضرة بعد', true);
                              }
                            }}
                            aria-label={`فتح ${displayTitle}`}
                            className="min-h-[32px] min-w-[28px] flex items-center justify-center"
                            style={{ color: 'var(--illus-drawer-fg)' }}
                          >
                            <ChevronLeft weight="bold" className="w-4 h-4 sm:w-5 sm:h-5" />
                          </button>
                        </div>
                      </div>
                    );
                  }),
          })}

          {/* Bar 2: تفريغ نصي منظم للمحاضرات */}
          {renderPillBar({
            id: 'notes',
            title: 'تفريغ نصي منظم للمحاضرات',
            count: categorized.organizedNoteDocs.length,
            children:
              categorized.organizedNoteDocs.length === 0
                ? renderEmptyDrawerRow('لا توجد مذكرات منظمة مضافة بعد.')
                : categorized.organizedNoteDocs.map((d, idx) =>
                    renderDocItemRow(d, idx, {
                      showUnitNumber: true,
                      isLast: idx === categorized.organizedNoteDocs.length - 1,
                    })
                  ),
          })}

          {/* Bar 3: تفريغ المحاضرة كما أُلقيت */}
          {renderPillBar({
            id: 'transcripts',
            title: 'تفريغ المحاضرة كما أُلقيت',
            count: categorized.verbatimTranscriptDocs.length,
            children:
              categorized.verbatimTranscriptDocs.length === 0
                ? renderEmptyDrawerRow('لا توجد تفريغات حرفية مضافة بعد.')
                : categorized.verbatimTranscriptDocs.map((d, idx) =>
                    renderDocItemRow(d, idx, {
                      showUnitNumber: true,
                      isLast: idx === categorized.verbatimTranscriptDocs.length - 1,
                    })
                  ),
          })}
        </div>
      )}

      {mode === 'book' && (
        <div className="space-y-4 sm:space-y-5">
          {renderPillBar({
            id: 'book',
            title: 'رابط الكتاب كاملًا',
            count: categorized.bookDocs.length,
            children:
              categorized.bookDocs.length === 0
                ? renderEmptyDrawerRow('لا يوجد كتاب مرفوع لهذه المادة بعد.')
                : categorized.bookDocs.map((d, idx) =>
                    renderDocItemRow(d, idx, {
                      bullet: 'diamond',
                      isLast: idx === categorized.bookDocs.length - 1,
                    })
                  ),
          })}
        </div>
      )}

      {mode === 'summaries' && (
        <div className="space-y-4 sm:space-y-5">
          {renderPillBar({
            id: 'summaries',
            title: 'ملخصات وخرائط الامتحان',
            count: categorized.summaryDocs.length,
            children:
              categorized.summaryDocs.length === 0
                ? renderEmptyDrawerRow('لا توجد ملخصات أو خرائط امتحان مضافة بعد.')
                : categorized.summaryDocs.map((d, idx) =>
                    renderDocItemRow(d, idx, {
                      isLast: idx === categorized.summaryDocs.length - 1,
                    })
                  ),
          })}
        </div>
      )}

      {mode === 'exams' && (
        <div className="space-y-4 sm:space-y-5">
          {/* Bar 1: اختبارات تفاعلية بزمن */}
          {renderPillBar({
            id: 'timed',
            title: 'اختبارات تفاعلية بزمن',
            count: quizzes.length + ((progress?.totalQuestions ?? 0) > 0 ? 1 : 0),
            children: (
              <div>
                {/* Practice from Question Bank */}
                {(progress?.totalQuestions ?? 0) > 0 && (
                  <div
                    className={`rahhala-illus-row flex items-center justify-between gap-2 px-4 sm:px-6 min-h-[52px] ${
                      quizzes.length > 0 || mistakes.length > 0 ? 'border-b' : ''
                    }`}
                  >
                    <button
                      type="button"
                      disabled={attemptBusy}
                      onClick={() => handleStartAttempt({ mode: 'practice' })}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-right py-2.5 disabled:opacity-55 cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rotate-45 rounded-[1.5px] shrink-0"
                        style={{ backgroundColor: 'var(--illus-drawer-fg)' }}
                      />
                      <span
                        className="text-[14px] sm:text-[17px] font-bold truncate"
                        style={{ color: 'var(--illus-drawer-fg)' }}
                      >
                        تدريب فوري من بنك الأسئلة ({progress?.totalQuestions ?? 0} سؤال)
                      </span>
                    </button>
                    <ChevronLeft
                      weight="bold"
                      className="w-4 h-4 sm:w-5 sm:h-5 shrink-0"
                      style={{ color: 'var(--illus-drawer-fg)' }}
                    />
                  </div>
                )}

                {/* Active Mistakes Review */}
                {mistakes.length > 0 && (
                  <div
                    className={`rahhala-illus-row flex items-center justify-between gap-2 px-4 sm:px-6 min-h-[52px] ${
                      quizzes.length > 0 ? 'border-b' : ''
                    }`}
                  >
                    <button
                      type="button"
                      disabled={attemptBusy}
                      onClick={() => handleStartAttempt({ mode: 'mistakes_review' })}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-right py-2.5 disabled:opacity-55 cursor-pointer"
                    >
                      <AlertTriangle className="w-4 h-4 text-[var(--error)] shrink-0" />
                      <span className="text-[14px] sm:text-[17px] font-bold truncate text-[var(--error)]">
                        مراجعة أخطائي النشطة ({mistakes.length} سؤال)
                      </span>
                    </button>
                    <ChevronLeft weight="bold" className="w-4 h-4 sm:w-5 sm:h-5 shrink-0 text-[var(--error)]" />
                  </div>
                )}

                {/* Curated Timed Quizzes */}
                {quizzes.length === 0 && (progress?.totalQuestions ?? 0) === 0
                  ? renderEmptyDrawerRow('لا توجد اختبارات تفاعلية في هذه المادة بعد.')
                  : quizzes.map((qz, idx) => (
                      <div
                        key={qz.id}
                        className={`rahhala-illus-row flex items-center justify-between gap-2 px-4 sm:px-6 min-h-[52px] ${
                          idx === quizzes.length - 1 ? '' : 'border-b'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={attemptBusy}
                          onClick={() => handleStartAttempt({ mode: 'exam', quizId: qz.id })}
                          className="flex-1 min-w-0 flex items-center justify-between gap-3 text-right py-2.5 disabled:opacity-55 cursor-pointer"
                        >
                          <span
                            className="text-[14px] sm:text-[17px] font-bold truncate"
                            style={{ color: 'var(--illus-drawer-fg)' }}
                          >
                            {qz.title}
                          </span>
                          <span
                            className="text-[11px] font-extrabold tabular-nums px-2.5 py-0.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: 'rgba(44, 94, 173, 0.14)',
                              color: 'var(--illus-drawer-fg)',
                            }}
                          >
                            {qz.questionCount} سؤال
                            {qz.timeLimitMinutes ? ` · ${qz.timeLimitMinutes} د` : ''}
                          </span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {isAdminOrOwner && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({ kind: 'quiz', id: qz.id, label: qz.title })
                              }
                              aria-label="حذف الاختبار"
                              className="min-h-[32px] min-w-[32px] rounded-full text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center justify-center"
                            >
                              <Icons.Trash className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <ChevronLeft
                            weight="bold"
                            className="w-4 h-4 sm:w-5 sm:h-5 shrink-0"
                            style={{ color: 'var(--illus-drawer-fg)' }}
                          />
                        </div>
                      </div>
                    ))}
              </div>
            ),
          })}

          {/* Bar 2: امتحانات السنوات السابقة */}
          {renderPillBar({
            id: 'pastExams',
            title: 'امتحانات السنوات السابقة',
            count: categorized.pastExamDocs.length,
            children:
              categorized.pastExamDocs.length === 0
                ? renderEmptyDrawerRow('لا توجد ملفات امتحانات سابقة مرفوعة بعد.')
                : categorized.pastExamDocs.map((d, idx) =>
                    renderDocItemRow(d, idx, {
                      isLast: idx === categorized.pastExamDocs.length - 1,
                    })
                  ),
          })}

          {/* Bar 3: محاولاتي السابقة (visible only if student has attempts) */}
          {attempts.length > 0 &&
            renderPillBar({
              id: 'attempts',
              title: 'محاولاتي السابقة',
              count: attempts.length,
              children: attempts.slice(0, 10).map((a, idx) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={async () => {
                    try {
                      const det = await fetchAttemptDetail(a.id);
                      setActiveAttempt(det);
                    } catch (err) {
                      onToast(err instanceof ApiError ? err.message : 'تعذر فتح المحاولة', true);
                    }
                  }}
                  className={`rahhala-illus-row w-full flex items-center justify-between gap-3 px-4 sm:px-6 min-h-[50px] text-right ${
                    idx === Math.min(attempts.length, 10) - 1 ? '' : 'border-b'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className="text-[14px] sm:text-[16px] font-bold truncate"
                      style={{ color: 'var(--illus-drawer-fg)' }}
                    >
                      {a.title}
                    </div>
                    <div
                      className="text-[11px] opacity-80"
                      style={{ color: 'var(--illus-drawer-muted)' }}
                    >
                      {MODE_LABELS[a.mode]} · {a.status === 'submitted' ? 'مُسلَّم' : 'قيد الحل'}
                    </div>
                  </div>
                  <span
                    className="text-xs sm:text-sm font-extrabold tabular-nums shrink-0"
                    style={{ color: 'var(--illus-drawer-fg)' }}
                  >
                    {a.status === 'submitted' ? `${a.scorePercent}%` : 'متابعة'}
                  </span>
                </button>
              )),
            })}

          {/* Bar 4: موضوعات تحتاج مراجعة (private to current student) */}
          {progress &&
            progress.weakTopics.length > 0 &&
            renderPillBar({
              id: 'weak',
              title: 'موضوعات تحتاج مراجعة',
              count: progress.weakTopics.length,
              children: (
                <div className="px-5 py-4 flex flex-wrap gap-2">
                  {progress.weakTopics.map((wt) => (
                    <span
                      key={wt.topic}
                      className="px-3 py-1.5 rounded-full bg-[var(--error-soft)] text-[var(--error)] text-xs font-bold tabular-nums"
                    >
                      {wt.topic} · {wt.wrongCount} خطأ
                    </span>
                  ))}
                </div>
              ),
            })}
        </div>
      )}

      {renderCompactProgressFooter()}

      {/* =================================================================
       * Spacious Editorial Reader Overlay (Markdown / Protected PDF / Link)
       * ================================================================= */}
      <AnimatePresence>
        {readerDoc && (
          <motion.div
            key="editorial-reader"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className={`fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm ${
              readerFullscreen ? 'p-0' : 'p-2 sm:p-5'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label={readerDoc.title}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeReader();
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 10 }}
              transition={{ type: 'spring', stiffness: 360, damping: 30 }}
              className={`w-full bg-[var(--bg-card)] border border-[var(--divider)] shadow-2xl flex flex-col overflow-hidden ${
                readerFullscreen ? 'h-screen max-w-none rounded-none' : 'max-w-5xl h-[92vh] rounded-3xl'
              }`}
            >
              {/* Sticky Reader Toolbar */}
              <header className="px-4 sm:px-7 py-3.5 border-b border-[var(--divider)] bg-[var(--bg-elevated)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="text-[11px] px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-extrabold shrink-0">
                    {DOC_TYPE_LABELS[readerDoc.docType]}
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] truncate">
                      {readerDoc.title}
                    </h2>
                    {estimatedMinutes > 0 && (
                      <p className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1 mt-0.5 tabular-nums">
                        <Clock className="w-3 h-3" />
                        <span>~{estimatedMinutes} د قراءة</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {readerDoc.format === 'markdown' && (
                    <>
                      <div className="flex items-center gap-0.5 bg-[var(--bg-surface)] border border-[var(--divider)] rounded-xl p-0.5">
                        {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setReaderFontSize(sz)}
                            title={`حجم الخط: ${sz}`}
                            className={`min-h-[32px] px-2 rounded-lg text-xs font-bold transition-colors ${
                              readerFontSize === sz
                                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {sz === 'sm' ? 'أ-' : sz === 'md' ? 'أ' : sz === 'lg' ? 'أ+' : 'أ++'}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyReaderText}
                        title="نسخ النص"
                        aria-label="نسخ النص"
                        className="min-h-[34px] min-w-[34px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center"
                      >
                        {copiedReaderText ? (
                          <CheckCheck className="w-3.5 h-3.5 text-[var(--success)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setReaderFullscreen((v) => !v)}
                    title={readerFullscreen ? 'تصغير النافذة' : 'ملء الشاشة'}
                    aria-label={readerFullscreen ? 'تصغير النافذة' : 'ملء الشاشة'}
                    className="hidden sm:flex min-h-[34px] min-w-[34px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--accent)] items-center justify-center"
                  >
                    {readerFullscreen ? (
                      <Minimize2 className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleDocBookmark(readerDoc)}
                    className={`min-h-[34px] px-2.5 rounded-xl text-xs font-bold flex items-center gap-1 border transition-colors ${
                      readerDoc.bookmarkedByMe
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Bookmark className={`w-3.5 h-3.5 ${readerDoc.bookmarkedByMe ? 'fill-current' : ''}`} />
                    <span className="hidden md:inline">{readerDoc.bookmarkedByMe ? 'محفوظ' : 'حفظ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleDocComplete(readerDoc)}
                    className={`min-h-[34px] px-2.5 rounded-xl text-xs font-bold flex items-center gap-1 border transition-colors ${
                      readerDoc.readCompletedByMe
                        ? 'bg-[var(--success-soft)] border-[var(--success)] text-[var(--success)]'
                        : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <Icons.Check className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">{readerDoc.readCompletedByMe ? 'مُكتمل' : 'إتمام'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={closeReader}
                    aria-label="إغلاق القارئ"
                    className="min-h-[34px] min-w-[34px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--accent)]"
                  >
                    <Icons.X className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* Live Reading Scroll Progress Bar */}
              {readerDoc.format === 'markdown' && (
                <div className="h-[3px] w-full bg-[var(--bg-surface)] shrink-0 overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width] duration-150 ease-out"
                    style={{ width: `${readScrollPct}%` }}
                  />
                </div>
              )}

              {/* Reader Body */}
              <div
                ref={readerBodyRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const max = el.scrollHeight - el.clientHeight;
                  setReadScrollPct(max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 100);
                }}
                className="flex-1 overflow-y-auto rahhala-scroll px-5 sm:px-10 md:px-14 py-6 sm:py-8"
              >
                {readerLoading ? (
                  <div className="py-16 text-center text-sm text-[var(--text-secondary)]">
                    جارٍ تحميل المحتوى...
                  </div>
                ) : readerDoc.format === 'markdown' ? (
                  <article className="rahhala-reader-prose max-w-[78ch] mx-auto pb-10">
                    <MarkdownRenderer content={readerDoc.markdownBody} fontSize={readerFontSize} />
                  </article>
                ) : readerDoc.format === 'pdf' && readerDoc.assetId ? (
                  <div className="h-full flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-bold text-[var(--text-secondary)] truncate">
                        {readerDoc.assetFilename || 'ملف PDF محمي'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(readerDoc.assetId!)}
                        className="min-h-[38px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold flex items-center gap-1.5"
                      >
                        <Icons.Download className="w-4 h-4" />
                        <span>تحميل PDF</span>
                      </button>
                    </div>
                    {readerPdfUrl && (
                      <iframe
                        src={readerPdfUrl}
                        title={readerDoc.title}
                        className="w-full flex-1 min-h-[70vh] rounded-2xl border border-[var(--divider)] bg-white"
                      />
                    )}
                  </div>
                ) : readerDoc.externalUrl ? (
                  <div className="py-16 text-center space-y-4 max-w-lg mx-auto">
                    {readerDoc.description && (
                      <p className="text-base text-[var(--text-secondary)] leading-8">
                        {readerDoc.description}
                      </p>
                    )}
                    <a
                      href={readerDoc.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[46px] px-6 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-extrabold items-center gap-2"
                    >
                      <Icons.Link className="w-4 h-4" />
                      <span>فتح المرجع</span>
                    </a>
                  </div>
                ) : null}
              </div>

              {/* Sticky Reader Navigation Footer */}
              {orderedDocs.length > 0 && (
                <footer className="px-4 sm:px-7 py-3 border-t border-[var(--divider)] bg-[var(--bg-elevated)] flex items-center justify-between gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!prevDoc}
                    onClick={() => prevDoc && openDocument(prevDoc)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-40 flex items-center gap-1"
                  >
                    <ChevronRight className="w-4 h-4" />
                    <span className="hidden sm:inline">السابق</span>
                  </button>

                  <div className="flex items-center gap-2.5">
                    {readerIndex >= 0 && (
                      <span className="text-xs font-bold text-[var(--text-secondary)] tabular-nums">
                        {readerIndex + 1} / {orderedDocs.length}
                      </span>
                    )}
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={handleCompleteAndNext}
                      className="min-h-[38px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-extrabold hover:bg-[var(--accent-hi)] flex items-center gap-1.5"
                    >
                      <Icons.Check className="w-3.5 h-3.5" />
                      <span>{nextDoc ? 'إتمام والتالي' : 'إتمام وإنهاء'}</span>
                    </motion.button>
                  </div>

                  <button
                    type="button"
                    disabled={!nextDoc}
                    onClick={() => nextDoc && openDocument(nextDoc)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] disabled:opacity-40 flex items-center gap-1"
                  >
                    <span className="hidden sm:inline">التالي</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </footer>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Admin: Inline Audio / Video Link Modal */}
      <ModalShell
        open={Boolean(editingLinkUnit)}
        onClose={() => setEditingLinkUnit(null)}
        title={`رابط تسجيل/فيديو — ${editingLinkUnit?.title ?? ''}`}
      >
        <form onSubmit={handleSaveUnitLink} className="space-y-3">
          <p className="text-xs text-[var(--text-secondary)] leading-6">
            ألصق رابط ملف الصوت أو الفيديو من Google Drive أو Telegram أو YouTube. اتركه فارغًا لإزالة الرابط.
          </p>
          <input
            type="url"
            dir="ltr"
            placeholder="https://drive.google.com/..."
            value={editingLinkUrl}
            onChange={(e) => setEditingLinkUrl(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-sm text-left"
          />
          <button
            type="submit"
            disabled={savingLink}
            className="w-full min-h-[42px] rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold disabled:opacity-60"
          >
            {savingLink ? 'جارٍ الحفظ...' : 'حفظ الرابط'}
          </button>
        </form>
      </ModalShell>

      {/* Admin: Create Unit Modal */}
      <ModalShell open={unitModalOpen} onClose={() => setUnitModalOpen(false)} title="إضافة وحدة جديدة">
        <form onSubmit={handleCreateUnit} className="space-y-3">
          <input
            required
            placeholder="عنوان الوحدة / المحاضرة"
            value={unitTitle}
            onChange={(e) => setUnitTitle(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-sm"
          />
          <input
            type="number"
            min="1"
            placeholder="رقم الوحدة (اختياري)"
            value={unitNumber}
            onChange={(e) => setUnitNumber(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-sm"
          />
          <textarea
            placeholder="وصف مختصر (اختياري)"
            value={unitDesc}
            onChange={(e) => setUnitDesc(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-sm min-h-[70px]"
          />
          <input
            type="url"
            dir="ltr"
            placeholder="رابط فيديو اختياري (https://...)"
            value={unitVideoUrl}
            onChange={(e) => setUnitVideoUrl(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-sm text-left"
          />
          <label className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={unitPublished}
              onChange={(e) => setUnitPublished(e.target.checked)}
            />
            <span>نشر للطلاب فورًا</span>
          </label>
          <button
            type="submit"
            disabled={savingUnit}
            className="w-full min-h-[42px] rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold disabled:opacity-60"
          >
            {savingUnit ? 'جارٍ الحفظ...' : 'حفظ الوحدة'}
          </button>
        </form>
      </ModalShell>

      {/* Admin: Add Document Modal */}
      <ModalShell open={docModalOpen} onClose={() => setDocModalOpen(false)} title="إضافة مستند دراسي">
        <form onSubmit={handleCreateDocument} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as StudyDocType)}
              className="rahhala-input px-3 py-2 text-xs"
            >
              {Object.entries(DOC_TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <select
              value={docFormat}
              onChange={(e) => setDocFormat(e.target.value as StudyDocFormat)}
              className="rahhala-input px-3 py-2 text-xs"
            >
              <option value="markdown">نص Markdown</option>
              <option value="pdf">ملف PDF محمي (حتى 2MB)</option>
              <option value="link">رابط خارجي</option>
            </select>
          </div>
          <select
            value={docUnitId}
            onChange={(e) => setDocUnitId(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-xs"
          >
            <option value="">بدون وحدة (مرجع عام للمادة)</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.title}
              </option>
            ))}
          </select>
          <input
            required
            placeholder="عنوان المستند"
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-sm"
          />
          <input
            placeholder="وصف مختصر (اختياري)"
            value={docDesc}
            onChange={(e) => setDocDesc(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-sm"
          />
          {docFormat === 'markdown' ? (
            <textarea
              placeholder="محتوى Markdown..."
              value={docMarkdown}
              onChange={(e) => setDocMarkdown(e.target.value)}
              className="rahhala-input w-full px-3 py-2 text-xs font-mono min-h-[160px]"
            />
          ) : docFormat === 'pdf' ? (
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setDocPdfFile(e.target.files?.[0] ?? null)}
              className="rahhala-input w-full px-3 py-2 text-xs"
            />
          ) : (
            <input
              type="url"
              dir="ltr"
              required
              placeholder="https://..."
              value={docExternalUrl}
              onChange={(e) => setDocExternalUrl(e.target.value)}
              className="rahhala-input w-full px-3 py-2 text-sm text-left"
            />
          )}
          <label className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={docPublished}
              onChange={(e) => setDocPublished(e.target.checked)}
            />
            <span>نشر للطلاب فورًا</span>
          </label>
          <button
            type="submit"
            disabled={savingDoc}
            className="w-full min-h-[42px] rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold disabled:opacity-60"
          >
            {savingDoc ? 'جارٍ الرفع والحفظ...' : 'إضافة المستند'}
          </button>
        </form>
      </ModalShell>

      {/* Admin: Import JSON Questions Modal */}
      <ModalShell
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="استيراد بنك أسئلة (JSON)"
      >
        <form onSubmit={handleImportQuestions} className="space-y-3">
          <select
            value={importUnitId}
            onChange={(e) => setImportUnitId(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-xs"
          >
            <option value="">عام للمادة (بدون وحدة)</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.title}
              </option>
            ))}
          </select>
          <textarea
            required
            dir="ltr"
            placeholder='[{"questionType":"mcq","prompt":"...","options":["أ","ب"],"correctIndex":0,"explanation":"..."}]'
            value={importJsonText}
            onChange={(e) => setImportJsonText(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-xs font-mono min-h-[160px] text-left"
          />
          <button
            type="submit"
            disabled={importingQuestions}
            className="w-full min-h-[42px] rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold disabled:opacity-60"
          >
            {importingQuestions ? 'جارٍ الاستيراد...' : 'استيراد الأسئلة'}
          </button>
        </form>
      </ModalShell>

      {/* Admin: Create Timed Quiz Modal */}
      <ModalShell
        open={quizModalOpen}
        onClose={() => setQuizModalOpen(false)}
        title="إنشاء اختبار مجمّع"
      >
        <form onSubmit={handleCreateQuiz} className="space-y-3">
          <input
            required
            placeholder="عنوان الاختبار"
            value={quizTitle}
            onChange={(e) => setQuizTitle(e.target.value)}
            className="rahhala-input w-full px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={quizUnitId}
              onChange={(e) => setQuizUnitId(e.target.value)}
              className="rahhala-input px-3 py-2 text-xs"
            >
              <option value="">عام للمادة</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.title}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              max="240"
              placeholder="المدة بالدقائق"
              value={quizTimeLimit}
              onChange={(e) => setQuizTimeLimit(e.target.value)}
              className="rahhala-input px-3 py-2 text-xs"
            />
          </div>
          <div className="max-h-48 overflow-y-auto space-y-1.5 p-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)]">
            {bankQuestions.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)] text-center py-3">
                لا توجد أسئلة في بنك المادة بعد.
              </p>
            ) : (
              bankQuestions.map((q) => (
                <label
                  key={q.id}
                  className="flex items-start gap-2 text-xs text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-card)] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(selectedQuestionIds[q.id])}
                    onChange={(e) =>
                      setSelectedQuestionIds((prev) => ({ ...prev, [q.id]: e.target.checked }))
                    }
                    className="mt-0.5"
                  />
                  <span className="line-clamp-2">{q.prompt}</span>
                </label>
              ))
            )}
          </div>
          <button
            type="submit"
            disabled={savingQuiz}
            className="w-full min-h-[42px] rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-bold disabled:opacity-60"
          >
            {savingQuiz ? 'جارٍ الإنشاء...' : 'إنشاء ونشر الاختبار'}
          </button>
        </form>
      </ModalShell>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="تأكيد الحذف"
        message={`هل أنت متأكد من حذف «${confirmDelete?.label ?? ''}»؟`}
        confirmLabel="حذف"
        destructive
        busy={deletingBusy}
        onConfirm={handleConfirmDelete}
        onClose={() => setConfirmDelete(null)}
      />
    </div>
  );
}
