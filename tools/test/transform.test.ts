import { test } from "node:test";
import assert from "node:assert/strict";
import { buildArticles, parseExtract, truncate } from "../src/transform.ts";
import { luaString, renderArticle } from "../src/lua.ts";
import type { RawPage } from "../src/wiki.ts";

const extract = [
  "Thrall is the former Warchief of the Horde.",
  "",
  "== Biography ==",
  "Born as Go'el.",
  "=== Early life ===",
  "Raised by humans.",
  "== References ==",
  "Ref text",
  "=== Sub of references ===",
  "Hidden",
  "== Legacy ==",
  "Still a shaman.",
].join("\n");

test("parseExtract splits summary and sections and skips listed sections with their subsections", () => {
  const r = parseExtract(extract, ["References"]);
  assert.equal(r.summary, "Thrall is the former Warchief of the Horde.");
  assert.deepEqual(
    r.sections.map((s) => [s.title, s.level, s.text]),
    [
      ["Biography", 2, "Born as Go'el."],
      ["Early life", 3, "Raised by humans."],
      ["Legacy", 2, "Still a shaman."],
    ],
  );
});

test("truncate cuts at a sentence end when possible", () => {
  assert.equal(truncate("One two three. Four five six seven.", 20), "One two three. ...");
  assert.equal(truncate("short", 20), "short");
});

test("buildArticles resolves links through redirects and drops disambiguation pages", () => {
  const pages: RawPage[] = [
    { title: "Thrall", extract, redirects: ["Go'el"], links: ["Durotan", "Unknown page"], missing: false },
    { title: "Durotan", extract: "Father of Go'el.", redirects: [], links: ["Go'el"], missing: false },
    { title: "Orc (disambiguation)", extract: "Orc may refer to:", redirects: [], links: [], missing: false },
  ];
  const a = buildArticles(pages, { maxChars: 6000, skipSections: ["References"] });
  assert.deepEqual(a.map((x) => x.title), ["Durotan", "Thrall"]);
  assert.deepEqual(a[0].links, [2]);
  assert.deepEqual(a[1].links, [1]);
  assert.deepEqual(a[1].aliases, ["Go'el"]);
});

test("luaString escapes quotes, backslashes, newlines and control characters", () => {
  assert.equal(luaString('a"b\\c\nd\u0001e'), '"a\\"b\\\\c\\nd\\001e"');
  assert.equal(luaString("Quel'Thalas é"), '"Quel\'Thalas é"');
});

test("renderArticle doubles the WoW escape character", () => {
  const out = renderArticle({ id: 1, title: "A|B", aliases: [], summary: "x", sections: [], links: [] });
  assert.match(out, /t="A\|\|B"/);
});
