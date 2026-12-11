import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

import { PHRASES, translatePhrase } from "../src/i18n/phrases/index.ts";

const require = createRequire(import.meta.url);
const sfc = require("@vue/compiler-sfc");

const vueFiles: string[] = [];
(function walk(dir: string) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (full.endsWith(".vue")) vueFiles.push(full);
  }
})("src");

test("every literal passed to $tx/tx in a component has a Tagalog and Bisaya entry", () => {
  const missing: string[] = [];
  const call = /(?<![\w.])\$?tx\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")\s*[,)]/g;
  for (const file of vueFiles) {
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(call)) {
      const phrase = (match[1] ?? match[2])
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, "&")
        .replace(/\\(['"\\])/g, "$1");
      if (!Object.prototype.hasOwnProperty.call(PHRASES, phrase)) missing.push(`${file}: ${phrase}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("phrase entries keep their {placeholders} in both languages", () => {
  const holes = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [english, [fil, ceb]] of Object.entries(PHRASES)) {
    assert.ok(fil.trim() && ceb.trim(), `empty translation: ${english}`);
    assert.equal(holes(fil), holes(english), `Tagalog placeholders: ${english}`);
    assert.equal(holes(ceb), holes(english), `Bisaya placeholders: ${english}`);
  }
});

test("user-generated content passes through phrase translation unchanged", () => {
  assert.equal(translatePhrase("ceb", "My rice husk, 40 sacks"), "My rice husk, 40 sacks");
  assert.equal(translatePhrase("fil", "constructor"), "constructor");
  assert.equal(translatePhrase("en", "Save changes"), "Save changes");
  assert.notEqual(translatePhrase("fil", "Save changes"), "Save changes");
});

test("every component used in a template is imported or globally registered", () => {
  const globals = new Set(
    [...fs.readFileSync("src/components.d.ts", "utf8").matchAll(/^\s{4}(\w+): typeof/gm)].map((m) => m[1]),
  );
  // Vue built-ins, Vuetify (auto-imported) and the SVG <clipPath> element.
  const builtin = /^(Transition|TransitionGroup|KeepAlive|Teleport|Suspense|RouterLink|RouterView|Component|Template|Slot|ClipPath|V[A-Z]\w*)$/;
  const missing: string[] = [];
  for (const file of vueFiles) {
    const { descriptor } = sfc.parse(fs.readFileSync(file, "utf8"));
    if (!descriptor.template?.ast) continue;
    const script = `${descriptor.script?.content ?? ""}\n${descriptor.scriptSetup?.content ?? ""}`;
    const visit = (node: any) => {
      if (node.type === 1 && (/[A-Z]/.test(node.tag) || node.tag.includes("-"))) {
        const name = node.tag.split("-").map((s: string) => s[0].toUpperCase() + s.slice(1)).join("");
        if (!builtin.test(name) && !globals.has(name) && !new RegExp(`\\b${name}\\b`).test(script)) {
          missing.push(`${file}: <${node.tag}>`);
        }
      }
      (node.children ?? []).forEach(visit);
    };
    visit(descriptor.template.ast);
  }
  assert.deepEqual(missing, []);
});

test("Bisaya stock lines do not repeat the counter word", async () => {
  // Bisaya unit words already carry "ka", so no template may add its own before {unit}.
  const ceb = fs.readFileSync("src/i18n/locales/ceb.ts", "utf8");
  assert.doesNotMatch(ceb, /\bka \{unit\}/);
  assert.match(translatePhrase("ceb", "pieces"), /^ka /);
});
