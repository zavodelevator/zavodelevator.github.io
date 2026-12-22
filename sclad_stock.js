// Склад: спіралі / сегменти / штрипс — залишки + режим списання.
// Усе через наявні Apps Script (нового скрипта немає):
//  - реєстр спіралей: SP_READ; реєстр сегментів/штрипсу — статичні файли *_seed.js (початкові залишки);
//  - рух (прихід/списання) усіх трьох складів — один аркуш move: SP_MOVE_READ / SP_WRITE.
//    id руху: спіраль = n_p, сегмент = SEG-<рядок аркуша segment>, штрипс = STR-<n_p>.
const SP_READ = "https://script.google.com/macros/s/AKfycby1pO_94xtHo1m6LhtMEB8RlsBt6XkIq3FNSgTktGHn0xHmTrPjuJiNLy0CminF7t-YtQ/exec";
const SP_MOVE_READ = "https://script.google.com/macros/s/AKfycbyWDKmixxIOMG-ci3evfbLorrkXX41_bP6qmAWqR24Y_36HAZ6bnfYJ7OZwKjs_Dwi9Zw/exec";
const SP_WRITE = "https://script.google.com/macros/s/AKfycbxitVPkElsXFU19qbN09FCT2kHYDoTYpfG05z84ltlzUf7XpILyiaUAktt9Eyb7v1KzLg/exec";
// Вхід: користувач + пароль (SHA-256 з сіллю; це захист інтерфейсу — серверної перевірки в старих скриптах немає).
// Пізніше логіни/права переїдуть у CRM.
const SALT = "sklad-hzett-v2";
// хеш пароля -> користувач. Пароль = ДДММРР дати народження; генерується tools/stock_users.py
const PW_HASH = {"6133ee253556a7a0ac10ace7c1beaef7e1d71fbf2c0d6b74019fb2e1ec614ca5": "nadiya", "c521844cee376294a0d0a374c4f4547e9c65eb4a24f5bdca36e7a899de91e0f3": "viktor", "2cea995fd6d58e1b8d30186bd5c7bf8f847369698a980b30313fab0ecb84420f": "andriy"};
const USERS = {
  nadiya: { name: "Козакевич Надія Павлівна", scopes: ["spiral", "segment", "strip"] },
  viktor: { name: "Бурилко Віктор", scopes: ["strip"] },
  andriy: { name: "Павленко Андрій", scopes: ["segment"] }
};
let auth = JSON.parse(sessionStorage.getItem("stock_auth") || "null"); // {token,user,name,scopes}
let stock = "spiral", items = [], moves = {}, apiNote = "";

const r3 = n => Math.round(n * 1000) / 1000;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = v => parseFloat(String(v ?? "").replace(",", ".")) || 0;
const fmtDate = t => { const d = new Date(t); return isNaN(d) ? String(t) : d.toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" }); };

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

function groupMoves(list) {
  const m = {};
  (list || []).forEach(x => { const id = String(x.id ?? x.ID ?? x.n_p ?? "").trim(); (m[id] = m[id] || []).push(x); });
  return m;
}

function adjust(base, id) {
  return (moves[id] || []).reduce((s, m) => s + num(m.dt) - num(m.kt), base);
}

function logout() { auth = null; sessionStorage.removeItem("stock_auth"); showLogin(); }
function showLogin(msg) {
  $("#loginErr").text(msg || ""); $("#loginBox").show(); $("#pw").val("").focus(); $("#app").hide(); $("#whoBox").hide(); closeModal();
}
function applyAuth() {
  $("#loginBox").hide(); $("#app").show();
  $("#who").text(auth.name); $("#whoBox").show();
  $("#stockSwitch label").each(function () {
    const v = $(this).find("input").val(), ok = auth.scopes.includes(v);
    $(this).toggle(ok);
  });
  if (!auth.scopes.includes(stock)) {
    stock = auth.scopes[0];
    $("#stockSwitch label").removeClass("active").has(`input[value="${stock}"]`).addClass("active").find("input").prop("checked", true);
  }
  load();
}

async function load() {
  $("#tbl tbody").html('<tr><td colspan="9">Завантаження…</td></tr>');
  apiNote = "";
  try {
    if (stock === "spiral") {
      const [a, mv] = await Promise.all([getJson(SP_READ), getJson(SP_MOVE_READ)]);
      moves = groupMoves(mv);
      items = a.map(x => ({
        id: String(x.n_p), sort: [num(x.dd), num(x.d), num(x.p)],
        label: `${x.dd}/${x.d}/${x.p}/${x.l_r === "Права" ? "R" : "L"} S-${x.s}мм`,
        sub: `L-${x.l}м`, place: `${x.sclad}*${x.stilaj}*${x.place_on_sclad}`, code: String(x.n_p),
        base: num(x.saldo_prc), saldo: adjust(num(x.saldo_prc), String(x.n_p)), unit: "шт", step: 1, len: num(x.l)
      }));
    } else if (stock === "segment") {
      moves = groupMoves(await getJson(SP_MOVE_READ));
      items = SEGMENT_SEED.map(x => ({
        id: x.id, sort: [x.dd, x.d, x.p],
        label: `${x.dd}/${x.d}/${x.p}/${x.lr === "Права" ? "R" : x.lr === "Ліва" ? "L" : "?"} S-${x.s}мм`,
        sub: "сегмент", place: x.pos || "", code: x.id,
        base: x.base, saldo: adjust(x.base, x.id), unit: "шт", step: 1
      }));
    } else {
      moves = groupMoves(await getJson(SP_MOVE_READ));
      items = STRIP_SEED.map(x => ({
        id: "STR-" + x.n_p, sort: [num(x.width), num(x.thickness), 0],
        label: x.name, sub: `${x.thickness}×${x.width}`, place: "", code: String(x.n_p),
        base: num(x.on_start), saldo: r3(adjust(num(x.on_start), "STR-" + x.n_p)), unit: x.unit, step: x.unit === "т" ? 0.001 : 1,
        price: num(x.price)
      }));
    }
    items.sort((a, b) => a.sort[0] - b.sort[0] || a.sort[1] - b.sort[1] || a.sort[2] - b.sort[2]);
  } catch (e) {
    items = []; moves = {}; apiNote = "помилка: " + e.message;
  }
  render();
}

function matches(it, q) {
  const hay = (it.label + " " + it.code + " " + it.sub + " " + it.place).toLowerCase().replace(/x/g, "x");
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(t => hay.includes(t) || hay.replace(/[×х]/g, "x").includes(t));
}

// ---- Журнал руху (create/update/delete) ----
// У реєстрі (аркуш move) кожна дія з нового додатка пишеться ДВОМА рядками:
//  1) подія: id "EV:<позиція>", description "<№ руху>|C|U|D", dt/kt = стан руху після дії, note "[підпис] текст" — повний журнал, нічого не видаляється;
//  2) ефект: id "<позиція>", note "#<№ руху> C|U|D …", dt/kt = різниця до залишку — тому залишок = початковий + Σ(рядків позиції), як і в старих сторінках.
// Додаток показує лише останній стан кожного руху; видалені (D) не показує.
const newMid = () => "M" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const isEffect = m => /^#M/.test(String(m.note || ""));
const userOf = n => (String(n || "").match(/^\[([^\]]+)\]\s*(.*)$/) || [null, "", String(n || "")]);

function visibleMoves(id) {
  const legacy = (moves[id] || []).filter(m => !isEffect(m)).map(m => ({ legacy: true, ts: m.timestamp, dt: num(m.dt), kt: num(m.kt), note: m.note || "", user: userOf(m.note)[1], text: userOf(m.note)[2] }));
  const st = {}, order = [];
  (moves["EV:" + id] || []).map((m, i) => ({ m, i })).sort((x, y) => new Date(x.m.timestamp) - new Date(y.m.timestamp) || x.i - y.i).forEach(({ m }) => {
    const [mid, op] = String(m.description).split("|"), [, user, text] = [0, userOf(m.note)[1], userOf(m.note)[2]];
    if (!st[mid]) { st[mid] = { mid, ts: m.timestamp, edits: 0 }; order.push(mid); }
    Object.assign(st[mid], { op, dt: num(m.dt), kt: num(m.kt), user, text, last: m.timestamp });
    if (op === "U") st[mid].edits++;
  });
  return legacy.concat(order.map(k => st[k]).filter(x => x.op !== "D")).sort((a, b) => new Date(a.ts) - new Date(b.ts));
}

let modalId = null;
function histList(it) {
  const list = visibleMoves(it.id).sort((x, y) => new Date(y.ts) - new Date(x.ts));
  if (!list.length) return '<div class="text-muted small p-2">Руху ще не було</div>';
  return list.map(m => {
    const kt = m.kt > 0, amt = kt ? m.kt : m.dt;
    const tools = m.mid ? `<span class="mv-tools"><button type="button" class="mvEdit" data-id="${esc(it.id)}" data-mid="${m.mid}" title="Змінити">✎</button><button type="button" class="mvDel" data-id="${esc(it.id)}" data-mid="${m.mid}" title="Видалити">✕</button></span>` : "";
    const who = (m.user ? m.user + (m.text ? ": " : "") : "") + (m.text || "");
    return `<div class="mv-row"><div class="mv-main"><div class="mv-date">${new Date(m.ts).toLocaleDateString("uk-UA")}${m.edits ? ' <span class="badge badge-warning">змінено</span>' : ""}</div>${who ? `<div class="mv-note">${esc(who)}</div>` : ""}</div>
      <div class="mv-amt ${kt ? "kt" : "dt"}">${kt ? "−" : "+"}${amt} ${esc(it.unit)}</div>${tools}</div>`; }).join("");
}

function renderModal() {
  const it = items.find(x => x.id === modalId);
  if (!it) return closeModal();
  const net = r3(it.saldo - it.base), uid = esc(it.id);
  $("#mvBody").html(`
    <div class="mv-title">${esc(it.label)} <span class="text-muted">${esc(it.sub)}</span></div>
    <div class="mv-stats">
      <div><span>Було (таблиця)</span><b>${it.base}</b></div>
      <div><span>Рух</span><b class="${net < 0 ? "text-danger" : net > 0 ? "text-success" : ""}">${net > 0 ? "+" + net : net || "—"}</b></div>
      <div><span>Залишок, ${esc(it.unit)}</span><b>${it.saldo}</b></div>
    </div>
    <div class="seg" role="group">
      <label class="seg-kt"><input type="radio" name="mvop" value="kt" checked><span>Кредит</span></label>
      <label class="seg-dt"><input type="radio" name="mvop" value="dt"><span>Дебет</span></label>
    </div>
    <div class="small text-muted mb-2" id="mvHint">Кредит — мінус із залишку</div>
    <div class="form-group mb-2"><input type="number" inputmode="decimal" min="0" step="${it.step}" class="form-control" id="mvQty" placeholder="Кількість, ${esc(it.unit)}"></div>
    <div class="form-group mb-2"><input type="text" class="form-control" id="mvNote" placeholder="Нотатки"></div>
    <div class="form-group mb-3"><input type="date" class="form-control" id="mvDate"></div>
    <button type="button" class="btn btn-success btn-block btn-lg" id="mvGo" data-id="${uid}">Записати</button>
    <div class="mv-hist-h">Історія руху</div>
    <div class="mv-hist">${histList(it)}</div>`);
}
function openModal(id) { modalId = id; renderModal(); $("#mvModal").addClass("open"); $("body").addClass("modal-open"); }
function closeModal() { modalId = null; $("#mvModal").removeClass("open"); $("body").removeClass("modal-open"); }
function refresh() { render(); if (modalId) renderModal(); }

async function postRow(r) {
  const fd = new FormData();
  ["timestamp", "id", "description", "dt", "kt"].forEach(k => fd.append(k, r[k]));
  fd.append("note", r.note); fd.append("email", "");
  await fetch(SP_WRITE, { method: "POST", body: fd, mode: "no-cors" });
  (moves[r.id] = moves[r.id] || []).push(r);
}

// op: C|U|D ; dt/kt — стан руху після дії; delta — зміна впливу на залишок (дебет-кредит) відносно попереднього стану
async function writeEvent(it, mid, op, dt, kt, text, delta, when) {
  const ts = when || new Date().toISOString(), tag = `[${auth.name}] ${text}`.trim();
  await postRow({ timestamp: ts, id: "EV:" + it.id, description: `${mid}|${op}`, dt, kt, note: tag });
  if (Math.abs(delta) > 1e-9) await postRow({ timestamp: ts, id: it.id, description: `${it.code}) ${it.label} ${it.sub}`, dt: delta > 0 ? r3(delta) : 0, kt: delta < 0 ? r3(-delta) : 0, note: `#${mid} ${op} ${tag}` });
  it.saldo = r3(it.saldo + delta);
}

function render() {
  const q = $("#q").val().trim(), only = $("#onlyStock").is(":checked");
  const list = items.filter(it => (!only || it.saldo > 0) && (!q || matches(it, q)));
  $("#tbl thead").html(`<tr><th>Позиція</th><th>Розмір</th><th class="num">Було</th><th class="num">Рух</th><th class="num">Залишок</th><th>Місце</th><th>№</th><th></th></tr>`);
  const tb = $("#tbl tbody").empty();
  list.forEach(it => {
    const total = it.len ? ` <small class="text-muted">(${r3(it.saldo * it.len)} м)</small>` : "";
    const net = r3(it.saldo - it.base), netTxt = net > 0 ? "+" + net : String(net);
    const net0 = net ? `, рух ${netTxt}` : "";
    tb.append(`<tr class="${it.saldo <= 0 ? "zero" : ""}">
      <td class="c-name">${esc(it.label)}</td><td class="c-sz">${esc(it.sub)}</td>
      <td class="c-bs num">${it.base} ${esc(it.unit)}</td>
      <td class="c-mvn num ${net < 0 ? "text-danger" : net > 0 ? "text-success" : "text-muted"}">${net ? netTxt : "—"}</td>
      <td class="num c-saldo"><b>${it.saldo}</b> ${esc(it.unit)}${total}</td>
      <td class="c-pl">${esc(it.place) || "—"}</td><td class="c-no">${esc(it.code)}</td>
      <td class="c-meta">${esc(it.sub)} · ${esc(it.place) || "—"} · ${esc(it.code)}</td>
      <td class="c-base">було ${it.base} ${esc(it.unit)}${net0}</td>
      <td class="c-act"><button type="button" class="btn btn-sm btn-primary btn-mv openMv" data-id="${esc(it.id)}">Рух</button></td></tr>`);
  });
  const by = {}; list.forEach(it => by[it.unit] = r3((by[it.unit] || 0) + it.saldo));
  $("#summary").text(items.length ? `Позицій: ${list.length}. Разом: ` + Object.keys(by).map(u => `${by[u]} ${u}`).join(", ") : "Немає даних");
  $("#apiState").text(apiNote);
}

async function doOp() {
  const it = items.find(x => x.id === modalId); if (!it) return;
  const qty = r3(num($("#mvQty").val())), type = $("input[name=mvop]:checked").val(), note = $("#mvNote").val().trim(), d = $("#mvDate").val();
  if (!(qty > 0)) return alert("Вкажіть кількість більше 0");
  if (type === "kt" && qty > it.saldo + 1e-9) return alert(`Недостатньо: залишок ${it.saldo} ${it.unit}`);
  $("#mvGo").prop("disabled", true);
  try { await writeEvent(it, newMid(), "C", type === "dt" ? qty : 0, type === "kt" ? qty : 0, note, type === "dt" ? qty : -qty, d ? new Date(d).toISOString() : null); }
  catch (e) { $("#mvGo").prop("disabled", false); return alert("Помилка відправки: " + e.message); }
  refresh();
  setTimeout(load, 4000); // звірка з таблицею
}

async function editMove(id, mid) {
  const it = items.find(x => x.id === id), m = visibleMoves(id).find(x => x.mid === mid);
  if (!m) return;
  const isKt = m.kt > 0, cur = isKt ? m.kt : m.dt;
  const q = prompt(`${isKt ? "Списання" : "Прихід"}: нова кількість (${it.unit})`, cur); if (q === null) return;
  const qty = r3(num(q)); if (!(qty > 0)) return alert("Кількість має бути більше 0");
  const text = prompt("Примітка", m.text); if (text === null) return;
  const delta = (isKt ? -qty : qty) - (m.dt - m.kt);
  if (it.saldo + delta < -1e-9) return alert(`Недостатньо: залишок ${it.saldo} ${it.unit}`);
  try { await writeEvent(it, mid, "U", isKt ? 0 : qty, isKt ? qty : 0, text.trim(), delta); } catch (e) { return alert("Помилка відправки: " + e.message); }
  refresh(); setTimeout(load, 4000);
}

async function delMove(id, mid) {
  const it = items.find(x => x.id === id), m = visibleMoves(id).find(x => x.mid === mid);
  if (!m || !confirm(`Видалити рух (${m.kt ? "списання " + m.kt : "прихід " + m.dt} ${it.unit})?\nУ реєстрі він залишиться як видалений.`)) return;
  const delta = -(m.dt - m.kt);
  if (it.saldo + delta < -1e-9) return alert(`Не можна: залишок піде в мінус (${it.saldo} ${it.unit})`);
  try { await writeEvent(it, mid, "D", m.dt, m.kt, m.text, delta); } catch (e) { return alert("Помилка відправки: " + e.message); }
  refresh(); setTimeout(load, 4000);
}

$(function () {
  $("#loginForm").on("submit", async function (e) {
    e.preventDefault();
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${SALT}:${$("#pw").val().trim()}`));
    const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
    const key = PW_HASH[hex], u = USERS[key];
    if (!u) { $("#pw").val(""); return $("#loginErr").text("Невірний пароль"); }
    $("#loginErr").text("");
    auth = { user: key, name: u.name, scopes: u.scopes };
    sessionStorage.setItem("stock_auth", JSON.stringify(auth)); applyAuth();
  });
  $("#logoutBtn").on("click", logout);
  $("#stockSwitch input").on("change", function () {
    $("#stockSwitch label").removeClass("active"); $(this).closest("label").addClass("active");
    stock = this.value; load();
  });
  $("#goBtn").on("click", render);
  $("#q").on("keydown", e => { if (e.key === "Enter") render(); });
  $("#onlyStock").on("change", render);
  $("#tbl").on("click", ".openMv", function () { openModal(String($(this).data("id"))); });
  $("#mvModal").on("click", function (e) { if (e.target === this || $(e.target).closest(".mv-close").length) closeModal(); });
  $(document).on("keydown", e => { if (e.key === "Escape" && modalId) closeModal(); });
  $("#mvModal").on("change", "input[name=mvop]", function () { $("#mvHint").text(this.value === "kt" ? "Кредит — мінус із залишку" : "Дебет — плюс до залишку"); });
  $("#mvModal").on("click", "#mvGo", doOp);
  $("#mvModal").on("keydown", "#mvQty,#mvNote", e => { if (e.key === "Enter") { e.preventDefault(); doOp(); } });
  $("#mvModal").on("click", ".mvEdit", function () { editMove(String($(this).data("id")), String($(this).data("mid"))); });
  $("#mvModal").on("click", ".mvDel", function () { delMove(String($(this).data("id")), String($(this).data("mid"))); });
  if (auth) applyAuth(); else showLogin();
});
