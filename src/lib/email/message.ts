/**
 * The emails an admin writes themselves (welcome and bulk): plain text in, branded HTML out. Nothing
 * typed by the admin is treated as HTML, so a stray "<" can't break the email.
 */
import { COLOR } from "@/lib/email/templates/shared";
import { escapeHtml } from "@/lib/email/escapeHtml";
import { themeFor } from "@/lib/email/themes";
import { buildCustomEmail, htmlProblem } from "@/lib/email/html";

export interface MessageContent {
  subject: string;
  heading: string;
  body: string;
  buttonLabel?: string | null;
  buttonUrl?: string | null;
  /** The colours of the top banner; see themes.ts. */
  theme?: string;
  /** Imported HTML. When set it replaces the heading, message and button. */
  html?: string | null;
}

export class EmailError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Reads and checks what an admin typed. */
export function parseContent(input: unknown): MessageContent {
  const data = (input ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof data[key] === "string" ? (data[key] as string).replace(/\r\n/g, "\n").trim() : "");
  const content = {
    subject: text("subject").replace(/\s+/g, " "),
    heading: text("heading"),
    body: text("body"),
    buttonLabel: text("buttonLabel") || null,
    buttonUrl: text("buttonUrl") || null,
    theme: themeFor(text("theme")).key as string,
    html: text("html") || null,
  };
  if (!content.subject) throw new EmailError("Add a subject.");
  if (content.html) {
    const problem = htmlProblem(content.html);
    if (problem) throw new EmailError(problem);
    // The design is the whole email, so nothing else is kept alongside it.
    return { ...content, heading: "", body: "", buttonLabel: null, buttonUrl: null };
  }
  if (!content.body) throw new EmailError("Write the message.");
  if (content.subject.length > 150) throw new EmailError("The subject is too long (150 characters max).");
  if (content.heading.length > 120) throw new EmailError("The headline is too long (120 characters max).");
  if (content.body.length > 5000) throw new EmailError("The message is too long (5000 characters max).");
  if (!content.buttonLabel !== !content.buttonUrl) throw new EmailError("A button needs both its text and its link.");
  if (content.buttonLabel && content.buttonLabel.length > 40) throw new EmailError("The button text is too long (40 characters max).");
  if (content.buttonUrl && !/^https?:\/\/[^\s"'<>]+$/i.test(content.buttonUrl)) {
    throw new EmailError("The button link must be a full address starting with https://");
  }
  return content;
}

/** {first_name} and {full_name}; someone without a name is greeted as "there". */
export function personalise(text: string, fullName: string) {
  const { first, full } = nameParts(fullName);
  return text.replace(/\{first_name\}/gi, () => first).replace(/\{full_name\}/gi, () => full);
}

function nameParts(fullName: string) {
  // An email address stored as a display name is not a name, and a "name" holding a web address is
  // not repeated back in an email from us. Formatting marks are dropped so a name can't add links.
  const name = /@|:\/\/|www\./i.test(fullName) ? "" : fullName.replace(/[[\]()*_<>]/g, "").trim();
  return { first: name.split(/\s+/)[0] || "there", full: name || "there" };
}

const TEXT = `font:400 14px/1.7 Arial,Helvetica,sans-serif;color:${COLOR.ink};`;

/** **bold**, __underline__, *italic*, [words](https://...) and bare web addresses, on one line. */
function inline(line: string) {
  const links: string[] = [];
  // Links are set aside first so the marks below can't reach inside a web address.
  const rest = line.replace(
    /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)*_])/g,
    (_all, words: string | undefined, target: string | undefined, bare: string | undefined) => {
      const url = escapeHtml(target ?? bare!);
      links.push(`<a href="${url}" style="color:${COLOR.primary};">${words ? escapeHtml(words) : url}</a>`);
      return `\u0000${links.length - 1}\u0000`;
    },
  );
  return escapeHtml(rest)
    .replace(/\*\*(?=\S)(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(?=\S)(.+?)__/g, "<u>$1</u>")
    .replace(/\*(?=\S)([^*]+?)\*/g, "<em>$1</em>")
    .replace(/\u0000(\d+)\u0000/g, (_all, i: string) => links[Number(i)]);
}

type Kind = "ul" | "ol" | "quote" | "p";

const kindOf = (line: string): Kind => (/^- /.test(line) ? "ul" : /^\d+\. /.test(line) ? "ol" : /^> ?/.test(line) ? "quote" : "p");

/** Blank lines separate paragraphs. Lines starting "- ", "1. " or "> " become lists and quotes. */
function formatBody(body: string) {
  return body
    .replace(/\u0000/g, "")
    .split(/\n{2,}/)
    .map((block) => {
      const groups: { kind: Kind; lines: string[] }[] = [];
      for (const line of block.split("\n")) {
        const kind = kindOf(line);
        const last = groups[groups.length - 1];
        if (last?.kind === kind) last.lines.push(line);
        else groups.push({ kind, lines: [line] });
      }
      return groups
        .map(({ kind, lines }) => {
          if (kind === "ul" || kind === "ol") {
            const items = lines.map((l) => `<li style="margin:0 0 6px;">${inline(l.replace(/^(- |\d+\. )/, ""))}</li>`).join("");
            return `<${kind} style="margin:0 0 16px;padding-left:22px;${TEXT}">${items}</${kind}>`;
          }
          if (kind === "quote") {
            const text = lines.map((l) => inline(l.replace(/^> ?/, ""))).join("<br />");
            return `<blockquote style="margin:0 0 16px;padding:2px 0 2px 14px;border-left:3px solid ${COLOR.border};${TEXT}">${text}</blockquote>`;
          }
          return `<p style="margin:0 0 16px;${TEXT}">${lines.map(inline).join("<br />")}</p>`;
        })
        .join("");
    })
    .join("");
}

export function buildMessageEmail(
  content: MessageContent,
  opts: { name?: string; postalAddress?: string; unsubscribeUrl?: string } = {},
): string {
  if (content.html) {
    const { first, full } = nameParts(opts.name ?? "");
    return buildCustomEmail(content.html, { ...opts, firstName: first, fullName: full });
  }
  const theme = themeFor(content.theme);
  const logo = `${process.env.APP_BASE_URL ?? ""}/lumera-logo-${theme.darkLogo ? "navy" : "white"}.png`;
  const fill = (s: string) => personalise(s, opts.name ?? "");
  const heading = escapeHtml(fill(content.heading || content.subject));
  const small = "margin-top:12px;font:400 11px/1.6 Arial,Helvetica,sans-serif;color:rgba(255,255,255,0.65);";

  const button =
    content.buttonLabel && content.buttonUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px;">
        <tr><td bgcolor="${theme.accent}" style="border-radius:10px;">
          <a href="${escapeHtml(content.buttonUrl)}" style="display:inline-block;padding:13px 24px;font:700 14px/1 Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none;">${escapeHtml(content.buttonLabel)} &nbsp;→</a>
        </td></tr>
      </table>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${heading}</title>
<style>
  body { margin:0; padding:0; width:100%; background:#f3f4fb; }
  @media screen and (max-width:600px) { .wrap { width:100% !important; } .px { padding-left:20px !important; padding-right:20px !important; } }
</style>
</head>
<body style="margin:0;padding:0;background:#f3f4fb;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4fb;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:${COLOR.white};border-radius:20px;overflow:hidden;">
  <tr>
    <td class="px" bgcolor="${theme.background}" style="background:${theme.background};padding:24px 40px 30px;">
      <img src="${logo}" width="110" alt="LumeraMD" style="display:block;" />
      <div style="margin-top:20px;font:700 24px/1.3 'Poppins',Arial,Helvetica,sans-serif;color:${theme.text};">${heading}</div>
    </td>
  </tr>
  <tr>
    <td class="px" style="padding:32px 40px 36px;">
      ${formatBody(fill(content.body))}
      ${button}
    </td>
  </tr>
  <tr>
    <td class="px" bgcolor="${theme.footer}" style="background:${theme.footer};padding:26px 40px;" align="center">
      <div style="font:400 11px/1.6 Arial,Helvetica,sans-serif;color:rgba(255,255,255,0.75);">
        © ${new Date().getFullYear()} LumeraMD. All rights reserved.<br />
        <a href="https://www.lumeramd.com" style="color:rgba(255,255,255,0.75);text-decoration:underline;">lumeramd.com</a>
      </div>
      ${opts.postalAddress ? `<div style="${small}">${escapeHtml(opts.postalAddress).replace(/\n/g, "<br />")}</div>` : ""}
      ${opts.unsubscribeUrl ? `<div style="${small}">Don't want these emails? <a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#ffffff;text-decoration:underline;">Unsubscribe</a></div>` : ""}
    </td>
  </tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
