/**
 * @OnlyCurrentDoc
 * "הבית שלנו": שומר וקורא את הנתונים של האפליקציה בגיליון הזה בלבד.
 * כל פנייה חייבת את המפתח הסודי שנמצא בקישור ההזמנה.
 */
var TAB = 'נתונים', INVITE = 'הזמנה';
var PATH = /^(config|cats|plan|tx|tasks)\/[A-Za-z0-9_-]{1,60}$/;

/** מריצים פעם אחת: יוצר מפתח סודי וכותב אותו בלשונית ההזמנה. הרצה נוספת מחליפה מפתח וסוגרת קישורים ישנים. */
function setup() {
  var key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('KEY', key);
  sheet_(INVITE).getRange('B2').setValue(key);
}

function doGet() { return out_({ ok: true }); }

function doPost(e) {
  var q;
  try { q = JSON.parse(e.postData.contents); } catch (x) { return out_({ err: 'bad' }); }
  var key = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!key || typeof q.key !== 'string' || !same_(q.key, key)) { Utilities.sleep(700); return out_({ err: 'key' }); }
  if (!q.ops) return out_(read_(q.rev));
  var bad = check_(q.ops);
  if (bad) return out_({ err: 'bad', why: bad });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return out_({ err: 'busy' });
  try { write_(q.ops); return out_(read_(null)); } finally { lock.releaseLock(); }
}

function check_(ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > 60) return 'ops';
  for (var i = 0; i < ops.length; i++) {
    var o = ops[i];
    if (!Array.isArray(o) || (o[0] !== 'set' && o[0] !== 'delete') || !PATH.test(String(o[1]))) return 'path';
    if (o[0] === 'set' && (!o[2] || typeof o[2] !== 'object' || Array.isArray(o[2]) || JSON.stringify(o[2]).length > 5000)) return 'data';
  }
  return '';
}

function rows_() {
  var sh = sheet_(TAB), n = sh.getLastRow();
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, 2).getValues();
}

function read_(rev) {
  var rows = rows_(), docs = {};
  for (var i = 0; i < rows.length; i++) {
    if (!PATH.test(rows[i][0])) continue;
    try { docs[rows[i][0]] = JSON.parse(rows[i][1]); } catch (x) {}
  }
  var now = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(docs), Utilities.Charset.UTF_8));
  return now === rev ? { rev: now, same: true } : { rev: now, docs: docs };
}

function write_(ops) {
  var sh = sheet_(TAB), rows = rows_(), map = {}, order = [], had = rows.length;
  rows.forEach(function (r) { if (r[0] !== '' && !(r[0] in map)) order.push(r[0]); if (r[0] !== '') map[r[0]] = r[1]; });
  ops.forEach(function (o) {
    if (o[0] === 'delete') { delete map[o[1]]; return; }
    if (!(o[1] in map) && order.indexOf(o[1]) < 0) order.push(o[1]);
    map[o[1]] = JSON.stringify(o[2]);
  });
  var next = order.filter(function (p) { return p in map; }).map(function (p) { return [p, map[p]]; });
  if (next.length) sh.getRange(2, 1, next.length, 2).setValues(next);
  if (had > next.length) sh.getRange(2 + next.length, 1, had - next.length, 2).clearContent();
  SpreadsheetApp.flush();
}

function same_(a, b) {
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function sheet_(name) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
