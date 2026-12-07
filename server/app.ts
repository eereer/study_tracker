import crypto from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import {
  SESSION_COOKIE_NAME,
  buildSessionCookie,
  createSession,
  deleteSession,
  generateSyncApiKey,
  getSessionUser,
  hashPassword,
  parseCookies,
  verifyPassword,
  verifySyncApiKey,
  type AuthUser,
} from './auth.ts';
import {
  calculatePersonalDueDate,
  computeWeeklyConsistency,
  normalizeIsoDate,
  type ConsistencyAssignmentInput,
} from './buffer.ts';
import {
  HttpError,
  readJsonBody,
  sendError,
  sendJson,
  sendNoContent,
  serveStaticAsset,
} from './http.ts';

export interface AppServerOptions {
  db: DatabaseSync;
  distDir?: string;
  isProd?: boolean;
}

interface SemesterSettingsRow {
  user_id: number;
  semester_name: string;
  semester_start_date: string;
  week10_cutoff_date: string;
  lhc_target_hours: number;
  rso_monthly_target: number;
  consistency_target: number;
  resume_review_status: string;
  resume_review_date: string | null;
  resume_review_notes: string;
  updated_at: string;
}

interface AssignmentRow extends ConsistencyAssignmentInput {
  id: number;
  user_id: number;
  uid: string;
  title: string;
  course_name: string;
  official_due_date: string;
  source: string;
  notes: string;
  pre_lecture_notes: string;
  preview_completed_at: string | null;
  url: string | null;
  created_at: string;
  updated_at: string;
}

const VALID_ITEM_TYPES = new Set(['assignment', 'quiz', 'content', 'lecture']);
const VALID_RESUME_STATUSES = new Set(['not_started', 'scheduled', 'completed']);
const VALID_ADVISING_STATUSES = new Set(['open', 'asked', 'resolved']);
const VALID_TANGENT_STATUSES = new Set(['parked', 'reviewed']);
const VALID_TODO_PRIORITIES = new Set(['low', 'medium', 'high']);
const VALID_TODO_STATUSES = new Set(['pending', 'completed']);

function isCookieSecure(req: IncomingMessage, isProd: boolean): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  if (!isProd) return false;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return true;
}

function isRegistrationAllowed(db: DatabaseSync): boolean {
  if (process.env.ALLOW_REGISTRATION === 'false') {
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    return countRow.count === 0;
  }
  return true;
}

function toIsoDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getMondayOfWeek(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d;
}

function ensureSemesterSettings(db: DatabaseSync, userId: number): SemesterSettingsRow {
  const existing = db
    .prepare('SELECT * FROM semester_settings WHERE user_id = ?')
    .get(userId) as unknown as SemesterSettingsRow | undefined;
  if (existing) return existing;

  const now = new Date();
  const start = getMondayOfWeek(now);
  const cutoff = new Date(start.getTime() + 69 * 24 * 60 * 60 * 1000);
  const nowIso = now.toISOString();

  db.prepare(
    `INSERT INTO semester_settings (
      user_id, semester_name, semester_start_date, week10_cutoff_date,
      lhc_target_hours, rso_monthly_target, consistency_target,
      resume_review_status, resume_review_date, resume_review_notes, updated_at
    ) VALUES (?, ?, ?, ?, 20, 2, 80, 'not_started', NULL, '', ?)`
  ).run(userId, 'Current Semester', toIsoDateOnly(start), toIsoDateOnly(cutoff), nowIso);

  return db
    .prepare('SELECT * FROM semester_settings WHERE user_id = ?')
    .get(userId) as unknown as SemesterSettingsRow;
}

function requireAuth(db: DatabaseSync, req: IncomingMessage): { user: AuthUser; token: string } {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME] ?? '';
  const user = getSessionUser(db, token);
  if (!user) {
    throw new HttpError(401, 'Authentication required');
  }
  return { user, token };
}

function buildSyncCorsHeaders(req: IncomingMessage): Record<string, string> {
  const origin = typeof req.headers.origin === 'string' && req.headers.origin ? req.headers.origin : '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function parseIdParam(pathname: string, prefix: string): number | null {
  if (!pathname.startsWith(prefix)) return null;
  const raw = pathname.slice(prefix.length);
  if (!/^\d+$/.test(raw)) return null;
  return Number.parseInt(raw, 10);
}

function isValidDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function computePreMedSummary(db: DatabaseSync, userId: number) {
  const settings = ensureSemesterSettings(db, userId);
  const now = new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startMs = Date.parse(`${settings.semester_start_date}T00:00:00Z`);
  const cutoffMs = Date.parse(`${settings.week10_cutoff_date}T00:00:00Z`);

  const msPerDay = 24 * 60 * 60 * 1000;
  const daysElapsed = Number.isNaN(startMs)
    ? 0
    : Math.max(0, Math.floor((todayUtcMs - startMs) / msPerDay));
  const currentWeek = Math.min(10, Math.max(1, Math.floor(daysElapsed / 7) + 1));
  const daysRemaining = Number.isNaN(cutoffMs)
    ? 0
    : Math.max(0, Math.ceil((cutoffMs - todayUtcMs) / msPerDay));
  const totalSpanDays =
    !Number.isNaN(startMs) && !Number.isNaN(cutoffMs) && cutoffMs > startMs
      ? Math.round((cutoffMs - startMs) / msPerDay)
      : 70;
  const progressPct =
    totalSpanDays > 0
      ? Math.min(100, Math.max(0, Math.round((daysElapsed / totalSpanDays) * 100)))
      : 100;

  const lhcEntries = db
    .prepare(
      `SELECT id, entry_date, hours, activity, notes, created_at
       FROM lhc_hours WHERE user_id = ?
       ORDER BY entry_date DESC, id DESC`
    )
    .all(userId) as Array<{
    id: number;
    entry_date: string;
    hours: number;
    activity: string;
    notes: string;
    created_at: string;
  }>;

  const totalHours = Number(
    lhcEntries.reduce((sum, entry) => sum + Number(entry.hours), 0).toFixed(2)
  );
  const targetHours = Number(settings.lhc_target_hours) || 20;
  const remainingHours = Number(Math.max(0, targetHours - totalHours).toFixed(2));
  const weeksElapsed = Math.max(1, daysElapsed / 7);
  const weeksRemaining = Math.max(1 / 7, daysRemaining / 7);
  const actualWeeklyPace = Number((totalHours / weeksElapsed).toFixed(2));
  const requiredWeeklyPace =
    remainingHours === 0 ? 0 : Number((remainingHours / weeksRemaining).toFixed(2));

  const rsoEvents = db
    .prepare(
      `SELECT id, title, organization, event_date, notes, created_at
       FROM rso_events WHERE user_id = ?
       ORDER BY event_date DESC, id DESC`
    )
    .all(userId) as Array<{
    id: number;
    title: string;
    organization: string;
    event_date: string;
    notes: string;
    created_at: string;
  }>;

  const currentMonth = toIsoDateOnly(now).slice(0, 7);
  const monthCountsMap = new Map<string, number>();
  for (const evt of rsoEvents) {
    const ym = evt.event_date.slice(0, 7);
    monthCountsMap.set(ym, (monthCountsMap.get(ym) ?? 0) + 1);
  }
  if (!monthCountsMap.has(currentMonth)) {
    monthCountsMap.set(currentMonth, 0);
  }
  const months = Array.from(monthCountsMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, count]) => ({
      month,
      count,
      target: settings.rso_monthly_target,
      met: count >= settings.rso_monthly_target,
    }));

  const advisingQuestions = db
    .prepare(
      `SELECT id, question, category, status, answer_notes, meeting_date, created_at, updated_at
       FROM advising_questions WHERE user_id = ?
       ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'asked' THEN 1 ELSE 2 END, id DESC`
    )
    .all(userId);

  return {
    settings,
    countdown: {
      currentWeek,
      totalWeeks: 10,
      daysElapsed,
      daysRemaining,
      isPastCutoff: !Number.isNaN(cutoffMs) && todayUtcMs > cutoffMs,
      progressPct,
    },
    lhc: {
      totalHours,
      targetHours,
      remainingHours,
      actualWeeklyPace,
      requiredWeeklyPace,
      targetWeeklyPaceRange: '2–3 hrs/week',
      onTrack: totalHours >= targetHours || requiredWeeklyPace <= 3.0,
      entries: lhcEntries,
    },
    rso: {
      monthlyTarget: settings.rso_monthly_target,
      currentMonth,
      currentMonthCount: monthCountsMap.get(currentMonth) ?? 0,
      months,
      events: rsoEvents,
    },
    resumeReview: {
      status: settings.resume_review_status,
      date: settings.resume_review_date,
      notes: settings.resume_review_notes,
    },
    advisingQuestions,
  };
}

export function createAppServer(options: AppServerOptions): http.Server {
  const { db, distDir = '', isProd = process.env.NODE_ENV === 'production' } = options;

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method ?? 'GET').toUpperCase();
    const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
    const pathname = parsedUrl.pathname;

    // 1. Extension Sync Endpoint (Bearer auth + CORS, bypasses cookie & CSRF)
    if (pathname === '/api/sync/brightspace') {
      const corsHeaders = buildSyncCorsHeaders(req);
      if (method === 'OPTIONS') {
        sendNoContent(res, corsHeaders);
        return;
      }
      if (method !== 'POST') {
        sendError(res, 405, 'Method not allowed', corsHeaders);
        return;
      }

      const authHeader = req.headers.authorization;
      const match = typeof authHeader === 'string' ? /^Bearer\s+(.+)$/i.exec(authHeader) : null;
      const bearerToken = match?.[1]?.trim() ?? '';
      const userId = verifySyncApiKey(db, bearerToken);
      if (!userId) {
        sendError(res, 401, 'Invalid or missing Sync API Key', corsHeaders);
        return;
      }

      const body = await readJsonBody<{ items?: unknown[] }>(req);
      if (!Array.isArray(body.items)) {
        sendError(res, 400, 'Expected items array in request body', corsHeaders);
        return;
      }

      const nowIso = new Date().toISOString();
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      const selectExisting = db.prepare(
        'SELECT id FROM assignments WHERE user_id = ? AND uid = ?'
      );
      const upsertStmt = db.prepare(`
        INSERT INTO assignments (
          user_id, uid, title, course_name, item_type,
          official_due_date, personal_due_date, source, url, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'brightspace', ?, ?, ?)
        ON CONFLICT(user_id, uid) DO UPDATE SET
          title = excluded.title,
          course_name = excluded.course_name,
          item_type = excluded.item_type,
          official_due_date = excluded.official_due_date,
          personal_due_date = excluded.personal_due_date,
          url = COALESCE(excluded.url, assignments.url),
          updated_at = excluded.updated_at
      `);

      db.exec('BEGIN');
      try {
        for (const raw of body.items) {
          if (!raw || typeof raw !== 'object') {
            skippedCount += 1;
            continue;
          }
          const rec = raw as Record<string, unknown>;
          const uid = typeof rec.uid === 'string' ? rec.uid.trim() : '';
          const title = typeof rec.title === 'string' ? rec.title.trim() : '';
          const courseName =
            typeof rec.course_name === 'string' ? rec.course_name.trim() : '';
          const officialRaw =
            typeof rec.official_due_date === 'string' ? rec.official_due_date.trim() : '';
          const rawType = typeof rec.item_type === 'string' ? rec.item_type.trim() : 'assignment';
          const itemType = VALID_ITEM_TYPES.has(rawType) ? rawType : 'assignment';
          const itemUrl = typeof rec.url === 'string' && rec.url.trim() ? rec.url.trim() : null;

          if (!uid || !title || !courseName || !officialRaw) {
            skippedCount += 1;
            continue;
          }

          let officialIso: string;
          let personalIso: string;
          try {
            officialIso = normalizeIsoDate(officialRaw);
            personalIso = calculatePersonalDueDate(officialIso);
          } catch {
            skippedCount += 1;
            continue;
          }

          const existing = selectExisting.get(userId, uid) as { id: number } | undefined;
          upsertStmt.run(
            userId,
            uid,
            title,
            courseName,
            itemType,
            officialIso,
            personalIso,
            itemUrl,
            nowIso,
            nowIso
          );

          if (existing) {
            updatedCount += 1;
          } else {
            createdCount += 1;
          }
        }

        db.prepare(
          `INSERT INTO sync_logs (user_id, source, created_count, updated_count, skipped_count, synced_at)
           VALUES (?, 'brightspace', ?, ?, ?, ?)`
        ).run(userId, createdCount, updatedCount, skippedCount, nowIso);

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      sendJson(
        res,
        200,
        {
          ok: true,
          created: createdCount,
          updated: updatedCount,
          skipped: skippedCount,
          syncedAt: nowIso,
        },
        corsHeaders
      );
      return;
    }

    // 2. Non-API requests: serve static frontend assets
    if (!pathname.startsWith('/api/')) {
      if (method === 'GET' || method === 'HEAD') {
        if (serveStaticAsset(distDir, pathname, res)) {
          return;
        }
      }
      sendError(res, 404, 'Not found');
      return;
    }

    // 3. CSRF protection on state-changing /api/* routes
    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      const csrfHeader = req.headers['x-requested-with'];
      if (csrfHeader !== 'SemesterOSApp') {
        sendError(res, 403, 'Missing or invalid X-Requested-With header');
        return;
      }
    }

    // 4. Public health & auth endpoints
    if (pathname === '/api/health' && method === 'GET') {
      sendJson(res, 200, { ok: true, time: new Date().toISOString() });
      return;
    }

    if (pathname === '/api/auth/me' && method === 'GET') {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[SESSION_COOKIE_NAME] ?? '';
      const user = getSessionUser(db, token);
      const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
      sendJson(res, 200, {
        user,
        hasUsers: countRow.count > 0,
        registrationEnabled: isRegistrationAllowed(db),
      });
      return;
    }

    if (pathname === '/api/auth/register' && method === 'POST') {
      if (!isRegistrationAllowed(db)) {
        sendError(res, 403, 'Registration is disabled');
        return;
      }

      const body = await readJsonBody<{
        username?: string;
        displayName?: string;
        password?: string;
      }>(req);

      const username = (body.username ?? '').trim().toLowerCase();
      const displayName = (body.displayName ?? '').trim() || username;
      const password = body.password ?? '';

      if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
        sendError(res, 400, 'Username must be 3–32 chars (letters, numbers, ., _, -)');
        return;
      }
      if (password.length < 8) {
        sendError(res, 400, 'Password must be at least 8 characters');
        return;
      }

      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
      if (existing) {
        sendError(res, 409, 'Username already exists');
        return;
      }

      const nowIso = new Date().toISOString();
      const passwordHash = hashPassword(password);
      const insertResult = db
        .prepare(
          'INSERT INTO users (username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?)'
        )
        .run(username, displayName, passwordHash, nowIso);

      const userId = Number(insertResult.lastInsertRowid);
      ensureSemesterSettings(db, userId);

      const token = createSession(db, userId);
      const cookie = buildSessionCookie(token, isCookieSecure(req, isProd));
      const user: AuthUser = {
        id: userId,
        username,
        display_name: displayName,
        created_at: nowIso,
      };

      sendJson(res, 201, { user }, { 'Set-Cookie': cookie });
      return;
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody<{ username?: string; password?: string }>(req);
      const username = (body.username ?? '').trim().toLowerCase();
      const password = body.password ?? '';

      const row = db
        .prepare('SELECT id, username, display_name, password_hash, created_at FROM users WHERE username = ?')
        .get(username) as
        | {
            id: number;
            username: string;
            display_name: string;
            password_hash: string;
            created_at: string;
          }
        | undefined;

      if (!row || !verifyPassword(password, row.password_hash)) {
        sendError(res, 401, 'Invalid username or password');
        return;
      }

      ensureSemesterSettings(db, row.id);
      const token = createSession(db, row.id);
      const cookie = buildSessionCookie(token, isCookieSecure(req, isProd));

      sendJson(
        res,
        200,
        {
          user: {
            id: row.id,
            username: row.username,
            display_name: row.display_name,
            created_at: row.created_at,
          },
        },
        { 'Set-Cookie': cookie }
      );
      return;
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[SESSION_COOKIE_NAME] ?? '';
      if (token) {
        deleteSession(db, token);
      }
      const cleared = buildSessionCookie('', isCookieSecure(req, isProd), 0);
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': cleared });
      return;
    }

    // 5. Protected routes (require valid session cookie)
    const { user } = requireAuth(db, req);

    // --- Assignments & 48h Buffer Engine ---
    if (pathname === '/api/assignments' && method === 'GET') {
      const rows = db
        .prepare(
          `SELECT * FROM assignments
           WHERE user_id = ?
           ORDER BY personal_due_date ASC, id ASC`
        )
        .all(user.id);
      sendJson(res, 200, { assignments: rows });
      return;
    }

    if (pathname === '/api/assignments' && method === 'POST') {
      const body = await readJsonBody<{
        title?: string;
        course_name?: string;
        item_type?: string;
        official_due_date?: string;
        notes?: string;
        pre_lecture_notes?: string;
        url?: string;
      }>(req);

      const title = (body.title ?? '').trim();
      const courseName = (body.course_name ?? '').trim();
      const officialRaw = (body.official_due_date ?? '').trim();
      const itemType = VALID_ITEM_TYPES.has(body.item_type ?? '')
        ? (body.item_type as string)
        : 'assignment';

      if (!title || !courseName || !officialRaw) {
        sendError(res, 400, 'title, course_name, and official_due_date are required');
        return;
      }

      let officialIso: string;
      let personalIso: string;
      try {
        officialIso = normalizeIsoDate(officialRaw);
        personalIso = calculatePersonalDueDate(officialIso);
      } catch {
        sendError(res, 400, 'Invalid official_due_date');
        return;
      }

      const nowIso = new Date().toISOString();
      const uid = `manual:${crypto.randomUUID()}`;
      const notes = typeof body.notes === 'string' ? body.notes : '';
      const preLectureNotes =
        typeof body.pre_lecture_notes === 'string' ? body.pre_lecture_notes : '';
      const url = typeof body.url === 'string' && body.url.trim() ? body.url.trim() : null;

      const result = db
        .prepare(
          `INSERT INTO assignments (
            user_id, uid, title, course_name, item_type,
            official_due_date, personal_due_date, status, source,
            notes, pre_lecture_notes, preview_completed, url, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'manual', ?, ?, 0, ?, ?, ?)`
        )
        .run(
          user.id,
          uid,
          title,
          courseName,
          itemType,
          officialIso,
          personalIso,
          notes,
          preLectureNotes,
          url,
          nowIso,
          nowIso
        );

      const created = db
        .prepare('SELECT * FROM assignments WHERE id = ? AND user_id = ?')
        .get(Number(result.lastInsertRowid), user.id);
      sendJson(res, 201, { assignment: created });
      return;
    }

    const assignmentId = parseIdParam(pathname, '/api/assignments/');
    if (assignmentId !== null) {
      const existing = db
        .prepare('SELECT * FROM assignments WHERE id = ? AND user_id = ?')
        .get(assignmentId, user.id) as AssignmentRow | undefined;
      if (!existing) {
        sendError(res, 404, 'Assignment not found');
        return;
      }

      if (method === 'PATCH') {
        const body = await readJsonBody<{
          title?: string;
          course_name?: string;
          item_type?: string;
          official_due_date?: string;
          status?: string;
          notes?: string;
          pre_lecture_notes?: string;
          preview_completed?: boolean | number;
          url?: string | null;
        }>(req);

        const nowIso = new Date().toISOString();
        const title = typeof body.title === 'string' ? body.title.trim() || existing.title : existing.title;
        const courseName =
          typeof body.course_name === 'string'
            ? body.course_name.trim() || existing.course_name
            : existing.course_name;
        const itemType =
          typeof body.item_type === 'string' && VALID_ITEM_TYPES.has(body.item_type)
            ? body.item_type
            : existing.item_type;

        let officialDueDate = existing.official_due_date;
        let personalDueDate = existing.personal_due_date;
        if (typeof body.official_due_date === 'string' && body.official_due_date.trim()) {
          try {
            officialDueDate = normalizeIsoDate(body.official_due_date.trim());
            personalDueDate = calculatePersonalDueDate(officialDueDate);
          } catch {
            sendError(res, 400, 'Invalid official_due_date');
            return;
          }
        }

        let status = existing.status;
        let completedAt = existing.completed_at;
        if (body.status === 'completed' || body.status === 'pending') {
          status = body.status;
          if (status === 'completed') {
            completedAt = existing.completed_at ?? nowIso;
          } else {
            completedAt = null;
          }
        }

        const notes = typeof body.notes === 'string' ? body.notes : existing.notes;
        const preLectureNotes =
          typeof body.pre_lecture_notes === 'string'
            ? body.pre_lecture_notes
            : existing.pre_lecture_notes;

        let previewCompleted = existing.preview_completed;
        let previewCompletedAt = existing.preview_completed_at;
        if (typeof body.preview_completed === 'boolean' || typeof body.preview_completed === 'number') {
          const nextPreview = body.preview_completed ? 1 : 0;
          previewCompleted = nextPreview;
          previewCompletedAt = nextPreview === 1 ? existing.preview_completed_at ?? nowIso : null;
        }

        const url =
          body.url === null
            ? null
            : typeof body.url === 'string'
              ? body.url.trim() || null
              : existing.url;

        db.prepare(
          `UPDATE assignments SET
            title = ?, course_name = ?, item_type = ?,
            official_due_date = ?, personal_due_date = ?,
            status = ?, completed_at = ?,
            notes = ?, pre_lecture_notes = ?,
            preview_completed = ?, preview_completed_at = ?,
            url = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        ).run(
          title,
          courseName,
          itemType,
          officialDueDate,
          personalDueDate,
          status,
          completedAt,
          notes,
          preLectureNotes,
          previewCompleted,
          previewCompletedAt,
          url,
          nowIso,
          assignmentId,
          user.id
        );

        const updated = db
          .prepare('SELECT * FROM assignments WHERE id = ? AND user_id = ?')
          .get(assignmentId, user.id);
        sendJson(res, 200, { assignment: updated });
        return;
      }

      if (method === 'DELETE') {
        db.prepare('DELETE FROM assignments WHERE id = ? AND user_id = ?').run(
          assignmentId,
          user.id
        );
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    // --- Personal Self To-Do List ---
    if (pathname === '/api/todos' && method === 'GET') {
      const todos = db
        .prepare(
          `SELECT * FROM todos WHERE user_id = ?
           ORDER BY
             CASE status WHEN 'pending' THEN 0 ELSE 1 END,
             CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
             CASE WHEN due_date IS NULL THEN 1 ELSE 0 END,
             due_date ASC,
             id DESC`
        )
        .all(user.id);
      sendJson(res, 200, { todos });
      return;
    }

    if (pathname === '/api/todos' && method === 'POST') {
      const body = await readJsonBody<{
        title?: string;
        notes?: string;
        category?: string;
        priority?: string;
        due_date?: string | null;
      }>(req);

      const title = (body.title ?? '').trim();
      if (!title) {
        sendError(res, 400, 'title is required');
        return;
      }

      const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
      const category = (body.category ?? 'personal').trim() || 'personal';
      const priority =
        typeof body.priority === 'string' && VALID_TODO_PRIORITIES.has(body.priority)
          ? body.priority
          : 'medium';

      let dueDate: string | null = null;
      if (typeof body.due_date === 'string' && body.due_date.trim()) {
        if (!isValidDateOnly(body.due_date.trim())) {
          sendError(res, 400, 'due_date must be YYYY-MM-DD');
          return;
        }
        dueDate = body.due_date.trim();
      }

      const nowIso = new Date().toISOString();
      const ins = db
        .prepare(
          `INSERT INTO todos (user_id, title, notes, category, priority, due_date, status, completed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, ?, ?)`
        )
        .run(user.id, title, notes, category, priority, dueDate, nowIso, nowIso);

      const todo = db
        .prepare('SELECT * FROM todos WHERE id = ? AND user_id = ?')
        .get(Number(ins.lastInsertRowid), user.id);
      sendJson(res, 201, { todo });
      return;
    }

    if (pathname === '/api/todos/completed' && method === 'DELETE') {
      const del = db
        .prepare("DELETE FROM todos WHERE user_id = ? AND status = 'completed'")
        .run(user.id);
      sendJson(res, 200, { ok: true, deleted: Number(del.changes) });
      return;
    }

    const todoId = parseIdParam(pathname, '/api/todos/');
    if (todoId !== null) {
      const existing = db
        .prepare('SELECT * FROM todos WHERE id = ? AND user_id = ?')
        .get(todoId, user.id) as
        | {
            id: number;
            title: string;
            notes: string;
            category: string;
            priority: string;
            due_date: string | null;
            status: string;
            completed_at: string | null;
          }
        | undefined;

      if (!existing) {
        sendError(res, 404, 'To-do item not found');
        return;
      }

      if (method === 'PATCH') {
        const body = await readJsonBody<{
          title?: string;
          notes?: string;
          category?: string;
          priority?: string;
          due_date?: string | null;
          status?: string;
        }>(req);

        const nowIso = new Date().toISOString();
        const title =
          typeof body.title === 'string' && body.title.trim() ? body.title.trim() : existing.title;
        const notes = typeof body.notes === 'string' ? body.notes : existing.notes;
        const category =
          typeof body.category === 'string' && body.category.trim()
            ? body.category.trim()
            : existing.category;
        const priority =
          typeof body.priority === 'string' && VALID_TODO_PRIORITIES.has(body.priority)
            ? body.priority
            : existing.priority;

        let dueDate = existing.due_date;
        if (body.due_date === null || body.due_date === '') {
          dueDate = null;
        } else if (typeof body.due_date === 'string') {
          if (!isValidDateOnly(body.due_date.trim())) {
            sendError(res, 400, 'due_date must be YYYY-MM-DD');
            return;
          }
          dueDate = body.due_date.trim();
        }

        let status = existing.status;
        let completedAt = existing.completed_at;
        if (typeof body.status === 'string' && VALID_TODO_STATUSES.has(body.status)) {
          status = body.status;
          completedAt = status === 'completed' ? existing.completed_at ?? nowIso : null;
        }

        db.prepare(
          `UPDATE todos
           SET title = ?, notes = ?, category = ?, priority = ?, due_date = ?, status = ?, completed_at = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        ).run(title, notes, category, priority, dueDate, status, completedAt, nowIso, todoId, user.id);

        const updated = db
          .prepare('SELECT * FROM todos WHERE id = ? AND user_id = ?')
          .get(todoId, user.id);
        sendJson(res, 200, { todo: updated });
        return;
      }

      if (method === 'DELETE') {
        db.prepare('DELETE FROM todos WHERE id = ? AND user_id = ?').run(todoId, user.id);
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    // --- 80% Consistency Tracker ---
    if (pathname === '/api/analytics/consistency' && method === 'GET') {
      const settings = ensureSemesterSettings(db, user.id);
      const rows = db
        .prepare(
          `SELECT item_type, personal_due_date, status, completed_at, preview_completed
           FROM assignments WHERE user_id = ?`
        )
        .all(user.id) as unknown as ConsistencyAssignmentInput[];

      const weeksParam = Number.parseInt(parsedUrl.searchParams.get('weeks') ?? '6', 10);
      const weeksBack = Number.isFinite(weeksParam) && weeksParam >= 1 && weeksParam <= 20 ? weeksParam : 6;

      const summary = computeWeeklyConsistency(
        rows,
        weeksBack,
        new Date(),
        settings.consistency_target || 80
      );
      sendJson(res, 200, summary);
      return;
    }

    // --- Tangent Parking Lot ---
    if (pathname === '/api/tangents' && method === 'GET') {
      const tangents = db
        .prepare(
          `SELECT * FROM tangents WHERE user_id = ?
           ORDER BY CASE status WHEN 'parked' THEN 0 ELSE 1 END, id DESC`
        )
        .all(user.id);
      sendJson(res, 200, { tangents });
      return;
    }

    if (pathname === '/api/tangents' && method === 'POST') {
      const body = await readJsonBody<{ content?: string; category?: string }>(req);
      const content = (body.content ?? '').trim();
      const category = (body.category ?? 'curiosity').trim() || 'curiosity';
      if (!content) {
        sendError(res, 400, 'Tangent content is required');
        return;
      }
      const nowIso = new Date().toISOString();
      const resInsert = db
        .prepare(
          `INSERT INTO tangents (user_id, content, category, status, created_at)
           VALUES (?, ?, ?, 'parked', ?)`
        )
        .run(user.id, content, category, nowIso);
      const tangent = db
        .prepare('SELECT * FROM tangents WHERE id = ? AND user_id = ?')
        .get(Number(resInsert.lastInsertRowid), user.id);
      sendJson(res, 201, { tangent });
      return;
    }

    const tangentId = parseIdParam(pathname, '/api/tangents/');
    if (tangentId !== null) {
      const existing = db
        .prepare('SELECT * FROM tangents WHERE id = ? AND user_id = ?')
        .get(tangentId, user.id) as { id: number; status: string; content: string; category: string } | undefined;
      if (!existing) {
        sendError(res, 404, 'Tangent not found');
        return;
      }

      if (method === 'PATCH') {
        const body = await readJsonBody<{ status?: string; content?: string; category?: string }>(req);
        const status =
          typeof body.status === 'string' && VALID_TANGENT_STATUSES.has(body.status)
            ? body.status
            : existing.status;
        const content =
          typeof body.content === 'string' && body.content.trim()
            ? body.content.trim()
            : existing.content;
        const category =
          typeof body.category === 'string' && body.category.trim()
            ? body.category.trim()
            : existing.category;
        const reviewedAt = status === 'reviewed' ? new Date().toISOString() : null;

        db.prepare(
          'UPDATE tangents SET status = ?, content = ?, category = ?, reviewed_at = ? WHERE id = ? AND user_id = ?'
        ).run(status, content, category, reviewedAt, tangentId, user.id);
        const tangent = db
          .prepare('SELECT * FROM tangents WHERE id = ? AND user_id = ?')
          .get(tangentId, user.id);
        sendJson(res, 200, { tangent });
        return;
      }

      if (method === 'DELETE') {
        db.prepare('DELETE FROM tangents WHERE id = ? AND user_id = ?').run(tangentId, user.id);
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    // --- Restorative Boundary Revision Sessions ---
    if (pathname === '/api/revision-sessions' && method === 'GET') {
      const sessions = db
        .prepare(
          `SELECT rs.*, a.title AS assignment_title
           FROM revision_sessions rs
           LEFT JOIN assignments a ON a.id = rs.assignment_id
           WHERE rs.user_id = ?
           ORDER BY rs.id DESC
           LIMIT 50`
        )
        .all(user.id);
      sendJson(res, 200, { sessions });
      return;
    }

    if (pathname === '/api/revision-sessions' && method === 'POST') {
      const body = await readJsonBody<{
        assignment_id?: number | null;
        label?: string;
        duration_minutes?: number;
        completed_boundary?: boolean;
      }>(req);

      const label = (body.label ?? '').trim() || 'Focused Revision Cap';
      const durationMinutes = Number(body.duration_minutes);
      if (!Number.isFinite(durationMinutes) || durationMinutes <= 0 || durationMinutes > 240) {
        sendError(res, 400, 'duration_minutes must be between 1 and 240');
        return;
      }

      let assignmentIdVal: number | null = null;
      if (typeof body.assignment_id === 'number' && Number.isInteger(body.assignment_id)) {
        const owned = db
          .prepare('SELECT id FROM assignments WHERE id = ? AND user_id = ?')
          .get(body.assignment_id, user.id) as { id: number } | undefined;
        if (owned) assignmentIdVal = owned.id;
      }

      const completedBoundary = body.completed_boundary === false ? 0 : 1;
      const nowIso = new Date().toISOString();

      const ins = db
        .prepare(
          `INSERT INTO revision_sessions (user_id, assignment_id, label, duration_minutes, completed_boundary, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(user.id, assignmentIdVal, label, Math.round(durationMinutes), completedBoundary, nowIso);

      const session = db
        .prepare(
          `SELECT rs.*, a.title AS assignment_title
           FROM revision_sessions rs
           LEFT JOIN assignments a ON a.id = rs.assignment_id
           WHERE rs.id = ? AND rs.user_id = ?`
        )
        .get(Number(ins.lastInsertRowid), user.id);
      sendJson(res, 201, { session });
      return;
    }

    // --- Week-10 Countdown & Pre-Med / LHC Tracker ---
    if (pathname === '/api/premed/summary' && method === 'GET') {
      sendJson(res, 200, computePreMedSummary(db, user.id));
      return;
    }

    if (pathname === '/api/premed/lhc-hours' && method === 'POST') {
      const body = await readJsonBody<{
        entry_date?: string;
        hours?: number;
        activity?: string;
        notes?: string;
      }>(req);

      const entryDate = (body.entry_date ?? '').trim();
      const hours = Number(body.hours);
      const activity = (body.activity ?? '').trim();
      const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

      if (!isValidDateOnly(entryDate)) {
        sendError(res, 400, 'entry_date must be YYYY-MM-DD');
        return;
      }
      if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
        sendError(res, 400, 'hours must be between 0.1 and 24');
        return;
      }
      if (!activity) {
        sendError(res, 400, 'activity is required');
        return;
      }

      const nowIso = new Date().toISOString();
      const ins = db
        .prepare(
          `INSERT INTO lhc_hours (user_id, entry_date, hours, activity, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(user.id, entryDate, Number(hours.toFixed(2)), activity, notes, nowIso);

      const entry = db
        .prepare('SELECT * FROM lhc_hours WHERE id = ? AND user_id = ?')
        .get(Number(ins.lastInsertRowid), user.id);
      sendJson(res, 201, { entry });
      return;
    }

    const lhcId = parseIdParam(pathname, '/api/premed/lhc-hours/');
    if (lhcId !== null && method === 'DELETE') {
      const del = db
        .prepare('DELETE FROM lhc_hours WHERE id = ? AND user_id = ?')
        .run(lhcId, user.id);
      if (del.changes === 0) {
        sendError(res, 404, 'LHC hours entry not found');
        return;
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/premed/rso-events' && method === 'POST') {
      const body = await readJsonBody<{
        title?: string;
        organization?: string;
        event_date?: string;
        notes?: string;
      }>(req);

      const title = (body.title ?? '').trim();
      const organization = (body.organization ?? '').trim();
      const eventDate = (body.event_date ?? '').trim();
      const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

      if (!title || !organization || !isValidDateOnly(eventDate)) {
        sendError(res, 400, 'title, organization, and YYYY-MM-DD event_date are required');
        return;
      }

      const nowIso = new Date().toISOString();
      const ins = db
        .prepare(
          `INSERT INTO rso_events (user_id, title, organization, event_date, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(user.id, title, organization, eventDate, notes, nowIso);
      const event = db
        .prepare('SELECT * FROM rso_events WHERE id = ? AND user_id = ?')
        .get(Number(ins.lastInsertRowid), user.id);
      sendJson(res, 201, { event });
      return;
    }

    const rsoId = parseIdParam(pathname, '/api/premed/rso-events/');
    if (rsoId !== null && method === 'DELETE') {
      const del = db
        .prepare('DELETE FROM rso_events WHERE id = ? AND user_id = ?')
        .run(rsoId, user.id);
      if (del.changes === 0) {
        sendError(res, 404, 'RSO event not found');
        return;
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/premed/resume-review' && method === 'PATCH') {
      const settings = ensureSemesterSettings(db, user.id);
      const body = await readJsonBody<{
        status?: string;
        date?: string | null;
        notes?: string;
      }>(req);

      const status =
        typeof body.status === 'string' && VALID_RESUME_STATUSES.has(body.status)
          ? body.status
          : settings.resume_review_status;

      let date = settings.resume_review_date;
      if (body.date === null || body.date === '') {
        date = null;
      } else if (typeof body.date === 'string') {
        if (!isValidDateOnly(body.date.trim())) {
          sendError(res, 400, 'date must be YYYY-MM-DD');
          return;
        }
        date = body.date.trim();
      }

      const notes =
        typeof body.notes === 'string' ? body.notes : settings.resume_review_notes;
      const nowIso = new Date().toISOString();

      db.prepare(
        `UPDATE semester_settings
         SET resume_review_status = ?, resume_review_date = ?, resume_review_notes = ?, updated_at = ?
         WHERE user_id = ?`
      ).run(status, date, notes, nowIso, user.id);

      sendJson(res, 200, {
        resumeReview: { status, date, notes },
      });
      return;
    }

    if (pathname === '/api/premed/advising-questions' && method === 'POST') {
      const body = await readJsonBody<{
        question?: string;
        category?: string;
        meeting_date?: string | null;
      }>(req);

      const question = (body.question ?? '').trim();
      const category = (body.category ?? 'general').trim() || 'general';
      let meetingDate: string | null = null;
      if (typeof body.meeting_date === 'string' && body.meeting_date.trim()) {
        if (!isValidDateOnly(body.meeting_date.trim())) {
          sendError(res, 400, 'meeting_date must be YYYY-MM-DD');
          return;
        }
        meetingDate = body.meeting_date.trim();
      }

      if (!question) {
        sendError(res, 400, 'question is required');
        return;
      }

      const nowIso = new Date().toISOString();
      const ins = db
        .prepare(
          `INSERT INTO advising_questions (user_id, question, category, status, answer_notes, meeting_date, created_at, updated_at)
           VALUES (?, ?, ?, 'open', '', ?, ?, ?)`
        )
        .run(user.id, question, category, meetingDate, nowIso, nowIso);
      const item = db
        .prepare('SELECT * FROM advising_questions WHERE id = ? AND user_id = ?')
        .get(Number(ins.lastInsertRowid), user.id);
      sendJson(res, 201, { question: item });
      return;
    }

    const advisingId = parseIdParam(pathname, '/api/premed/advising-questions/');
    if (advisingId !== null) {
      const existing = db
        .prepare('SELECT * FROM advising_questions WHERE id = ? AND user_id = ?')
        .get(advisingId, user.id) as
        | {
            id: number;
            question: string;
            category: string;
            status: string;
            answer_notes: string;
            meeting_date: string | null;
          }
        | undefined;

      if (!existing) {
        sendError(res, 404, 'Advising question not found');
        return;
      }

      if (method === 'PATCH') {
        const body = await readJsonBody<{
          question?: string;
          category?: string;
          status?: string;
          answer_notes?: string;
          meeting_date?: string | null;
        }>(req);

        const question =
          typeof body.question === 'string' && body.question.trim()
            ? body.question.trim()
            : existing.question;
        const category =
          typeof body.category === 'string' && body.category.trim()
            ? body.category.trim()
            : existing.category;
        const status =
          typeof body.status === 'string' && VALID_ADVISING_STATUSES.has(body.status)
            ? body.status
            : existing.status;
        const answerNotes =
          typeof body.answer_notes === 'string' ? body.answer_notes : existing.answer_notes;

        let meetingDate = existing.meeting_date;
        if (body.meeting_date === null || body.meeting_date === '') {
          meetingDate = null;
        } else if (typeof body.meeting_date === 'string') {
          if (!isValidDateOnly(body.meeting_date.trim())) {
            sendError(res, 400, 'meeting_date must be YYYY-MM-DD');
            return;
          }
          meetingDate = body.meeting_date.trim();
        }

        const nowIso = new Date().toISOString();
        db.prepare(
          `UPDATE advising_questions
           SET question = ?, category = ?, status = ?, answer_notes = ?, meeting_date = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        ).run(question, category, status, answerNotes, meetingDate, nowIso, advisingId, user.id);

        const updated = db
          .prepare('SELECT * FROM advising_questions WHERE id = ? AND user_id = ?')
          .get(advisingId, user.id);
        sendJson(res, 200, { question: updated });
        return;
      }

      if (method === 'DELETE') {
        db.prepare('DELETE FROM advising_questions WHERE id = ? AND user_id = ?').run(
          advisingId,
          user.id
        );
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    // --- Semester Settings & Extension Sync Key ---
    if (pathname === '/api/settings/semester' && method === 'GET') {
      const settings = ensureSemesterSettings(db, user.id);
      sendJson(res, 200, { settings });
      return;
    }

    if (pathname === '/api/settings/semester' && method === 'PATCH') {
      const existing = ensureSemesterSettings(db, user.id);
      const body = await readJsonBody<{
        semester_name?: string;
        semester_start_date?: string;
        week10_cutoff_date?: string;
        lhc_target_hours?: number;
        rso_monthly_target?: number;
        consistency_target?: number;
      }>(req);

      const semesterName =
        typeof body.semester_name === 'string' && body.semester_name.trim()
          ? body.semester_name.trim()
          : existing.semester_name;

      let startDate = existing.semester_start_date;
      if (typeof body.semester_start_date === 'string' && body.semester_start_date.trim()) {
        if (!isValidDateOnly(body.semester_start_date.trim())) {
          sendError(res, 400, 'semester_start_date must be YYYY-MM-DD');
          return;
        }
        startDate = body.semester_start_date.trim();
      }

      let cutoffDate = existing.week10_cutoff_date;
      if (typeof body.week10_cutoff_date === 'string' && body.week10_cutoff_date.trim()) {
        if (!isValidDateOnly(body.week10_cutoff_date.trim())) {
          sendError(res, 400, 'week10_cutoff_date must be YYYY-MM-DD');
          return;
        }
        cutoffDate = body.week10_cutoff_date.trim();
      }

      const lhcTargetHours =
        typeof body.lhc_target_hours === 'number' && body.lhc_target_hours > 0
          ? body.lhc_target_hours
          : existing.lhc_target_hours;
      const rsoMonthlyTarget =
        typeof body.rso_monthly_target === 'number' && body.rso_monthly_target >= 1
          ? Math.round(body.rso_monthly_target)
          : existing.rso_monthly_target;
      const consistencyTarget =
        typeof body.consistency_target === 'number' &&
        body.consistency_target >= 10 &&
        body.consistency_target <= 100
          ? Math.round(body.consistency_target)
          : existing.consistency_target;

      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE semester_settings
         SET semester_name = ?, semester_start_date = ?, week10_cutoff_date = ?,
             lhc_target_hours = ?, rso_monthly_target = ?, consistency_target = ?, updated_at = ?
         WHERE user_id = ?`
      ).run(
        semesterName,
        startDate,
        cutoffDate,
        lhcTargetHours,
        rsoMonthlyTarget,
        consistencyTarget,
        nowIso,
        user.id
      );

      const updated = ensureSemesterSettings(db, user.id);
      sendJson(res, 200, { settings: updated });
      return;
    }

    if (pathname === '/api/settings/sync-key' && method === 'GET') {
      const row = db
        .prepare('SELECT key_prefix, created_at, last_used_at FROM sync_api_keys WHERE user_id = ?')
        .get(user.id) as
        | { key_prefix: string; created_at: string; last_used_at: string | null }
        | undefined;
      sendJson(res, 200, { syncKey: row ?? null });
      return;
    }

    if (pathname === '/api/settings/sync-key' && method === 'POST') {
      const generated = generateSyncApiKey();
      const nowIso = new Date().toISOString();
      db.prepare(
        `INSERT INTO sync_api_keys (user_id, key_prefix, key_hash, created_at, last_used_at)
         VALUES (?, ?, ?, ?, NULL)
         ON CONFLICT(user_id) DO UPDATE SET
           key_prefix = excluded.key_prefix,
           key_hash = excluded.key_hash,
           created_at = excluded.created_at,
           last_used_at = NULL`
      ).run(user.id, generated.keyPrefix, generated.keyHash, nowIso);

      sendJson(res, 201, {
        apiKey: generated.plaintextKey,
        syncKey: {
          key_prefix: generated.keyPrefix,
          created_at: nowIso,
          last_used_at: null,
        },
      });
      return;
    }

    if (pathname === '/api/settings/sync-key' && method === 'DELETE') {
      db.prepare('DELETE FROM sync_api_keys WHERE user_id = ?').run(user.id);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/sync/status' && method === 'GET') {
      const lastSync = db
        .prepare(
          `SELECT source, created_count, updated_count, skipped_count, synced_at
           FROM sync_logs WHERE user_id = ? ORDER BY id DESC LIMIT 1`
        )
        .get(user.id) as
        | {
            source: string;
            created_count: number;
            updated_count: number;
            skipped_count: number;
            synced_at: string;
          }
        | undefined;
      sendJson(res, 200, { lastSync: lastSync ?? null });
      return;
    }

    sendError(res, 404, 'API route not found');
  }

  return http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      if (err instanceof HttpError) {
        sendError(res, err.status, err.message);
        return;
      }
      console.error('Unhandled request error:', err);
      if (!res.headersSent) {
        sendError(res, 500, 'Internal server error');
      }
    });
  });
}
