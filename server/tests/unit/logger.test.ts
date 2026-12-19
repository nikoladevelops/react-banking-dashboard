import { describe, expect, it } from "vitest";
import { redactUrl, serializeRequest } from "../../src/config/logger.js";

describe("access log redaction", () => {
  it("masks personal data in query strings and keeps the rest", () => {
    expect(redactUrl("/api/users?egn=8001010000&limit=20")).toBe(
      "/api/users?egn=redacted&limit=20",
    );
    expect(redactUrl("/api/users?email=a%40b.example&fullName=Ivan")).toBe(
      "/api/users?email=redacted&fullName=redacted",
    );
    expect(redactUrl("/api/accounts?limit=50&offset=0")).toBe(
      "/api/accounts?limit=50&offset=0",
    );
    expect(redactUrl("/api/health")).toBe("/api/health");
  });

  it("drops the parsed query, which would repeat what the URL masks", () => {
    const logged = serializeRequest({
      id: "1",
      method: "GET",
      url: "/api/users?egn=8001010000",
      query: { egn: "8001010000" },
      params: {},
      headers: {},
      remoteAddress: "127.0.0.1",
      remotePort: 1234,
      raw: {} as never,
    });
    expect(JSON.stringify(logged)).not.toContain("8001010000");
    expect(logged.url).toBe("/api/users?egn=redacted");
  });
});
