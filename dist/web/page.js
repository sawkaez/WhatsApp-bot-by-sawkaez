/**
 * Однофайловый интерфейс панели: HTML + CSS + клиентский JS.
 * ВАЖНО: в клиентском скрипте используется строковая конкатенация вместо
 * шаблонных литералов ${}, чтобы не экранировать их внутри строки.
 */
export const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="ru" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>WA Moderator — панель</title>
<style>
:root {
  --bg: #0f1216; --panel: #171c24; --panel2: #1d232e; --text: #e6e9ef; --muted: #8b95a5;
  --border: #262e3b; --accent: #25d366; --accent2: #128c7e; --danger: #e5534b; --warn: #d4a72c;
}
[data-theme="light"] {
  --bg: #f4f6f9; --panel: #ffffff; --panel2: #eef1f5; --text: #1a2230; --muted: #5b6575;
  --border: #d9dfe8; --accent: #128c7e; --accent2: #25d366; --danger: #c93c34; --warn: #9a7b12;
}
* { box-sizing: border-box; }
/* Страховка: display:flex/grid в CSS перебивает браузерный display:none атрибута
   hidden — без этого #loginOverlay не скрывался после входа. */
[hidden] { display: none !important; }
body { margin: 0; background: var(--bg); color: var(--text);
  font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
header { display: flex; align-items: center; gap: 12px; padding: 12px 20px;
  background: var(--panel); border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 10; }
header h1 { font-size: 17px; margin: 0; font-weight: 600; }
header .spacer { flex: 1; }
main { padding: 20px; max-width: 1200px; margin: 0 auto; }
.card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px;
  padding: 16px; margin-bottom: 16px; }
.card h2 { margin: 0 0 12px; font-size: 14px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
button { font: inherit; cursor: pointer; border-radius: 8px; border: 1px solid var(--border);
  background: var(--panel2); color: var(--text); padding: 6px 12px; }
button:hover { border-color: var(--accent); }
button.primary { background: var(--accent); border-color: var(--accent); color: #04140a; font-weight: 600; }
button.danger { color: var(--danger); border-color: var(--danger); background: transparent; }
button.danger:hover { background: var(--danger); color: #fff; }
button.icon { padding: 4px 8px; font-size: 12px; }
input[type=text], input[type=password], input[type=number], textarea {
  font: inherit; background: var(--panel2); color: var(--text); border: 1px solid var(--border);
  border-radius: 8px; padding: 7px 10px; width: 100%; }
textarea { resize: vertical; min-height: 60px; }
.badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.badge.online { background: rgba(37,211,102,.15); color: var(--accent); }
.badge.offline { background: rgba(229,83,75,.15); color: var(--danger); }
.badge.connecting { background: rgba(212,167,44,.15); color: var(--warn); }
.switch { position: relative; width: 40px; height: 22px; display: inline-block; vertical-align: middle; }
.switch input { opacity: 0; width: 0; height: 0; }
.switch .track { position: absolute; inset: 0; border-radius: 999px; background: var(--border); transition: .15s; }
.switch .track::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px;
  border-radius: 50%; background: var(--muted); transition: .15s; }
.switch input:checked + .track { background: var(--accent); }
.switch input:checked + .track::after { transform: translateX(18px); background: #fff; }
.row { display: flex; align-items: center; justify-content: space-between; padding: 6px 0; gap: 10px; }
.row + .row { border-top: 1px dashed var(--border); }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.tag { background: var(--panel2); border: 1px solid var(--border); border-radius: 999px;
  padding: 3px 10px; font-size: 13px; display: inline-flex; align-items: center; gap: 6px; }
.tag button { border: none; background: none; padding: 0; color: var(--muted); font-size: 14px; }
.tag button:hover { color: var(--danger); }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); }
th { color: var(--muted); font-weight: 600; font-size: 12px; text-transform: uppercase; }
.muted { color: var(--muted); }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
.qr { background: #fff; padding: 12px; border-radius: 10px; display: inline-block; }
.qr img { display: block; }
.log { max-height: 340px; overflow-y: auto; font-size: 12.5px; }
.log .entry { padding: 5px 8px; border-bottom: 1px solid var(--border); display: flex; gap: 10px; }
.log .kind { min-width: 74px; font-weight: 600; text-transform: uppercase; font-size: 11px; }
.kind.link { color: var(--warn); } .kind.spam { color: var(--danger); } .kind.badword { color: #e05fd0; }
.kind.warn { color: var(--warn); } .kind.kick, .kind.ban { color: var(--danger); }
.kind.mute, .kind.unmute, .kind.settings { color: var(--accent2); }
details summary { cursor: pointer; font-weight: 600; padding: 4px 0; }
details[open] summary { color: var(--accent); }
.section { margin-top: 10px; }
.small { font-size: 12px; }
#loginOverlay { position: fixed; inset: 0; background: var(--bg); display: flex;
  align-items: center; justify-content: center; z-index: 100; }
#loginOverlay .card { width: 320px; }
.flex { display: flex; gap: 8px; align-items: center; }
.grow { flex: 1; }
.toast { position: fixed; bottom: 18px; right: 18px; background: var(--panel); border: 1px solid var(--border);
  border-radius: 10px; padding: 10px 16px; opacity: 0; transition: opacity .2s; pointer-events: none; }
.toast.show { opacity: 1; }
.toast.err { border-color: var(--danger); color: var(--danger); }
</style>
</head>
<body>
<div id="loginOverlay" hidden>
  <div class="card">
    <h2>Вход в панель</h2>
    <div class="section"><input type="password" id="pw" placeholder="Пароль из DASHBOARD_PASSWORD" autofocus></div>
    <div class="section"><button class="primary" style="width:100%" id="loginBtn">Войти</button></div>
    <div class="muted small" id="loginErr"></div>
  </div>
</div>

<header>
  <h1>🤖 WA Moderator</h1>
  <span id="statusBadge" class="badge connecting">…</span>
  <span class="spacer"></span>
  <button id="themeBtn" title="Тема">🌓</button>
  <button id="logoutBtn">Выйти</button>
</header>

<main>
  <div class="grid">
    <div class="card">
      <h2>Статус бота</h2>
      <div id="statusBody" class="small muted">Загрузка…</div>
    </div>
    <div class="card" id="qrCard" hidden>
      <h2>Привязка устройства</h2>
      <div class="qr"><img id="qrImg" alt="QR"></div>
      <div class="muted small section">WhatsApp → Настройки → Связанные устройства → Привязка устройства</div>
    </div>
  </div>

  <div class="card">
    <h2>Группы</h2>
    <div id="groups"></div>
  </div>

  <div class="card">
    <h2>Объявления</h2>
    <div class="section">
      <input type="text" id="annTitle" placeholder="Заголовок (необязательно)">
    </div>
    <div class="section">
      <textarea id="annContent" placeholder="Текст объявления"></textarea>
    </div>
    <div class="section flex">
      <select id="annTarget" style="flex:1"></select>
      <label class="small"><input type="checkbox" id="annMention"> Упомянуть всех</label>
      <label class="small"><input type="checkbox" id="annPin"> Закрепить</label>
    </div>
    <div class="section flex">
      <input type="text" id="annSchedule" placeholder="Расписание: HH:MM пн,ср,пт (пусто = сейчас)" class="grow">
      <button class="primary" id="annSend">Отправить</button>
    </div>
    <div class="section" id="annList"></div>
  </div>

  <div class="card">
    <h2>Рекомендации помощника</h2>
    <div id="advice"></div>
  </div>

  <div class="card">
    <h2>Живой лог модерации</h2>
    <div class="log" id="log"></div>
  </div>
</main>

<div class="toast" id="toast"></div>

<script>
"use strict";
var $ = function (s) { return document.querySelector(s); };
var esc = function (s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
};
var jidShort = function (j) { return String(j || "").split("@")[0] || "—"; };

function toast(text, isErr) {
  var t = $("#toast");
  t.textContent = text;
  t.className = "toast show" + (isErr ? " err" : "");
  setTimeout(function () { t.className = "toast"; }, 2600);
}

function api(method, url, body) {
  return fetch(url, {
    method: method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  }).then(function (res) {
    if (res.status === 401 && url !== "/api/login") { showLogin(); throw new Error("unauthorized"); }
    if (!res.ok) {
      return res.json().then(function (d) { throw new Error(d.error || ("HTTP " + res.status)); },
        function () { throw new Error("HTTP " + res.status); });
    }
    return res.json();
  });
}
var get = function (u) { return api("GET", u); };
var post = function (u, b) { return api("POST", u, b); };

/* ---------- Авторизация ---------- */
function showLogin() { $("#loginOverlay").hidden = false; }
function hideLogin() { $("#loginOverlay").hidden = true; }

function doLogin() {
  var pw = $("#pw").value;
  post("/api/login", { password: pw }).then(function () {
    // Сессия истекла при открытой странице: живой лог сам не переподключится.
    if (initialized) { location.reload(); return; }
    hideLogin();
    init();
  }).catch(function (e) {
    $("#loginErr").textContent = e.message === "wrong_password" ? "Неверный пароль"
      : e.message === "too_many_attempts" ? "Слишком много попыток, подождите" : "Ошибка входа";
  });
}
$("#loginBtn").onclick = doLogin;
$("#pw").addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
$("#logoutBtn").onclick = function () {
  post("/api/logout").finally(function () { location.reload(); });
};

/* ---------- Тема ---------- */
$("#themeBtn").onclick = function () {
  var h = document.documentElement;
  var next = h.getAttribute("data-theme") === "dark" ? "light" : "dark";
  h.setAttribute("data-theme", next);
  try { localStorage.setItem("wamod_theme", next); } catch (e) {}
};
try {
  var savedTheme = localStorage.getItem("wamod_theme");
  if (savedTheme) document.documentElement.setAttribute("data-theme", savedTheme);
} catch (e) {}

/* ---------- Статус ---------- */
var statusTimer = null;
function refreshStatus() {
  get("/api/status").then(function (s) {
    var badge = $("#statusBadge");
    badge.className = "badge " + s.state;
    badge.textContent = s.state === "online" ? "онлайн" : s.state === "offline" ? "офлайн" : "подключение…";
    var rows = [];
    rows.push('<div class="row"><span class="muted">Состояние</span><b>' + esc(badge.textContent) + "</b></div>");
    if (s.user && s.user.id) rows.push('<div class="row"><span class="muted">Номер</span><span class="mono">' + esc(jidShort(s.user.id)) + "</span></div>");
    if (s.user && s.user.name) rows.push('<div class="row"><span class="muted">Имя</span><span>' + esc(s.user.name) + "</span></div>");
    rows.push('<div class="row"><span class="muted">С</span><span class="muted small">' + new Date(s.since).toLocaleString("ru-RU") + "</span></div>");
    if (s.lastError) rows.push('<div class="row"><span class="muted">Ошибка</span><span class="small">' + esc(s.lastError) + "</span></div>");
    if (s.canReconnect) rows.push('<div class="section"><button id="reconnectBtn">🔄 Переподключить</button></div>');
    $("#statusBody").innerHTML = rows.join("");
    var rb = $("#reconnectBtn");
    if (rb) rb.onclick = function () {
      post("/api/reconnect").then(function () { toast("Переподключение…"); })
        .catch(function (e) { toast(e.message, true); });
    };
    $("#qrCard").hidden = !s.qrDataUrl;
    if (s.qrDataUrl) $("#qrImg").src = s.qrDataUrl;
  }).catch(function () {});
}

/* ---------- Группы ---------- */
function tagList(items, removeUrl, keyField) {
  if (!items.length) return '<span class="muted small">пусто</span>';
  return items.map(function (it) {
    var val = typeof it === "string" ? it : it[keyField];
    var suffix = (typeof it === "object" && it.isRegex) ? ' <span class="muted">regex</span>' : "";
    return '<span class="tag">' + esc(val) + suffix +
      ' <button data-rm="' + esc(val) + '" title="Удалить">×</button></span>';
  }).join("");
}

function bindTags(container, items, addUrl, removeUrl, addBody, keyField, reload) {
  var list = container.querySelector(".tags");
  list.innerHTML = tagList(items, removeUrl, keyField);
  list.querySelectorAll("button[data-rm]").forEach(function (b) {
    b.onclick = function () {
      var body = {};
      body[keyField] = b.getAttribute("data-rm");
      post(removeUrl, body).then(reload).catch(function (e) { toast(e.message, true); });
    };
  });
  var btn = container.querySelector("button[data-add]");
  var input = container.querySelector("input[data-new]");
  btn.onclick = function () {
    var v = input.value.trim();
    if (!v) return;
    var body = addBody(v);
    input.value = "";
    post(addUrl, body).then(reload).catch(function (e) { toast(e.message, true); });
  };
  input.addEventListener("keydown", function (e) { if (e.key === "Enter") btn.click(); });
}

function loadGroupDetail(jid, container) {
  container.innerHTML = '<div class="muted small">Загрузка…</div>';
  Promise.all([
    get("/api/groups/" + encodeURIComponent(jid) + "/words"),
    get("/api/groups/" + encodeURIComponent(jid) + "/whitelist"),
    get("/api/groups/" + encodeURIComponent(jid) + "/warns"),
    get("/api/groups/" + encodeURIComponent(jid) + "/faq"),
  ]).then(function (res) {
    var words = res[0], wl = res[1], warns = res[2], faq = res[3];
    var html = '<div class="section"><b>Стоп-слова</b><div class="tags"></div>' +
      '<div class="flex"><input class="grow" type="text" data-new placeholder="Слово или фраза">' +
      '<button data-add>Добавить</button></div></div>';

    html += '<div class="section"><b>Белый список доменов</b>' +
      (wl.global.length ? '<div class="small muted">Глобальный: ' + esc(wl.global.join(", ")) + "</div>" : "") +
      '<div class="tags wl"></div>' +
      '<div class="flex"><input class="grow" type="text" data-newwl placeholder="example.com">' +
      '<button data-addwl>Добавить</button></div></div>';

    html += '<div class="section"><b>Нарушители</b><div class="warns"></div></div>';

    html += '<div class="section"><b>FAQ (вопрос → ответ)</b><div class="faqlist"></div>' +
      '<div class="flex"><input class="grow" type="text" data-newfaq-q placeholder="Вопрос">' +
      '<input class="grow" type="text" data-newfaq-a placeholder="Ответ">' +
      '<button data-addfaq>Добавить</button></div></div>';

    container.innerHTML = html;

    var base = "/api/groups/" + encodeURIComponent(jid);
    bindTags(container.querySelectorAll(".section")[0], words, base + "/words/add", base + "/words/remove",
      function (v) { return { pattern: v }; }, "pattern",
      function () { loadGroupDetail(jid, container); });

    var wlSection = container.querySelectorAll(".section")[1];
    (function () {
      var list = wlSection.querySelector(".tags.wl");
      list.innerHTML = tagList(wl.chat, null, null);
      list.querySelectorAll("button[data-rm]").forEach(function (b) {
        b.onclick = function () {
          post(base + "/whitelist/remove", { domain: b.getAttribute("data-rm") })
            .then(function () { loadGroupDetail(jid, container); })
            .catch(function (e) { toast(e.message, true); });
        };
      });
      var btn = wlSection.querySelector("button[data-addwl]");
      var input = wlSection.querySelector("input[data-newwl]");
      btn.onclick = function () {
        var v = input.value.trim();
        if (!v) return;
        post(base + "/whitelist/add", { domain: v })
          .then(function () { loadGroupDetail(jid, container); })
          .catch(function (e) { toast(e.message, true); });
      };
      input.addEventListener("keydown", function (e) { if (e.key === "Enter") btn.click(); });
    })();

    var w = container.querySelector(".warns");
    if (!warns.users.length) {
      w.innerHTML = '<span class="muted small">нарушителей нет</span>';
    } else {
      var rows = warns.users.map(function (u) {
        return "<tr><td class='mono'>" + esc(jidShort(u.userJid)) + "</td>" +
          "<td><b>" + u.count + "</b>/" + warns.maxWarns + "</td>" +
          "<td class='muted small'>" + new Date(u.updatedAt * 1000).toLocaleString("ru-RU") + "</td>" +
          "<td class='flex'>" +
          "<button class='icon' data-unwarn='" + esc(u.userJid) + "'>Снять варн</button>" +
          "<button class='icon danger' data-kick='" + esc(u.userJid) + "'>Кикнуть</button>" +
          "</td></tr>";
      }).join("");
      w.innerHTML = "<table><tr><th>Участник</th><th>Варны</th><th>Обновлено</th><th></th></tr>" + rows + "</table>";
      w.querySelectorAll("button[data-unwarn]").forEach(function (b) {
        b.onclick = function () {
          post(base + "/unwarn", { userJid: b.getAttribute("data-unwarn") })
            .then(function () { loadGroupDetail(jid, container); })
            .catch(function (e) { toast(e.message, true); });
        };
      });
      w.querySelectorAll("button[data-kick]").forEach(function (b) {
        b.onclick = function () {
          var u = b.getAttribute("data-kick");
          if (!confirm("Исключить " + jidShort(u) + " из группы?")) return;
          post(base + "/kick", { userJid: u })
            .then(function () { toast("Исключён"); loadGroupDetail(jid, container); })
            .catch(function (e) { toast("Ошибка: " + e.message, true); });
        };
      });
    }
    var faqSection = container.querySelectorAll(".section")[3];
    (function () {
      var list = faqSection.querySelector(".faqlist");
      list.innerHTML = faq.length
        ? faq.map(function (f) {
            return "<div class='row'><span class='small grow'><b>#" + f.id + "</b> " + esc(f.question) +
              " <span class='muted'>→</span> " + esc(f.answer) + "</span>" +
              "<button class='icon danger' data-delfaq='" + f.id + "' title='Удалить'>×</button></div>";
          }).join("")
        : '<span class="muted small">пусто</span>';
      list.querySelectorAll("button[data-delfaq]").forEach(function (b) {
        b.onclick = function () {
          post(base + "/faq/remove", { id: Number(b.getAttribute("data-delfaq")) })
            .then(function () { loadGroupDetail(jid, container); })
            .catch(function (e) { toast(e.message, true); });
        };
      });
      var btn = faqSection.querySelector("button[data-addfaq]");
      btn.onclick = function () {
        var q = faqSection.querySelector("input[data-newfaq-q]").value.trim();
        var a = faqSection.querySelector("input[data-newfaq-a]").value.trim();
        if (!q || !a) return;
        post(base + "/faq/add", { question: q, answer: a })
          .then(function () { loadGroupDetail(jid, container); })
          .catch(function (e) { toast(e.message, true); });
      };
    })();
  }).catch(function (e) {
    container.innerHTML = '<div class="muted small">Ошибка загрузки: ' + esc(e.message) + "</div>";
  });
}

function refreshGroups() {
  get("/api/groups").then(function (groups) {
    var root = $("#groups");
    refreshAnnTargets(groups);
    // Перерисовка закрыла бы раскрытую группу и стёрла набранный в ней текст.
    if (root.querySelector("details[open]")) return;
    if (!groups.length) {
      root.innerHTML = '<div class="muted">Пока нет известных групп. Добавьте бота в группу и выдайте ему администратора.</div>';
      return;
    }
    root.innerHTML = groups.map(function (g, i) {
      var name = g.subject || g.jid;
      var s = g.settings;
      return '<details data-jid="' + esc(g.jid) + '"><summary>' + esc(name) +
        ' <span class="muted small mono">' + esc(g.jid) + "</span></summary>" +
        '<div class="row"><span>Анти-ссылки</span><label class="switch"><input type="checkbox" data-toggle="antilink" data-jid="' + esc(g.jid) + '"' + (s.antilink ? " checked" : "") + '><span class="track"></span></label></div>' +
        '<div class="row"><span>Анти-спам</span><label class="switch"><input type="checkbox" data-toggle="antispam" data-jid="' + esc(g.jid) + '"' + (s.antispam ? " checked" : "") + '><span class="track"></span></label></div>' +
        '<div class="row"><span>Приветствия</span><label class="switch"><input type="checkbox" data-toggle="welcome" data-jid="' + esc(g.jid) + '"' + (s.welcomeEnabled ? " checked" : "") + '><span class="track"></span></label></div>' +
        '<div class="row"><span class="muted small">Стоп-слов: ' + g.badwords + " · доменов: " + g.whitelist + " · нарушителей: " + g.violators +
        (g.mutedUntil ? ' · <span style="color:var(--warn)">🔇 до ' + new Date(g.mutedUntil).toLocaleTimeString("ru-RU") + "</span>" : "") +
        '</span></div>' +
        '<div class="section"><span class="muted small">Текст приветствия ({user} — упоминание)</span>' +
        '<div class="flex"><input class="grow" type="text" data-welcome="' + esc(g.jid) + '" value="' + esc(s.welcomeText) + '">' +
        '<button data-savewelcome="' + esc(g.jid) + '">Сохранить</button></div></div>' +
        '<div class="detail section"></div></details>';
    }).join("");

    root.querySelectorAll("input[data-toggle]").forEach(function (el) {
      el.onchange = function () {
        post("/api/groups/" + encodeURIComponent(el.getAttribute("data-jid")) + "/toggle",
          { key: el.getAttribute("data-toggle"), value: el.checked })
          .then(function () { toast("Сохранено"); })
          .catch(function (e) { toast(e.message, true); el.checked = !el.checked; });
      };
    });
    root.querySelectorAll("button[data-savewelcome]").forEach(function (el) {
      el.onclick = function () {
        var jid = el.getAttribute("data-savewelcome");
        // Не ищем input селектором по значению атрибута (jid может содержать
        // кавычки/слэши и сломать CSS-селектор) — идём от общего контейнера.
        var row = el.closest(".flex");
        var input = row ? row.querySelector("input[data-welcome]") : null;
        if (!input) return;
        post("/api/groups/" + encodeURIComponent(jid) + "/welcome-text", { text: input.value })
          .then(function () { toast("Шаблон сохранён"); })
          .catch(function (e) { toast(e.message, true); });
      };
    });
    root.querySelectorAll("details").forEach(function (d) {
      d.addEventListener("toggle", function () {
        if (d.open) loadGroupDetail(d.getAttribute("data-jid"), d.querySelector(".detail"));
      });
    });
  }).catch(function () {});
}

/* ---------- Объявления ---------- */
var ANN_STATUS = { pending: "ожидает", sent: "отправлено", active: "по расписанию", paused: "на паузе" };

function refreshAnnTargets(groups) {
  var sel = $("#annTarget");
  var chosen = sel.options.length ? sel.value : "all";
  var opts = '<option value="all">📢 Все группы</option>';
  for (var i = 0; i < groups.length; i++) {
    opts += '<option value="' + esc(groups[i].jid) + '">' + esc(groups[i].subject || groups[i].jid) + "</option>";
  }
  sel.innerHTML = opts;
  // Без этого автообновление молча сбрасывало выбор на «Все группы». Если выбранная
  // группа исчезла, значение станет пустым и сервер отклонит отправку.
  sel.value = chosen;
}

function refreshAnnouncements() {
  get("/api/announcements").then(function (list) {
    var root = $("#annList");
    if (!list.length) {
      root.innerHTML = '<div class="muted small">Объявлений пока нет.</div>';
      return;
    }
    root.innerHTML = list.map(function (a) {
      var sched = a.schedule
        ? " · ⏰ " + esc(a.schedule.time) + (a.schedule.days.length ? " по дням " + a.schedule.days.join(",") : " ежедневно")
        : "";
      var next = a.nextRun ? ' · <span class="muted">след.: ' + new Date(a.nextRun).toLocaleString("ru-RU") + "</span>" : "";
      var last = a.lastSentAt ? ' · <span class="muted">отпр.: ' + new Date(a.lastSentAt * 1000).toLocaleString("ru-RU") + "</span>" : "";
      var targets = a.targetJids === "all" ? "все группы" : a.targetJids.length + " гр.";
      var flags = (a.mentionAll ? " 🔔" : "") + (a.pinMessage ? " 📌" : "");
      return '<div class="row"><div class="grow"><b>' + esc(a.title || a.content.slice(0, 40)) + "</b>" + flags +
        ' <span class="badge connecting">' + esc(ANN_STATUS[a.status] || a.status) + "</span>" +
        '<div class="muted small">' + esc(targets) + sched + next + last + "</div></div>" +
        '<div class="flex">' +
        '<button class="icon" data-annsend="' + a.id + '" title="Отправить снова">↻</button>' +
        (a.status === "paused"
          ? '<button class="icon" data-annresume="' + a.id + '" title="Возобновить">▶</button>'
          : '<button class="icon" data-annpause="' + a.id + '" title="Пауза">⏸</button>') +
        '<button class="icon danger" data-anndel="' + a.id + '" title="Удалить">×</button>' +
        "</div></div>";
    }).join("");

    var reload = function () { refreshAnnouncements(); };
    root.querySelectorAll("button[data-annsend]").forEach(function (b) {
      b.onclick = function () {
        post("/api/announcements/" + b.getAttribute("data-annsend") + "/send")
          .then(function (r) { toast("Отправлено в " + (r.sent || 0) + " гр."); reload(); })
          .catch(function (e) { toast(e.message, true); });
      };
    });
    root.querySelectorAll("button[data-annpause]").forEach(function (b) {
      b.onclick = function () { post("/api/announcements/" + b.getAttribute("data-annpause") + "/pause").then(reload).catch(function (e) { toast(e.message, true); }); };
    });
    root.querySelectorAll("button[data-annresume]").forEach(function (b) {
      b.onclick = function () { post("/api/announcements/" + b.getAttribute("data-annresume") + "/resume").then(reload).catch(function (e) { toast(e.message, true); }); };
    });
    root.querySelectorAll("button[data-anndel]").forEach(function (b) {
      b.onclick = function () {
        if (!confirm("Удалить объявление?")) return;
        post("/api/announcements/" + b.getAttribute("data-anndel") + "/delete").then(reload).catch(function (e) { toast(e.message, true); });
      };
    });
  }).catch(function () {});
}

$("#annSend").onclick = function () {
  var content = $("#annContent").value.trim();
  if (!content) { toast("Введите текст объявления", true); return; }
  var target = $("#annTarget").value;
  var payload = {
    title: $("#annTitle").value.trim(),
    content: content,
    targets: target === "all" ? "all" : [target],
    mentionAll: $("#annMention").checked,
    pin: $("#annPin").checked,
    scheduleInput: $("#annSchedule").value.trim() || null,
  };
  post("/api/announcements", payload)
    .then(function (r) {
      toast(r.sent != null ? "Отправлено в " + r.sent + " гр." : "Запланировано");
      $("#annContent").value = "";
      refreshAnnouncements();
    })
    .catch(function (e) {
      toast(e.message === "bad_schedule" ? "Неверный формат расписания (например: 09:30 пн,ср,пт)"
        : e.message === "bot_offline" ? "Бот офлайн — рассылка недоступна" : e.message, true);
    });
};

/* ---------- Рекомендации помощника ---------- */
function refreshAdvice() {
  get("/api/advice").then(function (groups) {
    var root = $("#advice");
    if (!groups.length) {
      root.innerHTML = '<div class="muted small">✅ Замечаний нет — настройки выглядят разумно.</div>';
      return;
    }
    root.innerHTML = groups.map(function (g) {
      return "<div class='section'><b class='mono small'>" + esc(jidShort(g.chatJid)) + "</b><ol class='small'>" +
        g.advice.map(function (a) { return "<li>" + esc(a.text) + "</li>"; }).join("") + "</ol></div>";
    }).join("");
  }).catch(function () {});
}

/* ---------- Лог ---------- */
var lastLogId = 0;
function logLine(e) {
  return '<div class="entry"><span class="muted small">' + new Date(e.createdAt * 1000).toLocaleTimeString("ru-RU") + "</span>" +
    '<span class="kind ' + esc(e.kind) + '">' + esc(e.kind) + "</span>" +
    '<span class="mono">' + esc(jidShort(e.userJid)) + "</span>" +
    '<span class="muted">' + esc(jidShort(e.chatJid)) + "</span>" +
    '<span>' + esc(e.detail) + "</span></div>";
}
function prependLog(e) {
  var root = $("#log");
  root.insertAdjacentHTML("afterbegin", logLine(e));
  while (root.children.length > 200) root.removeChild(root.lastChild);
}
function initLog() {
  get("/api/logs/latest?limit=100").then(function (rows) {
    $("#log").innerHTML = rows.map(logLine).join("") || '<div class="muted small">Пока пусто.</div>';
    if (rows.length) lastLogId = rows[0].id;
  }).catch(function () {});
  var es = new EventSource("/api/logs/stream");
  es.onmessage = function (ev) {
    try { prependLog(JSON.parse(ev.data)); } catch (e) {}
  };
}

/* ---------- Запуск ---------- */
var initialized = false;
function init() {
  if (initialized) return;
  initialized = true;
  refreshStatus();
  refreshGroups();
  refreshAnnouncements();
  refreshAdvice();
  initLog();
  statusTimer = setInterval(refreshStatus, 4000);
  setInterval(refreshGroups, 15000);
  setInterval(refreshAdvice, 60000);
}

get("/api/me").then(function () { hideLogin(); init(); }).catch(function () { showLogin(); });
</script>
</body>
</html>`;
//# sourceMappingURL=page.js.map