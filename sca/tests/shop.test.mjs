import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { priceLine, postageFor, DEFAULT_PRICES, DEFAULT_CATALOG, DEFAULT_GIFT_SETS, giftSetName, normalizeGiftSets } from "../netlify/lib/shop.mjs";

const ctx = { prices: DEFAULT_PRICES, catalog: DEFAULT_CATALOG };
const L = (s, extra = {}) => priceLine(s, { ...ctx, ...extra });

test("gift set list matches the website", () => {
  const src = fs.readFileSync("public/app.js", "utf8");
  const block = /const defaultGiftSets = (\[[\s\S]*?\n\]);/.exec(src)[1];
  const site = eval(block);
  assert.deepEqual(site, DEFAULT_GIFT_SETS);
});

test("standard gift sets: 9 + 5 + 2 + 1, each combination once", () => {
  const by = (n) => DEFAULT_GIFT_SETS.filter((g) => g.pieces.length === n).length;
  assert.deepEqual([by(2), by(3), by(4), by(5)], [9, 5, 2, 1]);
  const combos = DEFAULT_GIFT_SETS.map((g) => [...g.pieces].sort().join("+"));
  assert.equal(new Set(combos).size, combos.length);
  assert.equal(new Set(DEFAULT_GIFT_SETS.map((g) => g.id)).size, DEFAULT_GIFT_SETS.length);
});

test("gift set names are built from the pieces", () => {
  assert.equal(giftSetName(["cap", "mug"]), "Mug + Cap");
  assert.equal(giftSetName(["tee", "bag", "mug"]), "Mug, Bag + T-shirt");
  assert.equal(giftSetName(["mug", "bag", "cap", "tee", "hoodie"]), "Mug, Bag, Cap, T-shirt + Hoodie");
});

test("the owner's gift set list is checked", () => {
  const ok = normalizeGiftSets([{ id: "2-1", pieces: ["cap", "mug"] }, { pieces: ["bag", "tee", "hoodie"] }]);
  assert.deepEqual(ok[0], { id: "2-1", pieces: ["mug", "cap"] });
  assert.match(ok[1].id, /^[a-z0-9-]+$/);
  assert.notEqual(ok[0].id, ok[1].id);
  assert.throws(() => normalizeGiftSets([{ pieces: ["mug"] }]));                                   // too few
  assert.throws(() => normalizeGiftSets([{ pieces: ["mug", "mug"] }]));                            // same piece twice
  assert.throws(() => normalizeGiftSets([{ pieces: ["mug", "poster"] }]));                         // unknown piece
  assert.throws(() => normalizeGiftSets([{ pieces: ["mug", "cap"] }, { pieces: ["cap", "mug"] }])); // same combination twice
  assert.throws(() => normalizeGiftSets("nope"));
});

test("item prices come from the server table", () => {
  assert.equal(L({ k: "item", type: "mug", designId: "p1", size: "Large (15oz)" }).pence, 1500);
  assert.equal(L({ k: "item", type: "cap", designId: "p1", color: "Navy" }).pence, 2499);
  assert.equal(L({ k: "item", type: "tee", designId: "p1", style: "plain", size: "Large", color: "White", logo: true }).pence, 1000);
  assert.equal(L({ k: "item", type: "hoodie", designId: "p1", style: "imaged", size: "Small", color: "Black" }).pence, 3500);
});
test("tampering is rejected", () => {
  assert.throws(() => L({ k: "item", type: "mug", designId: "nope", size: "Large (15oz)" }));
  assert.throws(() => L({ k: "item", type: "hoodie", designId: "p1", style: "imaged", size: "Huge", color: "Black" }));
  assert.throws(() => L({ k: "item", type: "tee", designId: "p1", style: "free", size: "Large", color: "Black" }));
  assert.throws(() => L({ k: "gift", setId: "nope", collection: "pets", designId: "p1", pieces: {} }));
  assert.throws(() => L({ k: "gift", setId: "2-2", collection: "born", designId: "p1", pieces: { mug: { size: "Large (15oz)" } } })); // p1 is a pets design
  assert.throws(() => L({ k: "gift", setId: "2-2", collection: "elsewhere", designId: "p1", pieces: { mug: { size: "Large (15oz)" } } }));
  assert.throws(() => L({ k: "whatever", price: 0.01 }));
  assert.throws(() => L({ k: "bagcustom" }));                       // custom items need an uploaded image
  assert.throws(() => L({ k: "studio", product: "tee", size: "Small" }));
  // a price sent by the browser is ignored
  assert.equal(L({ k: "item", type: "mug", designId: "p1", size: "Standard (11oz)", price: 0.01 }).pence, 1000);
});
test("bags, studio and gift sets", () => {
  assert.equal(L({ k: "bag", designId: "p1" }).pence, 1899);
  assert.equal(L({ k: "bagcustom", uploadId: "a".repeat(32) }).pence, 1899);
  assert.equal(L({ k: "studio", product: "hoodie", size: "Medium", logo: true, uploadId: "b".repeat(32) }).pence, 3500);
  assert.equal(L({ k: "studio", product: "cowboy", uploadId: "c".repeat(32) }).pence, 2499);
  const g = L({ k: "gift", setId: "2-4", collection: "pets", designId: "p1", pieces: { mug: { size: "Standard (11oz)" }, hoodie: { style: "plain", size: "Large", color: "Grey" } } });
  assert.equal(g.pence, 1000 + 2000); assert.ok(g.hoodie); assert.equal(g.pieces, 2);
  assert.equal(g.name, "Mug + Hoodie gift set (Sassy Scottie)");
});
test("gift sets with a bag, and the full set", () => {
  const mugBag = L({ k: "gift", setId: "2-2", collection: "pets", designId: "p2", pieces: { mug: { size: "Large (15oz)" }, bag: {} } });
  assert.equal(mugBag.pence, 1500 + 1599); assert.ok(!mugBag.hoodie); assert.match(mugBag.description, /Bag/);
  const full = L({ k: "gift", setId: "5-1", collection: "pets", designId: "p1", pieces: {
    mug: { size: "Standard (11oz)" }, bag: {}, cap: { color: "Navy" },
    tee: { style: "imaged", size: "Medium", color: "White" }, hoodie: { style: "imaged", size: "Medium", color: "Black" } } });
  assert.equal(full.pence, 1000 + 1599 + 2499 + 1500 + 3500); assert.equal(full.pieces, 5); assert.ok(full.hoodie);
  assert.throws(() => L({ k: "gift", setId: "2-2", collection: "pets", designId: "p1", pieces: { bag: {} } })); // mug size missing
  // a price sent by the browser is ignored
  assert.equal(L({ k: "gift", setId: "2-2", collection: "pets", designId: "p1", price: 0.01, pieces: { mug: { size: "Standard (11oz)" }, bag: {} } }).pence, 1000 + 1599);
});
test("a gift set the owner has removed cannot be bought", () => {
  const custom = normalizeGiftSets([{ id: "only-one", pieces: ["mug", "bag"] }]);
  assert.equal(L({ k: "gift", setId: "only-one", collection: "pets", designId: "p1", pieces: { mug: { size: "Standard (11oz)" } } }, { giftSets: custom }).pence, 1000 + 1599);
  assert.throws(() => L({ k: "gift", setId: "2-1", collection: "pets", designId: "p1", pieces: { mug: { size: "Standard (11oz)" }, cap: { color: "Navy" } } }, { giftSets: custom }));
});
test("postage rules", () => {
  const mug = L({ k: "item", type: "mug", designId: "p1", size: "Standard (11oz)" });
  const hoodie = L({ k: "item", type: "hoodie", designId: "p1", style: "imaged", size: "Small", color: "Black" });
  assert.equal(postageFor([mug]).postage, 495);
  assert.equal(postageFor([mug, mug]).postage, 495);
  assert.equal(postageFor([mug, mug, mug]).postage, 695);        // 3+ items
  assert.equal(postageFor([hoodie]).postage, 695);               // any hoodie
  assert.equal(postageFor([hoodie, hoodie, hoodie]).postage, 0); // £105 -> free
  assert.equal(postageFor([{ pence: 7999, pieces: 1 }]).postage, 495);
  assert.equal(postageFor([{ pence: 8000, pieces: 1 }]).postage, 0);
});

/* ---------- new: Sarcastic Quotes, Military, custom requests, collection ---------- */
import { customItemPrice, milesBetween, COLLECTIONS, GIFT_COLLECTIONS, DEFAULT_CATALOG as DC2, priceLine as pl2, DEFAULT_PRICES as DP2 } from "../netlify/lib/shop.mjs";

test("Sarcastic Quotes (daily) and Military pages can be ordered from and have gift sets", () => {
  assert.ok(COLLECTIONS.includes("daily") && COLLECTIONS.includes("military"));
  assert.ok(GIFT_COLLECTIONS.includes("daily") && GIFT_COLLECTIONS.includes("military"));
  const catalog = { ...structuredClone(DC2), military: [{ id: "m1", name: "Badge", price: 18 }] };
  const line = pl2({ k: "item", type: "mug", designId: "m1", size: "Large (15oz)" }, { prices: DP2, catalog });
  assert.equal(line.pence, 1500);
});

test("custom request items are priced on the server", () => {
  assert.equal(customItemPrice({ product: "tee", size: "Medium", color: "Navy" }, DP2).pence, 1500);
  assert.equal(customItemPrice({ product: "hoodie", size: "Large", color: "Grey" }, DP2).pence, 3500);
  assert.equal(customItemPrice({ product: "cap", color: "Black" }, DP2).pence, 2499);
  assert.equal(customItemPrice({ product: "mug", size: "Standard (11oz)" }, DP2).pence, 1000);
  assert.equal(customItemPrice({ product: "bag" }, DP2).pence, 1899);
  assert.throws(() => customItemPrice({ product: "tee", size: "Medium" }, DP2), /colour/i);
  assert.throws(() => customItemPrice({ product: "tee", size: "Huge", color: "Navy" }, DP2), /size/i);
  assert.throws(() => customItemPrice({ product: "cowboy" }, DP2));
});

test("collection distance", () => {
  const m = milesBetween({ lat: 56.0, lon: -3.78 }, { lat: 55.86, lon: -4.25 });
  assert.ok(m > 18 && m < 24, String(m));
});

/* ---------- Google set-up ---------- */
import { PAGE_ROUTES, sitemapXml, feedXml } from "../netlify/lib/seo.mjs";
import { POSTAGE } from "../netlify/lib/shop.mjs";

test("page addresses match the website and the Netlify redirects", () => {
  const src = fs.readFileSync("public/app.js", "utf8");
  const site = eval(/const PAGE_ROUTES = (\[[\s\S]*?\n\]);/.exec(src)[1]);
  assert.deepEqual(site, PAGE_ROUTES);
  const html = fs.readFileSync("public/index.html", "utf8");
  const toml = fs.readFileSync("netlify.toml", "utf8");
  for (const r of PAGE_ROUTES) {
    assert.ok(html.includes(`id="page-${r.page}"`), r.page + " section exists");
    if (r.path !== "/") assert.ok(toml.includes(`from = "${r.path}"`), r.path + " redirect exists");
  }
});

// Just one design with a picture, plus the pets designs that have none (built-in designs left out).
const sample = { pets: DEFAULT_CATALOG.pets.filter((d) => !d.img), quotes: [{ id: "q1", name: "Boots & Beer", desc: "Cowboy boots", price: 15, img: "/api/img/q1" }] };

test("sitemap lists every page and the design images", () => {
  const xml = sitemapXml(sample, "2026-12-02");
  for (const r of PAGE_ROUTES) assert.ok(xml.includes(`<loc>https://scottishcountryattitude.co.uk${r.path}</loc>`));
  assert.ok(xml.includes("<image:loc>https://scottishcountryattitude.co.uk/api/img/q1</image:loc>"));
});

test("merchant feed lists each design as tee, hoodie, mug and cap at the real prices", () => {
  const xml = feedXml(sample, DEFAULT_PRICES, POSTAGE);
  assert.equal((xml.match(/<item>/g) || []).length, 4);
  assert.ok(xml.includes("<g:id>q1-tee</g:id>") && xml.includes(`<g:price>${DEFAULT_PRICES.teeImaged.toFixed(2)} GBP</g:price>`));
  assert.ok(xml.includes(`<g:price>${DEFAULT_PRICES.hoodieImaged.toFixed(2)} GBP</g:price>`));
  assert.ok(xml.includes("<title>Boots &amp; Beer T-shirt</title>"));
  assert.ok(xml.includes("<link>https://scottishcountryattitude.co.uk/country-quotes?design=q1</link>"));
  assert.ok(!xml.includes("p1-tee"), "designs without an image are left out");
});

test("the full feed includes the built-in designs with their descriptions", () => {
  const xml = feedXml(DEFAULT_CATALOG, DEFAULT_PRICES, POSTAGE);
  assert.ok(xml.includes("<g:id>sca-they-came-for-the-coos-tee</g:id>"));
  assert.ok(xml.includes("<link>https://scottishcountryattitude.co.uk/scottish-outdoors?design=sca-glen-etive-hikers-badge</link>"));
});

test("built-in designs: every picture exists, ids are unique, and each has a description for Google", async () => {
  const { BUILT_IN_DESIGNS } = await import("../netlify/lib/designs.mjs");
  const all = Object.values(BUILT_IN_DESIGNS).flat();
  assert.ok(all.length > 0);
  assert.equal(new Set(all.map((d) => d.id)).size, all.length);
  for (const d of all) {
    assert.ok(fs.existsSync("public" + d.img), d.img);
    assert.ok(d.name && d.desc && d.desc.length > 20, d.id);
  }
});

test("saved designs come first, new built-in designs are added, deleted ones stay deleted", async () => {
  const { mergeCatalog, isBuiltInDesign } = await import("../netlify/lib/shop.mjs");
  const { BUILT_IN_DESIGNS } = await import("../netlify/lib/designs.mjs");
  const first = BUILT_IN_DESIGNS.ufo[0], second = BUILT_IN_DESIGNS.ufo[1];
  const mine = { id: "own123", name: "My upload", price: 18.99, img: "/api/img/own123" };
  const m = mergeCatalog({ ufo: [mine], hiddenBuiltIns: [second.id] });
  assert.equal(m.ufo[0].id, "own123");
  assert.ok(m.ufo.some((d) => d.id === first.id));
  assert.ok(!m.ufo.some((d) => d.id === second.id));
  assert.ok(isBuiltInDesign(first.id) && !isBuiltInDesign("own123"));
  assert.equal(mergeCatalog({}).outdoors.length, BUILT_IN_DESIGNS.outdoors.length);
});

test("every shop page is wired up in the site, the sitemap and the redirects", () => {
  const app = fs.readFileSync("public/app.js", "utf8"), html = fs.readFileSync("public/index.html", "utf8");
  const toml = fs.readFileSync("netlify.toml", "utf8");
  for (const k of ["quotes", "born", "pets", "daily", "military", "ufo", "outdoors", "beasties"]) {
    assert.ok(html.includes(`id="${k}Grid"`), k + " grid");
    assert.ok(app.includes(`'${k}'`), k + " in app.js");
  }
  assert.ok(toml.includes('from = "/scottish-outdoors"'));
});

/* ---------- SEO: each page address gets its own title, description and canonical before any code runs ---------- */
import { renderPage, pageMetaFromApp, pageRoutesFromApp } from "../scripts/prerender.mjs";

test("every page address gets its own title, description, canonical and visible section", () => {
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  const meta = pageMetaFromApp(app);
  const routes = pageRoutesFromApp(app);
  assert.deepEqual(routes, PAGE_ROUTES);
  for (const r of routes) {
    assert.ok(meta[r.page], "PAGE_META has " + r.page);
    if (r.path === "/") continue;
    const out = renderPage(html, r, meta);
    const url = "https://scottishcountryattitude.co.uk" + r.path;
    assert.ok(out.includes(`<link rel="canonical" href="${url}">`), r.path + " canonical");
    assert.ok(out.includes(`<meta property="og:url" content="${url}">`), r.path + " og:url");
    const title = /<title>([^<]*)<\/title>/.exec(out)[1];
    assert.ok(title.startsWith(meta[r.page][0].replace(/&/g, "&amp;").slice(0, 20)), r.path + " title");
    assert.ok(out.includes(`<section class="page active" id="page-${r.page}">`), r.path + " shows its own section");
    assert.equal((out.match(/class="page active"/g) || []).length, 1, r.path + " shows only one section");
  }
});

test("link previews use a 1200x630 JPEG and the build makes the page copies", () => {
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.ok(html.includes('content="https://scottishcountryattitude.co.uk/images/og-share.jpg"'));
  const toml = fs.readFileSync(new URL("../netlify.toml", import.meta.url), "utf8");
  assert.ok(toml.includes('command = "node scripts/prerender.mjs"'));
});

test("cartoons page: the clip and every picture exist, and videos are never kept by the service worker", () => {
  const pub = new URL("../public/", import.meta.url);
  const html = fs.readFileSync(new URL("index.html", pub), "utf8");
  const sec = html.split('id="page-cartoons"')[1].split("</section>")[0];
  const files = [...sec.matchAll(/(?:src|poster)="\/([^"]+)"/g)].map((m) => m[1]);
  assert.ok(files.length >= 6);
  for (const f of files) assert.ok(fs.existsSync(new URL(f, pub)), f + " exists");
  assert.ok(fs.readFileSync(new URL("sw.js", pub), "utf8").includes("endsWith('.mp4')) return"));
});
