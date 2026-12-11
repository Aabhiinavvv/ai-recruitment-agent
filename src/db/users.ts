import crypto from 'crypto';
import { db, isDbConnectivityError, isSqlAvailable, markSqlUnavailable } from './index.ts';
import { users } from './schema.ts';

export interface UserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  createdAt: Date;
}

const fallbackUsersByUid = new Map<string, UserRecord>();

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

  fallbackUsersByUid.set(uid, record);
  return record;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<UserRecord> {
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
      return row;
    }
    return upsertFallbackUser(uid, email, displayName);
  } catch (error) {
    if (isDbConnectivityError(error)) {
      markSqlUnavailable(error instanceof Error ? error.message : 'users upsert failed');
      return upsertFallbackUser(uid, email, displayName);
    }
    console.error('Failed to get or create user record:', error);
    throw new Error('Unable to sync user profile.', { cause: error });
  }
}
