import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { WikiClient, type RawPage } from "./wiki.ts";
import { buildArticles } from "./transform.ts";
import { renderChunk, renderMeta, renderXml } from "./lua.ts";

interface Config {
  apiUrl: string;
  userAgent: string;
  delayMs: number;
  categories: { name: string; depth: number }[];
  maxPages: number;
  maxCharsPerArticle: number;
  articlesPerFile: number;
  skipSections: string[];
  outDir: string;
}

async function main() {
  const configPath = resolve(process.argv[2] ?? "tools/lore.config.json");
  const config: Config = JSON.parse(await readFile(configPath, "utf8"));
  const outDir = resolve(dirname(configPath), config.outDir);
  const wiki = new WikiClient({ apiUrl: config.apiUrl, userAgent: config.userAgent, delayMs: config.delayMs });

  const rights = await wiki.getRightsInfo();
  console.log(`License: ${rights.text} ${rights.url}`);

  const titles = new Set<string>();
  const seen = new Set<string>();
  for (const cat of config.categories) {
    const found = await wiki.getCategoryTitles(cat.name, cat.depth, seen);
    if (found.length === 0) console.warn(`WARNING: ${cat.name} has no pages. Check the category name.`);
    found.forEach((t) => titles.add(t));
    console.log(`${cat.name}: ${found.length} pages (${titles.size} unique so far)`);
  }

  const selected = [...titles].sort().slice(0, config.maxPages);
  if (titles.size > config.maxPages) console.warn(`Limited to ${config.maxPages} of ${titles.size} pages (maxPages).`);

  const pages: RawPage[] = [];
  for (const [i, title] of selected.entries()) {
    try {
      pages.push(await wiki.getPage(title));
    } catch (err) {
      console.warn(`Skipped "${title}": ${(err as Error).message}`);
    }
    if ((i + 1) % 50 === 0 || i + 1 === selected.length) console.log(`Fetched ${i + 1}/${selected.length}`);
  }

  const articles = buildArticles(pages, { maxChars: config.maxCharsPerArticle, skipSections: config.skipSections });

  await mkdir(outDir, { recursive: true });
  for (const f of await readdir(outDir)) {
    if (/^Lore_\d+\.lua$/.test(f) || f === "Data.xml") await rm(join(outDir, f));
  }

  const files = ["Lore_000.lua"];
  await writeFile(
    join(outDir, files[0]),
    renderMeta({
      source: new URL(config.apiUrl).origin,
      licenseText: rights.text,
      licenseUrl: rights.url,
      builtAt: new Date().toISOString(),
      count: articles.length,
    }),
  );
  for (let i = 0; i < articles.length; i += config.articlesPerFile) {
    const name = `Lore_${String(files.length).padStart(3, "0")}.lua`;
    await writeFile(join(outDir, name), renderChunk(articles.slice(i, i + config.articlesPerFile)));
    files.push(name);
  }
  await writeFile(join(outDir, "Data.xml"), renderXml(files));

  const bytes = (await Promise.all(files.map((f) => readFile(join(outDir, f))))).reduce((n, b) => n + b.length, 0);
  console.log(`Wrote ${articles.length} articles in ${files.length} files (${(bytes / 1024 / 1024).toFixed(1)} MB) to ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
