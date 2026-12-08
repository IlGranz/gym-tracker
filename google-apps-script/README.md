# Google Sheets bridge

Two small Apps Script web apps connect the app to Google Sheets. Each one goes
in its own spreadsheet and has its own URL.

| Script | Spreadsheet | Direction |
| --- | --- | --- |
| `Code.gs` | workouts | app -> sheet |
| `Misure.gs` | your weight and measurements | both ways |

## Code.gs: workouts

Receives completed workouts and writes them to the sheet **Allenamenti**: one
row per completed set (workout id, date, start time, duration, block, routine,
exercise number and name, set, weight, reps, RIR, estimated 1RM, target RIR,
rest).

Column A holds the app's id for each row. When a workout is edited or deleted
in the app, its rows are replaced or removed, so the sheet always mirrors the
app. Do not add your own columns to this sheet; build charts or summaries in
other sheets (for example with `QUERY` or pivot tables).

### F1 Cut: the weekly layout

The same workouts are also written into the sheet **F1 Cut**, in the layout
used by hand: one block per week ("SETTIMANA n"), the four sessions side by
side, the exercise name on its first set row and `weight * reps` and RIR on
one row per set (only the reps for exercises without weight, like pull-ups).

- **Week**: counted from `F1.week1Monday` (Monday of week 1). Only weeks from
  `F1.firstWeek` on are written; earlier weeks, written by hand, are never
  touched. Workouts whose block does not start with `F1` are skipped.
- **Session**: the workout's routine name is matched with the session heading
  ("Torso A" -> "TORSO A (pesante)"). A routine without a heading is skipped.
- **Exercise**: matched by name, ignoring case, extra spaces, rep ranges and
  the text in brackets. Older spellings can be mapped in `F1_ALIASES`.
- A session shows the latest workout of that routine in that week. Each sync
  rewrites its `weight * reps` and RIR cells; names, rest notes and formulas
  stay. When the workout is deleted, the cells are cleared.
- More sets than rows under an exercise: rows are inserted under it. An
  exercise missing from the week's block gets new rows (with its name and rest
  note) just above "TOT serie", whose row count is updated. Inserted rows go
  across the whole week, so the other sessions get an empty row there.
- Problems here never fail the sync: the reply carries them in `warnings`.

## Misure.gs: weight and measurements

Bound to your own spreadsheet with the tabs **Peso giornaliero** and **Misure**.
The sync works both ways: the app sends the days changed on the phone (a deleted
day clears its cells), then gets back every value in the sheet and replaces its
own copy.

- **Rows** are found by the date in the "Data" column. Cells can be real dates
  or Italian text such as `26 ott 2026` or `3 set`; text without a year uses
  `START_YEAR` and the row above.
- **Columns** are found by header text (case and extra spaces are ignored), so
  moving columns around does not break anything:

  | Tab | Header | App field |
  | --- | --- | --- |
  | Peso giornaliero | Peso (kg) | weight |
  | Misure | Vita ombelico | waist |
  | Misure | Fianchi | hips |
  | Misure | Vita stretta | waist_narrow |
  | Misure | Petto | chest |
  | Misure | Braccio dx | arm |
  | Misure | Braccio dx flex | arm_flex |
  | Misure | Braccio sx | arm_left |
  | Misure | Braccio sx flex | arm_left_flex |
  | Misure | Coscia | thigh |
  | Misure | Polpaccio | calf |
  | Misure | Collo | neck |

- Formulas and columns the script does not know are never touched.
- A measurement on a day without a row in "Misure" inserts a row after the
  previous day, copying the row above (week, phase, formulas, formatting).
- Weight on a day outside "Peso giornaliero" is skipped.
- Body fat and notes stay in the app only.

The app syncs measurements at startup, when the Misure tab opens, after saving
or deleting, and with **Sincronizza ora**. **Reinvia tutto** rewrites the
Allenamenti sheet and writes every measurement of the app into the measurements
sheet.

## Setup

Repeat for each script, in its own spreadsheet:

1. Open the spreadsheet, then **Extensions → Apps Script**.
2. Replace the editor content with `Code.gs` (workouts) or `Misure.gs`
   (measurements) and save.
3. Optional: set `SECRET` to a code of your choice and enter the same code in
   the app (Altro → Google Fogli → Codice segreto). The field is shared by both
   scripts, so if `SECRET` is set it must be the same in both.
4. **Deploy → New deployment → type: Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Authorize the script when asked, then copy the **Web app URL** (it ends with
   `/exec`) into the app (Altro → Google Fogli): `Code.gs` in **Script allenamenti**,
   `Misure.gs` in **Script misure**. Tap **Prova** to check.

"Anyone" is needed because the app calls the URL without a Google login. The
URL is long and random; set `SECRET` if you want an extra check.

After changing either script, publish it with **Deploy → Manage deployments →
Edit → Version: New version**, so the same URL keeps working.

## Protocol

`POST` with a JSON body (sent as `text/plain` to avoid CORS preflight). The
response is `{ "ok": true, ... }` or `{ "ok": false, "error": "..." }`.

### Code.gs

```json
{ "secret": "", "action": "ping" }
{ "secret": "", "action": "apply", "ops": [
  { "sheet": "Allenamenti", "header": ["..."], "ids": [12], "rows": [[12, "2026-12-07", "..."]],
    "replace": false, "sort": [1, 2, 0, 6, 8], "textCols": [4, 13] } ] }
```

Each op removes the rows whose column A is in `ids` (every row when `replace`
is true), appends `rows`, sorts by the `sort` columns and rewrites the sheet.
`textCols` are formatted as plain text so values like `1-2` are not turned
into dates. The reply is `{ "ok": true, "warnings": [ "..." ] }`, with the
problems met while writing the F1 Cut sheet.

### Misure.gs

```json
{ "secret": "", "action": "ping" }
{ "secret": "", "action": "sync",
  "entries": [ { "date": "2026-12-07", "values": { "weight": 78.4, "waist": null } } ],
  "deleted": [ "2026-12-01" ] }
```

`null` clears a cell. The answer always carries the whole sheet:
`{ "ok": true, "entries": [ { "date", "values" } ], "skipped": [ "date" ] }`,
where `skipped` lists the days that could not be written.
