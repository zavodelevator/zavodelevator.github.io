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
const SALT = "sklad-hzett-v1";
const PW_HASH = {"nadiya": "18f238b6880acd0e36635f3bd9e5ab4e30d86c3d43067ee767cce382cd8a0135", "viktor": "f2ce05e69a2634601d5277b237a6eb9195068dc55d8581e7c060ddd1a151909e", "andriy": "43a647e4e1067b87139715b5d9378885f295dafc7f35bb559b7f921a061e1624"};
const USERS = {
  nadiya: { name: "Козакевич Надія Павлівна", scopes: ["spiral", "segment", "strip"] },
  viktor: { name: "Бурилко Віктор", scopes: ["strip"] },
  andriy: { name: "Павленко Андрій", scopes: ["segment"] }
};
let auth = JSON.parse(sessionStorage.getItem("stock_auth") || "null"); // {token,user,name,scopes}
let stock = "spiral", writeoff = false, items = [], moves = {}, apiNote = "";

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
  $("#loginErr").text(msg || ""); $("#loginBox").show(); $("#pwWrap").show(); $("#userPick").show(); $("#pw").val(""); $("#app").hide();
}
function applyAuth() {
  $("#loginBox").hide(); $("#app").show();
  $("#who").text(auth.name);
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

let openId = null;
function histHtml(it) {
  const list = (moves[it.id] || []).slice().sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  let run = it.base;
  const rows = list.map(m => { run = r3(run + num(m.dt) - num(m.kt));
    return `<tr><td>${fmtDate(m.timestamp)}</td><td class="num text-success">${num(m.dt) ? "+" + num(m.dt) : ""}</td><td class="num text-danger">${num(m.kt) ? "−" + num(m.kt) : ""}</td><td class="num">${run}</td><td>${esc(m.note || "")}</td></tr>`; }).join("");
  return `<table class="table table-sm mb-2"><thead><tr><th>Дата</th><th class="num">Прихід</th><th class="num">Списання</th><th class="num">Залишок</th><th>Примітка / підпис</th></tr></thead>
    <tbody><tr class="text-muted"><td>Початковий залишок (таблиця)</td><td></td><td></td><td class="num">${it.base}</td><td></td></tr>${rows || '<tr><td colspan="5" class="text-muted">Руху ще не було</td></tr>'}</tbody></table>
    <div class="form-inline">
      <select class="form-control form-control-sm mr-2 hOpType"><option value="kt">Списання</option><option value="dt">Прихід</option></select>
      <input type="number" min="0" step="${it.step}" class="form-control form-control-sm mr-2 hQty" placeholder="К-сть, ${esc(it.unit)}" style="width:110px">
      <input type="text" class="form-control form-control-sm mr-2 hNote" placeholder="Примітка" style="width:200px">
      <button class="btn btn-sm btn-danger hGo" data-id="${esc(it.id)}">Записати в реєстр руху</button>
    </div>`;
}

function render() {
  const q = $("#q").val().trim(), only = $("#onlyStock").is(":checked"), hist = $("#showHist").is(":checked");
  const list = items.filter(it => (!only || it.saldo > 0) && (!q || matches(it, q)));
  $("#tbl thead").html(`<tr><th>Позиція</th><th>Розмір</th><th class="num">Було (таблиця)</th><th class="num">Рух</th><th class="num">Залишок</th><th>Од.</th><th>Місце</th><th>№</th>${writeoff ? "<th>Кількість</th><th></th>" : ""}<th></th></tr>`);
  const tb = $("#tbl tbody").empty();
  list.forEach(it => {
    const total = it.len ? ` <span class="text-muted">(${r3(it.saldo * it.len)} м)</span>` : "";
    const net = r3(it.saldo - it.base), netTxt = net > 0 ? "+" + net : String(net);
    const act = writeoff ? `<td><input type="number" class="form-control form-control-sm qty-in" min="0" step="${it.step}" data-id="${esc(it.id)}"></td>
      <td><button class="btn btn-sm btn-danger doOp" data-id="${esc(it.id)}">OK</button></td>` : "";
    const isOpen = openId === it.id;
    tb.append(`<tr class="${it.saldo <= 0 ? "zero" : ""}"><td>${esc(it.label)}</td><td>${esc(it.sub)}</td>
      <td class="num">${it.base}</td><td class="num ${net < 0 ? "text-danger" : net > 0 ? "text-success" : "text-muted"}">${net ? netTxt : "—"}</td>
      <td class="num"><b>${it.saldo}</b>${total}</td><td>${esc(it.unit)}</td><td>${esc(it.place)}</td><td>${esc(it.code)}</td>${act}
      <td><button class="btn btn-sm btn-outline-secondary togHist" data-id="${esc(it.id)}">${isOpen ? "▲" : "▼"} Історія</button></td></tr>`);
    if (isOpen || (hist && moves[it.id])) tb.append(`<tr><td colspan="12" class="hist">${histHtml(it)}</td></tr>`);
  });
  const by = {}; list.forEach(it => by[it.unit] = r3((by[it.unit] || 0) + it.saldo));
  $("#summary").text(items.length ? `Позицій: ${list.length}. Разом: ` + Object.keys(by).map(u => `${by[u]} ${u}`).join(", ") : "Немає даних");
  $("#apiState").text(apiNote);
}

async function doOp(id, opts) {
  const it = items.find(x => x.id === id);
  const qty = r3(num(opts ? opts.qty : $(`.qty-in[data-id="${CSS.escape(id)}"]`).val()));
  const type = opts ? opts.type : $("#opType").val(), signer = auth.name, note = opts ? opts.note : $("#opNote").val().trim();
  if (!(qty > 0)) return alert("Вкажіть кількість більше 0");
  if (type === "kt" && qty > it.saldo + 1e-9) return alert(`Недостатньо: залишок ${it.saldo} ${it.unit}`);
  if (!confirm(`${type === "kt" ? "СПИСАТИ" : "ПРИЙНЯТИ"} ${qty} ${it.unit}\n${it.label}\nПідпис: ${signer}`)) return;
  const mv = { timestamp: new Date().toISOString(), id, description: `${it.code}) ${it.label} ${it.sub}`, dt: type === "dt" ? qty : 0, kt: type === "kt" ? qty : 0, note, user: signer };
  try {
    const fd = new FormData();
    ["timestamp", "id", "description", "dt", "kt"].forEach(k => fd.append(k, mv[k]));
    fd.append("note", `[${signer}] ${note}`.trim()); fd.append("email", "");
    await fetch(SP_WRITE, { method: "POST", body: fd, mode: "no-cors" });
  } catch (e) { return alert("Помилка відправки: " + e.message); }
  (moves[id] = moves[id] || []).push(mv);
  it.saldo = r3(it.saldo + mv.dt - mv.kt);
  render();
  setTimeout(load, 4000); // звірка з таблицею
}

$(function () {
  $("#loginForm").on("submit", async function (e) {
    e.preventDefault();
    const key = $("#userPick").val(), u = USERS[key];
    if (!u) return $("#loginErr").text("Невідомий користувач");
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${SALT}:${key}:${$("#pw").val().trim()}`));
    const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
    if (hex !== PW_HASH[key]) { $("#pw").val(""); return $("#loginErr").text("Невірний пароль"); }
    $("#loginErr").text("");
    auth = { user: $("#userPick").val(), name: u.name, scopes: u.scopes };
    sessionStorage.setItem("stock_auth", JSON.stringify(auth)); applyAuth();
  });
  $("#logoutBtn").on("click", logout);
  $("#stockSwitch input").on("change", function () {
    $("#stockSwitch label").removeClass("active"); $(this).closest("label").addClass("active");
    stock = this.value; load();
  });
  $("#modeBtn").on("click", function () {
    writeoff = !writeoff;
    $("body").toggleClass("writeoff-mode", writeoff);
    $(this).toggleClass("btn-success", !writeoff).toggleClass("btn-danger", writeoff).text(writeoff ? "Режим: СПИСАННЯ" : "Режим: залишки");
    $("#woFields").toggle(writeoff); render();
  });
  $("#goBtn").on("click", render);
  $("#q").on("keydown", e => { if (e.key === "Enter") render(); });
  $("#onlyStock, #showHist").on("change", render);
  $("#tbl").on("click", ".togHist", function () { const id = String($(this).data("id")); openId = openId === id ? null : id; render(); });
  $("#tbl").on("click", ".hGo", function () {
    const w = $(this).closest(".form-inline");
    doOp(String($(this).data("id")), { type: w.find(".hOpType").val(), qty: w.find(".hQty").val(), note: w.find(".hNote").val().trim() });
  });
  $("#tbl").on("click", ".doOp", function () { doOp(String($(this).data("id"))); });
  if (auth) applyAuth(); else showLogin();
});
