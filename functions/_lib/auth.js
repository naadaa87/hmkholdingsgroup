import { Fail, now, DAY, randomToken, sha } from "./util.js";
const NAME = "__Host-hmk";
export const RANK = { member: 0, viewer: 1, manager: 2, owner: 3 };
export const isStaff = (u) => !!u && RANK[u.role] > 0;
const cookie = (v, age) => `${NAME}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const tokenOf = (req) => { const m = (req.headers.get("Cookie") || "").match(/(?:^|;\s*)__Host-hmk=([\w-]{20,})/); return m ? m[1] : ""; };
export async function currentUser(db, req) {
  const t = tokenOf(req); if (!t) return null;
  const id = await sha(t);
  const u = await db.prepare("SELECT u.*, s.id AS sid FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>? AND u.status='active'").bind(id, now()).first();
  return u || null;
}
export async function openSession(db, u) {
  const t = randomToken(), age = isStaff(u) ? DAY / 2 : 14 * DAY, n = now();
  await db.batch([
    db.prepare("INSERT INTO sessions (id,user_id,created_at,expires_at) VALUES (?,?,?,?)").bind(await sha(t), u.id, n, n + age),
    db.prepare("UPDATE users SET last_login_at=? WHERE id=?").bind(n, u.id),
  ]);
  return { "Set-Cookie": cookie(t, age / 1000) };
}
export async function closeSession(db, req) {
  const t = tokenOf(req); if (t) await db.prepare("DELETE FROM sessions WHERE id=?").bind(await sha(t)).run();
  return { "Set-Cookie": cookie("", 0) };
}
export const clearCookie = { "Set-Cookie": cookie("", 0) };
export function need(u, role) {
  if (!u) throw new Fail(401, "로그인이 필요합니다.");
  if (RANK[u.role] < RANK[role]) throw new Fail(403, "이 작업을 할 권한이 없습니다.");
  return u;
}
/* 비밀번호 설정 링크 (한 번만 쓸 수 있음). 새로 만들면 이전 링크는 무효가 된다 */
export async function issueToken(db, uid, hours) {
  const t = randomToken();
  await db.batch([
    db.prepare("DELETE FROM tokens WHERE user_id=?").bind(uid),
    db.prepare("INSERT INTO tokens (id,user_id,expires_at) VALUES (?,?,?)").bind(await sha(t), uid, now() + hours * 3600000),
  ]);
  return t;
}
export const audit = (db, u, action, target = "", detail = "") =>
  db.prepare("INSERT INTO audit (at,actor,action,target,detail) VALUES (?,?,?,?,?)").bind(now(), u.email || String(u), action, String(target), String(detail).slice(0, 300)).run();
