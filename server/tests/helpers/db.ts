import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, inject } from "vitest";
import "../../src/models/User.js";
import "../../src/models/Account.js";
import "../../src/models/Transaction.js";
import "../../src/models/RefreshToken.js";
import "../../src/models/AuditLog.js";
import { applyCollectionValidators } from "../../src/config/dbGuards.js";

/**
 * Connects to a fresh database for the current test file, builds all indexes
 * (unique indexes are part of what is being tested), and empties every
 * collection between tests.
 */
export function useTestDatabase(): void {
  beforeAll(async () => {
    const uri = inject("mongoUri");
    await mongoose.connect(uri, { dbName: `test_${randomUUID().slice(0, 8)}` });
    await Promise.all(
      Object.values(mongoose.models).map((model) => model.syncIndexes()),
    );
    // The same database-level guards as in production.
    await applyCollectionValidators();
  });

  afterEach(async () => {
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}
