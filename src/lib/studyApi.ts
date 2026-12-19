import type {
  QuestionBankRecord,
  QuestionDifficulty,
  QuestionType,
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
import { ApiError, apiRequest, getAuthRequestHeaders } from './api';

export interface UploadedStudyAsset {
  assetId: string;
  filename: string;
  byteSize: number;
  mime: string;
}

export async function fetchStudyUnits(subjectId: string): Promise<StudyUnitRecord[]> {
  const res = await apiRequest<{ units: StudyUnitRecord[] }>(
    `/api/study/subjects/${encodeURIComponent(subjectId)}/units`
  );
  return Array.isArray(res?.units) ? res.units : [];
}

export async function createStudyUnit(payload: {
  subjectId: string;
  title: string;
  description?: string;
  unitNumber?: number | null;
  videoUrl?: string | null;
  sortOrder?: number;
  isPublished?: boolean;
}): Promise<StudyUnitRecord> {
  const res = await apiRequest<{ unit: StudyUnitRecord }>('/api/study/units', {
    method: 'POST',
    body: payload,
  });
  return res.unit;
}

export async function updateStudyUnit(
  unitId: string,
  payload: Partial<{
    title: string;
    description: string;
    unitNumber: number | null;
    videoUrl: string | null;
    sortOrder: number;
    isPublished: boolean;
  }>
): Promise<StudyUnitRecord> {
  const res = await apiRequest<{ unit: StudyUnitRecord }>(
    `/api/study/units/${encodeURIComponent(unitId)}`,
    { method: 'PATCH', body: payload }
  );
  return res.unit;
}

export async function deleteStudyUnit(unitId: string): Promise<void> {
  await apiRequest(`/api/study/units/${encodeURIComponent(unitId)}`, { method: 'DELETE' });
}

export async function fetchStudyDocuments(
  subjectId: string,
  opts?: { unitId?: string; docType?: StudyDocType }
): Promise<StudyDocumentRecord[]> {
  const params = new URLSearchParams();
  if (opts?.unitId) params.set('unitId', opts.unitId);
  if (opts?.docType) params.set('docType', opts.docType);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiRequest<{ documents: StudyDocumentRecord[] }>(
    `/api/study/subjects/${encodeURIComponent(subjectId)}/documents${qs}`
  );
  return Array.isArray(res?.documents) ? res.documents : [];
}

export async function fetchStudyDocument(docId: string): Promise<StudyDocumentRecord> {
  const res = await apiRequest<{ document: StudyDocumentRecord }>(
    `/api/study/documents/${encodeURIComponent(docId)}`
  );
  return res.document;
}

export async function createStudyDocument(payload: {
  subjectId: string;
  unitId?: string | null;
  docType: StudyDocType;
  format: StudyDocFormat;
  title: string;
  description?: string;
  markdownBody?: string;
  assetId?: string | null;
  externalUrl?: string | null;
  sortOrder?: number;
  isPublished?: boolean;
}): Promise<StudyDocumentRecord> {
  const res = await apiRequest<{ document: StudyDocumentRecord }>('/api/study/documents', {
    method: 'POST',
    body: payload,
  });
  return res.document;
}

export async function updateStudyDocument(
  docId: string,
  payload: Partial<{
    unitId: string | null;
    docType: StudyDocType;
    format: StudyDocFormat;
    title: string;
    description: string;
    markdownBody: string;
    assetId: string | null;
    externalUrl: string | null;
    sortOrder: number;
    isPublished: boolean;
  }>
): Promise<StudyDocumentRecord> {
  const res = await apiRequest<{ document: StudyDocumentRecord }>(
    `/api/study/documents/${encodeURIComponent(docId)}`,
    { method: 'PATCH', body: payload }
  );
  return res.document;
}

export async function deleteStudyDocument(docId: string): Promise<void> {
  await apiRequest(`/api/study/documents/${encodeURIComponent(docId)}`, { method: 'DELETE' });
}

export async function uploadStudyPdf(file: File): Promise<UploadedStudyAsset> {
  const res = await fetch('/api/study/assets/upload', {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...getAuthRequestHeaders(),
      'X-Rahhala-Filename': encodeURIComponent(file.name),
      'Content-Type': 'application/octet-stream',
    },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error || 'تعذر رفع ملف PDF', res.status);
  }
  return data.asset as UploadedStudyAsset;
}

export async function deleteStudyAsset(assetId: string): Promise<void> {
  await apiRequest(`/api/study/assets/${encodeURIComponent(assetId)}`, { method: 'DELETE' });
}

export async function fetchStudyAssetAccessUrl(
  assetId: string,
  options: { download?: boolean } = {}
): Promise<string> {
  const res = await apiRequest<{ token: string }>(
    `/api/study/assets/${encodeURIComponent(assetId)}/access-token`,
    { method: 'POST' }
  );
  const params = new URLSearchParams({ token: res.token });
  if (options.download) params.set('download', '1');
  return `/api/study/assets/${encodeURIComponent(assetId)}/content?${params.toString()}`;
}

export async function setUnitCompleted(unitId: string, completed: boolean): Promise<void> {
  await apiRequest(`/api/study/units/${encodeURIComponent(unitId)}/progress`, {
    method: 'PUT',
    body: { completed },
  });
}

export async function setDocumentProgress(
  docId: string,
  payload: Partial<{ completed: boolean; bookmarked: boolean; lastPosition: number }>
): Promise<void> {
  await apiRequest(`/api/study/documents/${encodeURIComponent(docId)}/progress`, {
    method: 'PUT',
    body: payload,
  });
}

export async function fetchMyAcademicProgress(
  subjectId?: string
): Promise<SubjectAcademicProgress[]> {
  const qs = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : '';
  const res = await apiRequest<{ progress: SubjectAcademicProgress[] }>(
    `/api/study/my-progress${qs}`
  );
  return Array.isArray(res?.progress) ? res.progress : [];
}

/* ---- Quizzes & Question Bank ---- */

export async function fetchSubjectQuizzes(subjectId: string): Promise<QuizSummaryRecord[]> {
  const res = await apiRequest<{ quizzes: QuizSummaryRecord[] }>(
    `/api/quizzes/subjects/${encodeURIComponent(subjectId)}`
  );
  return Array.isArray(res?.quizzes) ? res.quizzes : [];
}

export async function createCuratedQuiz(payload: {
  subjectId: string;
  unitId?: string | null;
  title: string;
  description?: string;
  timeLimitMinutes?: number | null;
  isPublished?: boolean;
  questionIds: string[];
}): Promise<QuizSummaryRecord> {
  const res = await apiRequest<{ quiz: QuizSummaryRecord }>('/api/quizzes', {
    method: 'POST',
    body: payload,
  });
  return res.quiz;
}

export async function deleteCuratedQuiz(quizId: string): Promise<void> {
  await apiRequest(`/api/quizzes/${encodeURIComponent(quizId)}`, { method: 'DELETE' });
}

export async function fetchQuestionBank(
  subjectId: string,
  unitId?: string
): Promise<QuestionBankRecord[]> {
  const params = new URLSearchParams({ subjectId });
  if (unitId) params.set('unitId', unitId);
  const res = await apiRequest<{ questions: QuestionBankRecord[] }>(
    `/api/quizzes/questions?${params.toString()}`
  );
  return Array.isArray(res?.questions) ? res.questions : [];
}

export async function importQuestionsBatch(payload: {
  subjectId: string;
  unitId?: string | null;
  questions: Array<{
    questionType: QuestionType;
    difficulty?: QuestionDifficulty;
    topic?: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation?: string;
    sourceLabel?: string;
  }>;
}): Promise<{ importedCount: number; questionIds: string[] }> {
  return apiRequest('/api/quizzes/questions/import', {
    method: 'POST',
    body: payload,
  });
}

export async function deleteQuestionItem(questionId: string): Promise<void> {
  await apiRequest(`/api/quizzes/questions/${encodeURIComponent(questionId)}`, {
    method: 'DELETE',
  });
}

export async function startQuizAttempt(payload: {
  subjectId: string;
  unitId?: string | null;
  quizId?: string | null;
  mode: QuizAttemptMode;
  questionLimit?: number;
}): Promise<QuizAttemptDetailRecord> {
  const res = await apiRequest<{ attempt: QuizAttemptDetailRecord }>('/api/quizzes/attempts', {
    method: 'POST',
    body: payload,
  });
  return res.attempt;
}

export async function fetchMyAttempts(subjectId?: string): Promise<QuizAttemptSummaryRecord[]> {
  const qs = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : '';
  const res = await apiRequest<{ attempts: QuizAttemptSummaryRecord[] }>(
    `/api/quizzes/attempts${qs}`
  );
  return Array.isArray(res?.attempts) ? res.attempts : [];
}

export async function fetchAttemptDetail(attemptId: string): Promise<QuizAttemptDetailRecord> {
  const res = await apiRequest<{ attempt: QuizAttemptDetailRecord }>(
    `/api/quizzes/attempts/${encodeURIComponent(attemptId)}`
  );
  return res.attempt;
}

export async function submitAttemptAnswer(
  attemptId: string,
  questionId: string,
  selectedIndex: number
): Promise<{
  saved: boolean;
  isCorrect?: boolean;
  correctIndex?: number;
  explanation?: string;
}> {
  return apiRequest(`/api/quizzes/attempts/${encodeURIComponent(attemptId)}/answer`, {
    method: 'POST',
    body: { questionId, selectedIndex },
  });
}

export async function finalizeQuizAttempt(attemptId: string): Promise<QuizAttemptDetailRecord> {
  const res = await apiRequest<{ attempt: QuizAttemptDetailRecord }>(
    `/api/quizzes/attempts/${encodeURIComponent(attemptId)}/submit`,
    { method: 'POST' }
  );
  return res.attempt;
}

export async function fetchMyMistakes(subjectId?: string): Promise<StudentMistakeRecord[]> {
  const qs = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : '';
  const res = await apiRequest<{ mistakes: StudentMistakeRecord[] }>(
    `/api/quizzes/mistakes${qs}`
  );
  return Array.isArray(res?.mistakes) ? res.mistakes : [];
}
