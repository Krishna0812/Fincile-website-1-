// @vitest-environment node
import { describe, expect, it } from "vitest";
import { signToken, verifyToken } from "./tokens";
import { checkFile, MAX_FILE_BYTES } from "./files";
import { nextEmail, parseDays } from "./reminders";
import { toCsv } from "./csvout";
import { toHtml } from "./email";

const SECRET = "x".repeat(40);

describe("signed tokens", () => {
  it("round-trips and rejects tampering, other purposes and other secrets", async () => {
    const t = await signToken(SECRET, "upload", "abc123");
    expect(await verifyToken(SECRET, "upload", t)).toBe("abc123");
    expect(await verifyToken(SECRET, "invite", t)).toBeNull();
    expect(await verifyToken("y".repeat(40), "upload", t)).toBeNull();
    expect(await verifyToken(SECRET, "upload", t.replace("abc123", "abc124"))).toBeNull();
    expect(await verifyToken(SECRET, "upload", t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(await verifyToken(undefined, "upload", t)).toBeNull();
    expect(await verifyToken(SECRET, "upload", `${t}.x`)).toBeNull();
  });
  it("refuses a short secret", async () => {
    await expect(signToken("short", "upload", "a")).rejects.toThrow();
  });
});

describe("file checks", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 hello");
  it("accepts a real PDF and cleans the name", () => {
    expect(checkFile("../../bank stmt?.pdf", pdf)).toEqual({ ok: true, filename: "_.._bank stmt_.pdf", contentType: "application/pdf" });
  });
  it("rejects disguised, unknown, empty and oversized files", () => {
    expect(checkFile("x.pdf", new TextEncoder().encode("MZ\x90 exe")).ok).toBe(false);
    expect(checkFile("x.exe", pdf).ok).toBe(false);
    expect(checkFile("x.html", new TextEncoder().encode("<script>")).ok).toBe(false);
    expect(checkFile("x.pdf", new Uint8Array()).ok).toBe(false);
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(pdf);
    expect(checkFile("x.pdf", big).ok).toBe(false);
    expect(checkFile("x.csv", new Uint8Array([0x61, 0x00, 0x62])).ok).toBe(false);
  });
});

describe("reminder schedule", () => {
  const sentAt = "2026-12-01T09:00:00Z";
  const base = { requestSentAt: sentAt, dueAt: "2026-12-20T23:59:59Z", days: [3, 7, 10], paused: false, outstanding: 2, sent: new Set<string>(["request:0"]) };
  const at = (iso: string) => Date.parse(iso);
  it("sends nothing before day 3, then the day-3 reminder once", () => {
    expect(nextEmail(base, at("2026-12-03T09:00:00Z"))).toBeNull();
    expect(nextEmail(base, at("2026-12-04T10:00:00Z"))).toEqual({ kind: "reminder", day: 3 });
    expect(nextEmail({ ...base, sent: new Set(["request:0", "reminder:3"]) }, at("2026-12-05T10:00:00Z"))).toBeNull();
  });
  it("after a missed run, sends only the latest due reminder and never an older one later", () => {
    expect(nextEmail(base, at("2026-12-09T10:00:00Z"))).toEqual({ kind: "reminder", day: 7 });
    expect(nextEmail({ ...base, sent: new Set(["reminder:7"]) }, at("2026-12-09T11:00:00Z"))).toBeNull();
  });
  it("sends overdue once after the due date, then stops", () => {
    expect(nextEmail(base, at("2026-12-21T10:00:00Z"))).toEqual({ kind: "overdue", day: 0 });
    expect(nextEmail({ ...base, sent: new Set(["overdue:0"]) }, at("2026-12-25T10:00:00Z"))).toBeNull();
  });
  it("stays quiet when paused, complete, or never requested", () => {
    const later = at("2026-12-12T10:00:00Z");
    expect(nextEmail({ ...base, paused: true }, later)).toBeNull();
    expect(nextEmail({ ...base, outstanding: 0 }, later)).toBeNull();
    expect(nextEmail({ ...base, requestSentAt: null }, later)).toBeNull();
  });
  it("parses reminder days", () => {
    expect(parseDays("7, 3,3")).toEqual([3, 7]);
    expect(parseDays([0])).toBeNull();
    expect(parseDays("1,2,3,4,5,6,7")).toBeNull();
    expect(parseDays("")).toBeNull();
  });
});

describe("output escaping", () => {
  it("CSV quotes and neutralises formulas", () => {
    expect(toCsv([["=SUM(A1)", 'a,"b"', 5]])).toBe(`'=SUM(A1),"a,""b""",5\r\n`);
  });
  it("email HTML escapes text", () => {
    expect(toHtml("<b>hi</b> https://x.com/a")).toContain("&lt;b&gt;hi&lt;/b&gt; <a href=\"https://x.com/a\">");
  });
});
