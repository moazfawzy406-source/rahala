import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { RahhalaConfig } from '../config.ts';
import type { RahhalaDb } from '../db-core.ts';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.ts';
import type {
  QuestionBankRecord,
  QuestionDifficulty,
  QuestionType,
  QuizAttemptDetailRecord,
  QuizAttemptMode,
  QuizAttemptStatus,
  QuizAttemptSummaryRecord,
  QuizSummaryRecord,
  StudentMistakeRecord,
  StudentQuizQuestionItem,
} from '../../shared/types.ts';

function writeQuizAudit(
  db: RahhalaDb,
  actorId: string,
  action: string,
  targetId: string | null,
  metadata: Record<string, string | number | boolean> = {}
): void {
  db.prepare(
    'INSERT INTO admin_audits (id, actor_id, action, target_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(`aud_${randomUUID().slice(0, 12)}`, actorId, action, targetId, JSON.stringify(metadata), Date.now());
}

const questionItemSchema = z
  .object({
    questionType: z.enum(['mcq', 'true_false']).default('mcq'),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
    topic: z.string().trim().max(100).optional().default(''),
    prompt: z.string().trim().min(3, 'نص السؤال قصير جدًا').max(2000),
    options: z.array(z.string().trim().min(1).max(400)).min(2).max(8),
    correctIndex: z.number().int().min(0),
    explanation: z.string().trim().max(2000).optional().default(''),
    sourceLabel: z.string().trim().max(120).optional().default(''),
    unitId: z.string().trim().min(1).nullable().optional().default(null),
  })
  .refine((q) => q.questionType !== 'true_false' || q.options.length === 2, {
    message: 'سؤال صح/خطأ يجب أن يحتوي على اختيارين فقط',
    path: ['options'],
  })
  .refine((q) => q.correctIndex < q.options.length, {
    message: 'رقم الإجابة الصحيحة خارج نطاق الاختيارات',
    path: ['correctIndex'],
  });

function safeParseStringArray(json: string): string[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function getActiveMistakeIds(
  db: RahhalaDb,
  userId: string,
  subjectId?: string
): Array<{
  questionId: string;
  lastSelectedIndex: number | null;
  wrongCount: number;
  lastWrongAt: number;
}> {
  const rows = db
    .prepare(
      `SELECT ans.question_id, ans.selected_index, ans.is_correct,
              COALESCE(att.submitted_at, ans.answered_at) AS ts
       FROM quiz_answers ans
       JOIN quiz_attempts att ON att.id = ans.attempt_id
       WHERE att.user_id = ? AND att.status = 'submitted'
             ${subjectId ? 'AND att.subject_id = ?' : ''}
       ORDER BY ts DESC, ans.answered_at DESC`
    )
    .all(...(subjectId ? [userId, subjectId] : [userId])) as Array<{
    question_id: string;
    selected_index: number | null;
    is_correct: number;
    ts: number;
  }>;

  const stateByQ = new Map<
    string,
    { latestCorrect: boolean; lastSelectedIndex: number | null; wrongCount: number; lastWrongAt: number }
  >();

  for (const r of rows) {
    const existing = stateByQ.get(r.question_id);
    if (!existing) {
      stateByQ.set(r.question_id, {
        latestCorrect: Boolean(r.is_correct),
        lastSelectedIndex: r.selected_index,
        wrongCount: r.is_correct ? 0 : 1,
        lastWrongAt: r.is_correct ? 0 : r.ts,
      });
    } else if (!r.is_correct) {
      existing.wrongCount += 1;
      if (r.ts > existing.lastWrongAt) existing.lastWrongAt = r.ts;
    }
  }

  return Array.from(stateByQ.entries())
    .filter(([, s]) => !s.latestCorrect)
    .map(([questionId, s]) => ({
      questionId,
      lastSelectedIndex: s.lastSelectedIndex,
      wrongCount: s.wrongCount,
      lastWrongAt: s.lastWrongAt,
    }))
    .sort((a, b) => b.lastWrongAt - a.lastWrongAt);
}

export function createQuizzesRouter(db: RahhalaDb, config: RahhalaConfig): Router {
  const router = Router();
  const { requireAuth, requireAdminOrOwner } = createAuthMiddleware(db, config);

  /* -----------------------------------------------------------------------
   * Question Bank Management (ADMIN / OWNER ONLY)
   * --------------------------------------------------------------------- */

  router.get(
    '/quizzes/questions',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId.trim() : '';
      const unitId = typeof req.query.unitId === 'string' ? req.query.unitId.trim() : '';
      const conds: string[] = [];
      const params: unknown[] = [];
      if (subjectId) {
        conds.push('subject_id = ?');
        params.push(subjectId);
      }
      if (unitId) {
        conds.push('unit_id = ?');
        params.push(unitId);
      }
      const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      const rows = db
        .prepare(
          `SELECT id, subject_id, unit_id, question_type, difficulty, topic, prompt,
                  options_json, correct_index, explanation, source_label, created_at, updated_at
           FROM question_bank ${where} ORDER BY created_at DESC LIMIT 500`
        )
        .all(...params) as Array<{
        id: string;
        subject_id: string;
        unit_id: string | null;
        question_type: QuestionType;
        difficulty: QuestionDifficulty;
        topic: string;
        prompt: string;
        options_json: string;
        correct_index: number;
        explanation: string;
        source_label: string;
        created_at: number;
        updated_at: number;
      }>;

      const questions: QuestionBankRecord[] = rows.map((r) => ({
        id: r.id,
        subjectId: r.subject_id,
        unitId: r.unit_id,
        questionType: r.question_type,
        difficulty: r.difficulty,
        topic: r.topic,
        prompt: r.prompt,
        options: safeParseStringArray(r.options_json),
        correctIndex: r.correct_index,
        explanation: r.explanation,
        sourceLabel: r.source_label,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
      res.json({ questions });
    }
  );

  const importQuestionsSchema = z.object({
    subjectId: z.string().trim().min(1),
    unitId: z.string().trim().min(1).nullable().optional().default(null),
    questions: z.array(questionItemSchema).min(1, 'أرسل سؤالًا واحدًا على الأقل').max(300),
  });

  router.post(
    '/quizzes/questions/import',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const parsed = importQuestionsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'صيغة JSON لبنك الأسئلة غير صالحة',
        });
        return;
      }

      const { subjectId, unitId: defaultUnitId, questions } = parsed.data;
      const subject = db.prepare('SELECT id FROM subjects WHERE id = ?').get(subjectId);
      if (!subject) {
        res.status(404).json({ error: 'المادة الدراسية غير موجودة' });
        return;
      }
      if (defaultUnitId) {
        const unit = db
          .prepare('SELECT id FROM study_units WHERE id = ? AND subject_id = ?')
          .get(defaultUnitId, subjectId);
        if (!unit) {
          res.status(400).json({ error: 'الوحدة المحددة غير تابعة لهذه المادة' });
          return;
        }
      }

      const now = Date.now();
      const insertedIds: string[] = [];
      const tx = db.transaction(() => {
        const ins = db.prepare(
          `INSERT INTO question_bank (
             id, subject_id, unit_id, question_type, difficulty, topic,
             prompt, options_json, correct_index, explanation, source_label,
             creator_id, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const q of questions) {
          const resolvedUnitId = q.unitId ?? defaultUnitId ?? null;
          if (resolvedUnitId) {
            const validUnit = db
              .prepare('SELECT id FROM study_units WHERE id = ? AND subject_id = ?')
              .get(resolvedUnitId, subjectId);
            if (!validUnit) throw new Error('INVALID_UNIT');
          }
          const qid = `q_${randomUUID().slice(0, 12)}`;
          ins.run(
            qid,
            subjectId,
            resolvedUnitId,
            q.questionType,
            q.difficulty,
            q.topic,
            q.prompt,
            JSON.stringify(q.options),
            q.correctIndex,
            q.explanation,
            q.sourceLabel,
            req.authUser!.id,
            now,
            now
          );
          insertedIds.push(qid);
        }
        writeQuizAudit(db, req.authUser!.id, 'questions_imported', subjectId, {
          count: insertedIds.length,
        });
      });

      try {
        tx();
      } catch (err) {
        if (err instanceof Error && err.message === 'INVALID_UNIT') {
          res.status(400).json({ error: 'إحدى الوحدات المحددة داخل الأسئلة لا تتبع هذه المادة' });
          return;
        }
        throw err;
      }

      res.status(201).json({ importedCount: insertedIds.length, questionIds: insertedIds });
    }
  );

  const patchQuestionSchema = z.object({
    questionType: z.enum(['mcq', 'true_false']).optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    topic: z.string().trim().max(100).optional(),
    prompt: z.string().trim().min(3).max(2000).optional(),
    options: z.array(z.string().trim().min(1).max(400)).min(2).max(8).optional(),
    correctIndex: z.number().int().min(0).optional(),
    explanation: z.string().trim().max(2000).optional(),
    sourceLabel: z.string().trim().max(120).optional(),
    unitId: z.string().trim().min(1).nullable().optional(),
  });

  router.patch(
    '/quizzes/questions/:id',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const qid = String(req.params.id);
      const existing = db.prepare('SELECT * FROM question_bank WHERE id = ?').get(qid) as
        | {
            id: string;
            subject_id: string;
            unit_id: string | null;
            question_type: QuestionType;
            difficulty: QuestionDifficulty;
            topic: string;
            prompt: string;
            options_json: string;
            correct_index: number;
            explanation: string;
            source_label: string;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'السؤال غير موجود' });
        return;
      }

      const parsed = patchQuestionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'تعديل غير صالح' });
        return;
      }

      const d = parsed.data;
      const nextType = d.questionType ?? existing.question_type;
      const nextOptions = d.options ?? safeParseStringArray(existing.options_json);
      const nextCorrect = d.correctIndex ?? existing.correct_index;

      if (nextType === 'true_false' && nextOptions.length !== 2) {
        res.status(400).json({ error: 'سؤال صح/خطأ يجب أن يحتوي على اختيارين فقط' });
        return;
      }
      if (nextCorrect < 0 || nextCorrect >= nextOptions.length) {
        res.status(400).json({ error: 'رقم الإجابة الصحيحة خارج نطاق الاختيارات' });
        return;
      }
      if (d.unitId) {
        const validUnit = db
          .prepare('SELECT id FROM study_units WHERE id = ? AND subject_id = ?')
          .get(d.unitId, existing.subject_id);
        if (!validUnit) {
          res.status(400).json({ error: 'الوحدة غير تابعة لنفس المادة' });
          return;
        }
      }

      const now = Date.now();
      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE question_bank
           SET question_type = ?, difficulty = ?, topic = ?, prompt = ?,
               options_json = ?, correct_index = ?, explanation = ?,
               source_label = ?, unit_id = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          nextType,
          d.difficulty ?? existing.difficulty,
          d.topic ?? existing.topic,
          d.prompt ?? existing.prompt,
          JSON.stringify(nextOptions),
          nextCorrect,
          d.explanation ?? existing.explanation,
          d.sourceLabel ?? existing.source_label,
          d.unitId !== undefined ? d.unitId : existing.unit_id,
          now,
          qid
        );
        writeQuizAudit(db, req.authUser!.id, 'question_updated', qid, {
          subjectId: existing.subject_id,
        });
      });
      tx();

      res.json({ ok: true });
    }
  );

  router.delete(
    '/quizzes/questions/:id',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const qid = String(req.params.id);
      const info = db.prepare('DELETE FROM question_bank WHERE id = ?').run(qid);
      if (info.changes === 0) {
        res.status(404).json({ error: 'السؤال غير موجود' });
        return;
      }
      writeQuizAudit(db, req.authUser!.id, 'question_deleted', qid);
      res.json({ ok: true });
    }
  );

  /* -----------------------------------------------------------------------
   * Curated Quizzes Management & Listing
   * --------------------------------------------------------------------- */

  router.get('/quizzes/subjects/:subjectId', requireAuth, (req: AuthenticatedRequest, res) => {
    const subjectId = String(req.params.subjectId);
    const isMod = req.authUser!.role === 'admin' || req.authUser!.role === 'owner';

    const rows = db
      .prepare(
        `SELECT qz.id, qz.subject_id, qz.unit_id, qz.title, qz.description,
                qz.time_limit_minutes, qz.is_published, qz.created_at, qz.updated_at,
                (SELECT COUNT(*) FROM quiz_questions qq WHERE qq.quiz_id = qz.id) AS q_count
         FROM quizzes qz
         WHERE qz.subject_id = ? ${isMod ? '' : 'AND qz.is_published = 1'}
         ORDER BY qz.created_at DESC`
      )
      .all(subjectId) as Array<{
      id: string;
      subject_id: string;
      unit_id: string | null;
      title: string;
      description: string;
      time_limit_minutes: number | null;
      is_published: number;
      created_at: number;
      updated_at: number;
      q_count: number;
    }>;

    const quizzes: QuizSummaryRecord[] = rows.map((r) => ({
      id: r.id,
      subjectId: r.subject_id,
      unitId: r.unit_id,
      title: r.title,
      description: r.description,
      timeLimitMinutes: r.time_limit_minutes,
      isPublished: Boolean(r.is_published),
      questionCount: r.q_count,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    const bankCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM question_bank WHERE subject_id = ?').get(subjectId) as {
        cnt: number;
      }
    ).cnt;
    res.json({ quizzes, bankQuestionCount: bankCount });
  });

  const createQuizSchema = z.object({
    subjectId: z.string().trim().min(1),
    unitId: z.string().trim().min(1).nullable().optional().default(null),
    title: z.string().trim().min(2, 'اكتب عنوان الاختبار').max(140),
    description: z.string().trim().max(500).optional().default(''),
    timeLimitMinutes: z.number().int().min(1).max(300).nullable().optional().default(null),
    isPublished: z.boolean().optional().default(true),
    questionIds: z.array(z.string().trim().min(1)).min(1, 'اختر سؤالًا واحدًا على الأقل').max(200),
  });

  router.post(
    '/quizzes',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const parsed = createQuizSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الاختبار غير صالحة' });
        return;
      }
      const d = parsed.data;
      const subject = db.prepare('SELECT id FROM subjects WHERE id = ?').get(d.subjectId);
      if (!subject) {
        res.status(404).json({ error: 'المادة الدراسية غير موجودة' });
        return;
      }
      if (d.unitId) {
        const unit = db
          .prepare('SELECT id FROM study_units WHERE id = ? AND subject_id = ?')
          .get(d.unitId, d.subjectId);
        if (!unit) {
          res.status(400).json({ error: 'الوحدة المحددة غير تابعة لهذه المادة' });
          return;
        }
      }

      const uniqueIds = Array.from(new Set(d.questionIds));
      const placeholders = uniqueIds.map(() => '?').join(',');
      const matched = db
        .prepare(`SELECT id FROM question_bank WHERE subject_id = ? AND id IN (${placeholders})`)
        .all(d.subjectId, ...uniqueIds) as Array<{ id: string }>;
      if (matched.length !== uniqueIds.length) {
        res.status(400).json({ error: 'بعض الأسئلة المختارة غير موجودة أو تتبع مادة أخرى' });
        return;
      }

      const now = Date.now();
      const quizId = `quiz_${randomUUID().slice(0, 10)}`;
      const tx = db.transaction(() => {
        db.prepare(
          `INSERT INTO quizzes (
             id, subject_id, unit_id, title, description, time_limit_minutes,
             is_published, creator_id, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          quizId,
          d.subjectId,
          d.unitId,
          d.title,
          d.description,
          d.timeLimitMinutes,
          d.isPublished ? 1 : 0,
          req.authUser!.id,
          now,
          now
        );
        const ins = db.prepare(
          'INSERT INTO quiz_questions (quiz_id, question_id, sort_order) VALUES (?, ?, ?)'
        );
        uniqueIds.forEach((qid, idx) => ins.run(quizId, qid, idx + 1));
        writeQuizAudit(db, req.authUser!.id, 'quiz_created', quizId, {
          subjectId: d.subjectId,
          questionCount: uniqueIds.length,
        });
      });
      tx();

      res.status(201).json({
        quiz: {
          id: quizId,
          subjectId: d.subjectId,
          unitId: d.unitId,
          title: d.title,
          description: d.description,
          timeLimitMinutes: d.timeLimitMinutes,
          isPublished: d.isPublished,
          questionCount: uniqueIds.length,
          createdAt: now,
          updatedAt: now,
        },
      });
    }
  );

  const patchQuizSchema = z.object({
    title: z.string().trim().min(2).max(140).optional(),
    description: z.string().trim().max(500).optional(),
    unitId: z.string().trim().min(1).nullable().optional(),
    timeLimitMinutes: z.number().int().min(1).max(300).nullable().optional(),
    isPublished: z.boolean().optional(),
    questionIds: z.array(z.string().trim().min(1)).min(1).max(200).optional(),
  });

  router.patch(
    '/quizzes/:id',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const quizId = String(req.params.id);
      const existing = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(quizId) as
        | {
            id: string;
            subject_id: string;
            unit_id: string | null;
            title: string;
            description: string;
            time_limit_minutes: number | null;
            is_published: number;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'الاختبار غير موجود' });
        return;
      }

      const parsed = patchQuizSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'تعديل غير صالح' });
        return;
      }

      const d = parsed.data;
      if (d.unitId) {
        const unit = db
          .prepare('SELECT id FROM study_units WHERE id = ? AND subject_id = ?')
          .get(d.unitId, existing.subject_id);
        if (!unit) {
          res.status(400).json({ error: 'الوحدة المحددة غير تابعة لنفس المادة' });
          return;
        }
      }

      let uniqueIds: string[] | null = null;
      if (d.questionIds) {
        uniqueIds = Array.from(new Set(d.questionIds));
        const placeholders = uniqueIds.map(() => '?').join(',');
        const matched = db
          .prepare(`SELECT id FROM question_bank WHERE subject_id = ? AND id IN (${placeholders})`)
          .all(existing.subject_id, ...uniqueIds) as Array<{ id: string }>;
        if (matched.length !== uniqueIds.length) {
          res.status(400).json({ error: 'بعض الأسئلة المختارة غير موجودة أو تتبع مادة أخرى' });
          return;
        }
      }

      const now = Date.now();
      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE quizzes
           SET title = ?, description = ?, unit_id = ?, time_limit_minutes = ?,
               is_published = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          d.title ?? existing.title,
          d.description ?? existing.description,
          d.unitId !== undefined ? d.unitId : existing.unit_id,
          d.timeLimitMinutes !== undefined ? d.timeLimitMinutes : existing.time_limit_minutes,
          d.isPublished !== undefined ? (d.isPublished ? 1 : 0) : existing.is_published,
          now,
          quizId
        );
        if (uniqueIds) {
          db.prepare('DELETE FROM quiz_questions WHERE quiz_id = ?').run(quizId);
          const ins = db.prepare(
            'INSERT INTO quiz_questions (quiz_id, question_id, sort_order) VALUES (?, ?, ?)'
          );
          uniqueIds.forEach((qid, idx) => ins.run(quizId, qid, idx + 1));
        }
        writeQuizAudit(db, req.authUser!.id, 'quiz_updated', quizId, {
          subjectId: existing.subject_id,
        });
      });
      tx();

      res.json({ ok: true });
    }
  );

  router.delete(
    '/quizzes/:id',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const quizId = String(req.params.id);
      const existing = db
        .prepare('SELECT id, subject_id, title FROM quizzes WHERE id = ?')
        .get(quizId) as { id: string; subject_id: string; title: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'الاختبار غير موجود' });
        return;
      }

      const tx = db.transaction(() => {
        db.prepare('DELETE FROM quizzes WHERE id = ?').run(quizId);
        writeQuizAudit(db, req.authUser!.id, 'quiz_deleted', quizId, {
          subjectId: existing.subject_id,
          title: existing.title,
        });
      });
      tx();

      res.json({ ok: true });
    }
  );

  /* -----------------------------------------------------------------------
   * Strictly Private Student Quiz Attempts, Timer Enforcement & Grading
   * --------------------------------------------------------------------- */

  function buildAttemptDetail(attemptId: string, viewerId: string): QuizAttemptDetailRecord | null {
    const att = db
      .prepare(
        `SELECT a.id, a.user_id, a.subject_id, s.name AS subject_name, a.unit_id, a.quiz_id,
                a.title, a.mode, a.status, a.question_ids_json, a.total_questions,
                a.correct_count, a.score_percent, a.time_limit_minutes, a.started_at, a.submitted_at
         FROM quiz_attempts a
         JOIN subjects s ON s.id = a.subject_id
         WHERE a.id = ? AND a.user_id = ?`
      )
      .get(attemptId, viewerId) as
      | {
          id: string;
          user_id: string;
          subject_id: string;
          subject_name: string;
          unit_id: string | null;
          quiz_id: string | null;
          title: string;
          mode: QuizAttemptMode;
          status: QuizAttemptStatus;
          question_ids_json: string;
          total_questions: number;
          correct_count: number;
          score_percent: number;
          time_limit_minutes: number | null;
          started_at: number;
          submitted_at: number | null;
        }
      | undefined;

    if (!att) return null;

    const qIds = safeParseStringArray(att.question_ids_json);
    const ansRows = db
      .prepare('SELECT question_id, selected_index, is_correct FROM quiz_answers WHERE attempt_id = ?')
      .all(attemptId) as Array<{
      question_id: string;
      selected_index: number | null;
      is_correct: number;
    }>;
    const ansMap = new Map(ansRows.map((a) => [a.question_id, a]));

    let questions: StudentQuizQuestionItem[] = [];
    if (qIds.length > 0) {
      const placeholders = qIds.map(() => '?').join(',');
      const qRows = db
        .prepare(
          `SELECT id, question_type, difficulty, topic, prompt, options_json, correct_index, explanation
           FROM question_bank WHERE id IN (${placeholders})`
        )
        .all(...qIds) as Array<{
        id: string;
        question_type: QuestionType;
        difficulty: QuestionDifficulty;
        topic: string;
        prompt: string;
        options_json: string;
        correct_index: number;
        explanation: string;
      }>;
      const qMap = new Map(qRows.map((q) => [q.id, q]));

      questions = qIds
        .map((qid) => qMap.get(qid))
        .filter((q): q is NonNullable<typeof q> => Boolean(q))
        .map((q) => {
          const ans = ansMap.get(q.id);
          const revealAnswer =
            att.status === 'submitted' || (att.mode === 'practice' && ans !== undefined);
          return {
            id: q.id,
            questionType: q.question_type,
            difficulty: q.difficulty,
            topic: q.topic,
            prompt: q.prompt,
            options: safeParseStringArray(q.options_json),
            selectedIndex: ans ? ans.selected_index : null,
            ...(revealAnswer
              ? {
                  isCorrect: ans ? Boolean(ans.is_correct) : false,
                  correctIndex: q.correct_index,
                  explanation: q.explanation,
                }
              : {}),
          };
        });
    }

    return {
      id: att.id,
      subjectId: att.subject_id,
      subjectName: att.subject_name,
      unitId: att.unit_id,
      quizId: att.quiz_id,
      title: att.title,
      mode: att.mode,
      status: att.status,
      totalQuestions: att.total_questions,
      correctCount: att.correct_count,
      scorePercent: att.score_percent,
      timeLimitMinutes: att.time_limit_minutes,
      startedAt: att.started_at,
      submittedAt: att.submitted_at,
      questions,
    };
  }

  const startAttemptSchema = z.object({
    subjectId: z.string().trim().min(1),
    unitId: z.string().trim().min(1).nullable().optional().default(null),
    quizId: z.string().trim().min(1).nullable().optional().default(null),
    mode: z.enum(['practice', 'exam', 'mistakes_review']).optional().default('practice'),
    questionLimit: z.number().int().min(1).max(100).optional().default(15),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  });

  router.post('/quizzes/attempts', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = startAttemptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات بدء الاختبار غير صالحة' });
      return;
    }
    const userId = req.authUser!.id;
    const isMod = req.authUser!.role === 'admin' || req.authUser!.role === 'owner';
    const d = parsed.data;

    const subject = db
      .prepare('SELECT id, name FROM subjects WHERE id = ?')
      .get(d.subjectId) as { id: string; name: string } | undefined;
    if (!subject) {
      res.status(404).json({ error: 'المادة الدراسية غير موجودة' });
      return;
    }

    let questionIds: string[] = [];
    let title = `تدريب في ${subject.name}`;
    let timeLimitMinutes: number | null = null;
    let unitId: string | null = d.unitId;

    if (d.quizId) {
      const quiz = db
        .prepare('SELECT * FROM quizzes WHERE id = ? AND subject_id = ?')
        .get(d.quizId, d.subjectId) as
        | {
            id: string;
            title: string;
            unit_id: string | null;
            time_limit_minutes: number | null;
            is_published: number;
          }
        | undefined;
      if (!quiz || (!quiz.is_published && !isMod)) {
        res.status(404).json({ error: 'الاختبار غير موجود' });
        return;
      }
      title = quiz.title;
      unitId = quiz.unit_id;
      timeLimitMinutes = quiz.time_limit_minutes;
      const rows = db
        .prepare('SELECT question_id FROM quiz_questions WHERE quiz_id = ? ORDER BY sort_order ASC')
        .all(quiz.id) as Array<{ question_id: string }>;
      questionIds = rows.map((r) => r.question_id);
    } else if (d.mode === 'mistakes_review') {
      title = `مراجعة أخطائي — ${subject.name}`;
      questionIds = getActiveMistakeIds(db, userId, d.subjectId)
        .slice(0, d.questionLimit)
        .map((m) => m.questionId);
    } else {
      const conds = ['subject_id = ?'];
      const params: unknown[] = [d.subjectId];
      if (d.unitId) {
        conds.push('unit_id = ?');
        params.push(d.unitId);
      }
      if (d.difficulty) {
        conds.push('difficulty = ?');
        params.push(d.difficulty);
      }
      params.push(d.questionLimit);
      const rows = db
        .prepare(`SELECT id FROM question_bank WHERE ${conds.join(' AND ')} ORDER BY RANDOM() LIMIT ?`)
        .all(...params) as Array<{ id: string }>;
      questionIds = rows.map((r) => r.id);
      if (d.mode === 'exam') title = `اختبار — ${subject.name}`;
    }

    if (questionIds.length === 0) {
      res.status(400).json({ error: 'لا توجد أسئلة متاحة لبدء هذا الاختبار حاليًا' });
      return;
    }

    const now = Date.now();
    const attemptId = `att_${randomUUID().slice(0, 12)}`;
    db.prepare(
      `INSERT INTO quiz_attempts (
         id, user_id, subject_id, unit_id, quiz_id, title, mode, status,
         question_ids_json, total_questions, correct_count, score_percent,
         time_limit_minutes, started_at, submitted_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress', ?, ?, 0, 0, ?, ?, NULL)`
    ).run(
      attemptId,
      userId,
      d.subjectId,
      unitId,
      d.quizId,
      title,
      d.mode,
      JSON.stringify(questionIds),
      questionIds.length,
      timeLimitMinutes,
      now
    );

    res.status(201).json({ attempt: buildAttemptDetail(attemptId, userId) });
  });

  router.get('/quizzes/attempts', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId.trim() : '';

    const rows = db
      .prepare(
        `SELECT a.id, a.subject_id, s.name AS subject_name, a.unit_id, a.quiz_id,
                a.title, a.mode, a.status, a.total_questions, a.correct_count,
                a.score_percent, a.time_limit_minutes, a.started_at, a.submitted_at
         FROM quiz_attempts a
         JOIN subjects s ON s.id = a.subject_id
         WHERE a.user_id = ? ${subjectId ? 'AND a.subject_id = ?' : ''}
         ORDER BY a.started_at DESC
         LIMIT 60`
      )
      .all(...(subjectId ? [userId, subjectId] : [userId])) as Array<{
      id: string;
      subject_id: string;
      subject_name: string;
      unit_id: string | null;
      quiz_id: string | null;
      title: string;
      mode: QuizAttemptMode;
      status: QuizAttemptStatus;
      total_questions: number;
      correct_count: number;
      score_percent: number;
      time_limit_minutes: number | null;
      started_at: number;
      submitted_at: number | null;
    }>;

    const attempts: QuizAttemptSummaryRecord[] = rows.map((r) => ({
      id: r.id,
      subjectId: r.subject_id,
      subjectName: r.subject_name,
      unitId: r.unit_id,
      quizId: r.quiz_id,
      title: r.title,
      mode: r.mode,
      status: r.status,
      totalQuestions: r.total_questions,
      correctCount: r.correct_count,
      scorePercent: r.score_percent,
      timeLimitMinutes: r.time_limit_minutes,
      startedAt: r.started_at,
      submittedAt: r.submitted_at,
    }));
    res.json({ attempts });
  });

  router.get('/quizzes/attempts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const detail = buildAttemptDetail(String(req.params.id), req.authUser!.id);
    if (!detail) {
      res.status(404).json({ error: 'المحاولة غير موجودة أو غير متاحة لحسابك' });
      return;
    }
    res.json({ attempt: detail });
  });

  const answerSchema = z.object({
    questionId: z.string().trim().min(1),
    selectedIndex: z.number().int().min(0).max(20),
  });

  router.post(
    '/quizzes/attempts/:id/answer',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const attemptId = String(req.params.id);
      const userId = req.authUser!.id;
      const att = db
        .prepare(
          'SELECT id, mode, status, question_ids_json, time_limit_minutes, started_at FROM quiz_attempts WHERE id = ? AND user_id = ?'
        )
        .get(attemptId, userId) as
        | {
            id: string;
            mode: QuizAttemptMode;
            status: QuizAttemptStatus;
            question_ids_json: string;
            time_limit_minutes: number | null;
            started_at: number;
          }
        | undefined;
      if (!att) {
        res.status(404).json({ error: 'المحاولة غير موجودة أو غير متاحة لحسابك' });
        return;
      }
      if (att.status !== 'in_progress') {
        res.status(409).json({ error: 'تم تسليم هذا الاختبار بالفعل ولا يمكن تعديل إجاباته' });
        return;
      }
      if (
        att.time_limit_minutes !== null &&
        Date.now() > att.started_at + att.time_limit_minutes * 60_000
      ) {
        res.status(409).json({
          error: 'انتهى الوقت المحدد للاختبار، يمكنك تسليم المحاولة الآن لعرض نتيجتك.',
          code: 'TIME_EXPIRED',
        });
        return;
      }

      const parsed = answerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'الإجابة غير صالحة' });
        return;
      }
      const allowedIds = new Set(safeParseStringArray(att.question_ids_json));
      if (!allowedIds.has(parsed.data.questionId)) {
        res.status(400).json({ error: 'السؤال غير ضمن هذه المحاولة' });
        return;
      }
      const q = db
        .prepare('SELECT id, options_json, correct_index, explanation FROM question_bank WHERE id = ?')
        .get(parsed.data.questionId) as
        | { id: string; options_json: string; correct_index: number; explanation: string }
        | undefined;
      if (!q) {
        res.status(404).json({ error: 'السؤال غير موجود' });
        return;
      }
      const opts = safeParseStringArray(q.options_json);
      if (parsed.data.selectedIndex >= opts.length) {
        res.status(400).json({ error: 'رقم الاختيار غير صالح' });
        return;
      }
      const isCorrect = parsed.data.selectedIndex === q.correct_index;
      db.prepare(
        `INSERT INTO quiz_answers (attempt_id, question_id, selected_index, is_correct, answered_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(attempt_id, question_id) DO UPDATE SET
           selected_index = excluded.selected_index,
           is_correct = excluded.is_correct,
           answered_at = excluded.answered_at`
      ).run(attemptId, q.id, parsed.data.selectedIndex, isCorrect ? 1 : 0, Date.now());

      if (att.mode === 'practice') {
        res.json({
          saved: true,
          isCorrect,
          correctIndex: q.correct_index,
          explanation: q.explanation,
        });
      } else {
        res.json({ saved: true });
      }
    }
  );

  router.post(
    '/quizzes/attempts/:id/submit',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const attemptId = String(req.params.id);
      const userId = req.authUser!.id;
      const att = db
        .prepare(
          'SELECT id, status, question_ids_json FROM quiz_attempts WHERE id = ? AND user_id = ?'
        )
        .get(attemptId, userId) as
        | { id: string; status: QuizAttemptStatus; question_ids_json: string }
        | undefined;
      if (!att) {
        res.status(404).json({ error: 'المحاولة غير موجودة أو غير متاحة لحسابك' });
        return;
      }
      if (att.status === 'submitted') {
        res.json({ attempt: buildAttemptDetail(attemptId, userId) });
        return;
      }

      // Compute score against actual remaining questions in question_bank
      const qIds = safeParseStringArray(att.question_ids_json);
      let existingTotal = 0;
      let correctCount = 0;
      if (qIds.length > 0) {
        const placeholders = qIds.map(() => '?').join(',');
        const existingQRows = db
          .prepare(`SELECT id FROM question_bank WHERE id IN (${placeholders})`)
          .all(...qIds) as Array<{ id: string }>;
        existingTotal = existingQRows.length;
        if (existingTotal > 0) {
          const validIds = existingQRows.map((r) => r.id);
          const vp = validIds.map(() => '?').join(',');
          correctCount = (
            db
              .prepare(
                `SELECT COUNT(*) AS cnt FROM quiz_answers
                 WHERE attempt_id = ? AND is_correct = 1 AND question_id IN (${vp})`
              )
              .get(attemptId, ...validIds) as { cnt: number }
          ).cnt;
        }
      }
      const scorePercent = existingTotal > 0 ? Math.round((correctCount / existingTotal) * 100) : 0;
      db.prepare(
        `UPDATE quiz_attempts
         SET status = 'submitted', total_questions = ?, correct_count = ?, score_percent = ?, submitted_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(existingTotal, correctCount, scorePercent, Date.now(), attemptId, userId);

      res.json({ attempt: buildAttemptDetail(attemptId, userId) });
    }
  );

  router.get('/quizzes/mistakes', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId.trim() : '';

    const activeMistakes = getActiveMistakeIds(db, userId, subjectId || undefined).slice(0, 100);
    if (activeMistakes.length === 0) {
      res.json({ mistakes: [] });
      return;
    }

    const qIds = activeMistakes.map((m) => m.questionId);
    const placeholders = qIds.map(() => '?').join(',');
    const qRows = db
      .prepare(
        `SELECT q.id, q.subject_id, s.name AS subject_name, q.unit_id,
                q.topic, q.difficulty, q.prompt, q.options_json, q.correct_index, q.explanation
         FROM question_bank q
         JOIN subjects s ON s.id = q.subject_id
         WHERE q.id IN (${placeholders})`
      )
      .all(...qIds) as Array<{
      id: string;
      subject_id: string;
      subject_name: string;
      unit_id: string | null;
      topic: string;
      difficulty: QuestionDifficulty;
      prompt: string;
      options_json: string;
      correct_index: number;
      explanation: string;
    }>;
    const qMap = new Map(qRows.map((r) => [r.id, r]));

    const mistakes: StudentMistakeRecord[] = activeMistakes
      .map((m) => {
        const r = qMap.get(m.questionId);
        if (!r) return null;
        return {
          questionId: r.id,
          subjectId: r.subject_id,
          subjectName: r.subject_name,
          unitId: r.unit_id,
          topic: r.topic,
          difficulty: r.difficulty,
          prompt: r.prompt,
          options: safeParseStringArray(r.options_json),
          lastSelectedIndex: m.lastSelectedIndex,
          correctIndex: r.correct_index,
          explanation: r.explanation,
          wrongCount: m.wrongCount,
          lastWrongAt: m.lastWrongAt,
        };
      })
      .filter((x): x is StudentMistakeRecord => x !== null);

    res.json({ mistakes });
  });

  return router;
}
