/* HMK 관리자. 고객이 입력한 값은 모두 textContent로만 출력한다 (h 함수) */
(function () {
  "use strict";
  var app = document.getElementById("app"), me = null, openCount = 0;
  var TYPES = { proposal: "물건 제안", partner: "사업 제휴", expert: "전문가 협업", media: "언론·기관", general: "일반 문의" };
  var STATUS = { "new": "신규", progress: "검토 중", replied: "회신 완료", hold: "보류", closed: "종결", spam: "스팸" };
  var STAGE = { received: "접수", docs: "서류 검토", site: "현장 실사", nego: "조건 협의", won: "매입 확정", lost: "검토 종료" };
  var ROLE = { owner: "최고관리자", manager: "운영자", viewer: "조회 전용" }, RANK = { viewer: 1, manager: 2, owner: 3 };
  var CATS = ["그룹 뉴스", "프로젝트", "시장 인사이트"];
  function h(t, a) {
    var n = document.createElement(t); a = a || {};
    Object.keys(a).forEach(function (k) { var v = a[k]; if (v == null || v === false) return;
      if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v); else if (k === "value" || k === "checked" || k === "disabled" || k === "hidden") n[k] = v; else n.setAttribute(k, v === true ? "" : v); });
    for (var i = 2; i < arguments.length; i++) add(n, arguments[i]); 
    if (t === "select" && a.value != null) n.value = a.value; return n;
  }
  function add(n, c) { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { add(n, x); }); else n.append(c.nodeType ? c : String(c)); }
  function s(t, a) { var n = document.createElementNS("http://www.w3.org/2000/svg", t); Object.keys(a || {}).forEach(function (k) { n.setAttribute(k, a[k]); }); for (var i = 2; i < arguments.length; i++) add(n, arguments[i]); return n; }
  function api(m, p, b) {
    return fetch("/api" + p, { method: m, credentials: "same-origin", headers: b ? { "Content-Type": "application/json" } : {}, body: b ? JSON.stringify(b) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (r.ok) return j; var e = new Error(j.error || "연결이 원활하지 않습니다. 잠시 뒤 다시 시도해 주세요."); e.status = r.status; e.code = j.code; if (r.status === 401 && me) { me = null; boot(); } throw e; }); });
  }
  var tt; function toast(t) { var n = document.getElementById("toast"); n.textContent = t; n.className = "on"; clearTimeout(tt); tt = setTimeout(function () { n.className = ""; }, 3200); }
  function dt(t, time) { if (!t) return "-"; var x = new Date(t + 32400000).toISOString(); return x.slice(0, 10).replace(/-/g, ".") + (time ? " " + x.slice(11, 16) : ""); }
  var n0 = function (v) { return v == null ? "-" : Number(v).toLocaleString("ko-KR"); };
  function f(label, node, hint) { return h("label", { "class": "f" }, h("span", {}, label), node, hint && h("small", { "class": "hint" }, hint)); }
  function opts(o, first) { return [first && h("option", { value: "" }, first)].concat(Object.keys(o).map(function (k) { return h("option", { value: k }, o[k]); })); }
  /* 누르는 동안 버튼을 잠그고 오류를 알려준다 */
  function act(fn) { return function (e) { var b = e.currentTarget; b.disabled = true; Promise.resolve().then(fn).catch(function (x) { toast(x.message); }).then(function () { b.disabled = false; }); }; }
  function form(fields, label, fn) {
    var err = h("p", { "class": "err", role: "alert" }), b = h("button", { "class": "btn p", type: "submit" }, label);
    return h("form", { "class": "form", novalidate: true, onsubmit: function (e) { e.preventDefault(); if (b.disabled) return; b.disabled = true; err.textContent = "";
      Promise.resolve().then(fn).catch(function (x) { err.textContent = x.message; }).then(function () { b.disabled = false; }); } }, fields, err, h("div", {}, b));
  }
  var can = function (r) { return RANK[me.role] >= RANK[r]; };

  /* ---------- 로그인·처음 설정 ---------- */
  function authPage(title, sub, body) { app.replaceChildren(h("div", { "class": "auth" }, h("img", { src: "/assets/logo.png", alt: "HMK홀딩스그룹" }), h("h1", {}, title), h("p", {}, sub), body)); }
  function boot() {
    api("GET", "/admin/state").then(function (r) {
      if (r.user) { me = r.user; try { localStorage.setItem("hmk-auth", "1"); } catch (e) {} shell(); route(); return; }
      if (r.needSetup) return r.keyReady ? setup(false) : guide(2);
      login(r);
    }).catch(function (e) { if (e.code === "NO_DB" || e.status === 404) guide(1); else authPage("연결할 수 없습니다", e.message, h("button", { "class": "btn", onclick: boot }, "다시 시도")); });
  }
  function guide(step) {
    var c = function (x) { return h("code", {}, x); };
    authPage("처음 한 번, 연결이 필요합니다", step === 1 ? "회원·문의 정보를 저장할 데이터베이스가 아직 연결되지 않았습니다. Cloudflare에서 아래 순서로 진행해 주세요." : "데이터베이스는 연결되었습니다. 이제 설정 키만 등록하면 됩니다.",
      h("div", { "class": "card" }, h("ol", {},
        step === 1 && [h("li", {}, "Cloudflare 로그인 → Storage & Databases → D1 → Create. 이름은 ", c("hmk-group"), "으로 만듭니다."),
          h("li", {}, "Workers & Pages → hmkholdingsgroup → Settings → Bindings → Add → D1 database. Variable name에 ", c("DB"), "를 적고 방금 만든 데이터베이스를 고릅니다.")],
        h("li", {}, "같은 Settings의 Variables and Secrets → Add. 종류는 Secret, 이름은 ", c("ADMIN_SETUP_KEY"), ", 값은 16자 이상으로 직접 정합니다."),
        h("li", {}, "Deployments에서 최신 배포의 Retry deployment를 누르고 1~2분 뒤 이 화면을 새로고침합니다.")), h("p", { style: "margin-top:16px" }, h("button", { "class": "btn p", onclick: function () { location.reload(); } }, "새로고침"))));
  }
  function setup(recover) {
    var k = h("input", { type: "password", autocomplete: "off" }), n = h("input", { autocomplete: "name" }), e = h("input", { type: "email", autocomplete: "username" }), p = h("input", { type: "password", autocomplete: "new-password" });
    authPage(recover ? "최고관리자 비밀번호 복구" : "최고관리자 등록", recover ? "Cloudflare에 등록된 설정 키가 있어야 합니다." : "홈페이지 전체를 관리할 계정을 만듭니다.",
      h("div", { "class": "card" }, form([f("설정 키", k, "Cloudflare에 등록한 ADMIN_SETUP_KEY 값"), !recover && f("이름", n), f("이메일", e), f(recover ? "새 비밀번호" : "비밀번호", p, "영문과 숫자를 섞어 10자 이상")], recover ? "비밀번호 바꾸기" : "등록하고 시작하기", function () {
        return api("POST", "/admin/setup", { key: k.value, name: n.value, email: e.value, password: p.value }).then(boot); }), recover && h("button", { "class": "link", onclick: boot }, "로그인으로 돌아가기")));
  }
  function login(r) {
    var e = h("input", { type: "email", autocomplete: "username" }), p = h("input", { type: "password", autocomplete: "current-password" });
    authPage("관리자 로그인", r.member ? "지금은 일반 회원으로 로그인되어 있습니다. 관리자 계정으로 로그인해 주세요." : "HMK홀딩스그룹 홈페이지 관리자 화면입니다.",
      h("div", { "class": "card" }, form([f("이메일", e), f("비밀번호", p)], "로그인", function () {
        return api("POST", "/auth/login", { email: e.value, password: p.value }).then(function (x) { if (x.role === "member") throw new Error("관리자 권한이 없는 계정입니다."); return boot(); }); }),
        r.keyReady && h("button", { "class": "link", onclick: function () { setup(true); } }, "최고관리자 비밀번호 복구")));
  }

  /* ---------- 틀 ---------- */
  var main, nav;
  var MENU = [["dashboard", "대시보드", "viewer"], ["kpi", "KPI", "viewer"], ["inquiries", "문의 관리", "manager"], ["members", "회원 관리", "manager"], ["posts", "소식·자료", "viewer"], ["staff", "관리자 계정", "owner"], ["audit", "활동 기록", "owner"], ["account", "내 계정", "viewer"]];
  function shell() {
    nav = h("nav", { "aria-label": "관리 메뉴" }); main = h("main", { "class": "main" });
    app.replaceChildren(h("div", { "class": "shell" }, h("aside", { "class": "side" }, h("img", { src: "/assets/logo.png", alt: "HMK홀딩스그룹" }), nav,
      h("div", { "class": "who" }, h("span", {}, h("b", {}, me.name), ROLE[me.role]), h("div", {}, h("a", { "class": "link", href: "/", target: "_blank" }, "홈페이지"),
        h("button", { "class": "link", onclick: act(function () { return api("POST", "/auth/logout", {}).then(function () { me = null; try { localStorage.removeItem("hmk-auth"); } catch (e) {} location.hash = ""; boot(); }); }) }, "로그아웃")))), main));
  }
  function drawNav(cur) { nav.replaceChildren.apply(nav, MENU.filter(function (x) { return can(x[2]); }).map(function (x) { return h("a", { href: "#/" + x[0], "aria-current": x[0] === cur ? "page" : null }, x[1], x[0] === "inquiries" && openCount > 0 && h("i", { "aria-label": "미처리 " + openCount + "건" }, openCount)); })); }
  var seq = 0;
  function route() {
    if (!me) return; var p = location.hash.replace(/^#\/?/, "").split("/"), k = p[0] || "dashboard", m = MENU.filter(function (x) { return x[0] === k && can(x[2]); })[0]; if (!m) { k = "dashboard"; p = []; }
    drawNav(k); var id = ++seq; main.replaceChildren(h("p", { "class": "boot" }, "불러오는 중입니다.")); window.scrollTo(0, 0);
    Promise.resolve().then(function () { return PAGES[k](p[1]); }).then(function (nodes) { if (id === seq && me) main.replaceChildren.apply(main, [].concat(nodes).filter(Boolean)); })
      .catch(function (e) { if (id === seq && me) main.replaceChildren(h("p", { "class": "boot" }, e.message)); });
  }
  window.addEventListener("hashchange", route);
  var head = function (t) { return h("div", { "class": "head" }, h("h1", {}, t), [].slice.call(arguments, 1)); };
  var table = function (cols, rows, empty, cls) { return h("div", { "class": "tbl" }, rows.length ? h("table", { "class": cls }, h("thead", {}, h("tr", {}, cols.map(function (c) { return h("th", { scope: "col", "class": c[0] === ">" ? "num" : null }, c.replace(/^>/, "")); }))), h("tbody", {}, rows)) : h("p", { "class": "empty" }, empty)); };
  var pager = function (r, go) { var last = Math.max(1, Math.ceil(r.total / r.size)); return last > 1 && h("div", { "class": "pager" }, h("button", { "class": "btn", disabled: r.page <= 1, onclick: function () { go(r.page - 1); } }, "이전"), r.page + " / " + last, h("button", { "class": "btn", disabled: r.page >= last, onclick: function () { go(r.page + 1); } }, "다음")); };
  var tag = function (st, map) { return h("span", { "class": "tag " + ({ "new": "new", replied: "ok", published: "ok", active: "ok", suspended: "bad" }[st] || "") }, map[st]); };
  function linkBox(link, who) { var i = h("input", { value: link, readonly: true, "aria-label": "비밀번호 설정 링크" }); return h("div", { "class": "box" }, who + "님께 이 링크를 직접 전달해 주세요. 링크를 여는 사람이 비밀번호를 정하게 되니 본인에게만 보내야 합니다.", h("div", { "class": "copy" }, i, h("button", { "class": "btn", type: "button", onclick: function () { i.select(); (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { toast("링크를 복사했습니다."); }, function () { toast("선택된 링크를 직접 복사해 주세요."); }); } }, "복사"))); }

  /* ---------- 차트 ---------- */
  function columns(days, vals, unit, label) {
    var W = 720, H = 190, L = 38, B = 24, max = Math.max.apply(null, vals.concat(4)), step = Math.pow(10, Math.floor(Math.log10(max))); step = max / step > 5 ? step * 2 : max / step > 2 ? step : Math.max(1, step / 2); var top = Math.ceil(max / step) * step;
    var bw = (W - L) / days.length, y = function (v) { return 10 + (H - B - 10) * (1 - v / top); }, tip = h("div", { "class": "tip", hidden: true });
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", role: "img", "aria-label": label + " 일별 막대그래프, 합계 " + n0(vals.reduce(function (a, b) { return a + b; }, 0)) + unit });
    var box = h("div", { "class": "chart" }, svg, tip);
    var draw = function () { /* 글자가 늘어나지 않도록 실제 너비로 다시 그린다 */
      W = Math.max(280, box.clientWidth || 720); bw = (W - L) / days.length; svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.replaceChildren();
      for (var g = 0; g <= top; g += step) svg.append(s("line", { x1: L, x2: W, y1: y(g), y2: y(g) }), s("text", { x: L - 7, y: y(g) + 4, "text-anchor": "end" }, n0(g)));
      var every = Math.ceil(days.length / Math.max(3, Math.floor((W - L) / 80)));
      days.forEach(function (d, i) { var x = L + i * bw, w = Math.min(24, Math.max(1.5, bw - 2)), bh = Math.max(0, y(0) - y(vals[i])), g = s("g", {}); if (vals[i]) g.append(s("rect", { "class": "b", x: x + (bw - w) / 2, y: y(vals[i]), width: w, height: bh, rx: Math.min(3, w / 2) }));
        g.append(s("rect", { "class": "h", x: x, y: 0, width: bw, height: H - B })); g.addEventListener("pointerenter", function () { tip.hidden = false; tip.textContent = d.slice(5).replace("-", ".") + " · " + n0(vals[i]) + unit; tip.style.left = Math.min(W - 50, Math.max(50, x + bw / 2)) + "px"; tip.style.top = Math.max(28, y(vals[i]) - 6) + "px"; }); g.addEventListener("pointerleave", function () { tip.hidden = true; }); svg.append(g);
        if (i % every === 0 && x < W - 30) svg.append(s("text", { x: x + 2, y: H - 6 }, d.slice(5).replace("-", "."))); });
    };
    if (window.ResizeObserver) new ResizeObserver(draw).observe(box); draw(); return box;
  }
  function bars(rows, empty) { var m = Math.max.apply(null, rows.map(function (r) { return r.n; }).concat(1)); return rows.some(function (r) { return r.n; }) ? h("div", { "class": "bars" }, rows.map(function (r) { return h("div", {}, h("span", { title: r.k }, r.k || "직접 방문"), h("b", {}, n0(r.n)), h("u", {}, h("i", { style: "width:" + (r.n / m) * 100 + "%" }))); })) : h("p", { "class": "hint" }, empty || "아직 쌓인 자료가 없습니다."); }
  function spark(v) { var p = v.map(function (x, i) { return x == null ? null : [i, x]; }).filter(Boolean); if (p.length < 2) return h("span", { "class": "hint" }, "-"); var a = p.map(function (x) { return x[1]; }), lo = Math.min.apply(null, a), hi = Math.max.apply(null, a) || 1, c = p.map(function (x) { return [4 + x[0] * 16.8, 24 - (hi === lo ? 0.5 : (x[1] - lo) / (hi - lo)) * 20]; }), l = c[c.length - 1];
    return s("svg", { "class": "spark", viewBox: "0 0 92 28", role: "img", "aria-label": "최근 6개월 " + v.map(function (x) { return x == null ? "없음" : x; }).join(", ") }, s("path", { d: "M" + c.map(function (x) { return x.join(" "); }).join("L") }), s("circle", { cx: l[0], cy: l[1], r: 3.5 })); }

  var days = 30, metric = "visitors", PAGES = {};
  /* ---------- 대시보드 ---------- */
  PAGES.dashboard = function () {
    return api("GET", "/admin/dashboard?days=" + days).then(function (r) {
      openCount = r.open.total; drawNav("dashboard");
      var sum = function (k) { return r.series[k].reduce(function (a, b) { return a + b; }, 0); };
      var stat = function (l, k, u) { var v = sum(k), p = r.prev[k]; return h("div", { "class": "card stat" }, h("span", {}, l), h("b", {}, n0(v), h("small", {}, u)), h("em", {}, p ? "직전 " + days + "일 " + n0(p) + u + " · " + (v >= p ? "+" : "−") + Math.abs(Math.round((v - p) / p * 100)) + "%" : "직전 " + days + "일 기록 없음")); };
      var M = { visitors: ["방문자", "명"], views: ["페이지뷰", "회"], inquiries: ["문의", "건"], signups: ["회원가입", "명"] }, holder = h("div", {});
      var seg = h("div", { "class": "seg", role: "group", "aria-label": "그래프 항목" }), draw = function () { seg.replaceChildren.apply(seg, Object.keys(M).map(function (k) { return h("button", { "aria-pressed": String(k === metric), onclick: function () { metric = k; draw(); } }, M[k][0]); })); holder.replaceChildren(columns(r.days, r.series[metric], M[metric][1], M[metric][0])); }; draw();
      return [head("대시보드", h("div", { "class": "seg", role: "group", "aria-label": "기간" }, [7, 30, 90].map(function (d) { return h("button", { "aria-pressed": String(d === days), onclick: function () { days = d; route(); } }, "최근 " + d + "일"); }))),
        h("div", { "class": "grid g4" }, stat("방문자", "visitors", "명"), stat("문의 접수", "inquiries", "건"), stat("회원가입", "signups", "명"), h("div", { "class": "card stat" }, h("span", {}, "2영업일 내 회신율"), h("b", {}, r.sla == null ? "-" : r.sla, r.sla != null && h("small", {}, "%")), h("em", {}, "주말 제외 · 공휴일 미반영"))),
        h("div", { "class": "grid g21" }, h("div", { "class": "card" }, h("div", { "class": "row", style: "margin-bottom:14px" }, h("h2", { style: "margin:0 auto 0 0" }, "일별 추이"), seg), holder),
          h("div", { "class": "card" }, h("h2", {}, "처리할 문의", h("small", {}, "신규 " + r.open.fresh + "건 · 검토 중 " + (r.open.total - r.open.fresh) + "건")), r.open.late > 0 && h("p", { "class": "tag bad", style: "margin-bottom:8px" }, "회신 기한 지남 " + r.open.late + "건"),
            r.open.soon.length ? r.open.soon.map(function (x) { var t = [h("b", {}, TYPES[x.type] + " " + x.id + "번"), h("small", {}, "접수 " + dt(x.created_at) + " · 기한 " + dt(x.due))]; return can("manager") ? h("a", { "class": "note", style: "display:block;text-decoration:none", href: "#/inquiries/" + x.id }, t) : h("div", { "class": "note" }, t); }) : h("p", { "class": "hint" }, "밀린 문의가 없습니다."))),
        h("div", { "class": "grid g3" }, h("div", { "class": "card" }, h("h2", {}, "방문 경로"), bars(r.sources)), h("div", { "class": "card" }, h("h2", {}, "많이 본 페이지"), bars(r.pages)), h("div", { "class": "card" }, h("h2", {}, "문의가 들어온 경로"), bars(r.inqSources))),
        h("div", { "class": "grid g2" }, h("div", { "class": "card" }, h("h2", {}, "물건 제안 단계별 현황", h("small", {}, "전체 기간")), bars(r.stages, "접수된 물건 제안이 없습니다.")), h("div", { "class": "card" }, h("h2", {}, "문의 유형", h("small", {}, "누적 회원 " + n0(r.members) + "명")), bars(r.types)))];
    });
  };
  /* ---------- KPI ---------- */
  var month = "";
  PAGES.kpi = function () {
    return api("GET", "/admin/kpi" + (month ? "?month=" + month : "")).then(function (r) {
      month = r.month; var edit = can("manager"), rows = r.items.map(function (k) {
        var T = h("input", { type: "number", step: "any", value: k.target == null ? "" : k.target, "aria-label": k.name + " 목표", disabled: !edit }), A = k.auto ? null : h("input", { type: "number", step: "any", value: k.actual == null ? "" : k.actual, "aria-label": k.name + " 실적", disabled: !edit }), N = h("input", { "class": "memo", value: k.note, maxlength: 300, "aria-label": k.name + " 메모", disabled: !edit });
        var rate = k.target > 0 && k.actual != null ? Math.round(k.actual / k.target * 100) : null;
        return { get: function () { return { id: k.id, target: T.value, actual: A ? A.value : null, note: N.value }; }, el: h("tr", {}, h("td", {}, h("b", {}, k.name), " ", h("span", { "class": "tag" }, k.auto ? "자동" : "직접 입력"), h("small", {}, k.hint)), h("td", {}, T), h("td", { "class": "num" }, A || h("b", {}, n0(k.actual))), h("td", {}, k.unit),
          h("td", { "class": "nw" }, rate == null ? h("span", { "class": "hint" }, k.target == null ? "목표 미입력" : "-") : [h("b", {}, rate + "%"), h("div", { "class": "meter" }, h("i", { style: "width:" + Math.min(100, rate) + "%" }))]), h("td", {}, spark(k.trend)), h("td", {}, N),
          can("owner") && h("td", {}, h("button", { "class": "link", onclick: act(function () { if (!confirm("'" + k.name + "' 지표와 지금까지 입력한 값을 모두 삭제합니다. 되돌릴 수 없습니다.")) return; return api("DELETE", "/admin/kpi/defs/" + k.id).then(route); }) }, "삭제"))) }; });
      var nm = h("input", { placeholder: "예: 공유창고 계약" }), un = h("input", { placeholder: "건" }), hi = h("input", { placeholder: "무엇을 어떻게 셀지 (선택)" });
      return [head("KPI", h("input", { type: "month", value: month, "aria-label": "조회할 달", style: "width:170px", onchange: function (e) { if (e.target.value) { month = e.target.value; route(); } } }), edit && h("button", { "class": "btn p", onclick: act(function () { return api("PUT", "/admin/kpi", { month: month, items: rows.map(function (x) { return x.get(); }) }).then(function () { toast("저장했습니다."); route(); }); }) }, "저장하기")),
        h("p", { "class": "hint", style: "margin-bottom:12px" }, "'자동' 지표는 홈페이지 기록으로 계산되고, '직접 입력' 지표는 담당자가 매달 실적을 적습니다."), table(["지표", ">목표", ">실적", "단위", "달성률", "최근 6개월", "메모"].concat(can("owner") ? [""] : []), rows.map(function (x) { return x.el; }), "등록된 지표가 없습니다.", "kpi"),
        edit && h("div", { "class": "card", style: "margin-top:14px" }, h("h2", {}, "지표 추가"), form([h("div", { "class": "row" }, f("지표 이름", nm), f("단위", un), f("설명", hi))], "추가하기", function () { return api("POST", "/admin/kpi/defs", { name: nm.value, unit: un.value, hint: hi.value }).then(function () { toast("지표를 추가했습니다."); route(); }); }))];
    });
  };
  /* ---------- 문의 ---------- */
  var iq = { status: "open", type: "", q: "", mine: "", page: 1 }, qs = function (o) { return new URLSearchParams(o).toString(); };
  PAGES.inquiries = function (id) {
    if (id) return inquiry(id);
    return api("GET", "/admin/inquiries?" + qs(iq)).then(function (r) {
      var set = function (k, v) { iq[k] = v; if (k !== "page") iq.page = 1; route(); };
      return [head("문의 관리", h("a", { "class": "btn", href: "/api/admin/inquiries.csv?" + qs(iq) }, "엑셀용 파일 받기")),
        h("form", { "class": "tools", onsubmit: function (e) { e.preventDefault(); set("q", e.target.elements.q.value); } }, h("select", { value: iq.status, "aria-label": "상태", onchange: function (e) { set("status", e.target.value); } }, opts(Object.assign({ open: "처리할 문의", all: "전체" }, STATUS))), h("select", { value: iq.type, "aria-label": "유형", onchange: function (e) { set("type", e.target.value); } }, opts(TYPES, "모든 유형")),
          h("select", { value: iq.mine, "aria-label": "담당자", onchange: function (e) { set("mine", e.target.value); } }, opts({ 1: "내 담당만" }, "모든 담당자")), h("input", { name: "q", value: iq.q, placeholder: "이름, 연락처, 내용 검색", "aria-label": "검색" }), h("button", { "class": "btn" }, "검색")),
        table(["번호", "유형", "이름", "내용", "상태", "담당", "접수일", "회신 기한"], r.items.map(function (x) { var late = !x.replied_at && (x.status === "new" || x.status === "progress") && x.due < Date.now();
          return h("tr", { "class": "go", onclick: function () { location.hash = "#/inquiries/" + x.id; } }, h("td", { "class": "num" }, x.id), h("td", { "class": "nw" }, TYPES[x.type]), h("td", { "class": "nw" }, h("a", { href: "#/inquiries/" + x.id }, x.name)), h("td", {}, h("div", { "class": "cut" }, x.body)), h("td", {}, tag(x.status, STATUS), x.type === "proposal" && x.stage !== "received" && h("small", { "class": "hint nw" }, " " + STAGE[x.stage])), h("td", { "class": "nw" }, x.assignee || "-"), h("td", { "class": "nw" }, dt(x.created_at)), h("td", { "class": "nw" }, x.replied_at ? "회신함" : late ? h("span", { "class": "tag bad" }, "지남 " + dt(x.due)) : dt(x.due))); }), "조건에 맞는 문의가 없습니다."), pager(r, function (p) { set("page", p); })];
    });
  };
  function inquiry(id) {
    return api("GET", "/admin/inquiries/" + encodeURIComponent(id)).then(function (r) {
      var x = r.item, dl = h("dl", { "class": "dl" }), put = function (k, v) { if (v) dl.append(h("dt", {}, k), h("dd", {}, v)); };
      put("이름", x.name); put("연락처", h("a", { href: "tel:" + x.phone.replace(/[^\d+]/g, "") }, x.phone)); put("이메일", x.email && h("a", { href: "mailto:" + encodeURIComponent(x.email).replace("%40", "@") }, x.email)); Object.keys(x.fields).forEach(function (k) { put(k, x.fields[k]); });
      put("회원", x.member || "비회원"); put("유입 경로", x.source); put("접수", dt(x.created_at, 1)); put("회신", x.replied_at ? dt(x.replied_at, 1) : "기한 " + dt(x.due, 1));
      var st = h("select", { value: x.status }, opts(STATUS)), sg = h("select", { value: x.stage || "received" }, opts(STAGE)), as = h("select", { value: x.assignee_id || "" }, h("option", { value: "" }, "정하지 않음"), r.staff.map(function (u) { return h("option", { value: u.id }, u.name); })); as.value = x.assignee_id || "";
      var rp = h("textarea", { value: x.reply, maxlength: 5000 }), nt = h("textarea", { style: "min-height:70px", maxlength: 2000 });
      var save = function (send) { return api("PATCH", "/admin/inquiries/" + x.id, { status: st.value, stage: sg.value, assignee_id: as.value, reply: rp.value, send: send }).then(function () { toast(send ? "메일을 보내고 저장했습니다." : "저장했습니다."); route(); }); };
      return [head(TYPES[x.type] + " " + x.id + "번", h("a", { "class": "btn", href: "#/inquiries" }, "목록으로")), h("div", { "class": "grid g21" },
        h("div", {}, h("div", { "class": "card" }, h("h2", {}, "문의 내용"), h("p", { "class": "pre" }, x.body)),
          h("div", { "class": "card", style: "margin-top:14px" }, h("h2", {}, "회신과 처리"), h("div", { "class": "form" }, h("div", { "class": "row" }, f("상태", st), x.type === "proposal" && f("물건 단계", sg), f("담당자", as)), f("회신 내용", rp, "상태를 '회신 완료'로 저장하면 회원의 마이페이지에 표시됩니다."), h("div", { "class": "row" }, h("button", { "class": "btn p", onclick: act(function () { return save(false); }) }, "저장하기"),
            r.mail && x.email && h("button", { "class": "btn", onclick: act(function () { if (!confirm(x.email + " 주소로 회신 메일을 보냅니다.")) return; return save(true); }) }, "메일로 보내고 저장"), !r.mail && h("span", { "class": "hint" }, "메일 발송은 아직 연결되지 않았습니다. 전화나 메일로 회신하신 뒤 상태를 바꿔 주세요.")))),
          h("div", { "class": "card", style: "margin-top:14px" }, h("h2", {}, "내부 메모", h("small", {}, "고객에게 보이지 않습니다")), r.notes.map(function (n) { return h("div", { "class": "note" }, h("p", { "class": "pre" }, n.body), h("small", {}, n.author + " · " + dt(n.created_at, 1))); }), form([f("메모 추가", nt)], "메모 남기기", function () { return api("POST", "/admin/inquiries/" + x.id + "/notes", { body: nt.value }).then(route); }))),
        h("div", { "class": "card" }, h("h2", {}, "접수 정보"), dl, can("owner") && h("p", { style: "margin-top:18px" }, h("button", { "class": "btn d", onclick: act(function () { if (!confirm("이 문의와 메모를 삭제합니다. 되돌릴 수 없습니다.")) return; return api("DELETE", "/admin/inquiries/" + x.id).then(function () { toast("삭제했습니다."); location.hash = "#/inquiries"; }); }) }, "문의 삭제"))))];
    });
  }
  /* ---------- 회원 ---------- */
  var mq = { filter: "", q: "", page: 1 };
  PAGES.members = function (id) {
    if (id) return member(id);
    return api("GET", "/admin/members?" + qs(mq)).then(function (r) {
      var set = function (k, v) { mq[k] = v; if (k !== "page") mq.page = 1; route(); };
      return [head("회원 관리", h("a", { "class": "btn", href: "/api/admin/members.csv?" + qs(mq) }, "엑셀용 파일 받기")), h("form", { "class": "tools", onsubmit: function (e) { e.preventDefault(); set("q", e.target.elements.q.value); } }, h("select", { value: mq.filter, "aria-label": "구분", onchange: function (e) { set("filter", e.target.value); } }, opts({ marketing: "소식 수신 동의", suspended: "이용 정지" }, "전체 회원")), h("input", { name: "q", value: mq.q, placeholder: "이름, 이메일, 회사 검색", "aria-label": "검색" }), h("button", { "class": "btn" }, "검색"), h("span", { "class": "hint", style: "align-self:center" }, n0(r.total) + "명")),
        table(["이름", "이메일", "회사·소속", "구분", "소식 수신", "상태", "가입일", "최근 로그인"], r.items.map(function (x) { return h("tr", { "class": "go", onclick: function () { location.hash = "#/members/" + x.id; } }, h("td", { "class": "nw" }, h("a", { href: "#/members/" + x.id }, x.name)), h("td", {}, x.email), h("td", {}, x.company || "-"), h("td", { "class": "nw" }, x.kind || "-"), h("td", {}, x.marketing ? "동의" : "-"), h("td", {}, tag(x.status, { active: "정상", suspended: "정지" })), h("td", { "class": "nw" }, dt(x.created_at)), h("td", { "class": "nw" }, dt(x.last_login_at))); }), "조건에 맞는 회원이 없습니다."), pager(r, function (p) { set("page", p); })];
    });
  };
  function member(id) {
    return api("GET", "/admin/members/" + encodeURIComponent(id)).then(function (r) {
      var x = r.item, dl = h("dl", { "class": "dl" }), put = function (k, v) { dl.append(h("dt", {}, k), h("dd", {}, v || "-")); }, memo = h("textarea", { value: x.memo, maxlength: 1000 }), box = h("div", {});
      put("이메일", x.email); put("연락처", x.phone); put("회사·소속", x.company); put("구분", x.kind); put("관심 분야", x.interests.join(", ")); put("관심 자산", x.saved.map(function (k) { return { ilsan: "일산 엠시티타워", hwaseong: "화성 L-Tower", gangdong: "강동 로데오팰리스" }[k]; }).join(", ")); put("소식 수신", x.marketing ? "동의 " + dt(x.marketing_at) : "미동의"); put("가입", dt(x.created_at, 1)); put("최근 로그인", dt(x.last_login_at, 1)); put("유입 경로", x.source);
      var save = function (st) { return api("PATCH", "/admin/members/" + x.id, { status: st, memo: memo.value }).then(function () { toast("저장했습니다."); route(); }); };
      return [head(x.name + "님", tag(x.status, { active: "정상", suspended: "정지" }), h("a", { "class": "btn", href: "#/members" }, "목록으로")), h("div", { "class": "grid g2" }, h("div", { "class": "card" }, h("h2", {}, "회원 정보"), dl), h("div", {}, h("div", { "class": "card" }, h("h2", {}, "관리"), h("div", { "class": "form" }, f("관리자 메모", memo), h("div", { "class": "row" }, h("button", { "class": "btn p", onclick: act(function () { return save(x.status); }) }, "저장하기"),
        h("button", { "class": "btn", onclick: act(function () { if (!confirm(x.status === "active" ? "이 회원의 이용을 정지하고 바로 로그아웃시킵니다." : "이용 정지를 해제합니다.")) return; return save(x.status === "active" ? "suspended" : "active"); }) }, x.status === "active" ? "이용 정지" : "정지 해제"),
        x.status === "active" && h("button", { "class": "btn", onclick: act(function () { return api("POST", "/admin/members/" + x.id + "/link", {}).then(function (q) { box.replaceChildren(linkBox(q.link, x.name)); }); }) }, "비밀번호 재설정 링크"), can("owner") && h("button", { "class": "btn d", onclick: act(function () { if (!confirm("회원 정보를 삭제합니다. 되돌릴 수 없습니다.")) return; return api("DELETE", "/admin/members/" + x.id).then(function () { toast("삭제했습니다."); location.hash = "#/members"; }); }) }, "회원 삭제")), box)),
        h("div", { "class": "card", style: "margin-top:14px" }, h("h2", {}, "문의 이력"), r.inquiries.length ? r.inquiries.map(function (q) { return h("a", { "class": "note row", style: "text-decoration:none", href: "#/inquiries/" + q.id }, h("b", {}, TYPES[q.type] + " " + q.id + "번"), tag(q.status, STATUS), h("span", { "class": "hint" }, dt(q.created_at))); }) : h("p", { "class": "hint" }, "로그인 상태로 남긴 문의가 없습니다."))))];
    });
  }
  /* ---------- 소식·자료 ---------- */
  PAGES.posts = function (id) {
    if (id) return post(id);
    return api("GET", "/admin/posts").then(function (r) { return [head("소식·자료", can("manager") && h("a", { "class": "btn p", href: "#/posts/new" }, "새 글 쓰기")), h("p", { "class": "hint", style: "margin-bottom:12px" }, "'뉴스'는 홈페이지 뉴스 목록에, '회원 자료'는 로그인한 회원의 마이페이지에 올라갑니다. 이전에 등록된 뉴스는 이 목록에 나오지 않습니다."),
      table(["구분", "제목", "분류", "상태", "게시일", "작성자"], r.items.map(function (x) { return h("tr", { "class": "go", onclick: function () { location.hash = "#/posts/" + x.id; } }, h("td", { "class": "nw" }, x.kind === "news" ? "뉴스" : "회원 자료"), h("td", {}, h("a", { href: "#/posts/" + x.id }, x.title)), h("td", { "class": "nw" }, x.category || "-"), h("td", {}, x.status === "published" && x.published_at > Date.now() ? h("span", { "class": "tag" }, "예약") : tag(x.status, { published: "게시 중", draft: "임시저장" })), h("td", { "class": "nw" }, dt(x.published_at)), h("td", { "class": "nw" }, x.author)); }), "아직 쓴 글이 없습니다.")]; });
  };
  function post(id) {
    return (id === "new" ? Promise.resolve({ item: { kind: "news", category: CATS[0], title: "", summary: "", body: "", link: "", status: "draft", day: "" } }) : api("GET", "/admin/posts/" + encodeURIComponent(id))).then(function (r) {
      var x = r.item, ro = !can("manager"), K = h("select", { value: x.kind, disabled: ro }, opts({ news: "뉴스 (전체 공개)", resource: "회원 자료 (회원 전용)" })), co = {}; CATS.forEach(function (c) { co[c] = c; });
      var C = h("select", { value: x.category || CATS[0], disabled: ro }, opts(co)), T = h("input", { value: x.title, maxlength: 120, disabled: ro }), S = h("input", { value: x.summary, maxlength: 300, disabled: ro }), B = h("textarea", { value: x.body, style: "min-height:320px", maxlength: 30000, disabled: ro }), L = h("input", { value: x.link, placeholder: "https://", disabled: ro }), D = h("input", { type: "date", value: x.day, disabled: ro }), pv = h("div", {}), cf = f("분류", C);
      var sync = function () { cf.hidden = K.value !== "news"; }; K.addEventListener("change", sync); sync();
      var save = function (st) { return api(id === "new" ? "POST" : "PUT", "/admin/posts" + (id === "new" ? "" : "/" + id), { kind: K.value, category: C.value, title: T.value, summary: S.value, body: B.value, link: L.value, day: D.value, status: st }).then(function (q) { toast(st === "published" ? "게시했습니다." : "임시저장했습니다."); if (id === "new") location.hash = "#/posts/" + q.id; else route(); }); };
      return [head(id === "new" ? "새 글 쓰기" : "글 고치기", x.status === "published" && x.kind === "news" && x.published_at <= Date.now() && h("a", { "class": "btn", href: "/news/post/" + id, target: "_blank" }, "홈페이지에서 보기"), h("a", { "class": "btn", href: "#/posts" }, "목록으로")),
        h("div", { "class": "card form" }, h("div", { "class": "row" }, f("구분", K), cf, f("게시일", D, "비워 두면 오늘, 앞날을 고르면 그날 공개됩니다.")), f("제목", T), f("요약", S, "목록과 검색 결과에 보이는 한두 문장"), f("본문", B, "빈 줄로 문단을 나눕니다. 줄 앞에 '## '를 쓰면 소제목, '- '를 쓰면 목록이 됩니다."), f("관련 링크", L, "구글 드라이브 자료나 기사 주소 (선택)"),
          !ro && h("div", { "class": "row" }, h("button", { "class": "btn p", onclick: act(function () { return save("published"); }) }, "게시하기"), h("button", { "class": "btn", onclick: act(function () { return save("draft"); }) }, x.status === "published" ? "내리고 임시저장" : "임시저장"), h("button", { "class": "btn", onclick: act(function () { return api("POST", "/admin/preview", { body: B.value }).then(function (q) { var d = h("div", { "class": "prev" }); d.innerHTML = q.html; pv.replaceChildren(d); }); }) }, "미리보기"), id !== "new" && h("button", { "class": "btn d", onclick: act(function () { if (!confirm("이 글을 삭제합니다. 되돌릴 수 없습니다.")) return; return api("DELETE", "/admin/posts/" + id).then(function () { toast("삭제했습니다."); location.hash = "#/posts"; }); }) }, "삭제")), pv)];
    });
  }
  /* ---------- 관리자 계정·기록 ---------- */
  PAGES.staff = function () {
    return api("GET", "/admin/staff").then(function (r) {
      var box = h("div", {}), n = h("input", {}), e = h("input", { type: "email" }), ro = h("select", { value: "manager" }, opts({ manager: "운영자", viewer: "조회 전용", owner: "최고관리자" }));
      return [head("관리자 계정"), table(["이름", "이메일", "권한", "비밀번호", "최근 로그인", ""], r.items.map(function (x) { var self = x.email === me.email; return h("tr", {}, h("td", { "class": "nw" }, x.name, self && h("span", { "class": "hint" }, " (나)")), h("td", {}, x.email), h("td", {}, self ? ROLE[x.role] : h("select", { value: x.role, "aria-label": x.name + " 권한", style: "width:130px", onchange: function (ev) { var sel = ev.target; if (!confirm(x.name + "님의 권한을 '" + ROLE[sel.value] + "'(으)로 바꿉니다.")) { sel.value = x.role; return; } api("PATCH", "/admin/staff/" + x.id, { role: sel.value }).then(function () { toast("권한을 바꿨습니다."); route(); }, function (z) { toast(z.message); sel.value = x.role; }); } }, opts(ROLE))), h("td", { "class": "nw" }, x.ready ? "설정됨" : "설정 대기"), h("td", { "class": "nw" }, dt(x.last_login_at, 1)),
        h("td", { "class": "nw" }, !self && [h("button", { "class": "link", onclick: act(function () { return api("POST", "/admin/staff/" + x.id + "/link", {}).then(function (q) { box.replaceChildren(linkBox(q.link, x.name)); }); }) }, "비밀번호 링크"), " ", h("button", { "class": "link", onclick: act(function () { if (!confirm(x.name + "님의 관리자 계정을 삭제합니다. 되돌릴 수 없습니다.")) return; return api("DELETE", "/admin/staff/" + x.id).then(route); }) }, "삭제")])); }), ""), h("div", { style: "margin:14px 0" }, box),
        h("div", { "class": "grid g2" }, h("div", { "class": "card" }, h("h2", {}, "관리자 추가"), form([f("이름", n), f("이메일", e), f("권한", ro)], "추가하고 링크 만들기", function () { return api("POST", "/admin/staff", { name: n.value, email: e.value, role: ro.value }).then(function (q) { var nm = n.value; return Promise.resolve(route()).then(function () { setTimeout(function () { main.append(linkBox(q.link, nm)); }, 700); }); }); })),
          h("div", { "class": "card" }, h("h2", {}, "권한 안내"), h("dl", { "class": "dl" }, h("dt", {}, "조회 전용"), h("dd", {}, "대시보드, KPI, 글 보기. 고객 개인정보는 볼 수 없습니다."), h("dt", {}, "운영자"), h("dd", {}, "문의·회원 관리, 글쓰기, KPI 입력"), h("dt", {}, "최고관리자"), h("dd", {}, "삭제, 관리자 계정, 활동 기록까지 전부"), h("dt", {}, "메일 발송"), h("dd", {}, r.mail ? "연결됨" : "연결 안 됨 (RESEND_API_KEY, MAIL_FROM)"), h("dt", {}, "새 문의 알림"), h("dd", {}, r.mail && r.notify ? "켜짐" : "꺼짐 (메일 연결 후 NOTIFY_EMAIL 등록)"))))];
    });
  };
  PAGES.audit = function (before) {
    return api("GET", "/admin/audit" + (before ? "?before=" + encodeURIComponent(before) : "")).then(function (r) { return [head("활동 기록", before && h("a", { "class": "btn", href: "#/audit" }, "최근 기록으로")), h("p", { "class": "hint", style: "margin-bottom:12px" }, "개인정보 열람·내려받기를 포함한 관리자 활동입니다. 화면에서 고치거나 지울 수 없습니다."), table(["일시", "관리자", "활동", "대상", "내용"], r.items.map(function (x) { return h("tr", {}, h("td", { "class": "nw" }, dt(x.at, 1)), h("td", {}, x.actor), h("td", { "class": "nw" }, x.action), h("td", {}, x.target || "-"), h("td", {}, x.detail || "-")); }), "기록이 없습니다."), r.items.length === 100 && h("div", { "class": "pager" }, h("a", { "class": "btn", href: "#/audit/" + r.items[99].id }, "이전 기록"))]; });
  };
  PAGES.account = function () {
    var c = h("input", { type: "password", autocomplete: "current-password" }), p = h("input", { type: "password", autocomplete: "new-password" });
    return [head("내 계정"), h("div", { "class": "card", style: "max-width:460px" }, h("h2", {}, "비밀번호 바꾸기", h("small", {}, me.email)), form([f("현재 비밀번호", c), f("새 비밀번호", p, "영문과 숫자를 섞어 10자 이상")], "바꾸기", function () { return api("POST", "/me/password", { current: c.value, password: p.value }).then(function () { toast("비밀번호를 바꿨습니다. 다른 기기에서는 로그아웃됩니다."); route(); }); }))];
  };
  boot();
})();
