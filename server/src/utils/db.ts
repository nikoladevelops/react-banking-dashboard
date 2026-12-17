import mongoose, { type ClientSession } from "mongoose";

/**
 * Runs `work` inside a MongoDB multi-document transaction. The driver retries
 * the whole callback on transient errors (e.g. write conflicts between two
 * concurrent transfers touching the same account), so `work` must be safe to
 * run more than once: no side effects outside the session.
 */
export async function runInTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

interface DuplicateKeyError {
  code: 11000;
  keyPattern?: Record<string, unknown>;
}

export function isDuplicateKeyError(err: unknown): err is DuplicateKeyError {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: unknown }).code === 11000
  );
}

export function duplicateKeyField(err: DuplicateKeyError): string | undefined {
  return err.keyPattern ? Object.keys(err.keyPattern).at(-1) : undefined;
}

export function isValidObjectId(id: string): boolean {
  return /^[a-f\d]{24}$/i.test(id);
}
