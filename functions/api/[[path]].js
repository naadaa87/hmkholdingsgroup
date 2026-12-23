import { getDb } from "../_lib/db.js";
import { Fail, json } from "../_lib/util.js";
import { housekeeping } from "../_lib/clean.js";
import { handle as pub } from "../_lib/public.js";
import { handle as admin } from "../_lib/admin.js";
export async function onRequest(ctx) {
  const { request: req, env } = ctx, url = new URL(req.url), path = url.pathname.replace(/^\/api/, "").replace(/\/+$/, "") || "/";
  try {
    const db = await getDb(env);
    if (path === "/health") return json({ db: !!db });
    if (!db) throw new Fail(503, "데이터베이스가 아직 연결되지 않았습니다.", "NO_DB");
    ctx.waitUntil(housekeeping(db).catch((e) => console.error(e && e.stack)));
    let body = {};
    if (req.method !== "GET") {
      /* 다른 사이트에서 보낸 요청은 받지 않는다 */
      if (req.headers.get("Origin") !== url.origin) throw new Fail(403, "허용되지 않은 요청입니다.");
      if (req.method !== "DELETE" && !(req.headers.get("Content-Type") || "").startsWith("application/json")) throw new Fail(415, "요청 형식이 맞지 않습니다.");
      const text = await req.text(); if (text.length > 100000) throw new Fail(413, "내용이 너무 깁니다.");
      try { body = JSON.parse(text || "{}"); } catch (e) { throw new Fail(400, "요청 형식이 맞지 않습니다."); }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Fail(400, "요청 형식이 맞지 않습니다.");
    }
    const c = { db, req, env, url, body, wait: (p) => ctx.waitUntil(p) };
    const res = path.startsWith("/admin/") ? await admin(path.slice(6), req.method, c) : await pub(path, req.method, c);
    return res || json({ error: "찾을 수 없는 주소입니다." }, 404);
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message, code: e.code }, e.status);
    console.error(e && e.stack); return json({ error: "처리 중 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요." }, 500);
  }
}
