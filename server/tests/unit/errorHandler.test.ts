import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import {
  errorHandler,
  notFoundHandler,
} from "../../src/middleware/errorHandler.js";
import { NotFoundError } from "../../src/utils/errors.js";

function appThatThrows(error: unknown) {
  const app = express();
  app.use(express.json({ limit: "1kb" }));
  app.post("/echo", (req, res) => res.json(req.body));
  app.get("/boom", () => {
    throw error;
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe("errorHandler", () => {
  it("maps AppErrors to their status and key", async () => {
    const res = await request(
      appThatThrows(new NotFoundError("x", ErrorKeys.accounts.notFound)),
    ).get("/boom");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      errorCode: ErrorKeys.accounts.notFound,
    });
  });

  it("maps duplicate key errors to 409 with a field-specific key", async () => {
    const duplicate = Object.assign(new Error("E11000"), {
      code: 11000,
      keyPattern: { egnHash: 1 },
    });
    const res = await request(appThatThrows(duplicate)).get("/boom");
    expect(res.status).toBe(409);
    expect(res.body.errorCode).toBe(ErrorKeys.users.egnAlreadyTaken);
  });

  it("maps cast errors to 400", async () => {
    const cast = new mongoose.Error.CastError("ObjectId", "nope", "_id");
    const res = await request(appThatThrows(cast)).get("/boom");
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe(ErrorKeys.validation.invalidId);
  });

  it("answers retryable database errors with 503 and Retry-After", async () => {
    const conflict = new mongoose.mongo.MongoServerError({
      message: "WriteConflict",
      code: 112,
    });
    conflict.addErrorLabel("TransientTransactionError");
    const busy = await request(appThatThrows(conflict)).get("/boom");
    expect(busy.status).toBe(503);
    expect(busy.headers["retry-after"]).toBe("1");
    expect(busy.body.errorCode).toBe(ErrorKeys.server.busy);

    const down = await request(
      appThatThrows(new mongoose.mongo.MongoNetworkError("connection reset")),
    ).get("/boom");
    expect(down.status).toBe(503);
    expect(down.body.errorCode).toBe(ErrorKeys.server.databaseUnavailable);
  });

  it("keeps a write refused by a database validator a 500 (it is a bug)", async () => {
    const refused = Object.assign(new Error("Document failed validation"), {
      code: 121,
    });
    const res = await request(appThatThrows(refused)).get("/boom");
    expect(res.status).toBe(500);
  });

  it("hides unexpected errors behind a generic 500", async () => {
    const res = await request(
      appThatThrows(new Error("database password is hunter2")),
    ).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body.errorCode).toBe(ErrorKeys.server.internalServerError);
    expect(JSON.stringify(res.body)).not.toContain("hunter2");
  });

  it("reports malformed and oversized JSON bodies", async () => {
    const app = appThatThrows(null);
    const bad = await request(app)
      .post("/echo")
      .set("Content-Type", "application/json")
      .send("{oops");
    expect(bad.status).toBe(400);
    expect(bad.body.errorCode).toBe(ErrorKeys.validation.invalidJson);

    const big = await request(app)
      .post("/echo")
      .send({ blob: "x".repeat(5000) });
    expect(big.status).toBe(413);
    expect(big.body.errorCode).toBe(ErrorKeys.validation.payloadTooLarge);
  });

  it("answers unknown routes with a JSON 404", async () => {
    const res = await request(appThatThrows(null)).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body.errorCode).toBe(ErrorKeys.server.routeNotFound);
  });
});
