import mongoose from "mongoose";
import { logger } from "./logger.js";

// A filter on a field that is not in the schema throws, instead of being
// silently dropped (which would turn the filter into "match everything").
// (NoSQL operator injection is prevented by validating every input with zod:
// values reaching a query are always plain strings/numbers.)
mongoose.set("strictQuery", "throw");

let listenersAttached = false;
let closingOnPurpose = false;

export async function connectDB(uri: string): Promise<typeof mongoose> {
  if (!listenersAttached) {
    mongoose.connection.on("error", (err) =>
      logger.error({ err }, "MongoDB connection error"),
    );
    mongoose.connection.on("disconnected", () => {
      if (!closingOnPurpose) logger.warn("MongoDB disconnected");
    });
    listenersAttached = true;
  }

  await mongoose.connect(uri);
  logger.info({ host: mongoose.connection.host }, "MongoDB connected");

  // Multi-document transactions (used for every money movement) need a replica set.
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 });
  if (!hello?.setName && !hello?.msg /* mongos */) {
    logger.warn(
      "MongoDB is not running as a replica set: transfers will fail. " +
        "Use `docker compose up mongo` or MongoDB Atlas.",
    );
  }

  return mongoose;
}

export async function disconnectDB(): Promise<void> {
  closingOnPurpose = true;
  await mongoose.disconnect();
}

export function isDbReady(): boolean {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
