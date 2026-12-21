import { expect, it } from "vitest";
import { authCredentials, sessionResponse, logoutRequest, registrationResponse } from "../src/index.js";

const input = { email: "Test@Example.invalid ", password: "  Exact secret " };

it("normalizes email only and rejects unknown fields", () => {
  expect(authCredentials.parse(input)).toEqual({ ...input, email: "test@example.invalid" });
  for (const extra of [{ email: "invalid" }, { verified: true }, { id: "owner" }, { password: 1 }]) {
    expect(authCredentials.safeParse({ ...input, ...extra }).success).toBe(false);
  }
});

it("counts 15–128 Unicode code points and rejects invalid UTF-16 without replacement", () => {
  for (const [n, valid] of [[14,false],[15,true],[128,true],[129,false]] as const) {
    expect(authCredentials.safeParse({ ...input, password: "🎒".repeat(n) }).success).toBe(valid);
  }
  expect(authCredentials.safeParse({ ...input, password: input.password + "\ud800" }).success).toBe(false);
});

it("rejects leaked identifiers and uncontracted session state", () => {
  const anon = { authenticated: false, csrfToken: "1." + "a".repeat(43) };
  expect(sessionResponse.safeParse(anon).success).toBe(true);
  for (const extra of [{ email: input.email }, { token: "private" }, { authenticated: true }]) {
    expect(sessionResponse.safeParse({ ...anon, ...extra }).success).toBe(false);
  }
  expect(logoutRequest.safeParse({ userId: 7 }).success).toBe(false);
  expect(registrationResponse.safeParse({ accepted: true, exists: true }).success).toBe(false);
});
