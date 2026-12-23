(function () {
  "use strict";
  var d = document;

  /* 헤더 — 스크롤 시 유틸리티 접힘 */
  var onScroll = function () { d.body.classList.toggle("stuck", window.scrollY > 30); };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* Portfolio selection and locally saved properties. */
  var portfolio = d.querySelector(".portfolio-showcase");
  if (portfolio) {
    var assetCards = Array.prototype.slice.call(portfolio.querySelectorAll(".portfolio-card"));
    var assetDots = Array.prototype.slice.call(portfolio.querySelectorAll("[data-portfolio-index]"));
    var selectedAsset = 1;
    var selectAsset = function (index, scroll) {
      selectedAsset = (index + assetCards.length) % assetCards.length;
      assetCards.forEach(function (card, i) { card.classList.toggle("is-featured", i === selectedAsset); });
      assetDots.forEach(function (dot, i) { dot.setAttribute("aria-pressed", String(i === selectedAsset)); });
      if (scroll && window.matchMedia("(max-width: 800px)").matches) {
        var rail = portfolio.querySelector(".portfolio-cards");
        rail.scrollTo({ left: assetCards[selectedAsset].offsetLeft - assetCards[0].offsetLeft,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
    };
    portfolio.querySelector(".portfolio-prev").addEventListener("click", function () { selectAsset(selectedAsset - 1, true); });
    portfolio.querySelector(".portfolio-next").addEventListener("click", function () { selectAsset(selectedAsset + 1, true); });
    assetDots.forEach(function (dot, i) { dot.addEventListener("click", function () { selectAsset(i, true); }); });
    var savedAssets = [];
    try { var storedAssets = JSON.parse(localStorage.getItem("hmk-saved-assets") || "[]"); if (Array.isArray(storedAssets)) savedAssets = storedAssets; } catch (e) {}
    Array.prototype.forEach.call(portfolio.querySelectorAll("[data-save]"), function (button) {
      var key = button.getAttribute("data-save");
      button.setAttribute("aria-pressed", String(savedAssets.indexOf(key) !== -1));
      button.addEventListener("click", function () {
        var index = savedAssets.indexOf(key);
        if (index === -1) savedAssets.push(key); else savedAssets.splice(index, 1);
        button.setAttribute("aria-pressed", String(savedAssets.indexOf(key) !== -1));
        try { localStorage.setItem("hmk-saved-assets", JSON.stringify(savedAssets)); } catch (e) {}
        try { if (localStorage.getItem("hmk-auth") === "1") fetch("/api/me/saved", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ saved: savedAssets }) }).catch(function () {}); } catch (e) {}
      });
    });
    if (window.matchMedia("(max-width: 800px)").matches) selectAsset(0, false);
    var assetRail = portfolio.querySelector(".portfolio-cards");
    assetRail.addEventListener("scroll", function () {
      if (!window.matchMedia("(max-width: 800px)").matches) return;
      var railLeft = assetRail.getBoundingClientRect().left;
      var nearest = 0, distance = Infinity;
      assetCards.forEach(function (card, i) {
        var delta = Math.abs(card.getBoundingClientRect().left - railLeft);
        if (delta < distance) { distance = delta; nearest = i; }
      });
      selectAsset(nearest, false);
    }, { passive: true });
  }

  /* 모바일 드로어 */
  var toggle = d.querySelector(".nav-toggle"),
      drawer = d.querySelector(".drawer"),
      close = d.querySelector(".dclose");
  var setDrawer = function (open) {
    if (!drawer) return;
    drawer.hidden = !open;
    d.body.style.overflow = open ? "hidden" : "";
    if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
  };
  if (toggle) toggle.addEventListener("click", function () { setDrawer(drawer.hidden); });
  if (close) close.addEventListener("click", function () { setDrawer(false); });
  d.addEventListener("keydown", function (e) { if (e.key === "Escape") setDrawer(false); });

  Array.prototype.forEach.call(d.querySelectorAll(".dsec > button"), function (b) {
    b.addEventListener("click", function () {
      var sec = b.parentElement, open = sec.classList.toggle("open");
      b.setAttribute("aria-expanded", open ? "true" : "false");
    });
  });

  /* GNB 드롭다운 — 터치·키보드 */
  Array.prototype.forEach.call(d.querySelectorAll(".gnb > li"), function (li) {
    var link = li.querySelector(".gnb-link");
    if (!li.querySelector(".dropdown")) return;
    link.addEventListener("click", function (e) {
      if (window.matchMedia("(hover: none)").matches) {
        if (!li.classList.contains("open")) { e.preventDefault(); }
        Array.prototype.forEach.call(d.querySelectorAll(".gnb > li.open"), function (o) {
          if (o !== li) o.classList.remove("open");
        });
        li.classList.toggle("open");
      }
    });
  });
  d.addEventListener("click", function (e) {
    if (!e.target.closest(".gnb")) {
      Array.prototype.forEach.call(d.querySelectorAll(".gnb > li.open"), function (o) { o.classList.remove("open"); });
    }
  });

  /* 스크롤 리빌 — 한 번 나타나면 유지 */
  var rv = d.querySelectorAll(".rv");
  if ("IntersectionObserver" in window && rv.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px 12% 0px", threshold: 0.01 });
    Array.prototype.forEach.call(rv, function (el, i) {
      el.style.transitionDelay = (Math.min(i % 4, 3) * 70) + "ms";
      io.observe(el);
    });
    /* 안전장치 — 빠른 스크롤로 지나친 요소도 반드시 표시 */
    var sweep = function () {
      var vh = window.innerHeight;
      Array.prototype.forEach.call(rv, function (el) {
        if (!el.classList.contains("in") && el.getBoundingClientRect().top < vh) el.classList.add("in");
      });
    };
    window.addEventListener("scroll", sweep, { passive: true });
    window.addEventListener("load", sweep);
  } else {
    Array.prototype.forEach.call(rv, function (el) { el.classList.add("in"); });
  }

  /* 연도 */
  Array.prototype.forEach.call(d.querySelectorAll("[data-year]"), function (el) {
    el.textContent = new Date().getFullYear();
  });


  /* 로그인 상태에 따른 상단 링크 */
  var signedIn = false; try { signedIn = localStorage.getItem("hmk-auth") === "1"; } catch (e) {}
  if (signedIn) {
    Array.prototype.forEach.call(d.querySelectorAll("[data-auth-link]"), function (a) { a.textContent = "마이페이지"; a.href = "/member/"; });
    Array.prototype.forEach.call(d.querySelectorAll("[data-auth-join]"), function (a) { a.hidden = true; });
  }

  /* 첫 유입 경로 기억 + 방문 집계 */
  var landing = function () { try { return JSON.parse(sessionStorage.getItem("hmk-src") || "{}"); } catch (e) { return {}; } };
  try { if (!sessionStorage.getItem("hmk-src")) sessionStorage.setItem("hmk-src", JSON.stringify({ r: d.referrer.split("?")[0], u: new URLSearchParams(location.search).get("utm_source") || "" })); } catch (e) {}
  if (!/^\/(admin|member)\//.test(location.pathname) && !navigator.webdriver && window.fetch) {
    var src = landing();
    fetch("/api/t", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ p: location.pathname, r: src.r, u: src.u }) }).catch(function () {});
  }

  /* 관리자 페이지에서 등록한 소식을 뉴스 목록에 추가 */
  var newsBox = d.getElementById("news-list");
  if (newsBox && window.fetch) fetch("/api/news").then(function (r) { return r.ok ? r.json() : { items: [] }; }).then(function (j) {
    var cur = d.querySelector(".news-filter .chip.on"), cat = cur ? cur.getAttribute("data-cat") : "all";
    var old = Array.prototype.slice.call(newsBox.children);
    (j.items || []).forEach(function (n) {
      var mk = function (t, c, x) { var e = d.createElement(t); e.className = c; if (x) e.textContent = x; return e; };
      var a = mk("article", "post-card"), m = mk("div", "post-meta"), h = mk("h3", ""), l = mk("a", "", n.title), date = n.date.replace(/-/g, ".");
      a.setAttribute("data-cat", n.category); m.append(mk("span", "post-cat", n.category), mk("span", "post-date", date));
      l.href = "/news/post/" + n.id; l.style.color = "inherit"; h.append(l); a.append(m, h, mk("p", "", n.summary)); a.hidden = !(cat === "all" || cat === n.category);
      var next = old.filter(function (o) { var t = o.querySelector(".post-date"); return t && t.textContent <= date; })[0];
      newsBox.insertBefore(a, next || null);
    });
  }).catch(function () {});

  /* 뉴스 분류 필터 */
  var nf = d.querySelector(".news-filter");
  if (nf) {
    Array.prototype.forEach.call(nf.querySelectorAll(".chip"), function (btn) {
      btn.addEventListener("click", function () {
        var cat = btn.getAttribute("data-cat");
        Array.prototype.forEach.call(nf.querySelectorAll(".chip"), function (b) {
          var on = b === btn;
          b.classList.toggle("on", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        Array.prototype.forEach.call(d.querySelectorAll("#news-list .post-card"), function (c) {
          c.hidden = !(cat === "all" || c.getAttribute("data-cat") === cat);
        });
      });
    });
  }

  /* 문의 폼 */
  var form = d.getElementById("contact-form");
  if (form) {
    var typeInputs = form.querySelectorAll('input[name="ctype"]');
    var groups = form.querySelectorAll(".fgroup");
    var qs = new URLSearchParams(window.location.search).get("type");
    if (qs) {
      var pre = form.querySelector('input[name="ctype"][value="' + qs + '"]');
      if (pre) pre.checked = true;
    }
    var sync = function () {
      var v = form.querySelector('input[name="ctype"]:checked').value;
      Array.prototype.forEach.call(groups, function (g) {
        g.classList.toggle("on", g.getAttribute("data-for") === v);
      });
    };
    Array.prototype.forEach.call(typeInputs, function (i) { i.addEventListener("change", sync); });
    sync();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = d.getElementById("form-msg");
      var name = d.getElementById("f-name").value.trim();
      var phone = d.getElementById("f-phone").value.trim();
      var body = d.getElementById("f-body").value.trim();
      var agree = d.getElementById("f-agree").checked;
      if (!name || !phone || !body) { msg.textContent = "이름·연락처·문의 내용을 입력해 주세요."; msg.className = "form-msg err"; return; }
      if (!agree) { msg.textContent = "개인정보 수집·이용에 동의해 주세요."; msg.className = "form-msg err"; return; }
      var checked = form.querySelector('input[name="ctype"]:checked');
      var label = checked.getAttribute("data-label");
      var lines = ["[문의 유형] " + label, "[이름] " + name, "[연락처] " + phone];
      var email = d.getElementById("f-email").value.trim();
      if (email) lines.push("[이메일] " + email);
      var g = form.querySelector('.fgroup[data-for="' + checked.value + '"]');
      if (g) {
        Array.prototype.forEach.call(g.querySelectorAll("input,select"), function (el) {
          if (el.value) lines.push("[" + el.getAttribute("data-label") + "] " + el.value);
        });
      }
      lines.push("", "[문의 내용]", body);
      var byMail = function () {
        window.location.href = "mailto:hmkholdings@hmkholdings.com?subject=" +
          encodeURIComponent("[홈페이지 문의] " + label + " - " + name) +
          "&body=" + encodeURIComponent(lines.join("\n"));
        msg.textContent = "접수 서버에 연결되지 않아 메일 작성창을 열었습니다. 메일을 전송하시면 접수됩니다.";
        msg.className = "form-msg ok";
      };
      var fields = {};
      if (g) Array.prototype.forEach.call(g.querySelectorAll("input,select"), function (el) { if (el.value) fields[el.getAttribute("data-label")] = el.value; });
      var btn = form.querySelector("button[type=submit]"), first = landing();
      if (btn.disabled) return;
      btn.disabled = true; msg.textContent = "접수하고 있습니다."; msg.className = "form-msg ok";
      fetch("/api/contact", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: checked.value, name: name, phone: phone, email: email, body: body, fields: fields, agree: true, website: d.getElementById("f-web").value, ref: first.r, utm: first.u }) })
        .then(function (r) {
          var isJson = (r.headers.get("Content-Type") || "").indexOf("json") > -1;
          if (!isJson || r.status >= 500) { byMail(); return; }
          return r.json().then(function (j) {
            if (!r.ok) { msg.textContent = j.error; msg.className = "form-msg err"; return; }
            form.reset(); sync();
            msg.textContent = "접수되었습니다" + (j.id ? " (접수번호 " + j.id + ")" : "") + ". 영업일 기준 2일 안에 회신드리겠습니다."; msg.className = "form-msg ok";
          });
        }).catch(byMail).then(function () { btn.disabled = false; });
    });
  }
})();
