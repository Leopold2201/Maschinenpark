// KWF-Rettungspunkte (Hessen-Forst u. a.) laden und für die Karte als JSON ablegen.
// Lizenz: CC BY-ND 4.0 – Punkte werden unverändert übernommen, Quellenvermerk in der App.
import { writeFileSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
const log = [];
mkdirSync("karte", { recursive: true });
const UA = { "User-Agent": "Mozilla/5.0 (Hof Teigeler Maschinenpark)" };
const holen = async (u, t = 120000) => { const r = await fetch(u, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(t) }); log.push(`${u} → HTTP ${r.status} ${r.headers.get("content-type")}`); if (!r.ok) throw new Error("HTTP " + r.status); return r; };
let links = [];
for (const seite of ["https://kwf2020.kwf-online.de/rettungspunkte-download/", "https://www.rettungspunkte-forst.de/"]) {
  try { const h = await (await holen(seite, 60000)).text();
    const l = [...h.matchAll(/href=["']([^"']+)["']/gi)].map(m => { try { return new URL(m[1].replace(/&amp;/g, "&"), seite).href } catch (_) { return "" } }).filter(Boolean)
      .filter(u => /\.(gpx|kml|kmz|zip)(\?|$)|seafile|dl=1|download/i.test(u) && !/\.pdf/i.test(u));
    log.push(`Links auf ${seite}:`, ...l.map(x => "  " + x), "  alle hrefs: " + [...h.matchAll(/href=["']([^"']+)["']/gi)].map(m => m[1]).filter(x => !/\.(css|js|png|jpg|svg|woff2?)(\?|$)/i.test(x)).slice(0, 120).join(" ")); links.push(...l);
  } catch (e) { log.push(`${seite}: ${e.message}`); }
}
links.push("https://rettungspunkte-forst.de/seafile/f/6befeebc18cc41aba9e3/?dl=1");
const rang = u => /gpx/i.test(u) ? 0 : /kml|kmz/i.test(u) ? 1 : /zip|seafile|dl=1/i.test(u) ? 2 : 3;
links = [...new Set(links)].sort((a, b) => rang(a) - rang(b));
mkdirSync("/tmp/rp", { recursive: true });
const punkte = new Map(); let version = "";
const lesen = (txt, name) => {
  let n = 0;
  const v = /v(?:ersion)?[ _]?(\d+[._]\d+)/i.exec(name); if (v && !version) version = v[1].replace("_", ".");
  // GPX
  for (const m of txt.matchAll(/<wpt\b([^>]*)>([\s\S]*?)<\/wpt>/gi)) {
    const lat = +(/lat="([\d.\-]+)"/.exec(m[1]) || [])[1], lon = +(/lon="([\d.\-]+)"/.exec(m[1]) || [])[1];
    const nm = ((/<name>([\s\S]*?)<\/name>/i.exec(m[2]) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
    const ds = ((/<desc>([\s\S]*?)<\/desc>/i.exec(m[2]) || [])[1] || (/<cmt>([\s\S]*?)<\/cmt>/i.exec(m[2]) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (lat && lon && nm) { punkte.set(nm, [lat, lon, nm, ds]); n++; }
  }
  // KML
  if (!n) for (const m of txt.matchAll(/<Placemark\b[\s\S]*?<\/Placemark>/gi)) {
    const nm = ((/<name>([\s\S]*?)<\/name>/i.exec(m[0]) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
    const c = /<coordinates>\s*([\d.\-]+),([\d.\-]+)/i.exec(m[0]); if (!c || !nm) continue;
    const ds = ((/<description>([\s\S]*?)<\/description>/i.exec(m[0]) || [])[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    punkte.set(nm, [+c[2], +c[1], nm, ds]); n++;
  }
  log.push(`  ${name}: ${n} Punkte`); return n;
};
for (const u of links) {
  try {
    const r = await holen(u); const buf = Buffer.from(await r.arrayBuffer());
    const cd = r.headers.get("content-disposition") || ""; const fn = (/filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(cd) || [])[1] || u.split("/").pop().split("?")[0] || "datei";
    log.push(`  Datei: ${fn} (${buf.length} Bytes)`);
    if (buf.slice(0, 2).toString() === "PK") {
      execSync("rm -rf /tmp/rp/x && mkdir -p /tmp/rp/x"); writeFileSync("/tmp/rp/a.zip", buf); execSync("cd /tmp/rp/x && unzip -oq ../a.zip");
      const alle = execSync("find /tmp/rp/x -type f").toString().trim().split("\n"); log.push("  Inhalt: " + alle.map(f => f.replace("/tmp/rp/x/", "")).slice(0, 30).join(", "));
      for (const f of alle.filter(f => /\.gpx$/i.test(f)).concat(alle.filter(f => /\.kml$/i.test(f)))) { if (lesen(readFileSync(f, "utf8"), f.split("/").pop() + " " + fn) && punkte.size > 1000) break; }
      for (const f of alle.filter(f => /\.zip$/i.test(f))) { execSync(`cd /tmp/rp/x && unzip -oq "${f}" -d "${f}_"`); for (const g of execSync(`find "${f}_" -name "*.gpx" -o -name "*.kml"`).toString().trim().split("\n").filter(Boolean)) if (lesen(readFileSync(g, "utf8"), g.split("/").pop()) && punkte.size > 1000) break; if (punkte.size > 1000) break; }
    } else lesen(buf.toString("utf8"), fn + " " + u);
    if (punkte.size > 1000) break;
  } catch (e) { log.push(`  Fehler: ${e.message}`); }
}
// Hessen + Rand (Rechteck um das Land)
const HE = p => p[0] > 49.35 && p[0] < 51.7 && p[1] > 7.7 && p[1] < 10.3;
const liste = [...punkte.values()].filter(HE).map(p => [+p[0].toFixed(5), +p[1].toFixed(5), p[2], p[3].slice(0, 160)]);
log.push("", `Gesamt ${punkte.size}, davon Hessen-Rechteck ${liste.length}, Version ${version || "?"}`, ...liste.slice(0, 5).map(p => "  " + JSON.stringify(p)));
writeFileSync("karte/rettung-log.txt", log.join("\n"));
if (liste.length < 100) process.exit(1);
writeFileSync("karte/rettungspunkte.json", JSON.stringify({ stand: new Date().toISOString().slice(0, 10), version, quelle: `© KWF-Rettungspunkte${version ? " v" + version : ""}, Datenurheber, www.rettungspunkte-forst.de`, lizenz: "CC BY-ND 4.0", p: liste }));
