import express, { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { RahhalaConfig } from '../config.ts';
import { getOrCreateSigningSecret, type RahhalaDb } from '../db-core.ts';
import { sha256Hex, signShortToken, verifyShortToken } from '../lib/crypto.ts';
import { detectAndValidateFile } from '../lib/fileValidation.ts';
import { buildContentDisposition, isSafeHttpUrl, safeUrlSchema, sanitizeFilename } from '../lib/validation.ts';
import {
  type AuthenticatedRequest,
  createAuthMiddleware,
  extractSessionToken,
  resolveActiveSession,
} from '../middleware/auth.ts';
import type {
  StudyDocFormat,
  StudyDocType,
  StudyDocumentRecord,
  StudyUnitRecord,
  SubjectAcademicProgress,
} from '../../shared/types.ts';

const CHUNK_SIZE = 512 * 1024;
const DOC_TYPES = ['lecture', 'transcript', 'note', 'summary', 'book', 'reference'] as const;
const DOC_FORMATS = ['markdown', 'pdf', 'link'] as const;

function writeStudyAudit(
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

function readBoundedRawBody(req: express.Request, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const contentLengthHeader = req.headers['content-length'];
    if (contentLengthHeader) {
      const declared = Number(contentLengthHeader);
      if (Number.isFinite(declared) && declared > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.resume();
        return;
      }
    }
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, total));
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

export function createStudyRouter(db: RahhalaDb, config: RahhalaConfig): Router {
  const router = Router();
  const jsonBody = express.json({ limit: '512kb' });
  const { requireAuth, requireAdminOrOwner } = createAuthMiddleware(db, config);
  const signingSecret = getOrCreateSigningSecret(db);

  /* -----------------------------------------------------------------------
   * Protected Study PDF Assets (dedicated tables, respects CF Free quotas)
   * --------------------------------------------------------------------- */

  router.post(
    '/study/assets/upload',
    requireAuth,
    requireAdminOrOwner,
    async (req: AuthenticatedRequest, res) => {
      const maxBytes = config.maxUploadBytes;
      let buf: Buffer;
      try {
        buf = await readBoundedRawBody(req, maxBytes);
      } catch (err) {
        if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
          res.status(413).json({
            error: `حجم ملف PDF يتجاوز الحد المسموح (${maxBytes / 1_000_000} MB). للكتب الكبيرة استخدم رابط Drive أو Telegram.`,
          });
          return;
        }
        res.status(400).json({ error: 'تعذر قراءة الملف المرفوع' });
        return;
      }

      if (buf.length === 0) {
        res.status(400).json({ error: 'الملف فارغ' });
        return;
      }

      const detected = detectAndValidateFile(buf, {
        allowImage: false,
        allowOfficeAndPdf: true,
        allowAudio: false,
      });
      if (!detected || detected.kind !== 'pdf') {
        res.status(415).json({ error: 'يُسمح فقط برفع ملفات PDF صالحة ومكتملة للمراجع والكتب الأكاديمية.' });
        return;
      }

      if (config.maxStoredAssetBytes) {
        const assetTotal = (
          db.prepare('SELECT COALESCE(SUM(byte_size), 0) AS total FROM assets').get() as { total: number }
        ).total;
        const studyTotal = (
          db.prepare('SELECT COALESCE(SUM(byte_size), 0) AS total FROM study_assets').get() as { total: number }
        ).total;
        if (assetTotal + studyTotal + buf.length > config.maxStoredAssetBytes) {
          res.status(413).json({
            error: 'مساحة التخزين ممتلئة. استخدم رابطًا خارجيًا (Drive / Telegram) أو احذف ملفات قديمة.',
          });
          return;
        }
      }

      const encodedHeaderName = String(req.headers['x-rahhala-filename'] || '');
      let decodedName = 'document.pdf';
      try {
        decodedName = encodedHeaderName ? decodeURIComponent(encodedHeaderName) : 'document.pdf';
      } catch {
        decodedName = encodedHeaderName || 'document.pdf';
      }
      const safeName = sanitizeFilename(decodedName, '.pdf');
      const now = Date.now();
      const assetId = `sast_${randomUUID()}`;

      const tx = db.transaction(() => {
        db.prepare(
          `INSERT INTO study_assets (id, uploader_id, detected_mime, original_safe_name, byte_size, storage_backend, bound_document_id, created_at)
           VALUES (?, ?, ?, ?, ?, 'sqlite', NULL, ?)`
        ).run(assetId, req.authUser!.id, detected.mime, safeName, buf.length, now);

        const insChunk = db.prepare(
          'INSERT INTO study_asset_chunks (asset_id, sequence, data, byte_length, checksum) VALUES (?, ?, ?, ?, ?)'
        );
        let seq = 0;
        for (let offset = 0; offset < buf.length; offset += CHUNK_SIZE) {
          const slice = buf.subarray(offset, Math.min(offset + CHUNK_SIZE, buf.length));
          insChunk.run(assetId, seq, slice, slice.length, sha256Hex(slice));
          seq++;
        }
        writeStudyAudit(db, req.authUser!.id, 'study_asset_uploaded', assetId, {
          byteSize: buf.length,
        });
      });
      tx();

      res.status(201).json({
        asset: {
          assetId,
          mime: detected.mime,
          filename: safeName,
          byteSize: buf.length,
        },
      });
    }
  );

  // Delete an unbound (orphan) uploaded PDF asset to reclaim quota (admin/owner only)
  router.delete(
    '/study/assets/:id',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const assetId = String(req.params.id);
      const asset = db
        .prepare('SELECT id, bound_document_id, byte_size FROM study_assets WHERE id = ?')
        .get(assetId) as { id: string; bound_document_id: string | null; byte_size: number } | undefined;

      if (!asset) {
        res.status(404).json({ error: 'الملف غير موجود' });
        return;
      }

      if (asset.bound_document_id !== null) {
        const stillExists = db
          .prepare('SELECT 1 FROM study_documents WHERE id = ?')
          .get(asset.bound_document_id);
        if (stillExists) {
          res.status(409).json({ error: 'الملف مرتبط بمستند حالي؛ احذف المستند نفسه لحذف الملف.' });
          return;
        }
      }

      const tx = db.transaction(() => {
        db.prepare('DELETE FROM study_asset_chunks WHERE asset_id = ?').run(assetId);
        db.prepare('DELETE FROM study_assets WHERE id = ?').run(assetId);
        writeStudyAudit(db, req.authUser!.id, 'study_asset_deleted', assetId, {
          byteSize: asset.byte_size,
        });
      });
      tx();

      res.json({ ok: true });
    }
  );

  router.post('/study/assets/:id/access-token', requireAuth, (req: AuthenticatedRequest, res) => {
    const assetId = String(req.params.id);
    const viewer = req.authUser!;
    const isMod = viewer.role === 'admin' || viewer.role === 'owner';

    const asset = db
      .prepare('SELECT id, bound_document_id, uploader_id FROM study_assets WHERE id = ?')
      .get(assetId) as { id: string; bound_document_id: string | null; uploader_id: string | null } | undefined;

    if (!asset) {
      res.status(404).json({ error: 'الملف غير موجود' });
      return;
    }

    if (asset.bound_document_id) {
      const doc = db
        .prepare('SELECT is_published FROM study_documents WHERE id = ?')
        .get(asset.bound_document_id) as { is_published: number } | undefined;
      if (!doc || (!doc.is_published && !isMod)) {
        res.status(403).json({ error: 'لا يمكنك الوصول لهذا الملف' });
        return;
      }
    } else if (!isMod || asset.uploader_id !== viewer.id) {
      res.status(403).json({ error: 'لا يمكنك الوصول لهذا الملف' });
      return;
    }

    const exp = Date.now() + 5 * 60 * 1000;
    const token = signShortToken(
      { kind: 'study_asset', assetId, userId: viewer.id, exp },
      signingSecret
    );
    res.json({ token, expiresAt: exp });
  });

  router.get('/study/assets/:id/content', (req, res) => {
    const assetId = String(req.params.id);
    const tokenParam = typeof req.query.token === 'string' ? req.query.token : null;
    const isDownload = req.query.download === '1';

    let viewerUserId: string | null = null;
    if (tokenParam) {
      const payload = verifyShortToken<{ kind: string; assetId: string; userId: string }>(
        tokenParam,
        signingSecret
      );
      if (!payload || payload.kind !== 'study_asset' || payload.assetId !== assetId) {
        res.status(403).json({ error: 'رابط الوصول للملف منتهي أو غير صالح' });
        return;
      }
      viewerUserId = payload.userId;
    } else {
      const resolved = resolveActiveSession(db, config, extractSessionToken(req), {
        touchActivity: false,
      });
      if (!resolved.ok) {
        res.status(401).json({ error: resolved.message });
        return;
      }
      viewerUserId = resolved.data.user.id;
    }

    const userRow = db
      .prepare('SELECT id, role, approval_status FROM users WHERE id = ?')
      .get(viewerUserId) as { id: string; role: string; approval_status: string } | undefined;
    if (!userRow || userRow.approval_status !== 'approved') {
      res.status(403).json({ error: 'غير مصرح بالوصول للملف' });
      return;
    }
    const isMod = userRow.role === 'admin' || userRow.role === 'owner';

    const assetRow = db
      .prepare(
        'SELECT id, detected_mime, original_safe_name, byte_size, bound_document_id, uploader_id FROM study_assets WHERE id = ?'
      )
      .get(assetId) as
      | {
          id: string;
          detected_mime: string;
          original_safe_name: string;
          byte_size: number;
          bound_document_id: string | null;
          uploader_id: string | null;
        }
      | undefined;
    if (!assetRow) {
      res.status(404).json({ error: 'الملف غير موجود' });
      return;
    }

    if (assetRow.bound_document_id) {
      const doc = db
        .prepare('SELECT is_published FROM study_documents WHERE id = ?')
        .get(assetRow.bound_document_id) as { is_published: number } | undefined;
      if (!doc || (!doc.is_published && !isMod)) {
        res.status(403).json({ error: 'ليس لديك صلاحية الوصول لهذا الملف' });
        return;
      }
    } else if (!isMod || assetRow.uploader_id !== userRow.id) {
      res.status(403).json({ error: 'ليس لديك صلاحية الوصول لهذا الملف' });
      return;
    }

    const chunks = db
      .prepare(
        'SELECT sequence, data, byte_length, checksum FROM study_asset_chunks WHERE asset_id = ? ORDER BY sequence ASC'
      )
      .all(assetId) as Array<{
      sequence: number;
      data: Buffer;
      byte_length: number;
      checksum: string;
    }>;

    let totalBytes = 0;
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].sequence !== i || chunks[i].data.length !== chunks[i].byte_length) {
        res.status(500).json({ error: 'الملف تالف أثناء التجميع' });
        return;
      }
      if (sha256Hex(chunks[i].data) !== chunks[i].checksum) {
        res.status(500).json({ error: 'تعذر التحقق من سلامة الملف' });
        return;
      }
      totalBytes += chunks[i].data.length;
    }
    if (totalBytes !== assetRow.byte_size) {
      res.status(500).json({ error: 'حجم الملف غير مكتمل' });
      return;
    }

    const fullBuffer = Buffer.concat(
      chunks.map((c) => c.data),
      totalBytes
    );
    res.setHeader('Content-Type', assetRow.detected_mime);
    res.setHeader('Content-Length', String(totalBytes));
    res.setHeader(
      'Content-Disposition',
      buildContentDisposition(assetRow.original_safe_name, !isDownload)
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(fullBuffer);
  });

  /* -----------------------------------------------------------------------
   * Study Units (shared read, admin/owner write)
   * --------------------------------------------------------------------- */

  router.get('/study/subjects/:subjectId/units', requireAuth, (req: AuthenticatedRequest, res) => {
    const subjectId = String(req.params.subjectId);
    const viewer = req.authUser!;
    const isMod = viewer.role === 'admin' || viewer.role === 'owner';

    const subject = db.prepare('SELECT id FROM subjects WHERE id = ?').get(subjectId);
    if (!subject) {
      res.status(404).json({ error: 'المادة الدراسية غير موجودة' });
      return;
    }

    const rows = db
      .prepare(
        `SELECT u.id, u.subject_id, u.title, u.description, u.unit_number, u.video_url,
                u.sort_order, u.is_published, u.creator_id, u.created_at, u.updated_at,
                (SELECT COUNT(*) FROM study_documents d
                  WHERE d.unit_id = u.id ${isMod ? '' : 'AND d.is_published = 1'}) AS doc_count,
                (SELECT COUNT(*) FROM question_bank q WHERE q.unit_id = u.id) AS q_count,
                COALESCE(p.completed, 0) AS completed_by_me
         FROM study_units u
         LEFT JOIN student_unit_progress p
           ON p.unit_id = u.id AND p.user_id = ?
         WHERE u.subject_id = ? ${isMod ? '' : 'AND u.is_published = 1'}
         ORDER BY u.sort_order ASC, COALESCE(u.unit_number, 999999) ASC, u.created_at ASC`
      )
      .all(viewer.id, subjectId) as Array<{
      id: string;
      subject_id: string;
      title: string;
      description: string;
      unit_number: number | null;
      video_url: string | null;
      sort_order: number;
      is_published: number;
      creator_id: string | null;
      created_at: number;
      updated_at: number;
      doc_count: number;
      q_count: number;
      completed_by_me: number;
    }>;

    const units: StudyUnitRecord[] = rows.map((r) => ({
      id: r.id,
      subjectId: r.subject_id,
      title: r.title,
      description: r.description,
      unitNumber: r.unit_number,
      videoUrl: r.video_url,
      sortOrder: r.sort_order,
      isPublished: Boolean(r.is_published),
      creatorId: r.creator_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      documentCount: r.doc_count,
      questionCount: r.q_count,
      completedByMe: Boolean(r.completed_by_me),
    }));

    res.json({ units });
  });

  const createUnitSchema = z.object({
    subjectId: z.string().trim().min(1),
    title: z.string().trim().min(2, 'اكتب عنوان المحاضرة أو الوحدة').max(140),
    description: z.string().trim().max(500).optional().default(''),
    unitNumber: z.number().int().min(1).max(500).nullable().optional().default(null),
    videoUrl: z
      .string()
      .trim()
      .max(2000)
      .nullable()
      .optional()
      .refine((v) => !v || isSafeHttpUrl(v), 'رابط الفيديو يجب أن يبدأ بـ https:// أو http://'),
    isPublished: z.boolean().optional().default(true),
  });

  router.post(
    '/study/units',
    requireAuth,
    requireAdminOrOwner,
    jsonBody,
    (req: AuthenticatedRequest, res) => {
      const parsed = createUnitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الوحدة غير صالحة' });
        return;
      }

      const subject = db.prepare('SELECT id FROM subjects WHERE id = ?').get(parsed.data.subjectId);
      if (!subject) {
        res.status(404).json({ error: 'المادة الدراسية غير موجودة' });
        return;
      }

      const now = Date.now();
      const unitId = `unit_${randomUUID().slice(0, 10)}`;
      const maxOrder = (
        db
          .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM study_units WHERE subject_id = ?')
          .get(parsed.data.subjectId) as { m: number }
      ).m;

      const tx = db.transaction(() => {
        db.prepare(
          `INSERT INTO study_units (
             id, subject_id, title, description, unit_number, video_url,
             sort_order, is_published, creator_id, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          unitId,
          parsed.data.subjectId,
          parsed.data.title,
          parsed.data.description,
          parsed.data.unitNumber,
          parsed.data.videoUrl || null,
          maxOrder + 1,
          parsed.data.isPublished ? 1 : 0,
          req.authUser!.id,
          now,
          now
        );
        writeStudyAudit(db, req.authUser!.id, 'study_unit_created', unitId, {
          subjectId: parsed.data.subjectId,
          title: parsed.data.title,
        });
      });
      tx();

      res.status(201).json({
        unit: {
          id: unitId,
          subjectId: parsed.data.subjectId,
          title: parsed.data.title,
          description: parsed.data.description,
          unitNumber: parsed.data.unitNumber,
          videoUrl: parsed.data.videoUrl || null,
          sortOrder: maxOrder + 1,
          isPublished: parsed.data.isPublished,
          creatorId: req.authUser!.id,
          createdAt: now,
          updatedAt: now,
          documentCount: 0,
          questionCount: 0,
          completedByMe: false,
        },
      });
    }
  );

  const patchUnitSchema = z.object({
    title: z.string().trim().min(2).max(140).optional(),
    description: z.string().trim().max(500).optional(),
    unitNumber: z.number().int().min(1).max(500).nullable().optional(),
    videoUrl: z
      .string()
      .trim()
      .max(2000)
      .nullable()
      .optional()
      .refine((v) => !v || isSafeHttpUrl(v), 'رابط الفيديو يجب أن يبدأ بـ https:// أو http://'),
    isPublished: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10000).optional(),
  });

  router.patch(
    '/study/units/:id',
    requireAuth,
    requireAdminOrOwner,
    jsonBody,
    (req: AuthenticatedRequest, res) => {
      const unitId = String(req.params.id);
      const existing = db.prepare('SELECT * FROM study_units WHERE id = ?').get(unitId) as
        | {
            id: string;
            subject_id: string;
            title: string;
            description: string;
            unit_number: number | null;
            video_url: string | null;
            sort_order: number;
            is_published: number;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'الوحدة الدراسية غير موجودة' });
        return;
      }

      const parsed = patchUnitSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'تعديل غير صالح' });
        return;
      }

      const now = Date.now();
      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE study_units
           SET title = ?, description = ?, unit_number = ?, video_url = ?,
               sort_order = ?, is_published = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          parsed.data.title ?? existing.title,
          parsed.data.description ?? existing.description,
          parsed.data.unitNumber !== undefined ? parsed.data.unitNumber : existing.unit_number,
          parsed.data.videoUrl !== undefined ? parsed.data.videoUrl || null : existing.video_url,
          parsed.data.sortOrder ?? existing.sort_order,
          parsed.data.isPublished !== undefined
            ? parsed.data.isPublished
              ? 1
              : 0
            : existing.is_published,
          now,
          unitId
        );
        writeStudyAudit(db, req.authUser!.id, 'study_unit_updated', unitId, {
          subjectId: existing.subject_id,
        });
      });
      tx();

      res.json({ ok: true });
    }
  );

  router.delete(
    '/study/units/:id',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const unitId = String(req.params.id);
      const existing = db
        .prepare('SELECT id, subject_id, title FROM study_units WHERE id = ?')
        .get(unitId) as { id: string; subject_id: string; title: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'الوحدة الدراسية غير موجودة' });
        return;
      }

      const tx = db.transaction(() => {
        db.prepare('DELETE FROM study_units WHERE id = ?').run(unitId);
        writeStudyAudit(db, req.authUser!.id, 'study_unit_deleted', unitId, {
          subjectId: existing.subject_id,
          title: existing.title,
        });
      });
      tx();

      res.json({ ok: true });
    }
  );

  /* -----------------------------------------------------------------------
   * Study Documents (Markdown / PDF / Link)
   * --------------------------------------------------------------------- */

  function mapDocumentRow(r: {
    id: string;
    subject_id: string;
    unit_id: string | null;
    doc_type: StudyDocType;
    format: StudyDocFormat;
    title: string;
    description: string;
    markdown_body: string;
    asset_id: string | null;
    asset_filename: string | null;
    asset_byte_size: number | null;
    asset_mime: string | null;
    external_url: string | null;
    sort_order: number;
    is_published: number;
    creator_id: string | null;
    created_at: number;
    updated_at: number;
    read_completed_by_me?: number;
    bookmarked_by_me?: number;
    last_position_by_me?: number;
  }): StudyDocumentRecord {
    return {
      id: r.id,
      subjectId: r.subject_id,
      unitId: r.unit_id,
      docType: r.doc_type,
      format: r.format,
      title: r.title,
      description: r.description,
      markdownBody: r.markdown_body,
      assetId: r.asset_id,
      assetFilename: r.asset_filename,
      assetByteSize: r.asset_byte_size,
      assetMime: r.asset_mime,
      externalUrl: r.external_url,
      sortOrder: r.sort_order,
      isPublished: Boolean(r.is_published),
      creatorId: r.creator_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      readCompletedByMe: Boolean(r.read_completed_by_me),
      bookmarkedByMe: Boolean(r.bookmarked_by_me),
      lastPositionByMe: r.last_position_by_me ?? 0,
    };
  }

  router.get(
    '/study/subjects/:subjectId/documents',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      const subjectId = String(req.params.subjectId);
      const viewer = req.authUser!;
      const isMod = viewer.role === 'admin' || viewer.role === 'owner';
      const unitIdFilter = typeof req.query.unitId === 'string' ? req.query.unitId.trim() : '';
      const docTypeFilter = typeof req.query.docType === 'string' ? req.query.docType.trim() : '';

      const subject = db.prepare('SELECT id FROM subjects WHERE id = ?').get(subjectId);
      if (!subject) {
        res.status(404).json({ error: 'المادة الدراسية غير موجودة' });
        return;
      }

      const conditions: string[] = ['d.subject_id = ?'];
      const params: unknown[] = [viewer.id, subjectId];
      if (!isMod) conditions.push('d.is_published = 1');
      if (unitIdFilter) {
        conditions.push('d.unit_id = ?');
        params.push(unitIdFilter);
      }
      if (docTypeFilter && (DOC_TYPES as readonly string[]).includes(docTypeFilter)) {
        conditions.push('d.doc_type = ?');
        params.push(docTypeFilter);
      }

      const rows = db
        .prepare(
          `SELECT d.id, d.subject_id, d.unit_id, d.doc_type, d.format, d.title, d.description,
                  '' AS markdown_body, d.asset_id, a.original_safe_name AS asset_filename,
                  a.byte_size AS asset_byte_size, a.detected_mime AS asset_mime,
                  d.external_url, d.sort_order, d.is_published, d.creator_id,
                  d.created_at, d.updated_at,
                  COALESCE(p.read_completed, 0) AS read_completed_by_me,
                  COALESCE(p.bookmarked, 0) AS bookmarked_by_me,
                  COALESCE(p.last_position, 0) AS last_position_by_me
           FROM study_documents d
           LEFT JOIN study_assets a ON a.id = d.asset_id
           LEFT JOIN student_document_progress p
             ON p.document_id = d.id AND p.user_id = ?
           WHERE ${conditions.join(' AND ')}
           ORDER BY d.sort_order ASC, d.created_at DESC`
        )
        .all(...params) as Parameters<typeof mapDocumentRow>[0][];

      res.json({ documents: rows.map(mapDocumentRow) });
    }
  );

  router.get('/study/documents/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const docId = String(req.params.id);
    const viewer = req.authUser!;
    const isMod = viewer.role === 'admin' || viewer.role === 'owner';

    const row = db
      .prepare(
        `SELECT d.id, d.subject_id, d.unit_id, d.doc_type, d.format, d.title, d.description,
                d.markdown_body, d.asset_id, a.original_safe_name AS asset_filename,
                a.byte_size AS asset_byte_size, a.detected_mime AS asset_mime,
                d.external_url, d.sort_order, d.is_published, d.creator_id,
                d.created_at, d.updated_at,
                COALESCE(p.read_completed, 0) AS read_completed_by_me,
                COALESCE(p.bookmarked, 0) AS bookmarked_by_me,
                COALESCE(p.last_position, 0) AS last_position_by_me
         FROM study_documents d
         LEFT JOIN study_assets a ON a.id = d.asset_id
         LEFT JOIN student_document_progress p
           ON p.document_id = d.id AND p.user_id = ?
         WHERE d.id = ?`
      )
      .get(viewer.id, docId) as Parameters<typeof mapDocumentRow>[0] | undefined;

    if (!row || (!row.is_published && !isMod)) {
      res.status(404).json({ error: 'المستند الدراسي غير موجود' });
      return;
    }

    res.json({ document: mapDocumentRow(row) });
  });

  const createDocumentSchema = z.object({
    subjectId: z.string().trim().min(1),
    unitId: z.string().trim().min(1).nullable().optional().default(null),
    docType: z.enum(DOC_TYPES),
    format: z.enum(DOC_FORMATS),
    title: z.string().trim().min(2, 'اكتب عنوان المستند').max(160),
    description: z.string().trim().max(500).optional().default(''),
    markdownBody: z.string().max(250_000).optional().default(''),
    assetId: z.string().trim().min(1).nullable().optional().default(null),
    externalUrl: safeUrlSchema.nullable().optional().default(null),
    isPublished: z.boolean().optional().default(true),
  });

  router.post(
    '/study/documents',
    requireAuth,
    requireAdminOrOwner,
    jsonBody,
    (req: AuthenticatedRequest, res) => {
      const parsed = createDocumentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات المستند غير صالحة' });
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
          res.status(400).json({ error: 'الوحدة غير تابعة للمادة المحددة' });
          return;
        }
      }

      if (d.format === 'markdown' && !d.markdownBody.trim()) {
        res.status(400).json({ error: 'اكتب محتوى Markdown للمستند' });
        return;
      }
      if (d.format === 'pdf' && !d.assetId) {
        res.status(400).json({ error: 'ارفق ملف PDF مرفوعًا أولًا' });
        return;
      }
      if (d.format === 'link' && !d.externalUrl) {
        res.status(400).json({ error: 'اكتب رابطًا خارجيًا صحيحًا' });
        return;
      }

      if (d.assetId) {
        const asset = db
          .prepare('SELECT id, uploader_id, bound_document_id FROM study_assets WHERE id = ?')
          .get(d.assetId) as
          | { id: string; uploader_id: string | null; bound_document_id: string | null }
          | undefined;
        if (!asset || asset.bound_document_id !== null || asset.uploader_id !== req.authUser!.id) {
          res.status(403).json({ error: 'ملف PDF غير صالح أو غير متاح للربط بهذا المستند' });
          return;
        }
      }

      const now = Date.now();
      const docId = `sdoc_${randomUUID().slice(0, 10)}`;
      const maxOrder = (
        db
          .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM study_documents WHERE subject_id = ?')
          .get(d.subjectId) as { m: number }
      ).m;

      const tx = db.transaction(() => {
        db.prepare(
          `INSERT INTO study_documents (
             id, subject_id, unit_id, doc_type, format, title, description,
             markdown_body, asset_id, external_url, sort_order, is_published,
             creator_id, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          docId,
          d.subjectId,
          d.unitId,
          d.docType,
          d.format,
          d.title,
          d.description,
          d.format === 'markdown' ? d.markdownBody : '',
          d.format === 'pdf' ? d.assetId : null,
          d.format === 'link' ? d.externalUrl : null,
          maxOrder + 1,
          d.isPublished ? 1 : 0,
          req.authUser!.id,
          now,
          now
        );

        if (d.format === 'pdf' && d.assetId) {
          db.prepare('UPDATE study_assets SET bound_document_id = ? WHERE id = ?').run(
            docId,
            d.assetId
          );
        }

        writeStudyAudit(db, req.authUser!.id, 'study_document_created', docId, {
          subjectId: d.subjectId,
          docType: d.docType,
          format: d.format,
        });
      });
      tx();

      const created = db
        .prepare(
          `SELECT d.id, d.subject_id, d.unit_id, d.doc_type, d.format, d.title, d.description,
                  d.markdown_body, d.asset_id, a.original_safe_name AS asset_filename,
                  a.byte_size AS asset_byte_size, a.detected_mime AS asset_mime,
                  d.external_url, d.sort_order, d.is_published, d.creator_id,
                  d.created_at, d.updated_at
           FROM study_documents d
           LEFT JOIN study_assets a ON a.id = d.asset_id
           WHERE d.id = ?`
        )
        .get(docId) as Parameters<typeof mapDocumentRow>[0];

      res.status(201).json({ document: mapDocumentRow(created) });
    }
  );

  const patchDocumentSchema = z.object({
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(500).optional(),
    docType: z.enum(DOC_TYPES).optional(),
    unitId: z.string().trim().min(1).nullable().optional(),
    markdownBody: z.string().max(250_000).optional(),
    externalUrl: safeUrlSchema.nullable().optional(),
    isPublished: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10000).optional(),
  });

  router.patch(
    '/study/documents/:id',
    requireAuth,
    requireAdminOrOwner,
    jsonBody,
    (req: AuthenticatedRequest, res) => {
      const docId = String(req.params.id);
      const existing = db.prepare('SELECT * FROM study_documents WHERE id = ?').get(docId) as
        | {
            id: string;
            subject_id: string;
            unit_id: string | null;
            doc_type: StudyDocType;
            format: StudyDocFormat;
            title: string;
            description: string;
            markdown_body: string;
            external_url: string | null;
            sort_order: number;
            is_published: number;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'المستند غير موجود' });
        return;
      }

      const parsed = patchDocumentSchema.safeParse(req.body);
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
          res.status(400).json({ error: 'الوحدة غير تابعة لنفس المادة' });
          return;
        }
      }

      const now = Date.now();
      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE study_documents
           SET title = ?, description = ?, doc_type = ?, unit_id = ?,
               markdown_body = ?, external_url = ?, sort_order = ?, is_published = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          d.title ?? existing.title,
          d.description ?? existing.description,
          d.docType ?? existing.doc_type,
          d.unitId !== undefined ? d.unitId : existing.unit_id,
          d.markdownBody !== undefined && existing.format === 'markdown'
            ? d.markdownBody
            : existing.markdown_body,
          d.externalUrl !== undefined && existing.format === 'link'
            ? d.externalUrl
            : existing.external_url,
          d.sortOrder ?? existing.sort_order,
          d.isPublished !== undefined ? (d.isPublished ? 1 : 0) : existing.is_published,
          now,
          docId
        );
        writeStudyAudit(db, req.authUser!.id, 'study_document_updated', docId, {
          subjectId: existing.subject_id,
        });
      });
      tx();

      res.json({ ok: true });
    }
  );

  router.delete(
    '/study/documents/:id',
    requireAuth,
    requireAdminOrOwner,
    (req: AuthenticatedRequest, res) => {
      const docId = String(req.params.id);
      const existing = db
        .prepare('SELECT id, subject_id, asset_id, title FROM study_documents WHERE id = ?')
        .get(docId) as
        | { id: string; subject_id: string; asset_id: string | null; title: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'المستند غير موجود' });
        return;
      }

      const tx = db.transaction(() => {
        db.prepare('DELETE FROM study_documents WHERE id = ?').run(docId);
        if (existing.asset_id) {
          db.prepare('DELETE FROM study_asset_chunks WHERE asset_id = ?').run(existing.asset_id);
          db.prepare('DELETE FROM study_assets WHERE id = ?').run(existing.asset_id);
        }
        writeStudyAudit(db, req.authUser!.id, 'study_document_deleted', docId, {
          subjectId: existing.subject_id,
          title: existing.title,
        });
      });
      tx();

      res.json({ ok: true });
    }
  );

  /* -----------------------------------------------------------------------
   * Strictly Private Per-Student Progress & Active Weak-Area Summary
   * (Based on latest submitted answer per question so mastered items clear!)
   * --------------------------------------------------------------------- */

  const unitProgressSchema = z.object({
    completed: z.boolean().optional(),
    lastDocumentId: z.string().trim().min(1).nullable().optional(),
    notes: z.string().max(4000).optional(),
  });

  router.put(
    '/study/units/:id/progress',
    requireAuth,
    jsonBody,
    (req: AuthenticatedRequest, res) => {
      const unitId = String(req.params.id);
      const userId = req.authUser!.id;
      const isMod = req.authUser!.role === 'admin' || req.authUser!.role === 'owner';

      const unit = db
        .prepare('SELECT id, is_published FROM study_units WHERE id = ?')
        .get(unitId) as { id: string; is_published: number } | undefined;
      if (!unit || (!unit.is_published && !isMod)) {
        res.status(404).json({ error: 'الوحدة الدراسية غير موجودة' });
        return;
      }

      const parsed = unitProgressSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'بيانات التقدم غير صالحة' });
        return;
      }

      if (parsed.data.lastDocumentId) {
        const doc = db
          .prepare('SELECT id FROM study_documents WHERE id = ? AND unit_id = ?')
          .get(parsed.data.lastDocumentId, unitId);
        if (!doc) {
          res.status(400).json({ error: 'المستند غير مرتبط بهذه الوحدة' });
          return;
        }
      }

      const existing = db
        .prepare(
          'SELECT completed, completed_at, last_document_id, notes FROM student_unit_progress WHERE user_id = ? AND unit_id = ?'
        )
        .get(userId, unitId) as
        | { completed: number; completed_at: number | null; last_document_id: string | null; notes: string }
        | undefined;

      const now = Date.now();
      const nextCompleted =
        parsed.data.completed !== undefined
          ? parsed.data.completed
            ? 1
            : 0
          : existing?.completed ?? 0;
      const nextCompletedAt = nextCompleted === 1 ? existing?.completed_at ?? now : null;
      const nextLastDoc =
        parsed.data.lastDocumentId !== undefined
          ? parsed.data.lastDocumentId
          : existing?.last_document_id ?? null;
      const nextNotes = parsed.data.notes !== undefined ? parsed.data.notes : existing?.notes ?? '';

      db.prepare(
        `INSERT INTO student_unit_progress (user_id, unit_id, completed, completed_at, last_document_id, notes, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, unit_id) DO UPDATE SET
           completed = excluded.completed,
           completed_at = excluded.completed_at,
           last_document_id = excluded.last_document_id,
           notes = excluded.notes,
           updated_at = excluded.updated_at`
      ).run(userId, unitId, nextCompleted, nextCompletedAt, nextLastDoc, nextNotes, now);

      res.json({
        progress: {
          unitId,
          completed: Boolean(nextCompleted),
          completedAt: nextCompletedAt,
          lastDocumentId: nextLastDoc,
          notes: nextNotes,
          updatedAt: now,
        },
      });
    }
  );

  const docProgressSchema = z.object({
    readCompleted: z.boolean().optional(),
    bookmarked: z.boolean().optional(),
    lastPosition: z.number().int().min(0).max(1_000_000).optional(),
  });

  router.put(
    '/study/documents/:id/progress',
    requireAuth,
    jsonBody,
    (req: AuthenticatedRequest, res) => {
      const docId = String(req.params.id);
      const userId = req.authUser!.id;
      const isMod = req.authUser!.role === 'admin' || req.authUser!.role === 'owner';

      const doc = db
        .prepare('SELECT id, is_published FROM study_documents WHERE id = ?')
        .get(docId) as { id: string; is_published: number } | undefined;
      if (!doc || (!doc.is_published && !isMod)) {
        res.status(404).json({ error: 'المستند غير موجود' });
        return;
      }

      const parsed = docProgressSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'بيانات القراءة غير صالحة' });
        return;
      }

      const existing = db
        .prepare(
          'SELECT read_completed, read_completed_at, bookmarked, last_position FROM student_document_progress WHERE user_id = ? AND document_id = ?'
        )
        .get(userId, docId) as
        | { read_completed: number; read_completed_at: number | null; bookmarked: number; last_position: number }
        | undefined;

      const now = Date.now();
      const nextRead =
        parsed.data.readCompleted !== undefined
          ? parsed.data.readCompleted
            ? 1
            : 0
          : existing?.read_completed ?? 0;
      const nextReadAt = nextRead === 1 ? existing?.read_completed_at ?? now : null;
      const nextBookmarked =
        parsed.data.bookmarked !== undefined
          ? parsed.data.bookmarked
            ? 1
            : 0
          : existing?.bookmarked ?? 0;
      const nextPos = parsed.data.lastPosition ?? existing?.last_position ?? 0;

      db.prepare(
        `INSERT INTO student_document_progress (user_id, document_id, read_completed, read_completed_at, bookmarked, last_position, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, document_id) DO UPDATE SET
           read_completed = excluded.read_completed,
           read_completed_at = excluded.read_completed_at,
           bookmarked = excluded.bookmarked,
           last_position = excluded.last_position,
           updated_at = excluded.updated_at`
      ).run(userId, docId, nextRead, nextReadAt, nextBookmarked, nextPos, now);

      res.json({
        progress: {
          documentId: docId,
          readCompleted: Boolean(nextRead),
          readCompletedAt: nextReadAt,
          bookmarked: Boolean(nextBookmarked),
          lastPosition: nextPos,
          updatedAt: now,
        },
      });
    }
  );

  router.get('/study/my-progress', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const subjectFilter = typeof req.query.subjectId === 'string' ? req.query.subjectId.trim() : '';

    const subjects = (
      subjectFilter
        ? db.prepare('SELECT id, name FROM subjects WHERE id = ? ORDER BY sort_order ASC').all(subjectFilter)
        : db.prepare('SELECT id, name FROM subjects ORDER BY sort_order ASC, created_at ASC').all()
    ) as Array<{ id: string; name: string }>;

    const results: SubjectAcademicProgress[] = subjects.map((subj) => {
      const unitStats = db
        .prepare(
          `SELECT COUNT(*) AS total_units,
                  SUM(CASE WHEN p.completed = 1 THEN 1 ELSE 0 END) AS completed_units
           FROM study_units u
           LEFT JOIN student_unit_progress p ON p.unit_id = u.id AND p.user_id = ?
           WHERE u.subject_id = ? AND u.is_published = 1`
        )
        .get(userId, subj.id) as { total_units: number; completed_units: number | null };

      const docStats = db
        .prepare(
          `SELECT COUNT(*) AS total_docs,
                  SUM(CASE WHEN p.read_completed = 1 THEN 1 ELSE 0 END) AS completed_docs
           FROM study_documents d
           LEFT JOIN student_document_progress p ON p.document_id = d.id AND p.user_id = ?
           WHERE d.subject_id = ? AND d.is_published = 1`
        )
        .get(userId, subj.id) as { total_docs: number; completed_docs: number | null };

      const qCount = (
        db.prepare('SELECT COUNT(*) AS cnt FROM question_bank WHERE subject_id = ?').get(subj.id) as {
          cnt: number;
        }
      ).cnt;

      const attemptStats = db
        .prepare(
          `SELECT COUNT(*) AS total_attempts,
                  SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted_attempts,
                  AVG(CASE WHEN status = 'submitted' THEN score_percent END) AS avg_score,
                  MAX(CASE WHEN status = 'submitted' THEN score_percent END) AS best_score
           FROM quiz_attempts
           WHERE user_id = ? AND subject_id = ?`
        )
        .get(userId, subj.id) as {
        total_attempts: number;
        submitted_attempts: number | null;
        avg_score: number | null;
        best_score: number | null;
      };

      // Latest submitted answer per question (if student masters a question later, it clears!)
      const latestAnswers = db
        .prepare(
          `SELECT ans.question_id, ans.is_correct, COALESCE(NULLIF(TRIM(q.topic), ''), 'عام') AS topic,
                  COALESCE(att.submitted_at, ans.answered_at) AS ts
           FROM quiz_answers ans
           JOIN quiz_attempts att ON att.id = ans.attempt_id
           JOIN question_bank q ON q.id = ans.question_id
           WHERE att.user_id = ? AND att.subject_id = ? AND att.status = 'submitted'
           ORDER BY ts DESC, ans.answered_at DESC`
        )
        .all(userId, subj.id) as Array<{
        question_id: string;
        is_correct: number;
        topic: string;
        ts: number;
      }>;

      const latestByQuestion = new Map<string, { isCorrect: boolean; topic: string }>();
      for (const row of latestAnswers) {
        if (!latestByQuestion.has(row.question_id)) {
          latestByQuestion.set(row.question_id, {
            isCorrect: Boolean(row.is_correct),
            topic: row.topic,
          });
        }
      }

      const topicBuckets = new Map<string, { total: number; wrong: number }>();
      let mistakesCount = 0;
      for (const state of latestByQuestion.values()) {
        const b = topicBuckets.get(state.topic) ?? { total: 0, wrong: 0 };
        b.total += 1;
        if (!state.isCorrect) {
          b.wrong += 1;
          mistakesCount += 1;
        }
        topicBuckets.set(state.topic, b);
      }

      const weakTopics = Array.from(topicBuckets.entries())
        .filter(([, b]) => b.wrong > 0)
        .map(([topic, b]) => ({
          topic,
          wrongCount: b.wrong,
          totalCount: b.total,
          accuracyPercent: Math.round(((b.total - b.wrong) / b.total) * 100),
        }))
        .sort((a, b) => a.accuracyPercent - b.accuracyPercent || b.wrongCount - a.wrongCount)
        .slice(0, 5);

      return {
        subjectId: subj.id,
        subjectName: subj.name,
        totalUnits: unitStats.total_units ?? 0,
        completedUnits: unitStats.completed_units ?? 0,
        totalDocuments: docStats.total_docs ?? 0,
        completedDocuments: docStats.completed_docs ?? 0,
        totalQuestions: qCount,
        attemptsCount: attemptStats.total_attempts ?? 0,
        submittedAttemptsCount: attemptStats.submitted_attempts ?? 0,
        averageScorePercent: attemptStats.avg_score !== null ? Math.round(attemptStats.avg_score) : 0,
        bestScorePercent: attemptStats.best_score !== null ? Math.round(attemptStats.best_score) : 0,
        mistakesCount,
        weakTopics,
      };
    });

    res.json({ progress: results });
  });

  return router;
}
