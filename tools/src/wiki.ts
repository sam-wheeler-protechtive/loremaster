export interface WikiClientOptions {
  apiUrl: string;
  userAgent: string;
  delayMs: number;
}

export interface RawPage {
  title: string;
  extract: string;
  redirects: string[];
  links: string[];
  missing: boolean;
}

type Params = Record<string, string>;
type Json = any;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class WikiClient {
  private readonly opts: WikiClientOptions;
  private lastRequest = 0;

  constructor(opts: WikiClientOptions) {
    this.opts = opts;
  }

  async get(params: Params): Promise<Json> {
    const url = new URL(this.opts.apiUrl);
    for (const [k, v] of Object.entries({ ...params, format: "json", formatversion: "2", maxlag: "5" })) {
      url.searchParams.set(k, v);
    }
    for (let attempt = 0; ; attempt++) {
      const wait = this.lastRequest + this.opts.delayMs - Date.now();
      if (wait > 0) await sleep(wait);
      this.lastRequest = Date.now();
      const res = await fetch(url, { headers: { "User-Agent": this.opts.userAgent } });
      const retryable = res.status === 429 || res.status >= 500;
      if (res.ok) {
        const body = await res.json();
        if (body.error?.code === "maxlag" && attempt < 5) {
          await sleep(5000 * (attempt + 1));
          continue;
        }
        if (body.error) throw new Error(`Wiki API error: ${body.error.code} ${body.error.info}`);
        return body;
      }
      if (!retryable || attempt >= 4) throw new Error(`Wiki API HTTP ${res.status} for ${url}`);
      await sleep(2000 * 2 ** attempt);
    }
  }

  async *query(params: Params): AsyncGenerator<Json> {
    let cont: Params = {};
    while (true) {
      const body = await this.get({ action: "query", ...params, ...cont });
      yield body;
      if (!body.continue) return;
      cont = body.continue;
    }
  }

  async getRightsInfo(): Promise<{ url: string; text: string }> {
    const body = await this.get({ action: "query", meta: "siteinfo", siprop: "rightsinfo" });
    return { url: body.query.rightsinfo.url ?? "", text: body.query.rightsinfo.text ?? "" };
  }

  async getCategoryTitles(category: string, depth: number, seen = new Set<string>()): Promise<string[]> {
    if (seen.has(category)) return [];
    seen.add(category);
    const titles: string[] = [];
    const subcats: string[] = [];
    for await (const body of this.query({
      list: "categorymembers",
      cmtitle: category,
      cmnamespace: "0|14",
      cmlimit: "max",
    })) {
      for (const m of body.query.categorymembers) {
        if (m.ns === 0) titles.push(m.title);
        else if (m.ns === 14) subcats.push(m.title);
      }
    }
    if (depth > 0) {
      for (const sub of subcats) titles.push(...(await this.getCategoryTitles(sub, depth - 1, seen)));
    }
    return titles;
  }

  async getPage(title: string): Promise<RawPage> {
    const page: RawPage = { title, extract: "", redirects: [], links: [], missing: false };
    for await (const body of this.query({
      titles: title,
      redirects: "1",
      prop: "extracts|redirects|links",
      explaintext: "1",
      exsectionformat: "wiki",
      rdnamespace: "0",
      rdlimit: "max",
      plnamespace: "0",
      pllimit: "max",
    })) {
      const p = body.query.pages[0];
      if (p.missing) page.missing = true;
      page.title = p.title;
      if (p.extract) page.extract = p.extract;
      for (const r of p.redirects ?? []) page.redirects.push(r.title);
      for (const l of p.links ?? []) page.links.push(l.title);
    }
    return page;
  }
}
