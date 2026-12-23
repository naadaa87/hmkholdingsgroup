const enc = new TextEncoder();
export const now = () => Date.now();
export const DAY = 86400000;
const KST = 9 * 3600000;
export const kstDay = (t = Date.now()) => new Date(t + KST).toISOString().slice(0, 10);
export const dayStart = (d) => Date.parse(d + "T00:00:00+09:00");
export const monthRange = (m) => {
  const [y, mo] = m.split("-").map(Number);
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  return [dayStart(m + "-01"), dayStart(next + "-01")];
};
export const isMonth = (m) => /^20\d\d-(0[1-9]|1[0-2])$/.test(m || "");
/* 접수 시각에서 2영업일이 지난 마감 시각 (토·일 제외) */
export function dueAt(t, days = 2) {
  let left = days;
  const wd = (x) => new Date(x + KST).getUTCDay();
  while (wd(t) === 0 || wd(t) === 6) t = dayStart(kstDay(t)) + DAY;
  while (left > 0) { t += DAY; if (wd(t) !== 0 && wd(t) !== 6) left--; }
  return t;
}
export class Fail extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }
export const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });
export const str = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const emailOf = (v) => {
  const e = str(v, 200).toLowerCase();
  return /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/.test(e) ? e : "";
};
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const randomToken = (n = 32) => b64(crypto.getRandomValues(new Uint8Array(n)));
export const sha = async (s) => b64(await crypto.subtle.digest("SHA-256", enc.encode(s)));
export async function sameText(a, b) {
  const [x, y] = await Promise.all([sha(a), sha(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
/* 비밀번호: PBKDF2-SHA256. 100,000회는 Cloudflare Workers가 허용하는 최대치 */
const ITER = 100000;
async function derive(pw, salt, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256));
}
export async function hashPw(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${ITER}$${b64(salt)}$${await derive(pw, salt, ITER)}`;
}
const DUMMY = `${ITER}$AAAAAAAAAAAAAAAAAAAAAA$x`;
export async function checkPw(pw, stored) {
  const [i, s, h] = (stored || DUMMY).split("$");
  return (await sameText(await derive(pw, unb64(s), Number(i)), h)) && !!stored;
}
export function pwRule(pw, admin) {
  const min = admin ? 10 : 8;
  if (typeof pw !== "string" || pw.length < min || pw.length > 128 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw))
    throw new Fail(400, `비밀번호는 영문과 숫자를 섞어 ${min}자 이상으로 정해 주세요.`);
}
/* 요청 횟수 제한 */
let salt = null;
async function ipSalt(db) {
  if (salt) return salt;
  await db.prepare("INSERT OR IGNORE INTO meta (k,v) VALUES ('salt',?)").bind(randomToken()).run();
  return (salt = (await db.prepare("SELECT v FROM meta WHERE k='salt'").first()).v);
}
export const ipOf = (req) => req.headers.get("CF-Connecting-IP") || "local";
export async function limit(db, name, id, max, minutes) {
  const k = name + ":" + (await sha((await ipSalt(db)) + id)).slice(0, 22), t = now();
  const r = await db.prepare(`INSERT INTO throttle (k,n,reset_at) VALUES (?1,1,?2)
    ON CONFLICT(k) DO UPDATE SET n=CASE WHEN reset_at<?3 THEN 1 ELSE n+1 END, reset_at=CASE WHEN reset_at<?3 THEN ?2 ELSE reset_at END RETURNING n`)
    .bind(k, t + minutes * 60000, t).first();
  if (r.n > max) throw new Fail(429, "요청이 많아 잠시 제한되었습니다. 조금 뒤에 다시 시도해 주세요.");
  return () => db.prepare("DELETE FROM throttle WHERE k=?").bind(k).run();
}
/* 방문자 구분값: 날마다 바뀌는 무작위 값과 섞어 만들고 이틀 뒤 지운다. 원래 IP는 저장하지 않는다 */
export async function visitorHash(db, req, day) {
  const k = "vsalt:" + day;
  await db.prepare("INSERT OR IGNORE INTO meta (k,v) VALUES (?,?)").bind(k, randomToken()).run();
  const s = (await db.prepare("SELECT v FROM meta WHERE k=?").bind(k).first()).v;
  return (await sha(s + ipOf(req) + (req.headers.get("User-Agent") || ""))).slice(0, 22);
}
/* 메일 (Resend). RESEND_API_KEY와 MAIL_FROM이 있을 때만 동작 */
export const mailOn = (env) => !!(env.RESEND_API_KEY && env.MAIL_FROM);
export async function mail(env, to, subject, text) {
  if (!mailOn(env) || !to) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }) });
    return r.ok;
  } catch (e) { return false; }
}
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const safeUrl = (u) => { const s = str(u, 500); return /^https:\/\/[^\s"'<>]+$/.test(s) || /^\/(?!\/)[^\s"'<>\\]*$/.test(s) ? s : ""; };
/* 글 본문: '## '는 소제목, '- '는 목록, 빈 줄은 문단 구분 */
export function bodyHtml(src) {
  const inline = (s) => esc(s).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener" style="text-decoration:underline">${u}</a>`);
  return String(src || "").replace(/\r/g, "").split(/\n{2,}/).map((b) => {
    b = b.trim(); if (!b) return "";
    let out = "", para = [], list = [];
    const flush = () => { if (para.length) out += `<p>${para.join("<br>")}</p>`; if (list.length) out += `<ul>${list.map((l) => `<li>${l}</li>`).join("")}</ul>`; para = []; list = []; };
    for (const l of b.split("\n")) {
      if (/^##\s+/.test(l)) { flush(); out += `<h2>${inline(l.replace(/^##\s+/, ""))}</h2>`; }
      else if (/^-\s+/.test(l)) { if (para.length) flush(); list.push(inline(l.replace(/^-\s+/, ""))); }
      else { if (list.length) flush(); para.push(inline(l)); }
    }
    flush(); return out;
  }).join("\n");
}
export function sourceOf(ref, utm, host) {
  const u = str(utm, 40).toLowerCase().replace(/[^a-z0-9가-힣_.-]/g, "");
  if (u) return "캠페인:" + u;
  let h = ""; try { h = new URL(ref).hostname; } catch (e) { return "직접 방문"; }
  if (h === host) return "직접 방문";
  const is = (...d) => d.some((x) => h === x || h.endsWith("." + x));
  if (is("chatgpt.com", "openai.com", "perplexity.ai", "claude.ai", "gemini.google.com")) return "AI 검색";
  if (is("naver.com")) return "네이버";
  if (/(^|\.)google\.[a-z.]+$/.test(h)) return "구글";
  if (is("daum.net", "kakao.com")) return "다음·카카오";
  if (is("bing.com")) return "빙";
  if (is("instagram.com", "facebook.com", "youtube.com", "t.co", "x.com", "threads.net", "threads.com")) return "SNS";
  if (is("hmkpartner.com", "hmkstorage.com", "kimjaedong.com", "orange1000.com", "orangeliveon.com", "storage-orange.co.kr", "orangemembership.com", "hmknplauction.pages.dev", "hmkinvestment.pages.dev")) return "그룹사 사이트";
  return "기타 사이트";
}
