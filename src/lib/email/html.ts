/**
 * Emails built from imported HTML. The admin's design is sent as it is; we only fill in names and add
 * the footer the law asks for. It is only ever shown on our own pages inside a sandboxed frame.
 */
import { escapeHtml } from "@/lib/email/escapeHtml";

export const MAX_HTML = 200_000;

/** Things no email app runs anyway, and which have no business in a template. */
const FORBIDDEN: [RegExp, string][] = [
  [/<script\b/i, "scripts"],
  [/<(iframe|frame|object|embed|applet)\b/i, "embedded frames or objects"],
  [/<form\b/i, "forms"],
  [/<meta[^>]+http-equiv\s*=\s*["']?refresh/i, "automatic redirects"],
  [/<[a-z][^>]*[\s/"']on[a-z]+\s*=/i, "on… event handlers"],
  [/(href|src|action)\s*=\s*["']?\s*(javascript|vbscript):/i, "javascript links"],
];

/** What's wrong with the HTML, or null if it can be used. */
export function htmlProblem(html: string): string | null {
  if (html.length > MAX_HTML) return "That HTML is too large (200,000 characters max).";
  const found = FORBIDDEN.find(([pattern]) => pattern.test(html));
  return found ? `Remove the ${found[1]} from the HTML. Email apps block them.` : null;
}

/** Things that will look wrong in an inbox, worth telling the admin about. */
export function htmlWarnings(html: string): string[] {
  const warnings: string[] = [];
  const images = [...html.matchAll(/<img\b[^>]*?\ssrc\s*=\s*["']([^"']*)["']/gi)].map((m) => m[1]);
  if (images.some((src) => !/^(https?:|data:|cid:)/i.test(src))) {
    warnings.push("Some images point to files on a computer, so they won't show. Use full https:// addresses.");
  }
  if (images.some((src) => /^data:/i.test(src))) warnings.push("Images pasted into the code are blocked by some email apps.");
  if (html.length > 100_000) warnings.push("Gmail cuts off emails this long.");
  return warnings;
}

export function buildCustomEmail(
  html: string,
  opts: { firstName: string; fullName: string; postalAddress?: string; unsubscribeUrl?: string },
) {
  const filled = html
    .replace(/\{first_name\}/gi, () => escapeHtml(opts.firstName))
    .replace(/\{full_name\}/gi, () => escapeHtml(opts.fullName));

  const small = "font:400 11px/1.6 Arial,Helvetica,sans-serif;color:#63667a;";
  const parts = [
    opts.postalAddress ? `<div>${escapeHtml(opts.postalAddress).replace(/\n/g, "<br />")}</div>` : "",
    opts.unsubscribeUrl
      ? `<div style="margin-top:8px;">Don't want these emails? <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#17324e;text-decoration:underline;">Unsubscribe</a></div>`
      : "",
  ].join("");
  if (!parts) return filled;

  const footer = `<div style="padding:20px 16px;text-align:center;background:#ffffff;${small}">${parts}</div>`;
  const end = filled.toLowerCase().lastIndexOf("</body>");
  return end === -1 ? filled + footer : filled.slice(0, end) + footer + filled.slice(end);
}
