import * as U from "./util.js";
/* 보관 기간이 지난 자료 정리 (하루 한 번, 그날 첫 요청 때) */
let cleaned = "";
export async function housekeeping(db) {
  const day = U.kstDay(), t = U.now();
  if (cleaned === day) return;
  cleaned = day;
  const r = await db.prepare("INSERT INTO meta (k,v) VALUES ('clean',?1) ON CONFLICT(k) DO UPDATE SET v=?1 WHERE v<>?1").bind(day).run();
  if (!r.meta.changes) return;
  const old = U.kstDay(t - 2 * U.DAY), year = t - 365 * U.DAY;
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at<?").bind(t), db.prepare("DELETE FROM tokens WHERE expires_at<?").bind(t),
    db.prepare("DELETE FROM throttle WHERE reset_at<?").bind(t), db.prepare("DELETE FROM visitors WHERE day<?").bind(old),
    db.prepare("DELETE FROM meta WHERE k LIKE 'vsalt:%' AND k<?").bind("vsalt:" + old),
    db.prepare("DELETE FROM notes WHERE inquiry_id IN (SELECT id FROM inquiries WHERE done_at<?)").bind(year),
    db.prepare("DELETE FROM inquiries WHERE done_at<?").bind(year),
  ]);
}
