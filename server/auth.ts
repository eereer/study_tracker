import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export const SESSION_COOKIE_NAME = 'semester_os_session';
export const SESSION_MAX_AGE_SECONDS = 2592000; // 30 days

function getPepper(): string {
  return process.env.PASSWORD_PEPPER ?? '';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password + getPepper(), salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;

  const expected = Buffer.from(hexDigest, 'hex');
  const actual = crypto.scryptSync(password + getPepper(), salt, expected.length, {
    N: 16384,
    r: 8,
    p: 1,
  });
  if (actual.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(actual, expected);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export interface AuthUser {
  id: number;
  username: string;
  display_name: string;
  created_at: string;
}

export function createSession(db: DatabaseSync, userId: number): string {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000);

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(tokenHash, userId, now.toISOString(), expiresAt.toISOString(), now.toISOString());

  return token;
}

export function getSessionUser(db: DatabaseSync, rawToken: string): AuthUser | null {
  if (!rawToken) return null;
  const tokenHash = sha256Hex(rawToken);
  const nowIso = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (AuthUser & { expires_at: string }) | undefined;

  if (!row) return null;

  if (row.expires_at <= nowIso) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(nowIso, tokenHash);

  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    created_at: row.created_at,
  };
}

export function deleteSession(db: DatabaseSync, rawToken: string): void {
  if (!rawToken) return;
  const tokenHash = sha256Hex(rawToken);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function buildSessionCookie(
  token: string,
  isSecure: boolean,
  maxAgeSeconds = SESSION_MAX_AGE_SECONDS
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export interface GeneratedSyncKey {
  plaintextKey: string;
  keyPrefix: string;
  keyHash: string;
}

export function generateSyncApiKey(): GeneratedSyncKey {
  const plaintextKey = `sos_${crypto.randomBytes(24).toString('base64url')}`;
  const keyPrefix = plaintextKey.slice(0, 12);
  const keyHash = sha256Hex(plaintextKey);
  return { plaintextKey, keyPrefix, keyHash };
}

export function verifySyncApiKey(db: DatabaseSync, bearerToken: string): number | null {
  if (!bearerToken || !bearerToken.startsWith('sos_')) {
    return null;
  }
  const candidateHash = sha256Hex(bearerToken);
  const row = db
    .prepare('SELECT id, user_id, key_hash FROM sync_api_keys WHERE key_hash = ?')
    .get(candidateHash) as { id: number; user_id: number; key_hash: string } | undefined;

  if (!row) return null;

  const expected = Buffer.from(row.key_hash, 'hex');
  const actual = Buffer.from(candidateHash, 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }

  db.prepare('UPDATE sync_api_keys SET last_used_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    row.id
  );

  return row.user_id;
}
