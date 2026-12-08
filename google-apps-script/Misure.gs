/**
 * @OnlyCurrentDoc  Limits the authorization to this spreadsheet only.
 */

/**
 * Gym Tracker <-> body measurements sheet.
 *
 * A second web app, bound to the weight and measurements spreadsheet (tabs
 * "Peso giornaliero" and "Misure"). Unlike Code.gs it works both ways: the
 * app sends what changed on the phone and gets back every value in the sheet.
 *
 * Request body:
 *   { secret, action: 'ping' }
 *   { secret, action: 'sync', entries: [ { date, values } ], deleted: [ date ] }
 *
 * `date` is "yyyy-MM-dd". `values` maps the app's field names (see FIELDS) to
 * a number or null; null clears the cell. A deleted date clears every mapped
 * cell of that day. The answer always carries the whole sheet:
 *   { ok: true, entries: [ { date, values } ], skipped: [ date ] }
 *
 * Rows are found by the date in the "Data" column; columns by their header
 * text, so moving columns around in the sheet does not break anything.
 * Formulas and columns the app does not know are never touched.
 */

// Optional: same code as "Codice segreto" in the app (Altro > Google Fogli).
const SECRET = '';

const WEIGHT_SHEET = 'Peso giornaliero';
const MEASURE_SHEET = 'Misure';

/** Header text in the sheet -> app field. Matching ignores case and spaces. */
const WEIGHT_FIELDS = { 'peso (kg)': 'weight' };
const MEASURE_FIELDS = {
  'vita ombelico': 'waist',
  'fianchi': 'hips',
  'vita stretta': 'waist_narrow',
  'petto': 'chest',
  'braccio dx': 'arm',
  'braccio dx flex': 'arm_flex',
  'braccio sx': 'arm_left',
  'braccio sx flex': 'arm_left_flex',
  'coscia': 'thigh',
  'polpaccio': 'calf',
  'collo': 'neck',
};

/** Dates written as text without a year ("3 set") start from this year. */
const START_YEAR = 2026;
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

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
    if (req.action === 'sync') {
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        const skipped = apply(ss, req.entries || [], req.deleted || []);
        SpreadsheetApp.flush();
        return json({ ok: true, entries: readAll(ss), skipped: skipped });
      } finally {
        lock.releaseLock();
      }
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

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/**
 * Reads one tab: where the header row is, which column holds the date and
 * which columns map to app fields, plus the date of every data row.
 */
function readTab(ss, name, fieldMap) {
  const sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error('Manca la scheda «' + name + '».');
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();

  let headerRow = -1;
  let dateCol = -1;
  for (let r = 0; r < Math.min(10, values.length) && headerRow < 0; r++) {
    for (let c = 0; c < values[r].length; c++) {
      if (norm(values[r][c]) === 'data') {
        headerRow = r;
        dateCol = c;
        break;
      }
    }
  }
  if (headerRow < 0) throw new Error('Nella scheda «' + name + '» non trovo la colonna «Data».');

  const cols = {};
  values[headerRow].forEach(function (h, c) {
    const field = fieldMap[norm(h)];
    if (field && cols[field] === undefined) cols[field] = c;
  });

  const tz = ss.getSpreadsheetTimeZone();
  const rows = [];
  let prev = null;
  for (let r = headerRow + 1; r < values.length; r++) {
    const date = parseDate(values[r][dateCol], prev, tz);
    if (!date) continue;
    prev = date;
    rows.push({ row: r + 1, date: date, cells: values[r] });
  }
  return { sheet: sheet, dateCol: dateCol, cols: cols, rows: rows, tz: tz };
}

function readAll(ss) {
  const byDate = {};
  [readTab(ss, WEIGHT_SHEET, WEIGHT_FIELDS), readTab(ss, MEASURE_SHEET, MEASURE_FIELDS)].forEach(function (tab) {
    tab.rows.forEach(function (r) {
      Object.keys(tab.cols).forEach(function (field) {
        const v = r.cells[tab.cols[field]];
        if (typeof v !== 'number') return;
        byDate[r.date] = byDate[r.date] || {};
        byDate[r.date][field] = v;
      });
    });
  });
  return Object.keys(byDate)
    .sort()
    .map(function (date) {
      return { date: date, values: byDate[date] };
    });
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

function apply(ss, entries, deleted) {
  const skipped = [];
  const weight = readTab(ss, WEIGHT_SHEET, WEIGHT_FIELDS);
  let measure = readTab(ss, MEASURE_SHEET, MEASURE_FIELDS);

  const changes = entries.slice();
  deleted.forEach(function (date) {
    changes.push({ date: date, values: {}, clear: true });
  });

  changes.forEach(function (entry) {
    const values = entry.values || {};
    const has = function (field) {
      return entry.clear || Object.prototype.hasOwnProperty.call(values, field);
    };

    // Weight: one row per day, prefilled with dates.
    if (has('weight') && weight.cols.weight !== undefined) {
      const wr = findRow(weight, entry.date);
      if (wr) {
        weight.sheet.getRange(wr.row, weight.cols.weight + 1).setValue(cellValue(values.weight));
      } else if (values.weight != null) {
        skipped.push(entry.date);
      }
    }

    // Other measurements: rows only on measuring days.
    const fields = Object.keys(measure.cols).filter(has);
    if (fields.length === 0) return;
    let mr = findRow(measure, entry.date);
    const anyValue = fields.some(function (f) {
      return values[f] != null;
    });
    if (!mr) {
      if (!anyValue) return;
      insertMeasureRow(measure, entry.date);
      measure = readTab(ss, MEASURE_SHEET, MEASURE_FIELDS);
      mr = findRow(measure, entry.date);
      if (!mr) {
        skipped.push(entry.date);
        return;
      }
    }
    fields.forEach(function (f) {
      measure.sheet.getRange(mr.row, measure.cols[f] + 1).setValue(cellValue(values[f]));
    });
  });
  return skipped;
}

/**
 * Adds a row for a day that has none, right after the last earlier day (so the
 * rows stay in date order). The row above is copied (week, phase, formulas,
 * formatting), then its measurement cells are emptied and the date is set.
 */
function insertMeasureRow(tab, date) {
  let after = null;
  tab.rows.forEach(function (r) {
    if (r.date < date) after = r;
  });
  const sheet = tab.sheet;
  const width = sheet.getLastColumn();
  if (!after) {
    // Earlier than every row: add right above the first one.
    const first = tab.rows[0];
    sheet.insertRowBefore(first.row);
    sheet.getRange(first.row + 1, 1, 1, width).copyTo(sheet.getRange(first.row, 1, 1, width));
    fillNewRow(tab, first.row, date);
    return;
  }
  sheet.insertRowAfter(after.row);
  sheet.getRange(after.row, 1, 1, width).copyTo(sheet.getRange(after.row + 1, 1, 1, width));
  fillNewRow(tab, after.row + 1, date);
}

function fillNewRow(tab, row, date) {
  Object.keys(tab.cols).forEach(function (f) {
    tab.sheet.getRange(row, tab.cols[f] + 1).setValue('');
  });
  // Plain text like the other rows ("8 dic"). A Date object would be built in
  // the script's time zone and read back in the spreadsheet's one: with the
  // sheet on another zone the row showed the day before, was not found again
  // and got added once more on every sync.
  const p = date.split('-').map(Number);
  tab.sheet
    .getRange(row, tab.dateCol + 1)
    .setNumberFormat('@')
    .setValue(p[2] + ' ' + MONTHS[p[1] - 1]);
}

function findRow(tab, date) {
  for (let i = 0; i < tab.rows.length; i++) {
    if (tab.rows[i].date === date) return tab.rows[i];
  }
  return null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function cellValue(v) {
  return typeof v === 'number' && isFinite(v) ? v : '';
}

function norm(v) {
  return String(v).toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Turns a "Data" cell into "yyyy-MM-dd". Accepts real dates and text such as
 * "26 ott 2026" or "3 set"; text without a year takes the year of the row
 * above, plus one when the month goes backwards (December -> January).
 */
function parseDate(v, prev, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const m = String(v).trim().toLowerCase().match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?(?:\s+(\d{4}))?$/);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2]);
  if (month < 0) return null;
  let year = m[3] ? Number(m[3]) : null;
  if (year === null) {
    if (prev) {
      const py = Number(prev.slice(0, 4));
      const pm = Number(prev.slice(5, 7)) - 1;
      year = month < pm ? py + 1 : py;
    } else {
      year = START_YEAR;
    }
  }
  return year + '-' + pad(month + 1) + '-' + pad(Number(m[1]));
}

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
