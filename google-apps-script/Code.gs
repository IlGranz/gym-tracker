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
 *
 * Workouts sent to the "Allenamenti" sheet are also written into the weekly
 * layout of the "F1 Cut" sheet (see the F1 section below).
 */

// Optional: set the same code in the app (Altro > Google Fogli) to reject
// requests from anyone else who might learn the web app URL.
const SECRET = '';

const WORKOUT_SHEET = 'Allenamenti';

/**
 * Weekly sheet. Each week is a block that starts with a "SETTIMANA n" title
 * row, followed by a row with the session names (TORSO A, LIMBS A, ...) side
 * by side, a "Pattern / esercizio" row and one row per set: the exercise name
 * sits on its first row, the rows below it (often a merged cell) are its other
 * sets, and "TOT serie" closes the session. Each session uses four columns:
 * exercise, "weight * reps", RIR, rest.
 */
const F1 = {
  sheet: 'F1 Cut',
  // Monday of "SETTIMANA 1"; a workout's week is counted from this day.
  week1Monday: '2026-08-31',
  // Earlier weeks were written by hand and are never touched.
  firstWeek: 15,
  // Only workouts whose block starts with this text (empty block too).
  blockPrefix: 'F1',
};

// Older spellings in the sheet -> the app's exercise names (normalized).
const F1_ALIASES = {
  'panca piana backoff': 'panca leggera',
  'panca fermo 2': 'panca 2 fermi',
  'trazioni elastico verde': 'trazioni con elastico',
  rematore: 'rematore manubri',
  'pulley presa neutra media': 'pulley presa media',
};

// Columns of the Allenamenti rows (see WORKOUT_HEADER in src/lib/sheets.ts).
const W = { id: 0, date: 1, time: 2, block: 4, routine: 5, exNum: 6, exercise: 7, set: 8, weight: 9, reps: 10, rir: 11, targetRir: 13, rest: 14 };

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
      const warnings = [];
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        (req.ops || []).forEach(function (op) {
          const result = applyOp(ss, op);
          if (op.sheet === WORKOUT_SHEET) {
            // The Allenamenti sheet is already saved: a problem here must not
            // fail the sync, or the app would retry it forever.
            try {
              updateF1(ss, result, warnings);
            } catch (err) {
              warnings.push(F1.sheet + ': ' + err);
            }
          }
        });
      } finally {
        lock.releaseLock();
      }
      return json({ ok: true, warnings: warnings });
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

/** Returns the rows removed, the rows added and every row now in the sheet. */
function applyOp(ss, op) {
  const width = op.header.length;
  const sheet = ss.getSheetByName(op.sheet) || ss.insertSheet(op.sheet);

  let data = [];
  let removed = [];
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const existing = sheet.getRange(2, 1, lastRow - 1, width).getValues().filter(function (row) {
      return row[0] !== '';
    });
    if (op.replace) {
      removed = existing;
    } else {
      const drop = {};
      (op.ids || []).forEach(function (id) {
        drop[String(id)] = true;
      });
      existing.forEach(function (row) {
        (drop[String(row[0])] ? removed : data).push(row);
      });
    }
  }

  const incoming = (op.rows || []).map(function (row) {
    return row.map(function (v) {
      return v === null || v === undefined ? '' : v;
    });
  });

  const sortCols = op.sort || [0];
  const tz = ss.getSpreadsheetTimeZone();
  const byCols = function (a, b) {
    for (let i = 0; i < sortCols.length; i++) {
      const c = compare(sortKey(a[sortCols[i]], tz), sortKey(b[sortCols[i]], tz));
      if (c !== 0) return c;
    }
    return 0;
  };
  incoming.sort(byCols);

  // Usual case, a new workout: nothing removed and every new row sorts after the
  // last one, so only the new rows are written.
  const kept = data.length;
  if (!op.replace && removed.length === 0 && kept > 0 && incoming.length > 0 && byCols(data[kept - 1], incoming[0]) <= 0) {
    const first = lastRow + 1;
    (op.textCols || []).forEach(function (c) {
      sheet.getRange(first, c + 1, incoming.length, 1).setNumberFormat('@');
    });
    sheet.getRange(first, 1, incoming.length, width).setValues(incoming);
    return { removed: removed, incoming: incoming, data: data.concat(incoming) };
  }

  data = data.concat(incoming);
  data.sort(byCols);

  // Overwrite in place, then clear what is left below: the sheet is never
  // empty, even if the script stops halfway.
  sheet.getRange(1, 1, 1, width).setValues([op.header]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  if (data.length > 0) {
    // Text columns first, so values like "1-2" are not turned into dates.
    (op.textCols || []).forEach(function (c) {
      sheet.getRange(2, c + 1, data.length, 1).setNumberFormat('@');
    });
    sheet.getRange(2, 1, data.length, width).setValues(data);
  }
  const extra = lastRow - (data.length + 1);
  if (extra > 0) sheet.getRange(data.length + 2, 1, extra, sheet.getMaxColumns()).clearContent();
  return { removed: removed, incoming: incoming, data: data };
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

// ---------------------------------------------------------------------------
// F1 Cut: weekly layout
// ---------------------------------------------------------------------------

/**
 * Rewrites, in the weekly sheet, every session touched by this sync: the
 * week and routine of the rows removed (edited or deleted workouts) and of
 * the rows added. A session shows the latest workout of that routine in that
 * week; with none left, its "weight * reps" and RIR cells are cleared.
 * Exercise names, rest notes and formulas are kept.
 */
function updateF1(ss, result, warnings) {
  const sheet = ss.getSheetByName(F1.sheet);
  if (!sheet) return;
  const tz = ss.getSpreadsheetTimeZone();
  const sessions = {};
  result.removed.concat(result.incoming).forEach(function (row) {
    const s = f1Session(row, tz);
    if (s) sessions[s.id] = s;
  });
  Object.keys(sessions).forEach(function (id) {
    const s = sessions[id];
    const exercises = f1Exercises(result.data, s, tz);
    const problem = f1WriteSession(sheet, s, exercises);
    if (problem) warnings.push(problem);
  });
}

/** Week and routine of an Allenamenti row, or null when F1 Cut does not show it. */
function f1Session(row, tz) {
  const block = String(row[W.block] || '').trim();
  if (block && block.toUpperCase().indexOf(F1.blockPrefix.toUpperCase()) !== 0) return null;
  const week = f1Week(sortKey(row[W.date], tz));
  if (!week || week < F1.firstWeek) return null;
  const routine = f1Norm(row[W.routine]);
  if (!routine) return null;
  return { id: week + '|' + routine, week: week, routine: routine, label: String(row[W.routine]) };
}

/** "2026-12-07" -> week number counted from F1.week1Monday. */
function f1Week(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date));
  const s = /^(\d{4})-(\d{2})-(\d{2})$/.exec(F1.week1Monday);
  if (!m || !s) return null;
  const days = (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(+s[1], +s[2] - 1, +s[3])) / 86400000;
  return days < 0 ? null : Math.floor(days / 7) + 1;
}

/** Exercises of the latest workout of this week and routine, in order. */
function f1Exercises(data, session, tz) {
  const rows = data.filter(function (row) {
    const s = f1Session(row, tz);
    return s && s.id === session.id;
  });
  if (rows.length === 0) return [];
  let latest = null;
  let latestKey = '';
  rows.forEach(function (row) {
    const key = sortKey(row[W.date], tz) + ' ' + sortKey(row[W.time], tz) + ' ' + String(row[W.id]).padStart(10, '0');
    if (key > latestKey) {
      latestKey = key;
      latest = row[W.id];
    }
  });
  const sets = rows
    .filter(function (row) {
      return String(row[W.id]) === String(latest);
    })
    .sort(function (a, b) {
      return a[W.exNum] - b[W.exNum] || a[W.set] - b[W.set];
    });
  const exercises = [];
  let current = null;
  sets.forEach(function (row) {
    if (!current || current.num !== row[W.exNum]) {
      current = { num: row[W.exNum], name: String(row[W.exercise]), targetRir: row[W.targetRir], rest: row[W.rest], sets: [] };
      exercises.push(current);
    }
    current.sets.push({ weight: row[W.weight], reps: row[W.reps], rir: row[W.rir] });
  });
  return exercises;
}

/**
 * Writes one session. Each exercise goes on the rows of the exercise with the
 * same name; when it has more sets than rows, rows are inserted under it. An
 * exercise missing from the sheet gets new rows at the end of the session,
 * before "TOT serie". Inserted rows span the whole week, so the other
 * sessions of that week get an empty row there.
 * Returns a warning, or null.
 */
function f1WriteSession(sheet, session, exercises) {
  let inserted = false;
  for (let guard = 0; guard < 100; guard++) {
    const week = f1ReadWeek(sheet, session.week);
    if (!week) return F1.sheet + ': settimana ' + session.week + ' non trovata.';
    const block = week.sessions.filter(function (s) {
      return s.key === session.routine;
    })[0];
    if (!block) return F1.sheet + ': sessione «' + session.label + '» non trovata nella settimana ' + session.week + '.';

    const plan = f1Match(block, exercises);
    const missing = plan.filter(function (p) {
      return !p.slot;
    })[0];
    if (missing) {
      // New exercise: rows before "TOT serie", with its name and rest note.
      const n = Math.max(missing.ex.sets.length, 1);
      sheet.insertRowsAfter(block.totRow - 1, n);
      const top = block.totRow;
      sheet.getRange(top, block.nameCol + 1).setValue(missing.ex.name);
      sheet.getRange(top, block.nameCol + 4).setValue(f1RestNote(missing.ex));
      if (n > 1) {
        f1Merge(sheet, top, block.nameCol + 1, n);
        f1Merge(sheet, top, block.nameCol + 4, n);
      }
      inserted = true;
      continue;
    }
    const short = plan.filter(function (p) {
      return p.ex.sets.length > p.slot.slots;
    })[0];
    if (short) {
      const extra = short.ex.sets.length - short.slot.slots;
      sheet.insertRowsAfter(short.slot.row + short.slot.slots - 1, extra);
      f1Merge(sheet, short.slot.row, block.nameCol + 1, short.ex.sets.length);
      f1Merge(sheet, short.slot.row, block.nameCol + 4, short.ex.sets.length);
      inserted = true;
      continue;
    }

    if (inserted) f1FixTotal(sheet, block);
    const height = block.totRow - block.firstRow;
    if (height <= 0) return null;
    const values = [];
    for (let i = 0; i < height; i++) values.push(['', '']);
    plan.forEach(function (p) {
      p.ex.sets.forEach(function (set, i) {
        values[p.slot.row - block.firstRow + i] = [f1SetText(set), set.rir === null || set.rir === undefined ? '' : set.rir];
      });
    });
    sheet.getRange(block.firstRow, block.nameCol + 2, height, 2).setValues(values);
    return null;
  }
  return F1.sheet + ': troppe righe da inserire per «' + session.label + '», settimana ' + session.week + '.';
}

/**
 * Reads the block of week `n`. Rows and columns are 1-based sheet positions.
 * Returns { sessions: [ { key, nameCol, firstRow, totRow, exercises: [ { key, row, slots } ] } ] },
 * where nameCol is 0-based (column A = 0) and totRow is the "TOT serie" row.
 */
function f1ReadWeek(sheet, n) {
  const last = sheet.getLastRow();
  const width = Math.min(sheet.getMaxColumns(), 26);
  if (last < 1) return null;
  const v = sheet.getRange(1, 1, last, width).getValues();
  let top = -1;
  let end = last;
  for (let i = 0; i < last; i++) {
    const m = /^SETTIMANA\s+(\d+)/i.exec(f1RowText(v[i]));
    if (!m) continue;
    if (top >= 0) {
      end = i;
      break;
    }
    if (+m[1] === n) top = i;
  }
  if (top < 0 || top + 1 >= end) return null;

  const sessions = [];
  v[top + 1].forEach(function (cell, c) {
    const key = f1Norm(cell);
    if (!key) return;
    let start = top + 2;
    if (/^pattern/.test(f1Norm(v[start][c]))) start++;
    const exercises = [];
    let totRow = -1;
    for (let r = start; r < end; r++) {
      const name = f1Norm(v[r][c]);
      if (name === 'tot serie') {
        totRow = r;
        break;
      }
      if (name) exercises.push({ key: f1Canon(name), row: r + 1 });
    }
    if (totRow < 0) return;
    exercises.forEach(function (ex, i) {
      const next = i + 1 < exercises.length ? exercises[i + 1].row : totRow + 1;
      ex.slots = next - ex.row;
    });
    sessions.push({ key: key, nameCol: c, firstRow: start + 1, totRow: totRow + 1, exercises: exercises });
  });
  return { sessions: sessions };
}

/** Pairs each exercise with the first unused row block of the same name. */
function f1Match(block, exercises) {
  const used = {};
  return exercises.map(function (ex) {
    const key = f1Canon(f1Norm(ex.name));
    let slot = null;
    for (let i = 0; i < block.exercises.length; i++) {
      if (!used[i] && block.exercises[i].key === key) {
        used[i] = true;
        slot = block.exercises[i];
        break;
      }
    }
    return { ex: ex, slot: slot };
  });
}

/**
 * After inserting rows, points the session's "TOT serie" row count at all its
 * rows again (rows inserted right above it are outside the old range).
 */
function f1FixTotal(sheet, s) {
  if (s.totRow <= s.firstRow) return;
  const cell = sheet.getRange(s.totRow, s.nameCol + 2);
  // Only the sheet's own row count, =COUNTA(C395:C413) + COUNTBLANK(C395:C413).
  const m = /^=\s*COUNTA\(\s*([A-Z]+)\d+\s*:\s*\1\d+\s*\)\s*\+\s*COUNTBLANK\(\s*\1\d+\s*:\s*\1\d+\s*\)\s*$/i.exec(cell.getFormula());
  if (!m) return;
  const range = m[1] + s.firstRow + ':' + m[1] + (s.totRow - 1);
  cell.setFormula('=COUNTA(' + range + ') + COUNTBLANK(' + range + ')');
}

/** "Panca Piana   4-5" -> "panca piana"; "TORSO A (pesante)" -> "torso a". */
function f1Norm(s) {
  return String(s === null || s === undefined ? '' : s)
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/["“”?]/g, ' ')
    .replace(/\b\d+\s*-\s*\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function f1Canon(key) {
  return F1_ALIASES[key] || key;
}

function f1RowText(row) {
  for (let i = 0; i < row.length; i++) {
    const s = String(row[i]).trim();
    if (s) return s;
  }
  return '';
}

/** { weight: 82.5, reps: 3 } -> "82.5 * 3"; without weight (pull-ups) just the reps. */
function f1SetText(set) {
  const empty = function (x) {
    return x === null || x === undefined || x === '';
  };
  if (empty(set.weight)) return empty(set.reps) ? '' : Number(set.reps);
  return String(Number(set.weight)) + ' * ' + (empty(set.reps) ? '' : Number(set.reps));
}

/** "RIR 1-2\n2 min", like the sheet's rest column. */
function f1RestNote(ex) {
  const parts = [];
  if (ex.targetRir !== '' && ex.targetRir !== null && ex.targetRir !== undefined) parts.push('RIR ' + ex.targetRir);
  const sec = Number(ex.rest);
  if (sec > 0) parts.push(sec % 60 === 0 ? sec / 60 + ' min' : sec + ' s');
  return parts.join('\n');
}

/** Merges `rows` cells of one column, as the sheet does for exercise names. */
function f1Merge(sheet, row, col, rows) {
  if (rows < 2) return;
  try {
    const range = sheet.getRange(row, col, rows, 1);
    range.breakApart();
    range.merge();
  } catch (err) {
    // Only cosmetic: a merge overlapping other rows is left as it is.
  }
}
