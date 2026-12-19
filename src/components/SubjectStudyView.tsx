import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bookmark } from 'lucide-react';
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

  // Reader modal state
  const [readerDoc, setReaderDoc] = useState<StudyDocumentRecord | null>(null);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerPdfUrl, setReaderPdfUrl] = useState<string | null>(null);
  const [readerFontSize, setReaderFontSize] = useState<'sm' | 'md' | 'lg' | 'xl'>('md');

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
    loadData();
  }, [loadData]);

  // Countdown tick for active timed exam
  useEffect(() => {
    if (!activeAttempt || activeAttempt.status !== 'in_progress' || !activeAttempt.timeLimitMinutes) {
      return;
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeAttempt]);

  const docsByUnit = useMemo(() => {
    const map = new Map<string, StudyDocumentRecord[]>();
    const loose: StudyDocumentRecord[] = [];
    const filtered =
      docTypeFilter === 'all' ? documents : documents.filter((d) => d.docType === docTypeFilter);
    for (const d of filtered) {
      if (d.unitId) {
        const list = map.get(d.unitId) ?? [];
        list.push(d);
        map.set(d.unitId, list);
      } else {
        loose.push(d);
      }
    }
    return { map, loose };
  }, [documents, docTypeFilter]);

  const openDocument = async (doc: StudyDocumentRecord) => {
    setReaderDoc(doc);
    setReaderPdfUrl(null);
    setReaderLoading(true);
    try {
      const full = await fetchStudyDocument(doc.id);
      setReaderDoc(full);
      if (full.format === 'pdf' && full.assetId) {
        const url = await fetchStudyAssetAccessUrl(full.assetId);
        setReaderPdfUrl(url);
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'تعذر فتح المستند', true);
    } finally {
      setReaderLoading(false);
    }
  };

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

    return (
      <div className="space-y-4">
        <div className="rahhala-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveAttempt(null)}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] flex items-center justify-center hover:border-[var(--accent)]"
              aria-label="العودة إلى الاختبارات"
            >
              <Icons.ArrowRight className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-base font-extrabold text-[var(--text-primary)]">
                {activeAttempt.title}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {MODE_LABELS[activeAttempt.mode]} · {answeredCount}/{activeAttempt.totalQuestions}{' '}
                إجابة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {remainingSec !== null && (
              <span
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold tabular-nums flex items-center gap-1.5 ${
                  remainingSec <= 60
                    ? 'bg-[var(--error-soft)] text-[var(--error)]'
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
              <button
                type="button"
                disabled={attemptBusy}
                onClick={handleSubmitAttempt}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold hover:bg-[var(--accent-hi)] disabled:opacity-60"
              >
                {attemptBusy ? 'جارٍ التسليم...' : 'تسليم الاختبار'}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-3">
          {activeAttempt.questions.map((q, idx) => {
            const reveal = isSubmitted || (activeAttempt.mode !== 'exam' && q.correctIndex !== undefined);
            return (
              <div key={q.id} className="rahhala-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-bold text-[var(--text-primary)] leading-7">
                    <span className="text-[var(--accent)] ml-1.5 tabular-nums">{idx + 1}.</span>
                    {q.prompt}
                  </p>
                  <span className="text-[11px] px-2 py-0.5 rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)] shrink-0">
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
                      <button
                        key={oi}
                        type="button"
                        disabled={isSubmitted}
                        onClick={() => handleSelectAnswer(q.id, oi)}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-right text-sm transition-colors flex items-center justify-between gap-2 ${cls}`}
                      >
                        <span>{opt}</span>
                        {isRight && <Icons.Check className="w-4 h-4 shrink-0" />}
                        {isWrongSelected && <Icons.X className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {reveal && q.explanation && (
                  <p className="text-xs leading-6 text-[var(--text-secondary)] bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--divider)]">
                    <span className="font-bold text-[var(--accent)]">الشرح: </span>
                    {q.explanation}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* =======================================================================
   * Progress Summary Strip (private to current student)
   * ======================================================================= */
  const renderProgressStrip = () => {
    if (!progress) return null;
    const stats = [
      {
        label: 'الوحدات المكتملة',
        val: `${progress.completedUnits}/${progress.totalUnits}`,
        color: 'text-[var(--accent)]',
      },
      {
        label: 'المستندات المقروءة',
        val: `${progress.completedDocuments}/${progress.totalDocuments}`,
        color: 'text-[var(--success)]',
      },
      {
        label: 'متوسط الاختبارات',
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
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {stats.map((s) => (
          <div key={s.label} className="rahhala-card px-3.5 py-3 text-center">
            <div className={`text-lg font-extrabold tabular-nums ${s.color}`}>{s.val}</div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>
    );
  };

  /* =======================================================================
   * Study Mode (Units + Markdown/PDF Reader)
   * ======================================================================= */
  const renderDocRow = (doc: StudyDocumentRecord) => (
    <div
      key={doc.id}
      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] hover:border-[var(--accent)] transition-colors"
    >
      <button
        type="button"
        onClick={() => openDocument(doc)}
        className="flex-1 min-w-0 flex items-center gap-2.5 text-right"
      >
        {doc.format === 'pdf' ? (
          <Icons.FileText className="w-4 h-4 text-[var(--error)] shrink-0" />
        ) : doc.format === 'link' ? (
          <Icons.Link className="w-4 h-4 text-[var(--accent)] shrink-0" />
        ) : (
          <Icons.BookOpen className="w-4 h-4 text-[var(--accent)] shrink-0" />
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-bold text-[var(--text-primary)] truncate">
              {doc.title}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-bold">
              {DOC_TYPE_LABELS[doc.docType] || doc.docType}
            </span>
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
        <button
          type="button"
          onClick={() => handleToggleDocComplete(doc)}
          title={doc.readCompletedByMe ? 'تمت القراءة' : 'تحديد كمقروء'}
          className={`min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center transition-colors ${
            doc.readCompletedByMe
              ? 'bg-[var(--success-soft)] text-[var(--success)]'
              : 'hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
          }`}
        >
          <Icons.Check className="w-4 h-4" />
        </button>
        {isAdminOrOwner && (
          <button
            type="button"
            onClick={() => setConfirmDelete({ kind: 'doc', id: doc.id, label: doc.title })}
            aria-label="حذف المستند"
            className="min-h-[34px] min-w-[34px] rounded-lg text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center justify-center"
          >
            <Icons.Trash className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {renderProgressStrip()}

      {mode === 'study' ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'lecture', 'transcript', 'summary', 'note', 'book', 'reference'] as const)
                .filter((t) => t === 'all' || documents.some((d) => d.docType === t))
                .map((t) => {
                  const cnt = t === 'all' ? documents.length : documents.filter((d) => d.docType === t).length;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDocTypeFilter(t)}
                      className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 ${
                        docTypeFilter === t
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>{t === 'all' ? 'الكل' : DOC_TYPE_LABELS[t]}</span>
                      <span className="opacity-75 tabular-nums text-[11px]">({cnt})</span>
                    </button>
                  );
                })}
            </div>

            {isAdminOrOwner && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUnitModalOpen(true)}
                  className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--divider)] text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] flex items-center gap-1.5"
                >
                  <Icons.Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>وحدة جديدة</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDocUnitId(units[0]?.id ?? '');
                    setDocModalOpen(true);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold hover:bg-[var(--accent-hi)] flex items-center gap-1.5"
                >
                  <Icons.Plus className="w-3.5 h-3.5" />
                  <span>إضافة مستند</span>
                </button>
              </div>
            )}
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
          ) : (
            <div className="space-y-3">
              {units.map((u) => {
                const open = Boolean(expandedUnitIds[u.id]);
                const uDocs = docsByUnit.map.get(u.id) ?? [];
                return (
                  <section key={u.id} className="rahhala-card overflow-hidden">
                    <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-[var(--divider)]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedUnitIds((prev) => ({ ...prev, [u.id]: !prev[u.id] }))
                        }
                        className="flex-1 min-w-0 flex items-center gap-2.5 text-right"
                      >
                        <Icons.ChevronDown
                          className={`w-4 h-4 text-[var(--text-secondary)] transition-transform ${
                            open ? 'rotate-180' : ''
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-[var(--text-primary)]">
                              {u.unitNumber ? `${u.unitNumber}. ` : ''}
                              {u.title}
                            </span>
                            {!u.isPublished && isAdminOrOwner && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--error-soft)] text-[var(--error)] font-bold">
                                مسودة
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                            {docTypeFilter === 'all'
                              ? `${u.documentCount ?? uDocs.length} مستند`
                              : `${uDocs.length} من ${u.documentCount ?? uDocs.length} مستند`}
                            {typeof u.questionCount === 'number' && u.questionCount > 0
                              ? ` · ${u.questionCount} سؤال`
                              : ''}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {u.videoUrl && (
                          <a
                            href={u.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] text-xs font-bold text-[var(--accent)] flex items-center gap-1"
                          >
                            <Icons.Play className="w-3.5 h-3.5" />
                            <span>فيديو</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleUnitComplete(u)}
                          title={u.completedByMe ? 'تم إتمام الوحدة' : 'تحديد الوحدة كمكتملة'}
                          className={`min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center ${
                            u.completedByMe
                              ? 'bg-[var(--success-soft)] text-[var(--success)]'
                              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <Icons.Check className="w-4 h-4" />
                        </button>
                        {isAdminOrOwner && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'unit', id: u.id, label: u.title })
                            }
                            aria-label="حذف الوحدة"
                            className="min-h-[34px] min-w-[34px] rounded-lg text-[var(--error)] hover:bg-[var(--error-soft)] flex items-center justify-center"
                          >
                            <Icons.Trash className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {open && (
                      <div className="p-3.5 space-y-2">
                        {u.description && (
                          <p className="text-xs text-[var(--text-secondary)] px-1 pb-1">
                            {u.description}
                          </p>
                        )}
                        {uDocs.length === 0 ? (
                          <p className="text-xs text-[var(--text-secondary)] text-center py-3">
                            لا توجد مستندات في هذه الوحدة بعد.
                          </p>
                        ) : (
                          uDocs.map(renderDocRow)
                        )}
                      </div>
                    )}
                  </section>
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
            <button
              type="button"
              disabled={attemptBusy || !progress || progress.totalQuestions === 0}
              onClick={() => handleStartAttempt({ mode: 'practice' })}
              className="rahhala-card p-4 text-right hover:border-[var(--accent)] transition-colors disabled:opacity-55 flex items-center justify-between gap-3"
            >
              <div>
                <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                  تدريب من بنك الأسئلة
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1 tabular-nums">
                  {progress?.totalQuestions ?? 0} سؤال متاح مع تصحيح فوري وشرح
                </p>
              </div>
              <Icons.Play className="w-5 h-5 text-[var(--accent)] shrink-0" />
            </button>

            <button
              type="button"
              disabled={attemptBusy || mistakes.length === 0}
              onClick={() => handleStartAttempt({ mode: 'mistakes_review' })}
              className="rahhala-card p-4 text-right hover:border-[var(--error)] transition-colors disabled:opacity-55 flex items-center justify-between gap-3"
            >
              <div>
                <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                  مراجعة أخطائي النشطة
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1 tabular-nums">
                  {mistakes.length > 0
                    ? `${mistakes.length} سؤال تحتاج لإعادة إتقان (سجل خاص بك)`
                    : 'لا توجد أخطاء نشطة حاليًا 🎉'}
                </p>
              </div>
              <AlertTriangle
                className={`w-5 h-5 shrink-0 ${
                  mistakes.length > 0 ? 'text-[var(--error)]' : 'text-[var(--success)]'
                }`}
              />
            </button>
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
      {readerDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={readerDoc.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setReaderDoc(null);
              setReaderPdfUrl(null);
            }
          }}
        >
          <div className="w-full max-w-5xl h-[92vh] rounded-3xl bg-[var(--bg-card)] border border-[var(--divider)] shadow-2xl flex flex-col overflow-hidden">
            {/* Sticky Reader Toolbar */}
            <header className="px-4 sm:px-7 py-3.5 border-b border-[var(--divider)] bg-[var(--bg-elevated)] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="text-[11px] px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-extrabold shrink-0">
                  {DOC_TYPE_LABELS[readerDoc.docType]}
                </span>
                <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] truncate">
                  {readerDoc.title}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {readerDoc.format === 'markdown' && (
                  <div className="flex items-center gap-0.5 bg-[var(--bg-surface)] border border-[var(--divider)] rounded-xl p-0.5">
                    {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setReaderFontSize(sz)}
                        title={`حجم الخط: ${sz}`}
                        className={`min-h-[32px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                          readerFontSize === sz
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {sz === 'sm' ? 'أ-' : sz === 'md' ? 'أ' : sz === 'lg' ? 'أ+' : 'أ++'}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleToggleDocBookmark(readerDoc)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                    readerDoc.bookmarkedByMe
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{readerDoc.bookmarkedByMe ? 'محفوظ' : 'حفظ'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleDocComplete(readerDoc)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                    readerDoc.readCompletedByMe
                      ? 'bg-[var(--success-soft)] border-[var(--success)] text-[var(--success)]'
                      : 'bg-[var(--bg-surface)] border-[var(--divider)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                  }`}
                >
                  <Icons.Check className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{readerDoc.readCompletedByMe ? 'مُكتمل' : 'إتمام'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setReaderDoc(null);
                    setReaderPdfUrl(null);
                  }}
                  aria-label="إغلاق القارئ"
                  className="min-h-[36px] min-w-[36px] rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)] flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  <Icons.X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Reader Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-10 md:px-14 py-6 sm:py-8">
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
          </div>
        </div>
      )}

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
