const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = (name) =>
  fs.readFileSync(path.join(__dirname, "../client", name), "utf8");
const product = source("fixproof.html");
const app = "https://fixproof.veyrionstudios.com";
const canonical = "https://veyrionstudios.com/fixproof";

test("FixProof is reachable through the studio, projects, menus and sitemap", () => {
  for (const page of ["index.html", "case-studies.html"]) {
    assert.match(source(page), /href="fixproof\.html"/);
    assert.ok(source(page).includes('href="' + app + '/"'));
  }
  for (const js of ["app.js", "atlas.js"]) {
    assert.match(source(js), /['"]FixProof['"],\s*['"]fixproof\.html['"]/);
  }
  assert.ok(source("site-themes.js").includes('["FixProof","/fixproof"]'));
  assert.ok(product.includes('rel="canonical" href="' + canonical + '"'));
  assert.ok(source("sitemap.xml").includes("<loc>" + canonical + "</loc>"));
});

test("The five problem groups link directly to sixteen distinct guides", () => {
  const groups = product.split('class="fp-guides"')[1].split("</section>")[0];
  const lists = [...groups.matchAll(/<details>([\s\S]*?)<\/details>/g)];
  assert.equal(lists.length, 5);
  const links = lists.flatMap(([, body]) => {
    const urls = [...body.matchAll(/href="([^"]+)"/g)].map(
      ([, href]) => new URL(href),
    );
    assert.ok(urls.length);
    for (const url of urls) {
      assert.equal(url.origin, app);
      assert.match(url.pathname, /^\/guides\/[a-z0-9-]+$/);
    }
    return urls.map((url) => url.pathname);
  });
  assert.equal(links.length, 16);
  assert.equal(new Set(links).size, links.length);
});

test("The preview explains installation and points to the app for accounts and downloads", () => {
  assert.match(product, /unsigned preview/i);
  assert.match(product, /Windows cannot verify the publisher/);
  assert.match(product, /sign in separately/i);
  for (const route of [
    "",
    "codes",
    "signin",
    "troubleshoot",
    "pricing",
    "download",
  ]) {
    assert.ok(
      product.includes('href="' + app + "/" + route + '"'),
      route || "home",
    );
  }
  assert.doesNotMatch(product, /href="[^"]+\.(exe|msi|zip)"/i);
});
