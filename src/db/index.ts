import fs from 'fs';
import path from 'path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

declare global {
  var _postgresPool: Pool | undefined;
  var _sqlUnavailableUntil: number | undefined;
  var _sqlLastWarningAt: number | undefined;
}

const CONNECTIVITY_ERROR_CODES = new Set([
  'ENOENT',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ECONNRESET',
  'ENOTFOUND',
  'EHOSTUNREACH',
  '08000',
  '08001',
  '08004',
  '08006',
  '28P01',
  '28000',
  '3D000',
  '42P01',
  '57P03',
]);

const CONNECTIVITY_MESSAGE_PATTERNS = [
  'enoent',
  'econnrefused',
  'etimedout',
  'econnreset',
  'connection terminated',
  'connection timeout',
  'timeout exceeded',
  'does not exist',
  'password authentication failed',
  'no pg_hba.conf entry',
  'could not connect',
  'socket',
  'sql unavailable',
];

export function resolveSqlHost(): { host: string | undefined; socketExists: boolean; isUnixSocket: boolean } {
  const configured = process.env.SQL_HOST?.trim();
  if (!configured) {
    return { host: undefined, socketExists: false, isUnixSocket: false };
  }

  if (configured.startsWith('/')) {
    const pgSocket = path.join(configured, '.s.PGSQL.5432');
    if (fs.existsSync(pgSocket)) {
      return { host: configured, socketExists: true, isUnixSocket: true };
    }

    // Attempt auto-discovery under /app/cloudsql if container mounted a newer project instance
    const parentDir = path.dirname(configured);
    try {
      if (fs.existsSync(parentDir)) {
        const candidates = fs
          .readdirSync(parentDir)
          .map((entry) => path.join(parentDir, entry))
          .filter((dirPath) => fs.existsSync(path.join(dirPath, '.s.PGSQL.5432')));

        const projectMatch = candidates.find((dirPath) =>
          path.basename(dirPath).includes(firebaseConfig.projectId)
        );
        const discovered = projectMatch || candidates[0];
        if (discovered) {
          return { host: discovered, socketExists: true, isUnixSocket: true };
        }
      }
    } catch {
      // Ignore directory inspection errors
    }

    return { host: configured, socketExists: false, isUnixSocket: true };
  }

  return { host: configured, socketExists: true, isUnixSocket: false };
}

export function isSqlAvailable(): boolean {
  const resolved = resolveSqlHost();
  if (!resolved.host) return false;
  if (resolved.isUnixSocket && !resolved.socketExists) return false;
  if (global._sqlUnavailableUntil && Date.now() < global._sqlUnavailableUntil) {
    return false;
  }
  return true;
}

export function markSqlUnavailable(reason?: string, cooldownMs = 60_000): void {
  const now = Date.now();
  global._sqlUnavailableUntil = now + cooldownMs;
  if (!global._sqlLastWarningAt || now - global._sqlLastWarningAt > cooldownMs) {
    global._sqlLastWarningAt = now;
    console.warn(
      `[DB] PostgreSQL unavailable (${reason || 'socket/auth unreachable'}); using Firestore + resilient server store for ${Math.round(cooldownMs / 1000)}s.`
    );
  }
}

export function clearSqlUnavailable(): void {
  global._sqlUnavailableUntil = undefined;
}

export function isDbConnectivityError(err: unknown): boolean {
  const visited = new Set<unknown>();
  const queue: unknown[] = [err];
  let depth = 0;

  while (queue.length > 0 && depth < 12) {
    depth += 1;
    const current = queue.shift();
    if (!current || visited.has(current)) continue;
    visited.add(current);

    if (typeof current === 'object') {
      const obj = current as {
        code?: unknown;
        errno?: unknown;
        message?: unknown;
        cause?: unknown;
        errors?: unknown;
      };
      const code = typeof obj.code === 'string' ? obj.code.toUpperCase() : '';
      const errno = typeof obj.errno === 'string' ? obj.errno.toUpperCase() : '';
      if (CONNECTIVITY_ERROR_CODES.has(code) || CONNECTIVITY_ERROR_CODES.has(errno)) {
        return true;
      }
      if (typeof obj.message === 'string') {
        const lower = obj.message.toLowerCase();
        if (CONNECTIVITY_MESSAGE_PATTERNS.some((p) => lower.includes(p))) {
          return true;
        }
      }
      if (obj.cause) {
        queue.push(obj.cause);
      }
      if (Array.isArray(obj.errors)) {
        for (const inner of obj.errors) {
          queue.push(inner);
        }
      }
    } else if (typeof current === 'string') {
      const lower = current.toLowerCase();
      if (CONNECTIVITY_MESSAGE_PATTERNS.some((p) => lower.includes(p))) {
        return true;
      }
    }
  }

  return false;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const resolved = resolveSqlHost();
    global._postgresPool = new Pool({
      host: resolved.host,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 3000,
    });

    global._postgresPool.on('error', (err) => {
      if (isDbConnectivityError(err)) {
        markSqlUnavailable(err instanceof Error ? err.message : 'idle pool error');
      } else {
        console.error('Unexpected error on idle SQL pool client:', err);
      }
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
