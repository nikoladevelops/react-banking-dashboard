// Loaded before every test file (vitest `setupFiles`), before any app module reads env.
process.env.NODE_ENV = "test";
process.env.MONGO_URI ??= "mongodb://set-per-test-file";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.JWT_SECRET = "test-jwt-secret-that-is-long-enough-1234567890";
process.env.PII_ENCRYPTION_KEY = "0f".repeat(32);
process.env.PII_HASH_KEY = "test-pii-hash-key-that-is-long-enough-123";
process.env.BCRYPT_ROUNDS = "4"; // fast hashing in tests
process.env.LARGE_TRANSFER_THRESHOLD_CENTS = "1000000"; // 10,000.00
process.env.MAX_ACCOUNTS_PER_USER = "5";
process.env.MAX_FAILED_LOGINS = "5";
process.env.LOCKOUT_MINUTES = "15";
