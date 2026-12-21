// Склад: спіралі / сегменти / штрипс — залишки + режим списання.
// Спіралі читаються/пишуться через наявні Apps Script (як sclad_sp_send.js).
// Сегменти і штрипс — через apps_script/sklad_api.gs (вставити URL у STOCK_API).
const SP_READ = "https://script.google.com/macros/s/AKfycby1pO_94xtHo1m6LhtMEB8RlsBt6XkIq3FNSgTktGHn0xHmTrPjuJiNLy0CminF7t-YtQ/exec";
const SP_MOVE_READ = "https://script.google.com/macros/s/AKfycbyWDKmixxIOMG-ci3evfbLorrkXX41_bP6qmAWqR24Y_36HAZ6bnfYJ7OZwKjs_Dwi9Zw/exec";
const SP_WRITE = "https://script.google.com/macros/s/AKfycbxitVPkElsXFU19qbN09FCT2kHYDoTYpfG05z84ltlzUf7XpILyiaUAktt9Eyb7v1KzLg/exec";
const STOCK_API = ""; // <-- URL web app з apps_script/sklad_api.gs

const LS_LOCAL = "strip_local_moves";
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
        saldo: adjust(num(x.saldo_prc), String(x.n_p)), unit: "шт", step: 1, len: num(x.l)
      }));
    } else if (stock === "segment") {
      if (!STOCK_API) throw new Error("STOCK_API не задано (розгорніть apps_script/sklad_api.gs)");
      const [a, mv] = await Promise.all([getJson(STOCK_API + "?sheet=segment"), getJson(STOCK_API + "?sheet=segment_move")]);
      moves = groupMoves(mv);
      items = a.filter(x => x.dd !== "" && x.dd != null).map(x => ({
        id: String(x.id), sort: [num(x.dd), num(x.d), num(x.p)],
        label: `${x.dd}/${x.d}/${x.p}/${x.l_r === "Права" ? "R" : "L"} S-${x.s}мм`,
        sub: "сегмент", place: x.postion || "", code: String(x.id),
        saldo: adjust(num(x.on_st_prc), String(x.id)), unit: "шт", step: 1
      }));
    } else {
      let src, mv;
      if (STOCK_API) {
        [src, mv] = await Promise.all([getJson(STOCK_API + "?sheet=strip"), getJson(STOCK_API + "?sheet=strip_move")]);
      } else {
        src = STRIP_SEED; mv = JSON.parse(localStorage.getItem(LS_LOCAL) || "[]");
        apiNote = "режим без сервера: залишки з інвентаризації 21.12.2026, списання лише в цьому браузері";
      }
      moves = groupMoves(mv);
      items = src.map(x => ({
        id: String(x.n_p), sort: [num(x.width), num(x.thickness), 0],
        label: x.name, sub: `${x.thickness}×${x.width}`, place: "", code: String(x.n_p),
        saldo: r3(adjust(num(x.on_start), String(x.n_p))), unit: x.unit, step: x.unit === "т" ? 0.001 : 1,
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

function render() {
  const q = $("#q").val().trim(), only = $("#onlyStock").is(":checked"), hist = $("#showHist").is(":checked");
  const list = items.filter(it => (!only || it.saldo > 0) && (!q || matches(it, q)));
  $("#tbl thead").html(`<tr><th>Позиція</th><th>Розмір</th><th class="num">Залишок</th><th>Од.</th><th>Місце</th><th>№</th>${writeoff ? "<th>Кількість</th><th></th>" : ""}</tr>`);
  const tb = $("#tbl tbody").empty();
  list.forEach(it => {
    const total = it.len ? ` <span class="text-muted">(${r3(it.saldo * it.len)} м)</span>` : "";
    const act = writeoff ? `<td><input type="number" class="form-control form-control-sm qty-in" min="0" step="${it.step}" data-id="${esc(it.id)}"></td>
      <td><button class="btn btn-sm btn-danger doOp" data-id="${esc(it.id)}">OK</button></td>` : "";
    tb.append(`<tr class="${it.saldo <= 0 ? "zero" : ""}"><td>${esc(it.label)}</td><td>${esc(it.sub)}</td>
      <td class="num"><b>${it.saldo}</b>${total}</td><td>${esc(it.unit)}</td><td>${esc(it.place)}</td><td>${esc(it.code)}</td>${act}</tr>`);
    if (hist && moves[it.id]) {
      const h = moves[it.id].map(m => `${fmtDate(m.timestamp)}: ${num(m.dt) ? "+" + num(m.dt) : ""}${num(m.kt) ? "−" + num(m.kt) : ""} ${esc(m.note || "")}`).join("<br>");
      tb.append(`<tr><td colspan="9" class="hist">${h}</td></tr>`);
    }
  });
  const by = {}; list.forEach(it => by[it.unit] = r3((by[it.unit] || 0) + it.saldo));
  $("#summary").text(items.length ? `Позицій: ${list.length}. Разом: ` + Object.keys(by).map(u => `${by[u]} ${u}`).join(", ") : "Немає даних");
  $("#apiState").text(apiNote);
}

async function doOp(id) {
  const it = items.find(x => x.id === id);
  const inp = $(`.qty-in[data-id="${CSS.escape(id)}"]`);
  const qty = r3(num(inp.val()));
  const type = $("#opType").val(), signer = $("#signer").val().trim(), note = $("#opNote").val().trim();
  if (!(qty > 0)) return alert("Вкажіть кількість більше 0");
  if (!signer) return alert("Вкажіть підпис — хто виконує операцію");
  if (type === "kt" && qty > it.saldo + 1e-9) return alert(`Недостатньо: залишок ${it.saldo} ${it.unit}`);
  if (!confirm(`${type === "kt" ? "СПИСАТИ" : "ПРИЙНЯТИ"} ${qty} ${it.unit}\n${it.label}\nПідпис: ${signer}`)) return;
  localStorage.setItem("stock_signer", signer);
  const mv = { timestamp: new Date().toISOString(), id, description: `${it.code}) ${it.label} ${it.sub}`, dt: type === "dt" ? qty : 0, kt: type === "kt" ? qty : 0, note, user: signer };
  try {
    if (stock === "spiral") {
      const fd = new FormData();
      ["timestamp", "id", "description", "dt", "kt"].forEach(k => fd.append(k, mv[k]));
      fd.append("note", `[${signer}] ${note}`.trim()); fd.append("email", "");
      await fetch(SP_WRITE, { method: "POST", body: fd, mode: "no-cors" });
    } else if (STOCK_API) {
      const fd = new FormData();
      fd.append("sheet", stock + "_move");
      Object.keys(mv).forEach(k => fd.append(k, mv[k]));
      await fetch(STOCK_API, { method: "POST", body: fd, mode: "no-cors" });
    } else {
      const loc = JSON.parse(localStorage.getItem(LS_LOCAL) || "[]"); loc.push(mv);
      localStorage.setItem(LS_LOCAL, JSON.stringify(loc));
    }
  } catch (e) { return alert("Помилка відправки: " + e.message); }
  (moves[id] = moves[id] || []).push(mv);
  it.saldo = r3(it.saldo + mv.dt - mv.kt);
  render();
  if (stock === "spiral" || STOCK_API) setTimeout(load, 4000); // звірка з таблицею; сервер відхилить, якщо залишку не вистачило
}

$(function () {
  $("#signer").val(localStorage.getItem("stock_signer") || "");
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
  $("#tbl").on("click", ".doOp", function () { doOp(String($(this).data("id"))); });
  load();
});
