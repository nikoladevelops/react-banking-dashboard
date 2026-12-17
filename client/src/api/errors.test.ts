import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import { errorCodeOf, errorMessageKey, fieldErrorsOf } from "./errors";

function axiosError(status?: number, data?: unknown) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError(
    "failed",
    status ? "ERR_BAD_REQUEST" : "ERR_NETWORK",
    config,
    {},
    status ? { status, statusText: "", headers: {}, config, data } : undefined,
  );
}

describe("API error helpers", () => {
  it("reads the error code from the response", () => {
    expect(
      errorCodeOf(axiosError(401, { errorCode: "auth.invalidCredentials" })),
    ).toBe("auth.invalidCredentials");
  });

  it("tells network failures apart from unexpected ones", () => {
    expect(errorCodeOf(axiosError())).toBe("network");
    expect(errorCodeOf(axiosError(502, "<html>Bad gateway</html>"))).toBe(
      "unexpected",
    );
    expect(errorCodeOf(new Error("boom"))).toBe("unexpected");
  });

  it("falls back to a generic message for codes without a translation", () => {
    const known = axiosError(400, {
      errorCode: "transactions.insufficientBalance",
    });
    const unknown = axiosError(400, { errorCode: "brand.newCode" });
    expect(errorMessageKey(known)).toBe(
      "errors.transactions.insufficientBalance",
    );
    expect(errorMessageKey(unknown)).toBe("errors.unexpected");
  });

  it("maps validation details to fields", () => {
    const error = axiosError(400, {
      errorCode: "auth.egnInvalid",
      details: [{ path: "egn", errorKey: "auth.egnInvalid" }],
    });
    expect(fieldErrorsOf(error)).toEqual([
      { field: "egn", key: "errors.auth.egnInvalid" },
    ]);
    expect(fieldErrorsOf(new Error("x"))).toEqual([]);
  });
});
