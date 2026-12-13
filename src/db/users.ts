import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db, isDbConnectivityError, isSqlAvailable, markSqlUnavailable } from './index.ts';
import { users } from './schema.ts';

export interface UserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  createdAt: Date;
}

const FALLBACK_USERS_FILE = path.resolve(process.cwd(), 'data', 'fallback-users.json');
const fallbackUsersByUid = new Map<string, UserRecord>();
let fallbackUsersLoaded = false;

function hydrateFallbackUsersFromDisk(): void {
  if (fallbackUsersLoaded) return;
  fallbackUsersLoaded = true;
  try {
    if (!fs.existsSync(FALLBACK_USERS_FILE)) return;
    const raw = fs.readFileSync(FALLBACK_USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Array<
      Omit<UserRecord, 'createdAt'> & { createdAt: string }
    >;
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item?.uid) continue;
        fallbackUsersByUid.set(item.uid, {
          ...item,
          createdAt: new Date(item.createdAt),
        });
      }
    }
  } catch {
    // Non-blocking fallback hydrate
  }
}

function persistFallbackUsersToDisk(): void {
  try {
    fs.mkdirSync(path.dirname(FALLBACK_USERS_FILE), { recursive: true });
    const rows = Array.from(fallbackUsersByUid.values()).slice(-500);
    fs.writeFileSync(FALLBACK_USERS_FILE, JSON.stringify(rows, null, 2), 'utf8');
  } catch {
    // Non-blocking fallback write
  }
}

function deriveDeterministicUserId(uid: string): number {
  const digest = crypto.createHash('sha256').update(uid, 'utf8').digest();
  const unsigned31 = digest.readUInt32BE(0) & 0x7fffffff;
  return 1_000_000 + (unsigned31 % 2_000_000_000);
}

function upsertFallbackUser(
  uid: string,
  email: string,
  displayName?: string | null
): UserRecord {
  hydrateFallbackUsersFromDisk();
  const existing = fallbackUsersByUid.get(uid);
  const nextEmail = email || existing?.email || `${uid}@user.local`;
  const nextDisplayName =
    displayName !== undefined && displayName !== null
      ? displayName
      : existing?.displayName || null;

  const record: UserRecord = {
    id: existing?.id ?? deriveDeterministicUserId(uid),
    uid,
    email: nextEmail,
    displayName: nextDisplayName,
    createdAt: existing?.createdAt ?? new Date(),
  };

  const changed =
    !existing ||
    existing.email !== record.email ||
    existing.displayName !== record.displayName;
  fallbackUsersByUid.set(uid, record);
  if (changed) {
    persistFallbackUsersToDisk();
  }
  return record;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<UserRecord> {
  hydrateFallbackUsersFromDisk();
  if (!isSqlAvailable()) {
    return upsertFallbackUser(uid, email, displayName);
  }

  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email: email || `${uid}@user.local`,
        displayName: displayName || null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || `${uid}@user.local`,
          ...(displayName ? { displayName } : {}),
        },
      })
      .returning();

    const row = result[0];
    if (row) {
      fallbackUsersByUid.set(uid, row);
      persistFallbackUsersToDisk();
      return row;
    }
    return upsertFallbackUser(uid, email, displayName);
  } catch (error) {
    if (isDbConnectivityError(error)) {
      markSqlUnavailable(error instanceof Error ? error.message : 'users upsert failed');
      return upsertFallbackUser(uid, email, displayName);
    }
    markSqlUnavailable(error instanceof Error ? error.message : 'users upsert failed');
    return upsertFallbackUser(uid, email, displayName);
  }
}
