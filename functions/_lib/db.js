/* D1 표 구성. 첫 요청 때 자동으로 만들어지므로 SQL을 직접 실행할 필요가 없습니다. */
const VERSION = "1";
const DDL = [
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT DEFAULT '', company TEXT DEFAULT '',
    kind TEXT DEFAULT '', interests TEXT DEFAULT '[]', role TEXT NOT NULL DEFAULT 'member', status TEXT NOT NULL DEFAULT 'active',
    password_hash TEXT, marketing INTEGER NOT NULL DEFAULT 0, marketing_at INTEGER, terms_at INTEGER, saved TEXT DEFAULT '[]',
    memo TEXT DEFAULT '', source TEXT DEFAULT '', created_at INTEGER NOT NULL, last_login_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_users_role ON users(role, created_at)`,
  `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS tokens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS inquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, type TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT DEFAULT '',
    fields TEXT DEFAULT '{}', body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', stage TEXT DEFAULT '', assignee_id TEXT,
    reply TEXT DEFAULT '', replied_at INTEGER, done_at INTEGER, source TEXT DEFAULT '', created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_inq_created ON inquiries(created_at)`,
  `CREATE INDEX IF NOT EXISTS ix_inq_status ON inquiries(status, created_at)`,
  `CREATE INDEX IF NOT EXISTS ix_inq_user ON inquiries(user_id)`,
  `CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, inquiry_id INTEGER NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_notes_inq ON notes(inquiry_id)`,
  `CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, category TEXT DEFAULT '', title TEXT NOT NULL, summary TEXT DEFAULT '', body TEXT DEFAULT '',
    link TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', published_at INTEGER, author TEXT DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_posts ON posts(kind, status, published_at)`,
  `CREATE TABLE IF NOT EXISTS pageviews (day TEXT NOT NULL, path TEXT NOT NULL, source TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, path, source))`,
  `CREATE TABLE IF NOT EXISTS visitors (day TEXT NOT NULL, vh TEXT NOT NULL, PRIMARY KEY(day, vh))`,
  `CREATE TABLE IF NOT EXISTS visits (day TEXT NOT NULL, source TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, source))`,
  `CREATE TABLE IF NOT EXISTS kpis (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, unit TEXT DEFAULT '', auto TEXT DEFAULT '', hint TEXT DEFAULT '', sort INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS kpi_values (kpi_id INTEGER NOT NULL, month TEXT NOT NULL, target REAL, actual REAL, note TEXT DEFAULT '', PRIMARY KEY(kpi_id, month))`,
  `CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT DEFAULT '', detail TEXT DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS throttle (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL)`,
];
const KPIS = [
  ["홈페이지 방문자", "명", "visitors", "하루 단위 순방문자의 월 합계"],
  ["회원가입", "명", "signups", "이달 가입한 회원 (탈퇴 회원은 빠집니다)"],
  ["문의 접수", "건", "inquiries", "스팸으로 분류한 문의는 빠집니다"],
  ["물건 제안 접수", "건", "proposals", "문의 유형이 '물건 제안'인 건"],
  ["문의 전환율", "%", "conversion", "문의 접수 ÷ 방문자"],
  ["2영업일 내 회신율", "%", "sla", "주말 제외, 공휴일은 반영하지 않습니다"],
  ["현장 실사", "건", "", "매입 검토 물건의 현장 확인 건수"],
  ["매입 확정", "건", "", "계약 또는 낙찰로 확정된 건수"],
  ["파트너 미팅", "건", "", "사업·투자·분야별 파트너 미팅"],
  ["공간 임대율", "%", "", "운영 중인 공간의 월말 기준 임대율"],
];
let ready = null;
export function getDb(env) {
  if (!env.DB) return Promise.resolve(null);
  if (!ready) ready = init(env.DB).catch((e) => { ready = null; throw e; });
  return ready.then(() => env.DB);
}
async function init(db) {
  try {
    const r = await db.prepare("SELECT v FROM meta WHERE k='schema'").first();
    if (r && r.v === VERSION) return;
  } catch (e) { /* 첫 실행: 표가 아직 없음 */ }
  await db.batch(DDL.map((s) => db.prepare(s)));
  /* 기본 KPI는 표가 비어 있을 때 한 번만 넣는다 */
  await db.batch([
    ...KPIS.map((k, i) => db.prepare(
      "INSERT INTO kpis (name,unit,auto,hint,sort) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM meta WHERE k='schema')").bind(...k, i + 1)),
    db.prepare("INSERT OR REPLACE INTO meta (k,v) VALUES ('schema',?)").bind(VERSION),
  ]);
}
