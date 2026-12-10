import type { Env } from "./env";

export type Email = { to: string; subject: string; text: string; replyTo?: string; unsubscribeUrl?: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Plain text is the source; HTML is the same text with links made clickable.
export function toHtml(text: string): string {
  const body = esc(text).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`).replace(/\n/g, "<br>");
  return `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#0B1830">${body}</div>`;
}

/** Sends through Resend. Returns the provider message id. Throws on failure. */
export async function sendEmail(env: Env, email: Email): Promise<string> {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) throw new Error("Email is not configured");
  const headers: Record<string, string> = {};
  if (email.unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${email.unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  // EMAIL_API_URL only exists so local tests can point at a fake server.
  const res = await fetch(env.EMAIL_API_URL || "https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL, to: [email.to], subject: email.subject, text: email.text, html: toHtml(email.text),
      ...(email.replyTo ? { reply_to: email.replyTo } : {}), headers,
    }),
  });
  if (!res.ok) throw new Error(`Resend failed: ${res.status}`);
  const body = (await res.json()) as { id?: string };
  return body.id || "";
}

type CycleMail = { orgName: string; clientName: string; contactName: string; period: string; dueDate: string; outstanding: string[]; url: string };

export function requestEmail(m: CycleMail, kind: "request" | "reminder" | "overdue"): { subject: string; text: string } {
  const hi = `Hi ${m.contactName || m.clientName},`;
  const list = m.outstanding.map((d) => `- ${d}`).join("\n");
  const subject = {
    request: `Documents needed for ${m.period}`,
    reminder: `Reminder: documents still needed for ${m.period}`,
    overdue: `Overdue: documents for ${m.period} were due ${m.dueDate}`,
  }[kind];
  const lead = {
    request: `${m.orgName} needs these documents for ${m.period}, by ${m.dueDate}:`,
    reminder: `A reminder from ${m.orgName}. These documents for ${m.period} are still outstanding (due ${m.dueDate}):`,
    overdue: `These documents for ${m.period} were due ${m.dueDate} and are still outstanding:`,
  }[kind];
  return {
    subject,
    text: `${hi}\n\n${lead}\n\n${list}\n\nUpload them here, no account needed:\n${m.url}\n\nQuestions? Reply to this email.\n\nSent by CloseChase on behalf of ${m.orgName}. To stop these emails: ${m.url}?unsubscribe=1`,
  };
}

export function confirmationEmail(m: Omit<CycleMail, "dueDate">, received: string[]): { subject: string; text: string } {
  const still = m.outstanding.length ? `\n\nStill needed:\n${m.outstanding.map((d) => `- ${d}`).join("\n")}\n\nUpload the rest here: ${m.url}` : "\n\nNothing else is outstanding right now.";
  return {
    subject: `Received: your documents for ${m.period}`,
    text: `Hi ${m.contactName || m.clientName},\n\n${m.orgName} received:\n${received.map((d) => `- ${d}`).join("\n")}${still}\n\nSent by CloseChase on behalf of ${m.orgName}.`,
  };
}
