import type { RawPage } from "./wiki.ts";

export interface Section {
  title: string;
  level: number;
  text: string;
}

export interface Article {
  id: number;
  title: string;
  aliases: string[];
  summary: string;
  sections: Section[];
  links: number[];
}

export interface TransformOptions {
  maxChars: number;
  skipSections: string[];
}

const HEADING = /^(={2,6})\s*(.+?)\s*\1\s*$/;

export function cleanText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parseExtract(extract: string, skipSections: string[]): { summary: string; sections: Section[] } {
  const skip = new Set(skipSections.map((s) => s.toLowerCase()));
  const sections: Section[] = [];
  const summary: string[] = [];
  let current: Section | null = null;
  let skipBelow = 0;

  for (const line of extract.split("\n")) {
    const m = HEADING.exec(line);
    if (m) {
      const level = m[1].length;
      const title = m[2].trim();
      if (skipBelow && level > skipBelow) continue;
      skipBelow = skip.has(title.toLowerCase()) ? level : 0;
      current = skipBelow ? null : { title, level, text: "" };
      if (current) sections.push(current);
      continue;
    }
    if (skipBelow) continue;
    if (current) current.text += line + "\n";
    else summary.push(line);
  }

  return {
    summary: cleanText(summary.join("\n")),
    sections: sections.map((s) => ({ ...s, text: cleanText(s.text) })).filter((s) => s.text.length > 0),
  };
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"));
  return (end > max * 0.5 ? cut.slice(0, end + 1) : cut.trimEnd()) + " ...";
}

export function fitBudget(summary: string, sections: Section[], maxChars: number): { summary: string; sections: Section[] } {
  const fittedSummary = truncate(summary, maxChars);
  let left = maxChars - fittedSummary.length;
  const fitted: Section[] = [];
  for (const s of sections) {
    if (left < 200) break;
    const text = truncate(s.text, left);
    fitted.push({ ...s, text });
    left -= text.length + s.title.length;
  }
  return { summary: fittedSummary, sections: fitted };
}

export function isDisambiguation(page: RawPage): boolean {
  return /(may|can) (also )?refer to:?\s*$/im.test(page.extract.split("\n").slice(0, 3).join("\n"));
}

export function buildArticles(pages: RawPage[], opts: TransformOptions): Article[] {
  const usable = pages
    .filter((p) => !p.missing && p.extract.trim() && !isDisambiguation(p))
    .sort((a, b) => a.title.localeCompare(b.title));

  const idByTitle = new Map<string, number>();
  usable.forEach((p, i) => idByTitle.set(p.title, i + 1));
  for (const p of usable) {
    for (const r of p.redirects) if (!idByTitle.has(r)) idByTitle.set(r, idByTitle.get(p.title)!);
  }

  return usable.map((p, i) => {
    const id = i + 1;
    const parsed = parseExtract(p.extract, opts.skipSections);
    const fitted = fitBudget(parsed.summary, parsed.sections, opts.maxChars);
    const links = [...new Set(p.links.map((l) => idByTitle.get(l)).filter((x): x is number => x !== undefined && x !== id))];
    return {
      id,
      title: p.title,
      aliases: [...new Set(p.redirects)].filter((r) => r !== p.title).sort(),
      summary: fitted.summary,
      sections: fitted.sections,
      links,
    };
  });
}
