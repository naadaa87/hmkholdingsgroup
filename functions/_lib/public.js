import * as U from "./util.js";
import * as A from "./auth.js";
const { Fail, json, str, now } = U;
export const TYPES = { proposal: "물건 제안", partner: "사업 제휴", expert: "전문가 협업", media: "언론·기관", general: "일반 문의" };
const FIELDS = ["물건 소재지", "자산 유형", "회사·소속", "제휴 분야", "소속·자격", "전문 분야", "매체·기관명", "희망 회신 기한"];
const ASSETS = ["ilsan", "hwaseong", "gangdong"];
const KINDS = ["개인", "건물주·임대인", "중개·부동산업", "사업 파트너", "입점·셀러", "전문가", "언론·기관"];
const TOPICS = ["그룹 소식", "보유 자산", "공유창고", "창고형 매장", "라이브커머스", "토큰증권 제도"];
const parse = (s, d) => { try { return JSON.parse(s) || d; } catch (e) { return d; } };
const pick = (v, all) => (Array.isArray(v) ? all.filter((x) => v.includes(x)) : []);
export const view = (u) => ({ email: u.email, name: u.name, phone: u.phone, company: u.company, kind: u.kind, interests: parse(u.interests, []),
  marketing: !!u.marketing, saved: parse(u.saved, []), role: u.role, created_at: u.created_at });
function profile(b) {
  const name = str(b.name, 40), phone = str(b.phone, 30);
  if (!name) throw new Fail(400, "이름을 입력해 주세요.");
  if (phone && !/^[\d+\-() ]{8,}$/.test(phone)) throw new Fail(400, "연락처를 다시 확인해 주세요.");
  return { name, phone, company: str(b.company, 80), kind: KINDS.includes(b.kind) ? b.kind : "", interests: JSON.stringify(pick(b.interests, TOPICS)) };
}
export async function handle(path, method, c) {
  const { db, req, env, url, body: b } = c, ip = U.ipOf(req), is = (m, p) => method === m && path === p;

  /* 방문 집계 */
  if (is("POST", "/t")) {
    const ua = req.headers.get("User-Agent") || "";
    if (/bot|crawl|spider|slurp|yeti|preview|headless|lighthouse|facebookexternalhit/i.test(ua)) return json({ ok: 1 });
    const p = str(b.p, 120);
    if (!/^\/[a-z0-9/_.-]*$/i.test(p) || /^\/(admin|member|api)(\/|$)/.test(p)) return json({ ok: 1 });
    await U.limit(db, "t", ip, 120, 10);
    const day = U.kstDay(), src = U.sourceOf(str(b.r, 500), b.u, url.hostname), vh = await U.visitorHash(db, req, day);
    const first = await db.prepare("INSERT OR IGNORE INTO visitors (day,vh) VALUES (?,?)").bind(day, vh).run();
    const q = [db.prepare("INSERT INTO pageviews (day,path,source,n) VALUES (?,?,'',1) ON CONFLICT DO UPDATE SET n=n+1").bind(day, p)];
    if (first.meta.changes) q.push(db.prepare("INSERT INTO visits (day,source,n) VALUES (?,?,1) ON CONFLICT DO UPDATE SET n=n+1").bind(day, src));
    await db.batch(q);
    return json({ ok: 1 });
  }

  /* 문의 접수 */
  if (is("POST", "/contact")) {
    if (str(b.website)) return json({ ok: true });
    const name = str(b.name, 40), phone = str(b.phone, 30), text = str(b.body, 5000), email = b.email ? U.emailOf(b.email) : "";
    if (!TYPES[b.type]) throw new Fail(400, "문의 유형을 선택해 주세요.");
    if (!name || !phone || !text) throw new Fail(400, "이름·연락처·문의 내용을 입력해 주세요.");
    if (!/^[\d+\-() ]{8,}$/.test(phone)) throw new Fail(400, "연락처를 다시 확인해 주세요.");
    if (b.email && !email) throw new Fail(400, "이메일 주소를 다시 확인해 주세요.");
    if (b.agree !== true) throw new Fail(400, "개인정보 수집·이용에 동의해 주세요.");
    await U.limit(db, "contact", ip, 8, 60);
    const f = {}; for (const k of FIELDS) { const v = b.fields && str(b.fields[k], 200); if (v) f[k] = v; }
    const me = await A.currentUser(db, req);
    const r = await db.prepare("INSERT INTO inquiries (user_id,type,name,phone,email,fields,body,stage,source,created_at) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id")
      .bind(me && !A.isStaff(me) ? me.id : null, b.type, name, phone, email, JSON.stringify(f), text, b.type === "proposal" ? "received" : "",
        U.sourceOf(str(b.ref, 500), b.utm, url.hostname), now()).first();
    c.wait(U.mail(env, env.NOTIFY_EMAIL, `[홈페이지] 새 문의 ${r.id}번 - ${TYPES[b.type]}`,
      `홈페이지에 새 문의가 접수되었습니다.\n\n접수번호: ${r.id}\n유형: ${TYPES[b.type]}\n\n내용 확인과 회신은 관리자 페이지에서 하실 수 있습니다.\n${url.origin}/admin/`));
    return json({ ok: true, id: r.id });
  }

  /* 회원 */
  if (is("POST", "/auth/signup")) {
    if (str(b.website)) throw new Fail(400, "가입을 처리하지 못했습니다.");
    const email = U.emailOf(b.email); if (!email) throw new Fail(400, "이메일 주소를 다시 확인해 주세요.");
    const p = profile(b); U.pwRule(b.password);
    if (b.age !== true || b.terms !== true || b.privacy !== true) throw new Fail(400, "필수 항목에 모두 동의해 주세요.");
    await U.limit(db, "signup", ip, 6, 60);
    const u = { id: crypto.randomUUID(), role: "member" }, t = now(), mk = b.marketing === true;
    const r = await db.prepare(`INSERT OR IGNORE INTO users (id,email,name,phone,company,kind,interests,role,password_hash,marketing,marketing_at,terms_at,source,created_at)
      VALUES (?,?,?,?,?,?,?,'member',?,?,?,?,?,?)`).bind(u.id, email, p.name, p.phone, p.company, p.kind, p.interests, await U.hashPw(b.password), mk ? 1 : 0, mk ? t : null, t,
      U.sourceOf(str(b.ref, 500), b.utm, url.hostname), t).run();
    if (!r.meta.changes) throw new Fail(409, "이미 가입된 이메일입니다. 로그인하거나 비밀번호를 다시 설정해 주세요.");
    return json({ ok: true, name: p.name }, 200, await A.openSession(db, u));
  }
  if (is("POST", "/auth/login")) {
    const email = U.emailOf(b.email), pw = typeof b.password === "string" ? b.password.slice(0, 128) : "";
    await U.limit(db, "login-ip", ip, 40, 15);
    const clear = await U.limit(db, "login", ip + email, 8, 15);
    const u = email ? await db.prepare("SELECT * FROM users WHERE email=?").bind(email).first() : null;
    if (!(await U.checkPw(pw, u && u.password_hash))) throw new Fail(401, "이메일 또는 비밀번호가 맞지 않습니다.");
    if (u.status !== "active") throw new Fail(403, "이용이 정지된 계정입니다. 대표전화 1555-5335로 문의해 주세요.");
    await clear();
    if (A.isStaff(u)) await A.audit(db, u, "로그인");
    return json({ ok: true, name: u.name, role: u.role }, 200, await A.openSession(db, u));
  }
  if (is("POST", "/auth/logout")) return json({ ok: true }, 200, await A.closeSession(db, req));
  if (is("POST", "/auth/forgot")) {
    const email = U.emailOf(b.email); if (!email) throw new Fail(400, "이메일 주소를 다시 확인해 주세요.");
    await U.limit(db, "forgot", ip, 5, 60);
    if (!U.mailOn(env)) return json({ ok: true, manual: true });
    const send = async () => {
      const u = await db.prepare("SELECT id FROM users WHERE email=? AND status='active'").bind(email).first(); if (!u) return;
      const t = await A.issueToken(db, u.id, 1);
      await U.mail(env, email, "[HMK홀딩스그룹] 비밀번호 재설정", `아래 주소에서 새 비밀번호를 정해 주세요. 주소는 1시간 동안 한 번만 쓸 수 있습니다.\n\n${url.origin}/member/reset/#${t}\n\n요청하신 적이 없다면 이 메일은 무시하셔도 됩니다.`);
    };
    c.wait(send());
    return json({ ok: true });
  }
  if (is("POST", "/auth/reset")) {
    await U.limit(db, "reset", ip, 20, 60);
    const id = await U.sha(str(b.token, 100));
    const u = await db.prepare("SELECT u.* FROM tokens t JOIN users u ON u.id=t.user_id WHERE t.id=? AND t.expires_at>? AND u.status='active'").bind(id, now()).first();
    if (!u) throw new Fail(400, "링크가 만료되었거나 이미 사용되었습니다. 새 링크를 요청해 주세요.");
    U.pwRule(b.password, A.isStaff(u));
    const h = await U.hashPw(b.password);
    const used = await db.prepare("DELETE FROM tokens WHERE id=?").bind(id).run();
    if (!used.meta.changes) throw new Fail(400, "이미 사용된 링크입니다.");
    await db.batch([db.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(h, u.id), db.prepare("DELETE FROM sessions WHERE user_id=?").bind(u.id)]);
    if (A.isStaff(u)) await A.audit(db, u, "비밀번호 설정");
    return json({ ok: true, staff: A.isStaff(u) });
  }

  /* 내 정보 */
  if (path === "/me" || path.startsWith("/me/")) {
    const me = await A.currentUser(db, req);
    if (is("GET", "/me") && !me) return json({ user: null });
    A.need(me, "member");
    if (is("GET", "/me")) return json({ user: view(me) });
    if (is("PATCH", "/me")) {
      const p = profile(b), mk = b.marketing === true ? 1 : 0;
      await db.prepare("UPDATE users SET name=?,phone=?,company=?,kind=?,interests=?,marketing_at=CASE WHEN marketing=? THEN marketing_at ELSE ? END,marketing=? WHERE id=?")
        .bind(p.name, p.phone, p.company, p.kind, p.interests, mk, now(), mk, me.id).run();
      return json({ ok: true });
    }
    if (is("POST", "/me/password")) {
      await U.limit(db, "pw", me.id, 8, 15);
      if (!(await U.checkPw(str(b.current, 128), me.password_hash))) throw new Fail(400, "현재 비밀번호가 맞지 않습니다.");
      U.pwRule(b.password, A.isStaff(me));
      await db.batch([db.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(await U.hashPw(b.password), me.id),
        db.prepare("DELETE FROM sessions WHERE user_id=? AND id<>?").bind(me.id, me.sid)]);
      return json({ ok: true });
    }
    if (is("POST", "/me/withdraw")) {
      if (A.isStaff(me)) throw new Fail(400, "관리자 계정은 최고관리자가 권한을 해제한 뒤 탈퇴할 수 있습니다.");
      await U.limit(db, "pw", me.id, 8, 15);
      if (!(await U.checkPw(str(b.password, 128), me.password_hash))) throw new Fail(400, "비밀번호가 맞지 않습니다.");
      await removeUser(db, me.id);
      return json({ ok: true }, 200, A.clearCookie);
    }
    if (is("PUT", "/me/saved")) {
      await db.prepare("UPDATE users SET saved=? WHERE id=?").bind(JSON.stringify(pick(b.saved, ASSETS)), me.id).run();
      return json({ ok: true });
    }
    if (is("GET", "/me/inquiries")) {
      const r = await db.prepare("SELECT id,type,body,status,reply,replied_at,created_at FROM inquiries WHERE user_id=? AND status<>'spam' ORDER BY id DESC LIMIT 100").bind(me.id).all();
      return json({ items: r.results });
    }
    if (is("GET", "/me/resources")) {
      const r = await db.prepare("SELECT id,title,summary,body,link,published_at FROM posts WHERE kind='resource' AND status='published' AND published_at<=? ORDER BY published_at DESC LIMIT 100").bind(now()).all();
      return json({ items: r.results.map((x) => ({ ...x, body: U.bodyHtml(x.body) })) });
    }
  }
  if (is("GET", "/news")) {
    const r = await db.prepare("SELECT id,category,title,summary,published_at FROM posts WHERE kind='news' AND status='published' AND published_at<=? ORDER BY published_at DESC, id DESC LIMIT 60").bind(now()).all();
    return json({ items: r.results.map((x) => ({ ...x, date: U.kstDay(x.published_at) })) }, 200, { "Cache-Control": "public, max-age=60" });
  }
  return null;
}
export const removeUser = (db, id) => db.batch([
  db.prepare("UPDATE inquiries SET user_id=NULL WHERE user_id=?").bind(id),
  db.prepare("DELETE FROM sessions WHERE user_id=?").bind(id),
  db.prepare("DELETE FROM tokens WHERE user_id=?").bind(id),
  db.prepare("DELETE FROM users WHERE id=?").bind(id),
]);
