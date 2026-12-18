import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import sharp from "sharp";
import { dataDir } from "./storage.mjs";

const userAgent = "ShelfArchive/1.0 (personal collection; https://polka.onlyus.site)";
function publicIpv4(address) {
  const [a,b,c] = address.split(".").map(Number);
  return a > 0 && a < 224 && a !== 10 && a !== 127 &&
    !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113);
}

// Pin the resolved address for each request and redirect, including user-supplied links.
async function publicGet(value, maxBytes, redirects = 3) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || (url.port && url.port !== (url.protocol === "https:" ? "443" : "80"))) throw new Error("Unsupported URL");
  const { address } = await lookup(url.hostname, { family: 4 });
  if (!publicIpv4(address)) throw new Error("Non-public address");
  const client = url.protocol === "https:" ? https : http;
  const response = await new Promise((resolve, reject) => {
    const req = client.get(url, { family: 4, autoSelectFamily: false, lookup: (_host, _options, callback) => callback(null, address, 4), headers: { "User-Agent": userAgent, "Accept-Encoding": "identity" }, signal: AbortSignal.timeout(9000) }, resolve);
    req.on("error", reject);
  });
  const status = response.statusCode || 0;
  if (status >= 300 && status < 400 && response.headers.location) {
    response.resume();
    if (!redirects) throw new Error("Too many redirects");
    return publicGet(new URL(response.headers.location, url).href, maxBytes, redirects - 1);
  }
  if (status !== 200 || Number(response.headers["content-length"] || 0) > maxBytes) {
    response.destroy();
    throw new Error("Response unavailable");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response) {
    size += chunk.length;
    if (size > maxBytes) { response.destroy(); throw new Error("Response too large"); }
    chunks.push(chunk);
  }
  return { bytes: Buffer.concat(chunks), url: url.href, contentType: response.headers["content-type"] || "" };
}

async function json(url) {
  const response = await publicGet(url, 1024 * 1024);
  return JSON.parse(response.bytes.toString("utf8"));
}

function cleanTitle(value) {
  return value.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function matches(query, candidate) {
  const q = cleanTitle(query);
  const c = cleanTitle(candidate);
  return q.length > 1 && (q === c || c.startsWith(q + " ") || q.startsWith(c + " "));
}

function imageMatch(query, value) {
  const normalize = word => word === "mobile" ? "laptop" : word;
  const tokens = cleanTitle(query).split(" ").map(normalize).filter(word => word.length > 1 && !["nvidia","geforce","amd","intel","gpu","graphics","card","the"].includes(word));
  const candidate = new Set(cleanTitle(value.replace(/^File:/i, "")).split(" ").map(normalize));
  if (!tokens.length) return false;
  const modifiers = ["ti","super","laptop","mobile","xt","xtx","pro","ultra","max"];
  if (tokens.some(word => (/\d/.test(word) || modifiers.includes(word)) && !candidate.has(word))) return false;
  if (["ti","super","laptop","mobile","xtx"].some(word => candidate.has(word) && !tokens.includes(word))) return false;
  return tokens.filter(word => candidate.has(word)).length >= Math.ceil(tokens.length * 0.75);
}

async function linkedCover(original) {
  const response = await publicGet(original, 2 * 1024 * 1024);
  if (response.contentType.startsWith("image/")) return response.url;
  if (!response.contentType.includes("html")) return null;
  const html = response.bytes.toString("utf8");
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].map(match => [match[1].toLowerCase(), match[2] ?? match[3] ?? match[4]]));
    if (["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"].includes((attrs.property || attrs.name || "").toLowerCase()) && attrs.content) {
      return new URL(attrs.content.replace(/&amp;/g, "&"), response.url).href;
    }
  }
  return null;
}

function coverTitles(query, title) {
  const parenthetical = [...title.matchAll(/\(([^)]+)\)/g)].map(match => match[1]).filter(value => /[a-z]/i.test(value));
  const quoted = title.match(/«([^»]+)»|"([^"]+)"/);
  const primary = title.split(/\s+[—–]\s+/)[0].trim();
  return [...new Set([query, ...parenthetical, quoted?.[1] || quoted?.[2], primary].filter(Boolean).map(value => value.trim().slice(0,180)))].slice(0, 3);
}
async function bookCover(query) {
  const url = new URL("https://openlibrary.org/search.json");
  url.search = new URLSearchParams({ title: query, fields: "title,cover_i", limit: "5" });
  const result = await json(url.href);
  const book = result.docs?.find(item => item.cover_i && matches(query, item.title));
  return book ? "https://covers.openlibrary.org/b/id/" + book.cover_i + "-L.jpg?default=false" : null;
}

async function wikiCover(query, category) {
  const languages = /[а-яё]/i.test(query) ? ["ru","en"] : ["en","ru"];
  for (const lang of languages) {
    try {
      const url = new URL("https://" + lang + ".wikipedia.org/w/api.php");
      const hints = { "Кино": lang === "en" ? "film" : "фильм", "Игры": lang === "en" ? "video game" : "игра", "Музыка": lang === "en" ? "album song" : "альбом песня" };
      url.search = new URLSearchParams({ action:"query", format:"json", formatversion:"2", generator:"search", gsrsearch: query + (hints[category] ? " " + hints[category] : ""), gsrlimit:"5", gsrnamespace:"0", prop:"pageimages", piprop:"thumbnail", pithumbsize:"700", pilicense:"any" });
      const result = await json(url.href);
      const pages = (result.query?.pages || []).sort((a,b) => a.index - b.index);
      const page = pages.find(item => item.thumbnail?.source && matches(query, item.title));
      if (page) return page.thumbnail.source;
    } catch { /* try another language */ }
  }
  return null;
}

async function commonsCover(query) {
  const base = { action:"query", format:"json", formatversion:"2", prop:"imageinfo", iiprop:"url|mime", iiurlwidth:"800" };
  const searches = [
    { generator:"categorymembers", gcmtitle:"Category:" + query, gcmtype:"file", gcmlimit:"8" },
    { generator:"search", gsrsearch:query, gsrnamespace:"6", gsrlimit:"8" },
  ];
  for (const search of searches) {
    try {
      const url = new URL("https://commons.wikimedia.org/w/api.php");
      url.search = new URLSearchParams({...base,...search});
      const result = await json(url.href);
      const pages = (result.query?.pages || []).sort((a,b) => (a.index || 0) - (b.index || 0));
      const match = pages.find(page => imageMatch(query,page.title) && page.imageinfo?.[0]?.mime?.startsWith("image/"));
      if (match) return match.imageinfo[0].thumburl || match.imageinfo[0].url;
    } catch {}
  }
  return null;
}

export async function collectCover(card, query = "", researchUrls = []) {
  if (card.image_type || card.category === "Заметки") return null;
  const candidates = [];
  const original = card.original.trim();
  if (/^https?:\/\/[^\s]+$/i.test(original)) {
    try { candidates.push(await linkedCover(original)); } catch {}
  }
  const titles = coverTitles(query, card.title);
  if (card.category === "Книги") {
    for (const title of titles) {
      try {
        const cover = await bookCover(title);
        if (cover) { candidates.push(cover); break; }
      } catch {}
    }
  }
  if (!candidates.some(Boolean) && !["Статьи","Заметки","Другое","Находка"].includes(card.category)) {
    for (const title of titles.filter(value => !/^https?:/i.test(value))) {
      const cover = await wikiCover(title, card.category);
      if (cover) { candidates.push(cover); break; }
    }
  }
  if (!candidates.some(Boolean) && !["Статьи","Заметки","Другое","Находка"].includes(card.category)) {
    for (const title of titles.filter(value => !/^https?:/i.test(value))) {
      const cover = await commonsCover(title);
      if (cover) { candidates.push(cover); break; }
    }
  }
  const relevant = researchUrls.filter(value => {
    try { return titles.some(title => imageMatch(title, decodeURIComponent(new URL(value).pathname))); }
    catch { return false; }
  });
  const fallbackPages = [...new Set(relevant)].slice(0, 3);
  for (const candidate of candidates.filter(Boolean).concat(fallbackPages.map(url => ({page:url})))) {
    try {
      const imageUrl = typeof candidate === "string" ? candidate : await linkedCover(candidate.page);
      if (!imageUrl || /placeholder|default[-_]?image|no[-_]?image/i.test(imageUrl)) continue;
      const { bytes, url, contentType } = await publicGet(imageUrl, 8 * 1024 * 1024);
      if (!contentType.startsWith("image/")) continue;
      const image = sharp(bytes, { limitInputPixels: 25000000 });
      const metadata = await image.metadata();
      if (!["jpeg","png","webp","gif","avif"].includes(metadata.format) || metadata.width < 120 || metadata.height < 120) continue;
      const data = await image.rotate().resize({ width: 900, height: 1100, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      const directory = join(dataDir, "covers");
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const temp = join(directory, randomUUID());
      await writeFile(temp, data, { mode: 0o600, flag:"wx" });
      try { await rename(temp, join(directory, card.id)); } finally { await unlink(temp).catch(() => {}); }
      return { type: "image/webp", url };
    } catch { /* skip failed or unsupported cover */ }
  }
  return null;
}
