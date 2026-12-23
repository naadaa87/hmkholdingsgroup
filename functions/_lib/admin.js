import * as U from "./util.js";
import * as A from "./auth.js";
import { TYPES, view, removeUser } from "./public.js";
const { Fail, json, str, now, DAY } = U;
export const STATUS = { new: "신규", progress: "검토 중", replied: "회신 완료", hold: "보류", closed: "종결", spam: "스팸" };
export const STAGE = { received: "접수", docs: "서류 검토", site: "현장 실사", nego: "조건 협의", won: "매입 확정", lost: "검토 종료" };
const DONE = ["replied", "closed", "spam"], ROLES = ["viewer", "manager", "owner"], CATS = ["그룹 뉴스", "프로젝트", "시장 인사이트"];
const PAGE = 30;
const like = (q) => "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
const csvCell = (v) => { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
const csv = (name, head, rows) => new Response("\ufeff" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n"), {
  headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-${U.kstDay()}.csv"`, "Cache-Control": "no-store" } });
const kst = (t) => (t ? new Date(t + 9 * 3600000).toISOString().slice(0, 16).replace("T", " ") : "");
const num = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

async function slaOf(db, from, to) {
  const r = await db.prepare("SELECT created_at,replied_at,status FROM inquiries WHERE created_at>=? AND created_at<? AND status<>'spam'").bind(from, to).all();
  let ok = 0, all = 0; const t = now();
  for (const x of r.results) {
    const due = U.dueAt(x.created_at);
    if (x.replied_at) { all++; if (x.replied_at <= due) ok++; } else if (due < t && x.status !== "closed") all++;
  }
  return all ? Math.round((ok / all) * 1000) / 10 : null;
}
async function autoValues(db, m) {
  const [from, to] = U.monthRange(m);
  const [v, s, i] = await db.batch([
    db.prepare("SELECT COALESCE(SUM(n),0) n FROM visits WHERE day LIKE ?").bind(m + "-%"),
    db.prepare("SELECT COUNT(*) n FROM users WHERE role='member' AND created_at>=? AND created_at<?").bind(from, to),
    db.prepare("SELECT COUNT(*) n, COALESCE(SUM(type='proposal'),0) p FROM inquiries WHERE status<>'spam' AND created_at>=? AND created_at<?").bind(from, to),
  ]);
  const visitors = v.results[0].n, inq = i.results[0].n;
  return { visitors, signups: s.results[0].n, inquiries: inq, proposals: i.results[0].p, conversion: visitors ? Math.round((inq / visitors) * 1000) / 10 : null, sla: await slaOf(db, from, to) };
}
const prevMonth = (m, k = 1) => { let [y, mo] = m.split("-").map(Number); mo -= k; while (mo < 1) { mo += 12; y--; } return `${y}-${String(mo).padStart(2, "0")}`; };

export async function handle(path, method, c) {
  const { db, req, env, url, body: b } = c, q = url.searchParams, ip = U.ipOf(req);
  const is = (m, p) => method === m && path === p;
  const at = (m, re) => (method === m ? path.match(re) : null);
  const owners = () => db.prepare("SELECT COUNT(*) n FROM users WHERE role='owner' AND status='active' AND password_hash IS NOT NULL").first();

  /* 처음 설정과 복구: Cloudflare에 등록한 ADMIN_SETUP_KEY를 아는 사람만 가능 */
  if (is("GET", "/state")) {
    const me = await A.currentUser(db, req);
    return json({ needSetup: (await owners()).n === 0, keyReady: str(env.ADMIN_SETUP_KEY).length >= 16, user: A.isStaff(me) ? view(me) : null, member: !!me && !A.isStaff(me) });
  }
  if (is("POST", "/setup")) {
    await U.limit(db, "setup", ip, 6, 60);
    const key = str(env.ADMIN_SETUP_KEY); if (key.length < 16) throw new Fail(400, "Cloudflare에 ADMIN_SETUP_KEY(16자 이상)를 먼저 등록해 주세요.");
    if (!(await U.sameText(str(b.key), key))) throw new Fail(403, "설정 키가 맞지 않습니다.");
    const email = U.emailOf(b.email); if (!email) throw new Fail(400, "이메일 주소를 다시 확인해 주세요.");
    U.pwRule(b.password, true);
    const first = (await owners()).n === 0;
    const u = await db.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
    if (!first && !(u && u.role === "owner")) throw new Fail(400, "이미 최고관리자가 있습니다. 등록된 최고관리자 이메일로만 비밀번호를 복구할 수 있습니다.");
    const h = await U.hashPw(b.password), id = u ? u.id : crypto.randomUUID();
    if (u) await db.batch([db.prepare("UPDATE users SET role='owner',status='active',password_hash=? WHERE id=?").bind(h, id), db.prepare("DELETE FROM sessions WHERE user_id=?").bind(id)]);
    else await db.prepare("INSERT INTO users (id,email,name,role,password_hash,created_at) VALUES (?,?,?,'owner',?,?)").bind(id, email, str(b.name, 40) || "최고관리자", h, now()).run();
    await A.audit(db, { email }, first ? "최고관리자 등록" : "최고관리자 비밀번호 복구");
    return json({ ok: true }, 200, await A.openSession(db, { id, role: "owner" }));
  }

  const me = A.need(await A.currentUser(db, req), "viewer");
  const log = (a, t, d) => A.audit(db, me, a, t, d);

  if (is("GET", "/dashboard")) {
    const days = [7, 30, 90].includes(Number(q.get("days"))) ? Number(q.get("days")) : 30;
    const today = U.kstDay(), from = U.kstDay(now() - (days - 1) * DAY), pfrom = U.kstDay(now() - (2 * days - 1) * DAY), ft = U.dayStart(from), pt = U.dayStart(pfrom);
    const D = (s, ...a) => db.prepare(s).bind(...a);
    const R = (await db.batch([
      D("SELECT day,SUM(n) n FROM visits WHERE day>=? GROUP BY day", from),
      D("SELECT COALESCE(SUM(n),0) n FROM visits WHERE day>=? AND day<?", pfrom, from),
      D("SELECT day,SUM(n) n FROM pageviews WHERE day>=? GROUP BY day", from),
      D("SELECT COALESCE(SUM(n),0) n FROM pageviews WHERE day>=? AND day<?", pfrom, from),
      D("SELECT source k,SUM(n) n FROM visits WHERE day>=? GROUP BY source ORDER BY n DESC LIMIT 8", from),
      D("SELECT path k,SUM(n) n FROM pageviews WHERE day>=? GROUP BY path ORDER BY n DESC LIMIT 8", from),
      D("SELECT date(created_at/1000+32400,'unixepoch') day,COUNT(*) n FROM inquiries WHERE status<>'spam' AND created_at>=? GROUP BY day", ft),
      D("SELECT COUNT(*) n FROM inquiries WHERE status<>'spam' AND created_at>=? AND created_at<?", pt, ft),
      D("SELECT date(created_at/1000+32400,'unixepoch') day,COUNT(*) n FROM users WHERE role='member' AND created_at>=? GROUP BY day", ft),
      D("SELECT COUNT(*) n FROM users WHERE role='member' AND created_at>=? AND created_at<?", pt, ft),
      D("SELECT type k,COUNT(*) n FROM inquiries WHERE status<>'spam' AND created_at>=? GROUP BY type ORDER BY n DESC", ft),
      D("SELECT stage k,COUNT(*) n FROM inquiries WHERE type='proposal' AND status<>'spam' GROUP BY stage"),
      D("SELECT COUNT(*) n FROM users WHERE role='member'"),
      D("SELECT id,type,created_at,status FROM inquiries WHERE status IN ('new','progress') ORDER BY created_at LIMIT 200"),
      D("SELECT source k,COUNT(*) n FROM inquiries WHERE status<>'spam' AND created_at>=? GROUP BY source ORDER BY n DESC LIMIT 8", ft),
    ])).map((r) => r.results);
    const list = []; for (let i = 0; i < days; i++) list.push(U.kstDay(ft + i * DAY + 1));
    const series = (rows) => { const m = Object.fromEntries(rows.map((r) => [r.day, r.n])); return list.map((d) => m[d] || 0); };
    const open = R[13].map((x) => ({ ...x, due: U.dueAt(x.created_at) }));
    return json({ from, today, days: list, series: { visitors: series(R[0]), views: series(R[2]), inquiries: series(R[6]), signups: series(R[8]) },
      prev: { visitors: R[1][0].n, views: R[3][0].n, inquiries: R[7][0].n, signups: R[9][0].n }, sources: R[4], pages: R[5],
      types: R[10].map((x) => ({ k: TYPES[x.k], n: x.n })), stages: Object.entries(STAGE).map(([k, l]) => ({ k: l, n: (R[11].find((x) => x.k === k) || { n: 0 }).n })),
      inqSources: R[14], members: R[12][0].n, sla: await slaOf(db, ft, now() + 1),
      open: { total: open.length, fresh: open.filter((x) => x.status === "new").length, late: open.filter((x) => x.due < now()).length, soon: open.slice(0, 6) } });
  }

  /* KPI */
  if (is("GET", "/kpi")) {
    const m = U.isMonth(q.get("month")) ? q.get("month") : U.kstDay().slice(0, 7), months = [5, 4, 3, 2, 1, 0].map((k) => prevMonth(m, k));
    const [defs, vals] = await db.batch([db.prepare("SELECT * FROM kpis ORDER BY sort,id"),
      db.prepare("SELECT * FROM kpi_values WHERE month>=? AND month<=?").bind(months[0], m)]);
    const autos = {}; for (const x of months) autos[x] = await autoValues(db, x);
    return json({ month: m, months, items: defs.results.map((d) => {
      const get = (x) => vals.results.find((v) => v.kpi_id === d.id && v.month === x) || {};
      const act = (x) => (d.auto ? autos[x][d.auto] : get(x).actual ?? null);
      return { id: d.id, name: d.name, unit: d.unit, auto: !!d.auto, hint: d.hint, target: get(m).target ?? null, actual: act(m), note: get(m).note || "", trend: months.map(act) };
    }) });
  }
  if (is("PUT", "/kpi")) {
    A.need(me, "manager"); if (!U.isMonth(b.month) || !Array.isArray(b.items)) throw new Fail(400, "저장할 내용을 확인해 주세요.");
    const qs = b.items.slice(0, 60).map((x) => db.prepare(`INSERT INTO kpi_values (kpi_id,month,target,actual,note) SELECT id,?2,?3,CASE WHEN auto='' THEN ?4 END,?5 FROM kpis WHERE id=?1
      ON CONFLICT DO UPDATE SET target=excluded.target,actual=excluded.actual,note=excluded.note`).bind(Number(x.id) || 0, b.month, num(x.target), num(x.actual), str(x.note, 300)));
    if (qs.length) await db.batch(qs);
    await log("KPI 저장", b.month); return json({ ok: true });
  }
  if (is("POST", "/kpi/defs")) {
    A.need(me, "manager"); const name = str(b.name, 40); if (!name) throw new Fail(400, "지표 이름을 입력해 주세요.");
    await db.prepare("INSERT INTO kpis (name,unit,hint,sort) SELECT ?,?,?,COALESCE(MAX(sort),0)+1 FROM kpis").bind(name, str(b.unit, 10), str(b.hint, 100)).run();
    await log("KPI 지표 추가", name); return json({ ok: true });
  }
  let m;
  if ((m = at("DELETE", /^\/kpi\/defs\/(\d+)$/))) {
    A.need(me, "owner"); const id = Number(m[1]), d = await db.prepare("SELECT name FROM kpis WHERE id=?").bind(id).first();
    if (!d) throw new Fail(404, "지표를 찾을 수 없습니다.");
    await db.batch([db.prepare("DELETE FROM kpi_values WHERE kpi_id=?").bind(id), db.prepare("DELETE FROM kpis WHERE id=?").bind(id)]);
    await log("KPI 지표 삭제", d.name); return json({ ok: true });
  }

  /* 글 관리 */
  if (is("GET", "/posts")) {
    const r = await db.prepare("SELECT id,kind,category,title,status,published_at,updated_at,author FROM posts ORDER BY COALESCE(published_at,updated_at) DESC LIMIT 300").all();
    return json({ items: r.results });
  }
  if ((m = at("GET", /^\/posts\/(\d+)$/))) {
    const p = await db.prepare("SELECT * FROM posts WHERE id=?").bind(Number(m[1])).first(); if (!p) throw new Fail(404, "글을 찾을 수 없습니다.");
    return json({ item: { ...p, day: p.published_at ? U.kstDay(p.published_at) : "" } });
  }
  if (is("POST", "/preview")) return json({ html: U.bodyHtml(str(b.body, 30000)) });
  if (is("POST", "/posts") || (m = at("PUT", /^\/posts\/(\d+)$/))) {
    A.need(me, "manager");
    const title = str(b.title, 120), kind = b.kind === "resource" ? "resource" : "news", status = b.status === "published" ? "published" : "draft", t = now();
    if (!title) throw new Fail(400, "제목을 입력해 주세요.");
    const link = U.safeUrl(b.link); if (str(b.link) && !link) throw new Fail(400, "링크는 https://로 시작하는 주소로 입력해 주세요.");
    let day = str(b.day, 10); if (day && !/^20\d\d-\d\d-\d\d$/.test(day)) throw new Fail(400, "게시일을 확인해 주세요.");
    const pub = day ? U.dayStart(day) : status === "published" ? U.dayStart(U.kstDay()) : null; if (Number.isNaN(pub)) throw new Fail(400, "게시일을 확인해 주세요.");
    const v = [kind, kind === "news" ? (CATS.includes(b.category) ? b.category : CATS[0]) : "", title, str(b.summary, 300), str(b.body, 30000), link, status, pub, t];
    let id = m && Number(m[1]);
    if (id) { const r = await db.prepare("UPDATE posts SET kind=?,category=?,title=?,summary=?,body=?,link=?,status=?,published_at=?,updated_at=? WHERE id=?").bind(...v, id).run(); if (!r.meta.changes) throw new Fail(404, "글을 찾을 수 없습니다."); }
    else id = (await db.prepare("INSERT INTO posts (kind,category,title,summary,body,link,status,published_at,updated_at,author,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) RETURNING id").bind(...v, me.name, t).first()).id;
    await log(status === "published" ? "글 게시" : "글 임시저장", id, title); return json({ ok: true, id });
  }
  if ((m = at("DELETE", /^\/posts\/(\d+)$/))) {
    A.need(me, "manager"); await db.prepare("DELETE FROM posts WHERE id=?").bind(Number(m[1])).run(); await log("글 삭제", m[1]); return json({ ok: true });
  }

  /* 여기부터 개인정보: 운영자 이상 */
  A.need(me, "manager");
  if (is("GET", "/inquiries") || is("GET", "/inquiries.csv")) {
    const w = [], a = [], st = q.get("status"), ty = q.get("type"), s = str(q.get("q"), 60);
    if (st === "open") w.push("i.status IN ('new','progress')"); else if (STATUS[st]) { w.push("i.status=?"); a.push(st); } else w.push("i.status<>'spam'");
    if (TYPES[ty]) { w.push("i.type=?"); a.push(ty); }
    if (q.get("mine") === "1") { w.push("i.assignee_id=?"); a.push(me.id); }
    if (s) { w.push("(i.name LIKE ? ESCAPE '\\' OR i.phone LIKE ? ESCAPE '\\' OR i.email LIKE ? ESCAPE '\\' OR i.body LIKE ? ESCAPE '\\')"); a.push(like(s), like(s), like(s), like(s)); }
    const W = " WHERE " + w.join(" AND ");
    if (path.endsWith(".csv")) {
      const r = await db.prepare("SELECT i.*,u.name an FROM inquiries i LEFT JOIN users u ON u.id=i.assignee_id" + W + " ORDER BY i.id DESC LIMIT 5000").bind(...a).all();
      await log("문의 내려받기", "", r.results.length + "건");
      return csv("hmk-inquiries", ["번호", "접수일시", "유형", "상태", "물건 단계", "이름", "연락처", "이메일", "추가 항목", "내용", "담당자", "회신일시", "유입 경로"],
        r.results.map((x) => [x.id, kst(x.created_at), TYPES[x.type], STATUS[x.status], STAGE[x.stage] || "", x.name, x.phone, x.email, Object.entries(JSON.parse(x.fields || "{}")).map((e) => e.join(": ")).join(" / "), x.body, x.an, kst(x.replied_at), x.source]));
    }
    const page = Math.max(1, Number(q.get("page")) || 1);
    const [n, r] = await db.batch([db.prepare("SELECT COUNT(*) n FROM inquiries i" + W).bind(...a),
      db.prepare("SELECT i.id,i.type,i.name,i.phone,i.status,i.stage,i.created_at,i.replied_at,substr(i.body,1,80) body,u.name assignee FROM inquiries i LEFT JOIN users u ON u.id=i.assignee_id" + W + " ORDER BY i.id DESC LIMIT ? OFFSET ?").bind(...a, PAGE, (page - 1) * PAGE)]);
    return json({ total: n.results[0].n, page, size: PAGE, items: r.results.map((x) => ({ ...x, due: U.dueAt(x.created_at) })) });
  }
  if ((m = at("GET", /^\/inquiries\/(\d+)$/))) {
    const id = Number(m[1]);
    const [i, n, s] = await db.batch([db.prepare("SELECT i.*,u.email member FROM inquiries i LEFT JOIN users u ON u.id=i.user_id WHERE i.id=?").bind(id),
      db.prepare("SELECT author,body,created_at FROM notes WHERE inquiry_id=? ORDER BY id").bind(id), db.prepare("SELECT id,name FROM users WHERE role IN ('manager','owner') AND status='active'")]);
    const x = i.results[0]; if (!x) throw new Fail(404, "문의를 찾을 수 없습니다.");
    await log("문의 열람", id);
    return json({ item: { ...x, fields: JSON.parse(x.fields || "{}"), due: U.dueAt(x.created_at) }, notes: n.results, staff: s.results, mail: U.mailOn(env) });
  }
  if ((m = at("PATCH", /^\/inquiries\/(\d+)$/))) {
    const id = Number(m[1]), x = await db.prepare("SELECT * FROM inquiries WHERE id=?").bind(id).first(); if (!x) throw new Fail(404, "문의를 찾을 수 없습니다.");
    let status = STATUS[b.status] ? b.status : x.status; const reply = "reply" in b ? str(b.reply, 5000) : x.reply, t = now();
    const stage = x.type === "proposal" && STAGE[b.stage] ? b.stage : x.stage;
    let assignee = x.assignee_id;
    if ("assignee_id" in b) { assignee = b.assignee_id || null; if (assignee && !(await db.prepare("SELECT 1 FROM users WHERE id=? AND role IN ('manager','owner')").bind(assignee).first())) throw new Fail(400, "담당자를 확인해 주세요."); }
    if (b.send === true && !(reply && x.email)) throw new Fail(400, "회신 내용과 고객 이메일이 있어야 메일을 보낼 수 있습니다.");
    let sent = null;
    if (b.send === true) {
      sent = await U.mail(env, x.email, "[HMK홀딩스그룹] 문의하신 내용에 회신드립니다", `${x.name}님, 안녕하세요. HMK홀딩스그룹입니다.\n\n${reply}\n\n문의 전화 1555-5335\n${url.origin}`);
      if (!sent) throw new Fail(502, "메일을 보내지 못했습니다. 내용은 저장되지 않았으니 메일 설정을 확인한 뒤 다시 시도해 주세요.");
      if (status === "new" || status === "progress") status = "replied";
    }
    const replied = status === "replied" || sent ? x.replied_at || t : x.replied_at, done = DONE.includes(status) ? x.done_at || t : null;
    await db.prepare("UPDATE inquiries SET status=?,stage=?,assignee_id=?,reply=?,replied_at=?,done_at=? WHERE id=?").bind(status, stage, assignee, reply, replied, done, id).run();
    await log(sent ? "문의 회신 메일" : "문의 처리", id, STATUS[status] + (stage ? " / " + STAGE[stage] : "")); return json({ ok: true, sent });
  }
  if ((m = at("POST", /^\/inquiries\/(\d+)\/notes$/))) {
    const t = str(b.body, 2000); if (!t) throw new Fail(400, "메모를 입력해 주세요.");
    const r = await db.prepare("INSERT INTO notes (inquiry_id,author,body,created_at) SELECT id,?,?,? FROM inquiries WHERE id=?").bind(me.name, t, now(), Number(m[1])).run();
    if (!r.meta.changes) throw new Fail(404, "문의를 찾을 수 없습니다."); return json({ ok: true });
  }
  if ((m = at("DELETE", /^\/inquiries\/(\d+)$/))) {
    A.need(me, "owner"); const id = Number(m[1]);
    await db.batch([db.prepare("DELETE FROM notes WHERE inquiry_id=?").bind(id), db.prepare("DELETE FROM inquiries WHERE id=?").bind(id)]);
    await log("문의 삭제", id); return json({ ok: true });
  }

  /* 회원 */
  if (is("GET", "/members") || is("GET", "/members.csv")) {
    const w = ["role='member'"], a = [], s = str(q.get("q"), 60);
    if (q.get("filter") === "marketing") w.push("marketing=1"); if (q.get("filter") === "suspended") w.push("status='suspended'");
    if (s) { w.push("(name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\')"); a.push(like(s), like(s), like(s), like(s)); }
    const W = " WHERE " + w.join(" AND ");
    if (path.endsWith(".csv")) {
      const r = await db.prepare("SELECT * FROM users" + W + " ORDER BY created_at DESC LIMIT 5000").bind(...a).all();
      await log("회원 내려받기", "", r.results.length + "명");
      return csv("hmk-members", ["가입일시", "이름", "이메일", "연락처", "회사", "구분", "관심 분야", "소식 수신", "수신 동의일시", "상태", "최근 로그인", "유입 경로"],
        r.results.map((x) => [kst(x.created_at), x.name, x.email, x.phone, x.company, x.kind, JSON.parse(x.interests || "[]").join(" / "), x.marketing ? "동의" : "", x.marketing ? kst(x.marketing_at) : "", x.status === "active" ? "정상" : "정지", kst(x.last_login_at), x.source]));
    }
    const page = Math.max(1, Number(q.get("page")) || 1);
    const [n, r] = await db.batch([db.prepare("SELECT COUNT(*) n FROM users" + W).bind(...a),
      db.prepare("SELECT id,name,email,company,kind,status,marketing,created_at,last_login_at FROM users" + W + " ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(...a, PAGE, (page - 1) * PAGE)]);
    await log("회원 목록 열람", "", s ? "검색" : "");
    return json({ total: n.results[0].n, page, size: PAGE, items: r.results });
  }
  if ((m = at("GET", /^\/members\/([\w-]{36})$/))) {
    const u = await db.prepare("SELECT * FROM users WHERE id=? AND role='member'").bind(m[1]).first(); if (!u) throw new Fail(404, "회원을 찾을 수 없습니다.");
    const i = await db.prepare("SELECT id,type,status,created_at FROM inquiries WHERE user_id=? ORDER BY id DESC LIMIT 50").bind(u.id).all();
    await log("회원 열람", u.email);
    return json({ item: { id: u.id, ...view(u), status: u.status, memo: u.memo, source: u.source, last_login_at: u.last_login_at, marketing_at: u.marketing_at }, inquiries: i.results });
  }
  if ((m = at("PATCH", /^\/members\/([\w-]{36})$/))) {
    const st = b.status === "suspended" ? "suspended" : "active";
    const u = await db.prepare("SELECT email,status FROM users WHERE id=? AND role='member'").bind(m[1]).first(); if (!u) throw new Fail(404, "회원을 찾을 수 없습니다.");
    await db.batch([db.prepare("UPDATE users SET status=?,memo=? WHERE id=?").bind(st, str(b.memo, 1000), m[1]), ...(st === "suspended" ? [db.prepare("DELETE FROM sessions WHERE user_id=?").bind(m[1])] : [])]);
    await log("회원 수정", u.email, u.status !== st ? (st === "active" ? "정지 해제" : "이용 정지") : "메모"); return json({ ok: true });
  }
  if ((m = at("POST", /^\/members\/([\w-]{36})\/link$/))) {
    const u = await db.prepare("SELECT id,email FROM users WHERE id=? AND role='member' AND status='active'").bind(m[1]).first(); if (!u) throw new Fail(404, "회원을 찾을 수 없습니다.");
    const t = await A.issueToken(db, u.id, 24); await log("비밀번호 링크 발급", u.email); return json({ ok: true, link: `${url.origin}/member/reset/#${t}` });
  }

  /* 여기부터 최고관리자 전용 */
  A.need(me, "owner");
  if ((m = at("DELETE", /^\/members\/([\w-]{36})$/))) {
    const u = await db.prepare("SELECT id FROM users WHERE id=? AND role='member'").bind(m[1]).first(); if (!u) throw new Fail(404, "회원을 찾을 수 없습니다.");
    await removeUser(db, u.id); await log("회원 삭제", u.id); return json({ ok: true });
  }
  if (is("GET", "/staff")) {
    const r = await db.prepare("SELECT id,name,email,role,status,last_login_at,password_hash IS NOT NULL ready FROM users WHERE role<>'member' ORDER BY created_at").all();
    return json({ items: r.results, mail: U.mailOn(env), notify: !!env.NOTIFY_EMAIL });
  }
  if (is("POST", "/staff")) {
    const email = U.emailOf(b.email), name = str(b.name, 40), role = ROLES.includes(b.role) ? b.role : "";
    if (!email || !name || !role) throw new Fail(400, "이름, 이메일, 권한을 모두 입력해 주세요.");
    const u = await db.prepare("SELECT id,role FROM users WHERE email=?").bind(email).first();
    if (u && u.role !== "member") throw new Fail(409, "이미 등록된 관리자입니다.");
    const id = u ? u.id : crypto.randomUUID();
    /* 일반 회원을 관리자로 올릴 때는 기존 비밀번호와 로그인을 모두 끊고 새로 정하게 한다 */
    if (u) await db.batch([db.prepare("UPDATE users SET role=?,name=?,status='active',password_hash=NULL WHERE id=?").bind(role, name, id), db.prepare("DELETE FROM sessions WHERE user_id=?").bind(id)]);
    else await db.prepare("INSERT INTO users (id,email,name,role,created_at) VALUES (?,?,?,?,?)").bind(id, email, name, role, now()).run();
    const t = await A.issueToken(db, id, 72); await log("관리자 추가", email, role); return json({ ok: true, link: `${url.origin}/member/reset/#${t}` });
  }
  if ((m = at("POST", /^\/staff\/([\w-]{36})\/link$/))) {
    const u = await db.prepare("SELECT id,email FROM users WHERE id=? AND role<>'member'").bind(m[1]).first(); if (!u) throw new Fail(404, "관리자를 찾을 수 없습니다.");
    const t = await A.issueToken(db, u.id, 24); await log("비밀번호 링크 발급", u.email); return json({ ok: true, link: `${url.origin}/member/reset/#${t}` });
  }
  if ((m = at("PATCH", /^\/staff\/([\w-]{36})$/)) || (m = at("DELETE", /^\/staff\/([\w-]{36})$/))) {
    if (m[1] === me.id) throw new Fail(400, "본인 계정의 권한은 직접 바꿀 수 없습니다.");
    const u = await db.prepare("SELECT id,email FROM users WHERE id=? AND role<>'member'").bind(m[1]).first(); if (!u) throw new Fail(404, "관리자를 찾을 수 없습니다.");
    if (method === "DELETE") { await db.prepare("UPDATE inquiries SET assignee_id=NULL WHERE assignee_id=?").bind(u.id).run(); await removeUser(db, u.id); await log("관리자 삭제", u.email); return json({ ok: true }); }
    if (!ROLES.includes(b.role)) throw new Fail(400, "권한을 선택해 주세요.");
    await db.batch([db.prepare("UPDATE users SET role=? WHERE id=?").bind(b.role, u.id), db.prepare("DELETE FROM sessions WHERE user_id=?").bind(u.id)]);
    await log("관리자 권한 변경", u.email, b.role); return json({ ok: true });
  }
  if (is("GET", "/audit")) {
    const before = Number(q.get("before")) || 1e15;
    const r = await db.prepare("SELECT * FROM audit WHERE id<? ORDER BY id DESC LIMIT 100").bind(before).all(); return json({ items: r.results });
  }
  return null;
}
