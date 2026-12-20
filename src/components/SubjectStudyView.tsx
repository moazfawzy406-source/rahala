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
  onToast,
}: {
  user: AuthUser;
  subjectId: string;
  subjectName: string;
  mode: 'study' | 'quizzes';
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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, dRes, pRes, qRes, aRes, mRes] = await Promise.all([
        fetchStudyUnits(subjectId),
        fetchStudyDocuments(subjectId),
        fetchMyAcademicProgress(subjectId).catch(() => [] as SubjectAcademicProgress[]),
        fetchSubjectQuizzes(subjectId).catch(() => [] as QuizSummaryRecord[]),
        fetchMyAttempts(subjectId).catch(() => [] as QuizAttemptSummaryRecord[]),
        fetchMyMistakes(subjectId).catch(() => [] as StudentMistakeRecord[]),
      ]);
      setUnits(uRes);
      setDocuments(dRes);
      setProgress(pRes[0] ?? null);
      setQuizzes(qRes);
      setAttempts(aRes);
      setMistakes(mRes);
      if (uRes.length > 0 && Object.keys(expandedUnitIds).length === 0) {
        setExpandedUnitIds({ [uRes[0].id]: true });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تحميل محتوى المذاكرة');
    } finally {
      setLoading(false);
    }
  }, [subjectId]);

  useEffect(() => {
    setDocTypeFilter('all');
    setSearchQuery('');
    setBookmarkedOnly(false);
    setActiveAttempt(null);
    setExpandedUnitIds({});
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

  const openCreateQuizModal = async () => {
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
  };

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

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((k) => (
          <div key={k} className="rahhala-card p-5 h-24 animate-pulse" />
        ))}
      </div>
    );
  }

  if (error) {
    return <ErrorRetryPanel message={error} onRetry={loadData} />;
  }

  /* =======================================================================
   * Active Quiz Attempt Runner (shared inside Quizzes mode)
   * ======================================================================= */
  if (mode === 'quizzes' && activeAttempt) {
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
   * Modern Progress Hero Card (private to current student)
   * ======================================================================= */
  const renderProgressStrip = () => {
    if (!progress) return null;
    const totalItems = progress.totalDocuments + progress.totalUnits;
    const completedItems = progress.completedDocuments + progress.completedUnits;
    const pct = totalItems > 0 ? Math.min(100, Math.round((completedItems / totalItems) * 100)) : 0;
    const ringRadius = 30;
    const circumference = 2 * Math.PI * ringRadius;
    const dashOffset = circumference * (1 - pct / 100);

    const stats = [
      {
        label: 'الوحدات',
        val: `${progress.completedUnits}/${progress.totalUnits}`,
        color: 'text-[var(--accent)]',
      },
      {
        label: 'المستندات',
        val: `${progress.completedDocuments}/${progress.totalDocuments}`,
        color: 'text-[var(--success)]',
      },
      {
        label: 'متوسط الدرجات',
        val: progress.submittedAttemptsCount > 0 ? `${progress.averageScorePercent}%` : '—',
        color: 'text-[var(--text-primary)]',
      },
      {
        label: 'أخطائي النشطة',
        val: `${progress.mistakesCount}`,
        color: progress.mistakesCount > 0 ? 'text-[var(--error)]' : 'text-[var(--success)]',
      },
    ];

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="rahhala-card p-4 sm:p-5 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -left-16 w-52 h-52 rounded-full blur-3xl opacity-20"
          style={{ background: 'var(--accent)' }}
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {/* Animated SVG Progress Ring */}
            <div className="relative w-[72px] h-[72px] shrink-0">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 72 72">
                <circle
                  cx="36"
                  cy="36"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--bg-surface)"
                  strokeWidth="6"
                />
                <motion.circle
                  cx="36"
                  cy="36"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={{ strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset: dashOffset }}
                  transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-sm font-extrabold text-[var(--text-primary)] tabular-nums leading-none">
                  {pct}%
                </span>
              </div>
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] truncate">
                  تقدّمك في {subjectName}
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-bold">
                  خاص بك
                </span>
              </div>
              {resumeDoc && mode === 'study' && (
                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => openDocument(resumeDoc)}
                  className="min-h-[36px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-extrabold flex items-center gap-1.5 hover:bg-[var(--accent-hi)] max-w-full"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">متابعة: {resumeDoc.title}</span>
                </motion.button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
            {stats.map((s) => (
              <div
                key={s.label}
                className="px-3.5 py-2.5 rounded-2xl bg-[var(--bg-surface)]/80 border border-[var(--divider)] text-center min-w-[92px]"
              >
                <div className={`text-base font-extrabold tabular-nums ${s.color}`}>{s.val}</div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    );
  };

  /* =======================================================================
   * Study Mode (Units + Search + Spacious Editorial Reader)
   * ======================================================================= */
  const renderDocRow = (doc: StudyDocumentRecord) => (
    <motion.div
      key={doc.id}
      whileHover={{ x: -3 }}
      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      className={`group flex items-center justify-between gap-2 px-3.5 py-3 rounded-2xl border transition-colors ${
        doc.readCompletedByMe
          ? 'bg-[var(--success-soft)]/35 border-[var(--divider)] hover:border-[var(--success)]'
          : 'bg-[var(--bg-surface)]/85 border-[var(--divider)] hover:border-[var(--accent)]'
      }`}
    >
      <button
        type="button"
        onClick={() => openDocument(doc)}
        className="flex-1 min-w-0 flex items-center gap-3 text-right"
      >
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-[var(--divider)] ${
            doc.format === 'pdf'
              ? 'bg-[var(--error-soft)] text-[var(--error)]'
              : doc.format === 'link'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'bg-[var(--bg-card)] text-[var(--accent)]'
          }`}
        >
          {doc.format === 'pdf' ? (
            <Icons.FileText className="w-4 h-4" />
          ) : doc.format === 'link' ? (
            <Icons.Link className="w-4 h-4" />
          ) : (
            <Icons.BookOpen className="w-4 h-4" />
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-bold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)] transition-colors">
              {doc.title}
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-bold">
              {DOC_TYPE_LABELS[doc.docType] || doc.docType}
            </span>
            {doc.bookmarkedByMe && (
              <Bookmark className="w-3.5 h-3.5 text-[var(--accent)] fill-current shrink-0" />
            )}
            {!doc.isPublished && isAdminOrOwner && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--error-soft)] text-[var(--error)] font-bold">
                مسودة
              </span>
            )}
          </div>
          {doc.description && (
            <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">{doc.description}</p>
          )}
        </div>
      </button>

      <div className="flex items-center gap-1 shrink-0">
        <motion.button
          whileTap={{ scale: 0.9 }}
          type="button"
          onClick={() => handleToggleDocComplete(doc)}
          title={doc.readCompletedByMe ? 'تمت القراءة' : 'تحديد كمقروء'}
          className={`min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center transition-colors ${
            doc.readCompletedByMe
              ? 'bg-[var(--success-soft)] text-[var(--success)]'
              : 'hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
          }`}
        >
          <Icons.Check className="w-4 h-4" />
        </motion.button>
        {isAdminOrOwner && (
          <motion.button
            whileTap={{ scale: 0.9 }}
            type="button"
            onClick={() => setConfirmDelete({ kind: 'doc', id: doc.id, label: doc.title })}
            aria-label="حذف المستند"
            className="min-h-[34px] min-w-[34px] rounded-xl text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center justify-center"
          >
            <Icons.Trash className="w-3.5 h-3.5" />
          </motion.button>
        )}
      </div>
    </motion.div>
  );

  return (
    <div className="space-y-4">
      {renderProgressStrip()}

      {mode === 'study' ? (
        <>
          {/* Modern Search + Actions Bar */}
          <div className="rahhala-card p-3 sm:p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث داخل المحاضرات أو الملخصات أو التفريغات..."
                  className="rahhala-input w-full pr-10 pl-9 py-2 text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="مسح البحث"
                    onClick={() => setSearchQuery('')}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1"
                  >
                    <Icons.X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {visibleUnits.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleExpandAll}
                    className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors"
                  >
                    {allUnitsExpanded ? 'طي الكل' : 'فتح الكل'}
                  </button>
                )}
                {isAdminOrOwner && (
                  <>
                    <button
                      type="button"
                      onClick={() => setUnitModalOpen(true)}
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] flex items-center gap-1.5"
                    >
                      <Icons.Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>وحدة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDocUnitId(units[0]?.id ?? '');
                        setDocModalOpen(true);
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold hover:bg-[var(--accent-hi)] flex items-center gap-1.5"
                    >
                      <Icons.Plus className="w-3.5 h-3.5" />
                      <span>مستند</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'lecture', 'transcript', 'summary', 'note', 'book', 'reference'] as const)
                .filter((t) => t === 'all' || documents.some((d) => d.docType === t))
                .map((t) => {
                  const cnt =
                    t === 'all' ? documents.length : documents.filter((d) => d.docType === t).length;
                  const active = !bookmarkedOnly && docTypeFilter === t;
                  return (
                    <motion.button
                      whileTap={{ scale: 0.95 }}
                      key={t}
                      type="button"
                      onClick={() => {
                        setBookmarkedOnly(false);
                        setDocTypeFilter(t);
                      }}
                      className={`min-h-[34px] px-3.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 border ${
                        active
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-surface)]/70 border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>{t === 'all' ? 'الكل' : DOC_TYPE_LABELS[t]}</span>
                      <span className="opacity-75 tabular-nums text-[11px]">({cnt})</span>
                    </motion.button>
                  );
                })}

              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={() => setBookmarkedOnly((v) => !v)}
                className={`min-h-[34px] px-3.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 border ${
                  bookmarkedOnly
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                    : 'bg-[var(--bg-surface)]/70 border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${bookmarkedOnly ? 'fill-current' : ''}`} />
                <span>المحفوظة</span>
                <span className="opacity-75 tabular-nums text-[11px]">({bookmarkedCount})</span>
              </motion.button>
            </div>
          </div>

          {units.length === 0 && documents.length === 0 ? (
            <EmptyState
              icon={<Icons.BookOpen className="w-6 h-6" />}
              title={`لا يوجد محتوى مذاكرة في «${subjectName}» بعد`}
              subtitle={
                isAdminOrOwner
                  ? 'ابدأ بإضافة وحدة أو مستند Markdown أو PDF محمي.'
                  : 'سيظهر هنا محتوى المحاضرات والتفريغات والملخصات فور نشره.'
              }
            />
          ) : visibleUnits.length === 0 && docsByUnit.loose.length === 0 ? (
            <EmptyState
              icon={<Search className="w-6 h-6" />}
              title="لا توجد نتائج مطابقة لبحثك"
              subtitle="جرّب كلمة بحث أخرى أو امسح الفلاتر."
            />
          ) : (
            <div className="space-y-3">
              {visibleUnits.map((u, idx) => {
                const open = Boolean(expandedUnitIds[u.id]) || Boolean(searchQuery.trim());
                const uDocs = docsByUnit.map.get(u.id) ?? [];
                const unitAllDocs = documents.filter((d) => d.unitId === u.id);
                const unitDoneDocs = unitAllDocs.filter((d) => d.readCompletedByMe).length;
                const unitPct =
                  unitAllDocs.length > 0
                    ? Math.round((unitDoneDocs / unitAllDocs.length) * 100)
                    : u.completedByMe
                    ? 100
                    : 0;

                return (
                  <motion.section
                    key={u.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.2,
                      delay: Math.min(idx * 0.025, 0.2),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="rahhala-card rahhala-card-interactive overflow-hidden"
                  >
                    <div className="px-4 py-3.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() =>
                          setExpandedUnitIds((prev) => ({ ...prev, [u.id]: !prev[u.id] }))
                        }
                        className="flex-1 min-w-0 flex items-center gap-3 text-right"
                      >
                        <motion.span
                          animate={{ rotate: open ? 180 : 0 }}
                          transition={{ duration: 0.2 }}
                          className="w-7 h-7 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
                        >
                          <Icons.ChevronDown className="w-4 h-4" />
                        </motion.span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm sm:text-[15px] font-extrabold text-[var(--text-primary)]">
                              {u.unitNumber ? `${u.unitNumber}. ` : ''}
                              {u.title}
                            </span>
                            {!u.isPublished && isAdminOrOwner && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--error-soft)] text-[var(--error)] font-bold">
                                مسودة
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5 mt-1">
                            <p className="text-[11px] text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                              {docTypeFilter === 'all' && !bookmarkedOnly && !searchQuery.trim()
                                ? `${u.documentCount ?? uDocs.length} مستند`
                                : `${uDocs.length} من ${u.documentCount ?? uDocs.length} مستند`}
                              {typeof u.questionCount === 'number' && u.questionCount > 0
                                ? ` · ${u.questionCount} سؤال`
                                : ''}
                            </p>
                            {unitAllDocs.length > 0 && (
                              <div className="hidden sm:flex items-center gap-1.5 flex-1 max-w-[140px]">
                                <div className="h-1.5 flex-1 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                                  <motion.div
                                    className="h-full rounded-full bg-[var(--success)]"
                                    initial={{ width: 0 }}
                                    animate={{ width: `${unitPct}%` }}
                                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                                  />
                                </div>
                                <span className="text-[10px] font-bold text-[var(--text-secondary)] tabular-nums">
                                  {unitPct}%
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {u.videoUrl && (
                          <a
                            href={u.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] px-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-xs font-bold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] transition-colors flex items-center gap-1"
                          >
                            <Headphones className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">تسجيل</span>
                          </a>
                        )}
                        {isAdminOrOwner && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLinkUnit(u);
                              setEditingLinkUrl(u.videoUrl || '');
                            }}
                            title="إضافة / تعديل رابط التسجيل الصوتي أو الفيديو"
                            aria-label="رابط تسجيل الوحدة"
                            className="min-h-[34px] min-w-[34px] rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center transition-colors"
                          >
                            <Icons.Link className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <motion.button
                          whileTap={{ scale: 0.9 }}
                          type="button"
                          onClick={() => handleToggleUnitComplete(u)}
                          title={u.completedByMe ? 'تم إتمام الوحدة' : 'تحديد الوحدة كمكتملة'}
                          className={`min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center transition-colors ${
                            u.completedByMe
                              ? 'bg-[var(--success-soft)] text-[var(--success)]'
                              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <Icons.Check className="w-4 h-4" />
                        </motion.button>
                        {isAdminOrOwner && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'unit', id: u.id, label: u.title })
                            }
                            aria-label="حذف الوحدة"
                            className="min-h-[34px] min-w-[34px] rounded-xl text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center justify-center"
                          >
                            <Icons.Trash className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {open && (
                        <motion.div
                          key="body"
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                          className="overflow-hidden border-t border-[var(--divider)]"
                        >
                          <div className="p-3.5 space-y-2">
                            {u.description && (
                              <p className="text-xs text-[var(--text-secondary)] px-1 pb-1">
                                {u.description}
                              </p>
                            )}
                            {uDocs.length === 0 ? (
                              <p className="text-xs text-[var(--text-secondary)] text-center py-3">
                                لا توجد مستندات مطابقة في هذه الوحدة.
                              </p>
                            ) : (
                              uDocs.map(renderDocRow)
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.section>
                );
              })}

              {docsByUnit.loose.length > 0 && (
                <section className="rahhala-card p-4 space-y-2">
                  <h3 className="text-sm font-bold text-[var(--accent)] mb-2">
                    كتب ومراجع عامة للمادة
                  </h3>
                  {docsByUnit.loose.map(renderDocRow)}
                </section>
              )}
            </div>
          )}
        </>
      ) : (
        /* =================================================================
         * Quizzes Mode
         * ================================================================= */
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.16 }}
              type="button"
              disabled={attemptBusy || !progress || progress.totalQuestions === 0}
              onClick={() => handleStartAttempt({ mode: 'practice' })}
              className="rahhala-card rahhala-card-interactive p-5 text-right relative overflow-hidden disabled:opacity-55 flex items-center justify-between gap-3"
            >
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)]">
                  تدريب من بنك الأسئلة
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1 tabular-nums">
                  {progress?.totalQuestions ?? 0} سؤال متاح مع تصحيح فوري وشرح
                </p>
              </div>
              <span className="w-11 h-11 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Icons.Play className="w-5 h-5" />
              </span>
            </motion.button>

            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.16 }}
              type="button"
              disabled={attemptBusy || mistakes.length === 0}
              onClick={() => handleStartAttempt({ mode: 'mistakes_review' })}
              className="rahhala-card rahhala-card-interactive p-5 text-right relative overflow-hidden disabled:opacity-55 flex items-center justify-between gap-3"
            >
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)]">
                  مراجعة أخطائي النشطة
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1 tabular-nums">
                  {mistakes.length > 0
                    ? `${mistakes.length} سؤال تحتاج لإعادة إتقان (سجل خاص بك)`
                    : 'لا توجد أخطاء نشطة حاليًا 🎉'}
                </p>
              </div>
              <span
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  mistakes.length > 0
                    ? 'bg-[var(--error-soft)] text-[var(--error)]'
                    : 'bg-[var(--success-soft)] text-[var(--success)]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </span>
            </motion.button>
          </div>

          {isAdminOrOwner && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setImportUnitId(units[0]?.id ?? '');
                  setImportModalOpen(true);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--divider)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] flex items-center gap-1.5"
              >
                <Icons.Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>استيراد أسئلة JSON</span>
              </button>
              <button
                type="button"
                onClick={openCreateQuizModal}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold hover:bg-[var(--accent-hi)] flex items-center gap-1.5"
              >
                <Icons.Plus className="w-3.5 h-3.5" />
                <span>إنشاء اختبار بزمن</span>
              </button>
            </div>
          )}

          <section className="rahhala-card p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[var(--accent)]">الاختبارات المنشورة</h3>
            {quizzes.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                لا توجد اختبارات مجمّعة في هذه المادة بعد.
              </p>
            ) : (
              <div className="space-y-2">
                {quizzes.map((qz) => (
                  <div
                    key={qz.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)]"
                  >
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">{qz.title}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                        {qz.questionCount} سؤال
                        {qz.timeLimitMinutes ? ` · ${qz.timeLimitMinutes} دقيقة` : ' · بدون وقت محدد'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={attemptBusy}
                        onClick={() => handleStartAttempt({ mode: 'exam', quizId: qz.id })}
                        className="min-h-[36px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold hover:bg-[var(--accent-hi)]"
                      >
                        ابدأ
                      </button>
                      {isAdminOrOwner && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({ kind: 'quiz', id: qz.id, label: qz.title })
                          }
                          aria-label="حذف الاختبار"
                          className="min-h-[36px] min-w-[36px] rounded-xl text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center justify-center"
                        >
                          <Icons.Trash className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {progress && progress.weakTopics.length > 0 && (
            <section className="rahhala-card p-4 space-y-2.5">
              <h3 className="text-sm font-extrabold text-[var(--error)]">
                موضوعات تحتاج مراجعة (خاصة بك)
              </h3>
              <div className="flex flex-wrap gap-2">
                {progress.weakTopics.map((wt) => (
                  <span
                    key={wt.topic}
                    className="px-3 py-1.5 rounded-xl bg-[var(--error-soft)] text-[var(--error)] text-xs font-bold tabular-nums"
                  >
                    {wt.topic} · {wt.wrongCount} خطأ
                  </span>
                ))}
              </div>
            </section>
          )}

          {attempts.length > 0 && (
            <section className="rahhala-card p-4 space-y-2.5">
              <h3 className="text-sm font-extrabold text-[var(--text-primary)]">محاولاتي السابقة</h3>
              <div className="space-y-2">
                {attempts.slice(0, 8).map((a) => (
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
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] hover:border-[var(--accent)] flex items-center justify-between text-right"
                  >
                    <div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">{a.title}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {MODE_LABELS[a.mode]} · {a.status === 'submitted' ? 'مُسلَّم' : 'قيد الحل'}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-extrabold tabular-nums ${
                        a.status === 'submitted' ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {a.status === 'submitted' ? `${a.scorePercent}%` : 'متابعة'}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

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
                  <article className="max-w-[78ch] mx-auto pb-10">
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
