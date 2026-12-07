/**
 * @OnlyCurrentDoc  Limits the authorization to this spreadsheet only.
 */

/**
 * Gym Tracker -> Google Sheets bridge.
 *
 * Paste this file into Extensions > Apps Script of the target spreadsheet and
 * deploy it as a web app (Execute as: Me, Who has access: Anyone). The app
 * POSTs JSON to the web app URL; see README.md in this folder.
 *
 * Request body:
 *   { secret, action: 'ping' }
 *   { secret, action: 'apply', ops: [ { sheet, header, ids, rows, replace, sort, textCols } ] }
 *
 * Each op removes the rows whose first column is in `ids` (or every row when
 * `replace` is true), appends `rows`, sorts and rewrites the sheet.
 */

// Optional: set the same code in the app (Altro > Google Fogli) to reject
// requests from anyone else who might learn the web app URL.
const SECRET = '';

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    if (SECRET && req.secret !== SECRET) {
      return json({ ok: false, error: 'Codice segreto non valido.' });
    }
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (req.action === 'ping') {
      return json({ ok: true, name: ss.getName() });
    }
    if (req.action === 'apply') {
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        (req.ops || []).forEach(function (op) {
          applyOp(ss, op);
        });
      } finally {
        lock.releaseLock();
      }
      return json({ ok: true });
    }
    return json({ ok: false, error: 'Azione sconosciuta: ' + req.action });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

/** Opening the URL in a browser shows that the deployment works. */
function doGet() {
  return json({ ok: true, name: SpreadsheetApp.getActiveSpreadsheet().getName() });
}

function applyOp(ss, op) {
  const width = op.header.length;
  const sheet = ss.getSheetByName(op.sheet) || ss.insertSheet(op.sheet);

  let data = [];
  const lastRow = sheet.getLastRow();
  if (!op.replace && lastRow > 1) {
    data = sheet.getRange(2, 1, lastRow - 1, width).getValues();
    const drop = {};
    (op.ids || []).forEach(function (id) {
      drop[String(id)] = true;
    });
    data = data.filter(function (row) {
      return row[0] !== '' && !drop[String(row[0])];
    });
  }

  const incoming = (op.rows || []).map(function (row) {
    return row.map(function (v) {
      return v === null || v === undefined ? '' : v;
    });
  });
  data = data.concat(incoming);

  const sortCols = op.sort || [0];
  const tz = ss.getSpreadsheetTimeZone();
  data.sort(function (a, b) {
    for (let i = 0; i < sortCols.length; i++) {
      const c = compare(sortKey(a[sortCols[i]], tz), sortKey(b[sortCols[i]], tz));
      if (c !== 0) return c;
    }
    return 0;
  });

  sheet.clearContents();
  sheet.getRange(1, 1, 1, width).setValues([op.header]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  if (data.length > 0) {
    // Text columns first, so values like "1-2" are not turned into dates.
    (op.textCols || []).forEach(function (c) {
      sheet.getRange(2, c + 1, data.length, 1).setNumberFormat('@');
    });
    sheet.getRange(2, 1, data.length, width).setValues(data);
  }
}

/**
 * Sheets turns "2026-12-07" and "18:30" into Date values once written, while
 * new rows still carry the strings. Map both forms to the same text key.
 */
function sortKey(v, tz) {
  if (v instanceof Date) {
    // Time-only cells are dates on 30 Dec 1899.
    return v.getFullYear() < 1900 ? Utilities.formatDate(v, tz, 'HH:mm') : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  }
  return v;
}

function compare(x, y) {
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  return String(x).localeCompare(String(y));
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
