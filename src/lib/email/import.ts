/**
 * Turns a file or pasted code into library templates: HTML (kept as designed), our own JSON export,
 * or plain text / Markdown. Imports arrive as drafts, and either all of them are saved or none.
 */
import { prisma } from "@/lib/prisma";
import { EmailError, parseContent } from "@/lib/email/message";
import { htmlWarnings } from "@/lib/email/html";
import { CATEGORIES } from "@/lib/email/categories";

const MAX_IMPORT = 400_000;
const MAX_TEMPLATES = 50;

type Raw = Record<string, unknown>;

const isCategory = (v: unknown): v is string => CATEGORIES.some((c) => c.key === v);
const shortName = (v: string) => v.replace(/\s+/g, " ").trim().slice(0, 80);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

function titleOf(html: string) {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  return title.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_all, name: string) => ENTITIES[name]).replace(/\s+/g, " ").trim();
}

function fromHtml(html: string, name: string): Raw {
  const title = titleOf(html);
  const chosen = name || shortName(title) || "Imported design";
  return { name: chosen, subject: (title || chosen).slice(0, 150), html };
}

/** "Subject: ..." and a "# Headline" at the top are picked up; the rest is the message. */
function fromText(text: string, name: string): Raw {
  const lines = text.split("\n");
  const skipBlank = () => {
    while (lines.length && !lines[0].trim()) lines.shift();
  };
  let subject = "";
  let heading = "";
  skipBlank();
  if (/^subject:/i.test(lines[0] ?? "")) subject = lines.shift()!.slice(8).trim();
  skipBlank();
  if (/^#{1,6}\s/.test(lines[0] ?? "")) heading = lines.shift()!.replace(/^#+\s+/, "").trim();
  const body = lines.join("\n").replace(/^#{1,6}\s+(.*)$/gm, "**$1**").replace(/^[*+] /gm, "- ").trim();
  const chosen = name || shortName(subject || heading) || "Imported text";
  return { name: chosen, subject: subject || heading || chosen, heading, body };
}

function fromJson(text: string): Raw[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new EmailError("That looks like JSON but can't be read. Check for a missing comma or bracket.");
  }
  const list = Array.isArray(data) ? data : Array.isArray((data as Raw)?.templates) ? ((data as Raw).templates as unknown[]) : [data];
  if (list.length === 0) throw new EmailError("There are no templates in that file.");
  if (list.length > MAX_TEMPLATES) throw new EmailError(`That's too many at once (${MAX_TEMPLATES} max).`);
  return list.map((item) => (item && typeof item === "object" ? (item as Raw) : {}));
}

export async function importTemplates(input: unknown, by?: string) {
  const data = (input ?? {}) as Raw;
  const content = typeof data.content === "string" ? data.content.replace(/^﻿/, "").replace(/\r\n/g, "\n") : "";
  if (!content.trim()) throw new EmailError("Choose a file or paste the code.");
  if (content.length > MAX_IMPORT) throw new EmailError("That is too large to import.");
  if (content.includes("\u0000")) throw new EmailError("That file isn't text. Use HTML, text, Markdown or JSON.");

  const fileName = typeof data.fileName === "string" ? data.fileName : "";
  const extension = /\.([a-z0-9]+)$/i.exec(fileName)?.[1].toLowerCase() ?? "";
  if (extension && !["html", "htm", "txt", "md", "json"].includes(extension)) {
    throw new EmailError("That file type isn't supported. Use .html, .txt, .md or .json.");
  }
  const name = typeof data.name === "string" ? shortName(data.name) : "";
  const fallback = isCategory(data.category) ? data.category : "announcements";
  const start = content.trimStart();

  const isJson = extension === "json" || (!extension && /^[[{]\s*["{\]}]/.test(start));
  const isHtml =
    extension === "html" || extension === "htm" || (!extension && /^<(!doctype|!--|html|head|body|table|div|center|style|meta|p|h[1-6])\b/i.test(start));
  const found = isJson
    ? fromJson(content)
    : [isHtml ? fromHtml(content, name) : fromText(content, name || shortName(fileName.replace(/\.[a-z0-9]+$/i, "")))];

  const rows = found.map((raw, i) => {
    const title = (typeof raw.name === "string" && shortName(raw.name)) || `Imported template ${i + 1}`;
    try {
      return {
        ...parseContent(raw),
        name: title,
        category: isCategory(raw.category) ? raw.category : fallback,
        status: "draft",
        updatedBy: by,
      };
    } catch (err) {
      if (err instanceof EmailError && found.length > 1) throw new EmailError(`“${title}”: ${err.message}`);
      throw err;
    }
  });

  await prisma.messageTemplate.createMany({ data: rows });
  const warnings = [...new Set(rows.flatMap((r) => (r.html ? htmlWarnings(r.html) : [])))];
  return { added: rows.length, warnings };
}

/** The template as a file that can be imported again, here or on another site. */
export async function exportTemplate(id: string) {
  const t = await prisma.messageTemplate.findUnique({ where: { id } });
  if (!t) throw new EmailError("That template no longer exists.", 404);
  const { name, category, theme, subject, heading, body, buttonLabel, buttonUrl, html } = t;
  const fileName = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "template"}.json`;
  return {
    fileName,
    json: JSON.stringify({ templates: [{ name, category, theme, subject, heading, body, buttonLabel, buttonUrl, html }] }, null, 2),
  };
}
