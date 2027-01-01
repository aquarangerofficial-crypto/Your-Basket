import type { Config } from "./config";

export type SendEmail = (to: string, subject: string, text: string, link: { label: string; url: string }) => Promise<void>;
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function emailer(email: Config["email"]): SendEmail {
  if (!email)
    return async (to, subject, _text, link) => console.log(`[email not set up] to ${to}: ${subject}\n  ${link.url}`);
  return async (to, subject, text, link) => {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${email.key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: email.from, to, subject,
        text: `${text}\n\n${link.label}: ${link.url}\n`,
        html: `<div style="font:16px/1.5 sans-serif;color:#2b2622;max-width:480px"><p>${escape(text)}</p><p><a href="${escape(link.url)}" style="display:inline-block;padding:12px 22px;border-radius:99px;background:#2c4fa3;color:#fff;text-decoration:none">${escape(link.label)}</a></p></div>`,
      }),
    });
    if (!res.ok) throw new Error(`email failed: ${res.status}`);
  };
}
