# Google Sheets bridge

`Code.gs` is a small Apps Script web app that receives data from the app and
writes it to two sheets of a Google spreadsheet:

- **Allenamenti**: one row per completed set (workout id, date, start time,
  duration, block, routine, exercise number and name, set, weight, reps, RIR,
  estimated 1RM, target RIR, rest).
- **Misure**: one row per day of body measurements.

Column A holds the app's id for each row. When a workout or measurement is
edited or deleted in the app, its rows are replaced or removed, so the sheet
always mirrors the app. Do not add your own columns to these two sheets; build
charts or summaries in other sheets (for example with `QUERY` or pivot tables).

## Setup

1. Open (or create) the spreadsheet, then **Extensions → Apps Script**.
2. Replace the editor content with `Code.gs` and save.
3. Optional: set `SECRET` to a code of your choice and enter the same code in
   the app (Altro → Google Fogli → Codice segreto).
4. **Deploy → New deployment → type: Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Authorize the script when asked, then copy the **Web app URL** (it ends with
   `/exec`) into the app (Altro → Google Fogli) and tap **Prova**.

"Anyone" is needed because the app calls the URL without a Google login. The
URL is long and random; set `SECRET` if you want an extra check.

After changing `Code.gs`, publish it with **Deploy → Manage deployments → Edit →
Version: New version**, so the same URL keeps working.

## Protocol

`POST` with a JSON body (sent as `text/plain` to avoid CORS preflight):

```json
{ "secret": "", "action": "ping" }
{ "secret": "", "action": "apply", "ops": [
  { "sheet": "Allenamenti", "header": ["..."], "ids": [12], "rows": [[12, "2026-12-07", "..."]],
    "replace": false, "sort": [1, 2, 0, 6, 8], "textCols": [4, 13] } ] }
```

Each op removes the rows whose column A is in `ids` (every row when `replace`
is true), appends `rows`, sorts by the `sort` columns and rewrites the sheet.
`textCols` are formatted as plain text so values like `1-2` are not turned
into dates. The response is `{ "ok": true }` or `{ "ok": false, "error": "..." }`.
