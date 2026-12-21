/**
 * API складу: сегменти і штрипс (+ рух). Розгортання: Розширення → Apps Script у таблиці
 * "Склад спіралей" → вставити цей файл → Deploy → Web app (Execute as: Me, Access: Anyone).
 * 1) один раз запустити setupStockSheets() — створить вкладки strip, strip_move, segment_move
 *    і заповнить strip залишками інвентаризації (21.12.2026);
 * 2) URL web app вставити в STOCK_API у sclad_stock.js.
 * Залишок = on_start (strip: on_start; segment: on_st_prc) + Σdt − Σkt по вкладці руху — рахує клієнт і сервер.
 */
var MOVE_SHEETS = { strip_move: 'strip', segment_move: 'segment' };
var MOVE_HEADER = ['timestamp', 'id', 'description', 'dt', 'kt', 'note', 'user'];

var STRIP = [
  ['000015029','Штрипс г/к 140x5мм ст. S235JR (ст.3)',5,140,'т',0.345,37400],
  ['000012387','Штрипс г/к 145x5мм ст. S235JR (ст.3)',5,145,'т',0.339,37300],
  ['000012390','Штрипс г/к 35x3мм ст. S235JR (ст.3)',3,35,'т',0.003,37300],
  ['000011706','Штрипс г/к 35x5мм ст. S355JR (ст.3)',5,35,'т',0.066,37300],
  ['000006016','Штрипс г/к 3x60мм',3,60,'т',2.971,50638.78],
  ['000006017','Штрипс г/к 3x65мм',3,65,'т',1.225,50638.78],
  ['000006018','Штрипс г/к 3x70мм',3,70,'т',1.086,50638.78],
  ['000006026','Штрипс г/к 4x116мм',4,116,'т',1.172,70348.40],
  ['000006019','Штрипс г/к 4x50мм',4,50,'т',1.755,73183.99],
  ['000006020','Штрипс г/к 4x60мм',4,60,'т',0.937,50638.79],
  ['000011987','Штрипс г/к 4x65мм',4,65,'т',0.847,74427.04],
  ['000006021','Штрипс г/к 4x70мм',4,70,'т',0.862,57626.38],
  ['000011988','Штрипс г/к 4x75мм',4,75,'т',0.228,74427.02],
  ['000006024','Штрипс г/к 4x82мм',4,82,'т',1.093,59453.27],
  ['000006022','Штрипс г/к 4x85мм',4,85,'т',0.326,74427.02],
  ['000006025','Штрипс г/к 4x92мм',4,92,'т',0.091,50638.79],
  ['000013409','Штрипс г/к 65x5мм ст. S235JR',5,65,'т',0.781,37400],
  ['000013407','Штрипс г/к 70x5мм ст. S235JR',5,70,'т',0.438,37400],
  ['000013251','Штрипс г/к 75x5мм ст. S235JR (ст.3)',5,75,'т',0.616,37400],
  ['000012384','Штрипс г/к 85x5мм ст. S235JR (ст.3)',5,85,'т',0.709,37400],
  ['000015027','Штрипс г/к 90x5мм ст. S235JR (ст.3)',5,90,'т',0.960,37400],
  ['000012385','Штрипс г/к 95x5мм ст. S235JR (ст.3)',5,95,'т',0.517,37400],
  ['000002367','Штрипс г/к, 4x50мм. ст. 10-15, без травл.',4,50,'т',0.500,38000],
  ['000002368','Штрипс г/к, 4x60мм. ст. 10-15, без травл.',4,60,'т',0.800,38000],
  ['000002369','Штрипс г/к, 4x65мм. ст. 10-15, без травл.',4,65,'т',0.297,38000],
  ['000002370','Штрипс г/к, 4x80мм. ст. 10-15, без травл.',4,80,'т',0.330,38000],
  ['000002335','Штрипс г/к, 5x150мм без трав.,без пром.',5,150,'т',0.080,25300],
  ['000002381','Штрипс г/к, 5x150мм. ст. 10-15, без травл.',5,150,'т',0.927,38000],
  ['000003716','Штрипс сталевий г/к 5,0x30 мм у рулонах',5,30,'кг',304,40.75],
  ['000003718','Штрипс сталевий г/к 5,0x40 мм у рулонах',5,40,'кг',160,40.75],
  ['000003719','Штрипс сталевий г/к 5,0x45 мм у рулонах',5,45,'кг',361,40.75],
  ['000016791','Штрипс сталевий Рулон 3,0x30 мм г/к (кп,пс)',3,30,'кг',894,54.25]
];

function setupStockSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var s = ss.getSheetByName('strip') || ss.insertSheet('strip');
  if (s.getLastRow() === 0) {
    var hdr = ['n_p', 'name', 'thickness', 'width', 'unit', 'on_start', 'price'];
    s.getRange(1, 1, 1, hdr.length).setValues([hdr]).setFontWeight('bold');
    s.getRange(2, 1, STRIP.length, 1).setNumberFormat('@');
    s.getRange(2, 1, STRIP.length, hdr.length).setValues(STRIP);
    s.setFrozenRows(1);
  }
  Object.keys(MOVE_SHEETS).forEach(function (name) {
    var m = ss.getSheetByName(name) || ss.insertSheet(name);
    if (m.getLastRow() === 0) {
      m.getRange(1, 1, 1, MOVE_HEADER.length).setValues([MOVE_HEADER]).setFontWeight('bold');
      m.getRange('B:B').setNumberFormat('@');
      m.setFrozenRows(1);
    }
  });
}

function readRows_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getValues(), h = v[0], out = [];
  for (var i = 1; i < v.length; i++) {
    var o = { row: i + 1 };
    for (var j = 0; j < h.length; j++) if (h[j] !== '') o[h[j]] = v[i][j] instanceof Date ? v[i][j].toISOString() : v[i][j];
    out.push(o);
  }
  return out;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Авторизація ----------
// Користувачі і доступ. Паролі тут НЕ зберігаються: хеші лежать у Script Properties (див. setPasswords()).
var USERS = {
  nadiya: { name: 'Козакевич Надія Павлівна (завсклад)', scopes: ['spiral', 'segment', 'strip'] },
  viktor: { name: 'Бурилко Віктор', scopes: ['strip'] },
  andriy: { name: 'Павленко Андрій', scopes: ['segment'] }
};
// ТИМЧАСОВО без паролів: вхід лише вибором працівника, операції все одно пишуться на нього.
// Щоб увімкнути паролі: виконати setPasswords() і поставити AUTH_REQUIRED = true (і в sclad_stock.js теж).
var AUTH_REQUIRED = false;
var TOKEN_TTL = 6 * 3600; // сек

function hash_(pw) {
  var salt = PropertiesService.getScriptProperties().getProperty('salt') || '';
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pw);
  return raw.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

/** Запустити ОДИН РАЗ вручну в редакторі: впишіть паролі (дд+мм+порядковий №) і запустіть. Потім видаліть їх з коду. */
function setPasswords() {
  var PW = { nadiya: 'ВПИШІТЬ', viktor: 'ВПИШІТЬ', andriy: 'ВПИШІТЬ' };
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('salt')) props.setProperty('salt', Utilities.getUuid());
  var seen = {};
  Object.keys(USERS).forEach(function (u) {
    if (!PW[u] || PW[u] === 'ВПИШІТЬ') throw new Error('Не задано пароль: ' + u);
    var h = hash_(PW[u]);
    if (seen[h]) throw new Error('Паролі мають бути різні');
    seen[h] = 1; props.setProperty('pw_' + u, h);
  });
}

function login_(password, userKey) {
  if (!AUTH_REQUIRED) {
    if (!USERS[userKey]) return { ok: false, error: 'bad user' };
    return { ok: true, token: 'open-' + userKey, user: userKey, name: USERS[userKey].name, scopes: USERS[userKey].scopes };
  }
  var cache = CacheService.getScriptCache();
  if (Number(cache.get('fails') || 0) >= 5) return { ok: false, error: 'locked' };
  var h = hash_(String(password || '')), props = PropertiesService.getScriptProperties(), found = null;
  Object.keys(USERS).forEach(function (u) { if (props.getProperty('pw_' + u) === h) found = u; });
  if (!found) { cache.put('fails', String(Number(cache.get('fails') || 0) + 1), 900); return { ok: false, error: 'bad password' }; }
  cache.remove('fails');
  var token = Utilities.getUuid() + Utilities.getUuid();
  cache.put('tok_' + token, found, TOKEN_TTL);
  return { ok: true, token: token, user: found, name: USERS[found].name, scopes: USERS[found].scopes };
}

function auth_(token, scope) {
  if (!token) return null;
  if (!AUTH_REQUIRED) {
    var k = String(token).replace(/^open-/, '');
    return String(token).indexOf('open-') === 0 && USERS[k] && USERS[k].scopes.indexOf(scope) >= 0 ? k : null;
  }
  var u = CacheService.getScriptCache().get('tok_' + token);
  return u && USERS[u].scopes.indexOf(scope) >= 0 ? u : null;
}

var SHEET_SCOPE = { strip: 'strip', strip_move: 'strip', segment: 'segment', segment_move: 'segment' };

// GET ?sheet=strip|segment|strip_move|segment_move&token=...
function doGet(e) {
  var p = (e && e.parameter) || {}, name = p.sheet || '';
  if (!SHEET_SCOPE[name]) return json_({ error: 'bad sheet' });
  if (!auth_(p.token, SHEET_SCOPE[name])) return json_({ error: 'unauthorized' });
  var rows = readRows_(name);
  if (name === 'segment') rows.forEach(function (r) { r.id = String(r.row); });
  return json_(rows);
}

// POST (text/plain, JSON): {action:'login',password} | {action:'move',token,sheet,id,dt,kt,description,note,timestamp}
function doPost(e) {
  var p;
  try { p = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  if (p.action === 'login') return json_(login_(p.password, p.user));
  var base = MOVE_SHEETS[p.sheet];
  if (!base) return json_({ ok: false, error: 'bad sheet' });
  var user = auth_(p.token, base);
  if (!user) return json_({ ok: false, error: 'unauthorized' });
  var dt = Number(String(p.dt || 0).replace(',', '.')) || 0;
  var kt = Number(String(p.kt || 0).replace(',', '.')) || 0;
  if (dt < 0 || kt < 0 || (dt === 0 && kt === 0) || (dt > 0 && kt > 0)) return json_({ ok: false, error: 'bad qty' });
  var id = String(p.id || '');
  if (!id) return json_({ ok: false, error: 'no id' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (kt > 0) {
      var cur = balance_(base, id);
      if (cur === null) return json_({ ok: false, error: 'unknown id' });
      if (kt > cur + 1e-9) return json_({ ok: false, error: 'exceeds balance', balance: cur });
    }
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(p.sheet);
    // користувач береться з токена, а не з даних клієнта
    sh.appendRow([p.timestamp || new Date().toISOString(), id, p.description || '', dt, kt, p.note || '', USERS[user].name]);
    return json_({ ok: true, user: USERS[user].name });
  } finally {
    lock.releaseLock();
  }
}

function balance_(base, id) {
  var start = null;
  readRows_(base).forEach(function (r) {
    var rid = base === 'segment' ? String(r.row) : String(r.n_p);
    if (rid === id) start = Number(base === 'segment' ? r.on_st_prc : r.on_start) || 0;
  });
  if (start === null) return null;
  readRows_(base + '_move').forEach(function (m) {
    if (String(m.id) === id) start += (Number(m.dt) || 0) - (Number(m.kt) || 0);
  });
  return start;
}
