// Runs on Netlify before each deploy (see netlify.toml).
// Makes a copy of index.html for every page address (e.g. /country-quotes/index.html), each with its own
// title, description, share preview and canonical address, and with that page already showing.
// Google and link previews (WhatsApp, Facebook) then see the right page straight away, before any code runs.
// The page titles and descriptions come from PAGE_META in public/app.js, so there is only one place to edit them.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = "https://scottishcountryattitude.co.uk";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = join(root, "public");

// PAGE_ROUTES and PAGE_META are read from public/app.js (the tests check PAGE_ROUTES matches netlify/lib/seo.mjs)
export function pageRoutesFromApp(appSrc) {
  const m = /const PAGE_ROUTES = (\[[\s\S]*?\n\]);/.exec(appSrc);
  if (!m) throw new Error("PAGE_ROUTES not found in public/app.js");
  return (0, eval)(m[1]);
}
export function pageMetaFromApp(appSrc) {
  const m = /const PAGE_META = (\{[\s\S]*?\n\});/.exec(appSrc);
  if (!m) throw new Error("PAGE_META not found in public/app.js");
  return (0, eval)("(" + m[1] + ")");
}

const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function renderPage(html, route, meta) {
  const [title, desc] = meta[route.page] || meta.home;
  const url = SITE + route.path;
  const swap = (re, val, name) => {
    if (typeof re === "string" ? !html.includes(re) : !re.test(html)) throw new Error("index.html is missing " + name);
    html = html.replace(re, val);
  };
  swap(/<title>[\s\S]*?<\/title>/, `<title>${attr(title)}</title>`, "<title>");
  swap(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${attr(desc)}">`, "meta description");
  swap(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${attr(title)}">`, "og:title");
  swap(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${attr(desc)}">`, "og:description");
  swap(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`, "og:url");
  swap(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`, "canonical");
  // show this page's section instead of the home page
  html = html.replace('<section class="page active" id="page-home">', '<section class="page" id="page-home">');
  swap(`<section class="page" id="page-${route.page}">`, `<section class="page active" id="page-${route.page}">`, "section page-" + route.page);
  return html;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const html = readFileSync(join(pub, "index.html"), "utf8");
  const app = readFileSync(join(pub, "app.js"), "utf8");
  const meta = pageMetaFromApp(app);
  let n = 0;
  for (const r of pageRoutesFromApp(app)) {
    if (r.path === "/") continue;
    const dir = join(pub, r.path);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.html"), renderPage(html, r, meta));
    n++;
  }
  console.log(`prerender: wrote ${n} pages`);
}
