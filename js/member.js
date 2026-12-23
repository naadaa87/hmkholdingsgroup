(function () {
  "use strict";
  var d = document, $ = function (s, r) { return (r || d).querySelector(s); }, page = d.body.getAttribute("data-member");
  var TYPES = { proposal: "물건 제안", partner: "사업 제휴", expert: "전문가 협업", media: "언론·기관", general: "일반 문의" };
  var STATUS = { "new": "접수됨", progress: "검토 중", replied: "회신 완료", hold: "보류", closed: "종결" };
  var ASSETS = { ilsan: ["일산 엠시티타워", "/model/assets/#ilsan"], hwaseong: ["화성 송산시티 L-Tower", "/model/assets/#hwaseong"], gangdong: ["강동 로데오팰리스", "/model/assets/#gangdong"] };
  function api(m, p, body) {
    return fetch("/api" + p, { method: m, credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(r.status === 503 ? "회원 서비스 준비 중입니다. 급한 문의는 1555-5335로 연락해 주세요." : j.error || "연결이 원활하지 않습니다. 잠시 뒤 다시 시도해 주세요."); e.status = r.status; throw e; }
        return j; }); });
  }
  function hint(on) { try { on ? localStorage.setItem("hmk-auth", "1") : localStorage.removeItem("hmk-auth"); } catch (e) {} }
  function el(t, c, x) { var n = d.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; }
  function day(t) { return new Date(t + 32400000).toISOString().slice(0, 10).replace(/-/g, "."); }
  function say(f, t, ok) { var m = $(".form-msg", f); m.textContent = t; m.className = "form-msg " + (ok ? "ok" : "err"); }
  function submit(f, fn) {
    if (!f) return;
    f.addEventListener("submit", function (e) {
      e.preventDefault(); var b = $("button[type=submit]", f); if (b.disabled) return;
      b.disabled = true; say(f, "", true);
      Promise.resolve().then(fn).catch(function (x) { say(f, x.message, false); }).then(function () { b.disabled = false; });
    });
  }
  var val = function (id) { return d.getElementById(id).value; }, on = function (id) { return d.getElementById(id).checked; };
  function picks(f) { return Array.prototype.map.call(f.querySelectorAll("[name=interest]:checked"), function (x) { return x.value; }); }
  function localSaved() { try { var a = JSON.parse(localStorage.getItem("hmk-saved-assets") || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function first() { try { return JSON.parse(sessionStorage.getItem("hmk-src") || "{}"); } catch (e) { return {}; } }

  if (page === "login") {
    submit($("#login-form"), function () {
      return api("POST", "/auth/login", { email: val("l-email"), password: val("l-pw") }).then(function (r) { hint(true); location.href = r.role === "member" ? "/member/" : "/admin/"; });
    });
    submit($("#forgot-form"), function () {
      return api("POST", "/auth/forgot", { email: val("g-email") }).then(function (r) {
        say($("#forgot-form"), r.manual ? "대표전화 1555-5335로 연락 주시면 본인 확인 후 재설정 링크를 보내드립니다." : "가입된 주소라면 재설정 메일이 도착합니다. 메일함을 확인해 주세요.", true); });
    });
  }
  if (page === "join") {
    var all = $("#j-all"), boxes = d.querySelectorAll("[data-agree]");
    all.addEventListener("change", function () { Array.prototype.forEach.call(boxes, function (x) { x.checked = all.checked; }); });
    Array.prototype.forEach.call(boxes, function (x) { x.addEventListener("change", function () { all.checked = Array.prototype.every.call(boxes, function (y) { return y.checked; }); }); });
    submit($("#join-form"), function () {
      if (val("j-pw") !== val("j-pw2")) throw new Error("비밀번호 확인이 서로 다릅니다.");
      var s = first();
      return api("POST", "/auth/signup", { email: val("j-email"), password: val("j-pw"), name: val("m-name"), phone: val("m-phone"), company: val("m-company"), kind: val("m-kind"), interests: picks($("#join-form")),
        age: on("j-age"), terms: on("j-terms"), privacy: on("j-privacy"), marketing: on("j-mk"), website: val("j-web"), ref: s.r, utm: s.u })
        .then(function () { hint(true); location.href = "/member/?welcome=1"; });
    });
  }
  if (page === "reset") {
    var token = location.hash.slice(1); history.replaceState(null, "", location.pathname);
    if (!token) say($("#reset-form"), "메일이나 안내로 받으신 링크를 다시 열어 주세요.", false);
    submit($("#reset-form"), function () {
      if (val("r-pw") !== val("r-pw2")) throw new Error("비밀번호 확인이 서로 다릅니다.");
      return api("POST", "/auth/reset", { token: token, password: val("r-pw") }).then(function (r) {
        say($("#reset-form"), "새 비밀번호로 바뀌었습니다. 로그인 화면으로 이동합니다.", true);
        setTimeout(function () { location.href = r.staff ? "/admin/" : "/member/login/"; }, 1200); });
    });
  }
  if (page === "home") {
    api("GET", "/me").then(function (r) {
      if (!r.user) { hint(false); location.replace("/member/login/"); return; }
      hint(true); var u = r.user, f = $("#me-form");
      $("#me-hello").textContent = u.name + "님, 안녕하세요.";
      if (/welcome=1/.test(location.search)) { $("#me-lead").textContent = "가입이 완료되었습니다. 문의 진행 상황과 회원 자료를 이곳에서 확인하실 수 있습니다."; history.replaceState(null, "", "/member/"); }
      if (u.role !== "member") $("#me-admin").hidden = false;
      $("#me-email").value = u.email; $("#m-name").value = u.name; $("#m-phone").value = u.phone; $("#m-company").value = u.company; $("#m-kind").value = u.kind; $("#me-mk").checked = u.marketing;
      Array.prototype.forEach.call(f.querySelectorAll("[name=interest]"), function (x) { x.checked = u.interests.indexOf(x.value) > -1; });
      var saved = u.saved.slice(); localSaved().forEach(function (k) { if (ASSETS[k] && saved.indexOf(k) < 0) saved.push(k); });
      var store = function () { try { localStorage.setItem("hmk-saved-assets", JSON.stringify(saved)); } catch (e) {} return api("PUT", "/me/saved", { saved: saved }); };
      if (saved.length !== u.saved.length) store().catch(function () {});
      var draw = function () {
        var box = $("#me-saved"); box.textContent = "";
        if (!saved.length) { box.append(el("p", "m-empty", "저장한 자산이 없습니다. 메인 화면의 보유 부동산에서 하트를 누르면 여기에 모입니다.")); return; }
        saved.forEach(function (k) { var row = el("div", "m-row"), a = el("a", "", ASSETS[k][0]), b = el("button", "m-text", "빼기"); a.href = ASSETS[k][1]; b.type = "button";
          b.addEventListener("click", function () { saved.splice(saved.indexOf(k), 1); store().catch(function () {}); draw(); }); row.append(a, b); box.append(row); });
      }; draw();
      $("#me-body").hidden = false; $("#me-loading").hidden = true;
      api("GET", "/me/inquiries").then(function (q) {
        var box = $("#me-inq"); box.textContent = "";
        if (!q.items.length) { box.append(el("p", "m-empty", "로그인한 상태로 남기신 문의가 여기에 표시됩니다.")); return; }
        q.items.forEach(function (x) {
          var c = el("details", "m-inq"), s = el("summary"); s.append(el("span", "m-tag s-" + x.status, STATUS[x.status]), el("b", "", TYPES[x.type]), el("time", "", day(x.created_at)));
          c.append(s, el("p", "m-pre", x.body)); if (x.reply && x.status !== "new" && x.status !== "progress") { var a = el("div", "m-reply"); a.append(el("b", "", "담당 부서 회신"), el("p", "m-pre", x.reply)); c.append(a); } box.append(c); });
      }).catch(function (e) { $("#me-inq").textContent = e.message; });
      api("GET", "/me/resources").then(function (q) {
        var box = $("#me-res"); box.textContent = "";
        if (!q.items.length) { box.append(el("p", "m-empty", "새 자료가 등록되면 이곳에 올라옵니다.")); return; }
        q.items.forEach(function (x) { var c = el("details", "m-inq"), s = el("summary"), b = el("div", "prose"); s.append(el("b", "", x.title), el("time", "", day(x.published_at)));
          b.innerHTML = x.body; /* 서버에서 이스케이프한 관리자 글 */ c.append(s); if (x.summary) c.append(el("p", "", x.summary)); c.append(b);
          if (x.link) { var a = el("a", "btn btn-primary btn-sm", "자료 열기"); a.href = x.link; a.target = "_blank"; a.rel = "noopener"; c.append(a); } box.append(c); });
      }).catch(function (e) { $("#me-res").textContent = e.message; });
      submit(f, function () { return api("PATCH", "/me", { name: val("m-name"), phone: val("m-phone"), company: val("m-company"), kind: val("m-kind"), interests: picks(f), marketing: on("me-mk") }).then(function () { say(f, "저장했습니다.", true); }); });
      submit($("#pw-form"), function () { return api("POST", "/me/password", { current: val("p-cur"), password: val("p-new") }).then(function () { $("#pw-form").reset(); say($("#pw-form"), "비밀번호를 바꿨습니다. 다른 기기에서는 로그아웃됩니다.", true); }); });
      submit($("#out-form"), function () { if (!on("o-ok")) throw new Error("안내 내용을 확인하고 체크해 주세요."); return api("POST", "/me/withdraw", { password: val("o-pw") }).then(function () { hint(false); location.href = "/"; }); });
      $("#me-logout").addEventListener("click", function () { api("POST", "/auth/logout", {}).catch(function () {}).then(function () { hint(false); location.href = "/"; }); });
    }).catch(function (e) { $("#me-loading").textContent = e.message; });
  }
})();
