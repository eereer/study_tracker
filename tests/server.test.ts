import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createAppServer } from '../server/app.ts';
import { calculatePersonalDueDate, computeWeeklyConsistency } from '../server/buffer.ts';
import { createDatabase } from '../server/db.ts';

interface TestClient {
  baseUrl: string;
  cookie: string;
  close: () => Promise<void>;
}

async function startTestServer(): Promise<TestClient> {
  const db = createDatabase(':memory:');
  const server = createAppServer({ db, isProd: false });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    cookie: '',
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          try {
            db.close();
          } catch {
            // ignore
          }
          if (err) reject(err);
          else resolve();
        });
      }),
  };
}

describe('48-Hour Buffer & Consistency Math', () => {
  it('subtracts exactly 48 hours from official_due_date', () => {
    const official = '2026-10-15T23:59:00.000Z';
    const personal = calculatePersonalDueDate(official);
    expect(personal).toBe('2026-10-13T23:59:00.000Z');
  });

  it('computes weekly on-time assignment % and lecture preview % against 80% target', () => {
    const now = new Date('2026-10-14T12:00:00.000Z'); // Wednesday of week starting Oct 11
    const summary = computeWeeklyConsistency(
      [
        {
          item_type: 'assignment',
          personal_due_date: '2026-10-13T23:59:00.000Z',
          status: 'completed',
          completed_at: '2026-10-13T18:00:00.000Z', // on time
          preview_completed: 1,
        },
        {
          item_type: 'quiz',
          personal_due_date: '2026-10-14T23:59:00.000Z',
          status: 'completed',
          completed_at: '2026-10-15T10:00:00.000Z', // late relative to personal due date
          preview_completed: 1,
        },
        {
          item_type: 'lecture',
          personal_due_date: '2026-10-15T14:00:00.000Z',
          status: 'pending',
          completed_at: null,
          preview_completed: 0,
        },
      ],
      6,
      now,
      80
    );

    expect(summary.targetPct).toBe(80);
    expect(summary.currentWeek.assignmentsTotal).toBe(2);
    expect(summary.currentWeek.assignmentsOnTime).toBe(1);
    expect(summary.currentWeek.assignmentsPct).toBe(50);
    expect(summary.currentWeek.previewsTotal).toBe(3);
    expect(summary.currentWeek.previewsCompleted).toBe(2);
    expect(summary.currentWeek.previewsPct).toBe(67);
  });
});

describe('Semester OS API Integration', () => {
  const clients: TestClient[] = [];

  afterEach(async () => {
    while (clients.length > 0) {
      const c = clients.pop()!;
      await c.close();
    }
  });

  it('enforces CSRF header, DB-backed cookie auth, Sync API key rotation, and non-destructive Brightspace upsert', async () => {
    const client = await startTestServer();
    clients.push(client);

    // 1. CSRF rejected without X-Requested-With
    const csrfBlocked = await fetch(`${client.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'student1', password: 'password123' }),
    });
    expect(csrfBlocked.status).toBe(403);

    // 2. Register user & receive semester_os_session cookie
    const regRes = await fetch(`${client.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({
        username: 'student1',
        displayName: 'Alex',
        password: 'password123',
      }),
    });
    expect(regRes.status).toBe(201);
    const setCookie = regRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('semester_os_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    const cookiePair = setCookie.split(';')[0];

    // 3. Generate Sync API Key
    const keyRes = await fetch(`${client.baseUrl}/api/settings/sync-key`, {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
    });
    expect(keyRes.status).toBe(201);
    const keyData = (await keyRes.json()) as { apiKey: string };
    expect(keyData.apiKey.startsWith('sos_')).toBe(true);

    // 4. CORS preflight on /api/sync/brightspace
    const preflight = await fetch(`${client.baseUrl}/api/sync/brightspace`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://elearning.wmich.edu' },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe(
      'https://elearning.wmich.edu'
    );

    // 5. Sync Brightspace item via Bearer auth (no cookie, no CSRF header)
    const sync1 = await fetch(`${client.baseUrl}/api/sync/brightspace`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keyData.apiKey}`,
      },
      body: JSON.stringify({
        items: [
          {
            uid: 'bs:dropbox:101:55',
            title: 'Lab Report 1',
            course_name: 'BIOS 2500',
            item_type: 'assignment',
            official_due_date: '2026-11-10T23:59:00.000Z',
          },
        ],
      }),
    });
    expect(sync1.status).toBe(200);
    const sync1Json = (await sync1.json()) as { created: number; updated: number };
    expect(sync1Json.created).toBe(1);
    expect(sync1Json.updated).toBe(0);

    // 6. Mark item completed and add Sunday preview notes
    const list1 = await fetch(`${client.baseUrl}/api/assignments`, {
      headers: { Cookie: cookiePair },
    });
    const list1Json = (await list1.json()) as {
      assignments: Array<{
        id: number;
        personal_due_date: string;
        status: string;
        pre_lecture_notes: string;
      }>;
    };
    expect(list1Json.assignments).toHaveLength(1);
    expect(list1Json.assignments[0].personal_due_date).toBe('2026-11-08T23:59:00.000Z');
    const assignmentId = list1Json.assignments[0].id;

    const patchRes = await fetch(`${client.baseUrl}/api/assignments/${assignmentId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({
        status: 'completed',
        notes: 'Submitted early',
        pre_lecture_notes: 'Ask Dr. Smith about titration curve',
        preview_completed: true,
      }),
    });
    expect(patchRes.status).toBe(200);

    // 7. Re-sync with shifted official_due_date; verify no duplicate & status/notes preserved
    const sync2 = await fetch(`${client.baseUrl}/api/sync/brightspace`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keyData.apiKey}`,
      },
      body: JSON.stringify({
        items: [
          {
            uid: 'bs:dropbox:101:55',
            title: 'Lab Report 1 (Extended)',
            course_name: 'BIOS 2500',
            item_type: 'assignment',
            official_due_date: '2026-11-12T23:59:00.000Z',
          },
        ],
      }),
    });
    expect(sync2.status).toBe(200);
    const sync2Json = (await sync2.json()) as { created: number; updated: number };
    expect(sync2Json.created).toBe(0);
    expect(sync2Json.updated).toBe(1);

    const list2 = await fetch(`${client.baseUrl}/api/assignments`, {
      headers: { Cookie: cookiePair },
    });
    const list2Json = (await list2.json()) as {
      assignments: Array<{
        title: string;
        official_due_date: string;
        personal_due_date: string;
        status: string;
        notes: string;
        pre_lecture_notes: string;
        preview_completed: number;
      }>;
    };
    expect(list2Json.assignments).toHaveLength(1);
    expect(list2Json.assignments[0].title).toBe('Lab Report 1 (Extended)');
    expect(list2Json.assignments[0].official_due_date).toBe('2026-11-12T23:59:00.000Z');
    expect(list2Json.assignments[0].personal_due_date).toBe('2026-11-10T23:59:00.000Z');
    expect(list2Json.assignments[0].status).toBe('completed');
    expect(list2Json.assignments[0].notes).toBe('Submitted early');
    expect(list2Json.assignments[0].pre_lecture_notes).toBe(
      'Ask Dr. Smith about titration curve'
    );
    expect(list2Json.assignments[0].preview_completed).toBe(1);

    // 8. Rotate key and verify old key fails
    const rotateRes = await fetch(`${client.baseUrl}/api/settings/sync-key`, {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
    });
    expect(rotateRes.status).toBe(201);
    const oldKeyRejected = await fetch(`${client.baseUrl}/api/sync/brightspace`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${keyData.apiKey}`,
      },
      body: JSON.stringify({ items: [] }),
    });
    expect(oldKeyRejected.status).toBe(401);
  });

  it('supports Tangents, Boundary Revision Sessions, and Week-10 Pre-Med / LHC Tracker', async () => {
    const client = await startTestServer();
    clients.push(client);

    const regRes = await fetch(`${client.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({ username: 'premed1', password: 'password123' }),
    });
    const cookiePair = (regRes.headers.get('set-cookie') ?? '').split(';')[0];

    // Tangent Parking Lot
    const tCreate = await fetch(`${client.baseUrl}/api/tangents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({ content: 'Research CRISPR base editing', category: 'research' }),
    });
    expect(tCreate.status).toBe(201);
    const tJson = (await tCreate.json()) as { tangent: { id: number } };

    const tPatch = await fetch(`${client.baseUrl}/api/tangents/${tJson.tangent.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({ status: 'reviewed' }),
    });
    expect(tPatch.status).toBe(200);

    // Boundary Revision Session
    const revRes = await fetch(`${client.baseUrl}/api/revision-sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({
        label: 'Bio Lab Polish',
        duration_minutes: 25,
        completed_boundary: true,
      }),
    });
    expect(revRes.status).toBe(201);

    // LHC Hours + RSO Events + Resume Review + Advising Question
    const lhcRes = await fetch(`${client.baseUrl}/api/premed/lhc-hours`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({
        entry_date: '2026-12-01',
        hours: 3.5,
        activity: 'Clinic volunteering',
      }),
    });
    expect(lhcRes.status).toBe(201);

    const rsoRes = await fetch(`${client.baseUrl}/api/premed/rso-events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({
        title: 'Med School Panel',
        organization: 'Pre-Med Society',
        event_date: '2026-12-05',
      }),
    });
    expect(rsoRes.status).toBe(201);

    const resumeRes = await fetch(`${client.baseUrl}/api/premed/resume-review`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({
        status: 'completed',
        date: '2026-12-03',
        notes: 'Reviewed clinical experience bullets',
      }),
    });
    expect(resumeRes.status).toBe(200);

    const advRes = await fetch(`${client.baseUrl}/api/premed/advising-questions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({
        question: 'Confirm LHC capstone timeline',
        category: 'lhc',
      }),
    });
    expect(advRes.status).toBe(201);

    const summaryRes = await fetch(`${client.baseUrl}/api/premed/summary`, {
      headers: { Cookie: cookiePair },
    });
    expect(summaryRes.status).toBe(200);
    const summary = (await summaryRes.json()) as {
      lhc: { totalHours: number; targetHours: number };
      rso: { events: unknown[] };
      resumeReview: { status: string };
      advisingQuestions: unknown[];
    };
    expect(summary.lhc.totalHours).toBe(3.5);
    expect(summary.lhc.targetHours).toBe(20);
    expect(summary.rso.events).toHaveLength(1);
    expect(summary.resumeReview.status).toBe('completed');
    expect(summary.advisingQuestions).toHaveLength(1);
  });

  it('supports personal Self To-Do List CRUD, priority ordering, completion timestamps, and clearing completed items', async () => {
    const client = await startTestServer();
    clients.push(client);

    const regRes = await fetch(`${client.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({ username: 'todouser', password: 'password123' }),
    });
    const cookiePair = (regRes.headers.get('set-cookie') ?? '').split(';')[0];

    const createLow = await fetch(`${client.baseUrl}/api/todos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({
        title: 'Clean desk',
        priority: 'low',
        category: 'personal',
      }),
    });
    expect(createLow.status).toBe(201);
    const lowJson = (await createLow.json()) as { todo: { id: number } };

    const createHigh = await fetch(`${client.baseUrl}/api/todos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({
        title: 'Email lab PI',
        priority: 'high',
        category: 'pre-med',
        due_date: '2026-12-10',
        notes: 'Attach CV',
      }),
    });
    expect(createHigh.status).toBe(201);
    const highJson = (await createHigh.json()) as { todo: { id: number } };

    const list1 = await fetch(`${client.baseUrl}/api/todos`, {
      headers: { Cookie: cookiePair },
    });
    const list1Json = (await list1.json()) as {
      todos: Array<{ id: number; title: string; priority: string; status: string }>;
    };
    expect(list1Json.todos).toHaveLength(2);
    expect(list1Json.todos[0].title).toBe('Email lab PI');
    expect(list1Json.todos[1].title).toBe('Clean desk');

    // Complete high-priority item -> sets completed_at and sorts after pending items
    const completeRes = await fetch(`${client.baseUrl}/api/todos/${highJson.todo.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({ status: 'completed', notes: 'Sent!' }),
    });
    expect(completeRes.status).toBe(200);
    const completedJson = (await completeRes.json()) as {
      todo: { status: string; completed_at: string | null; notes: string };
    };
    expect(completedJson.todo.status).toBe('completed');
    expect(completedJson.todo.completed_at).not.toBeNull();
    expect(completedJson.todo.notes).toBe('Sent!');

    // Reopen then re-complete to verify completed_at clearing
    const reopenRes = await fetch(`${client.baseUrl}/api/todos/${highJson.todo.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({ status: 'pending' }),
    });
    const reopenedJson = (await reopenRes.json()) as {
      todo: { completed_at: string | null };
    };
    expect(reopenedJson.todo.completed_at).toBeNull();

    // Mark low-priority item completed, then clear completed
    await fetch(`${client.baseUrl}/api/todos/${lowJson.todo.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
      body: JSON.stringify({ status: 'completed' }),
    });

    const clearRes = await fetch(`${client.baseUrl}/api/todos/completed`, {
      method: 'DELETE',
      headers: {
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
    });
    expect(clearRes.status).toBe(200);
    const clearJson = (await clearRes.json()) as { deleted: number };
    expect(clearJson.deleted).toBe(1);

    // Delete remaining item by id
    const delRes = await fetch(`${client.baseUrl}/api/todos/${highJson.todo.id}`, {
      method: 'DELETE',
      headers: {
        Cookie: cookiePair,
        'X-Requested-With': 'SemesterOSApp',
      },
    });
    expect(delRes.status).toBe(200);

    const listFinal = await fetch(`${client.baseUrl}/api/todos`, {
      headers: { Cookie: cookiePair },
    });
    const listFinalJson = (await listFinal.json()) as { todos: unknown[] };
    expect(listFinalJson.todos).toHaveLength(0);
  });
});
