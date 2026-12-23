import { getDb } from "../../_lib/db.js";
import { bodyHtml, esc, kstDay } from "../../_lib/util.js";
/* 관리자 페이지에서 쓴 소식을 검색엔진이 읽을 수 있는 완성된 페이지로 내보낸다 */
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url), base = await env.ASSETS.fetch(new URL("/news/view/", url));
  let p = null;
  try {
    const db = await getDb(env);
    if (db && /^\d+$/.test(params.id)) p = await db.prepare("SELECT * FROM posts WHERE id=? AND kind='news' AND status='published' AND published_at<=?").bind(Number(params.id), Date.now()).first();
  } catch (e) { console.error(e && e.stack); }
  if (!p) return new Response(base.body, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" } });
  const link = `https://www.hmkholdings.com/news/post/${p.id}`, day = kstDay(p.published_at), title = `${p.title} | HMK홀딩스그룹`, desc = p.summary || p.title;
  const attr = (n, v) => ({ element(e) { e.setAttribute(n, v); } });
  const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "NewsArticle", headline: p.title, description: desc, datePublished: day, dateModified: kstDay(p.updated_at), mainEntityOfPage: link,
    image: "https://www.hmkholdings.com/assets/og.jpg", author: { "@type": "Organization", name: "HMK홀딩스그룹" }, publisher: { "@type": "Organization", name: "HMK홀딩스그룹" } }).replace(/</g, "\\u003c");
  const out = new HTMLRewriter()
    .on("title", { element(e) { e.setInnerContent(title); } })
    .on('meta[name="robots"]', attr("content", "index, follow, max-image-preview:large"))
    .on('link[rel="canonical"]', attr("href", link)).on('meta[property="og:url"]', attr("content", link))
    .on('meta[name="description"]', attr("content", desc)).on('meta[property="og:description"]', attr("content", desc)).on('meta[name="twitter:description"]', attr("content", desc))
    .on('meta[property="og:title"]', attr("content", title)).on('meta[name="twitter:title"]', attr("content", title))
    .on("head", { element(e) { e.append(`<script type="application/ld+json">${ld}</script>`, { html: true }); } })
    .on("#post-title", { element(e) { e.setInnerContent(p.title); } })
    .on("#post-meta", { element(e) { e.setInnerContent(`${p.category} · ${day.replace(/-/g, ".")}`); } })
    .on("#post-lead", { element(e) { p.summary ? e.setInnerContent(p.summary) : e.remove(); } })
    .on("#post-body", { element(e) { e.setInnerContent(bodyHtml(p.body) + (p.link ? `<p><a class="btn btn-primary btn-sm" style="color:#fff" href="${esc(p.link)}">관련 링크 보기</a></p>` : ""), { html: true }); } })
    .transform(new Response(base.body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "X-Frame-Options": "SAMEORIGIN" } }));
  if (url.hostname.endsWith(".pages.dev")) out.headers.set("X-Robots-Tag", "noindex");
  return out;
}
