import { describe, expect, it } from "vitest";
import { isDisposable, safeNext } from "./email-check";
import { parseIdToken } from "./google";

describe("isDisposable", () => {
  it("blocks throwaway inboxes and their subdomains", () => {
    expect(isDisposable("a@mailinator.com")).toBe(true);
    expect(isDisposable("a@YopMail.com")).toBe(true);
    expect(isDisposable("a@x.guerrillamail.com")).toBe(true);
  });
  it("allows real providers and company domains", () => {
    for (const e of ["a@gmail.com", "a@outlook.com", "a@yahoo.com", "a@getfincile.com", "a@example.co.uk"]) expect(isDisposable(e)).toBe(false);
  });
});

describe("safeNext", () => {
  it("keeps same-site paths only", () => {
    expect(safeNext("/app?upgrade=starter")).toBe("/app?upgrade=starter");
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "", null]) expect(safeNext(bad)).toBe("/app/dashboard");
  });
});

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const tok = (claims: Record<string, unknown>) => `${b64({ alg: "RS256" })}.${b64(claims)}.sig`;
const good = { iss: "https://accounts.google.com", aud: "cid", exp: Date.now() / 1000 + 600, sub: "123", email: "Ki@Gmail.com", email_verified: true, name: "Ki" };

describe("parseIdToken", () => {
  it("reads a valid token", () => {
    expect(parseIdToken(tok(good), "cid")).toEqual({ sub: "123", email: "ki@gmail.com", name: "Ki" });
  });
  it("rejects wrong audience, issuer, expiry or unverified email", () => {
    expect(parseIdToken(tok({ ...good, aud: "other" }), "cid")).toBeNull();
    expect(parseIdToken(tok({ ...good, iss: "https://evil.com" }), "cid")).toBeNull();
    expect(parseIdToken(tok({ ...good, exp: 1 }), "cid")).toBeNull();
    expect(parseIdToken(tok({ ...good, email_verified: false }), "cid")).toBeNull();
    expect(parseIdToken("garbage", "cid")).toBeNull();
  });
});
