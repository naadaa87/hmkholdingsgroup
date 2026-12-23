import { getDb } from "./_lib/db.js";
import { kstDay } from "./_lib/util.js";
export async function onRequestGet({ env }) {
  let rows = [];
  try { const db = await getDb(env); if (db) rows = (await db.prepare("SELECT id,updated_at FROM posts WHERE kind='news' AND status='published' AND published_at<=? ORDER BY id DESC LIMIT 1000").bind(Date.now()).all()).results; } catch (e) { console.error(e && e.stack); }
  /* 글이 아직 없을 때는 뉴스 목록만 알린다 (빈 사이트맵은 오류로 처리됨) */
  const urls = rows.length ? rows.map((r) => `<url><loc>https://www.hmkholdings.com/news/post/${r.id}</loc><lastmod>${kstDay(r.updated_at)}</lastmod></url>`) : ["<url><loc>https://www.hmkholdings.com/news/</loc></url>"];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=600" } });
}
