# Sheet import

One-off converter from the original training spreadsheet (tab "F1 Cut") to
the app's import file. The app reads the file from **Altro → Importa
allenamenti (file JSON)**.

## Usage

1. Read the tab's display values for columns `B:T` (for example with the
   Google Sheets API `spreadsheets.values.get`) and save each range as
   `{ "startRow": <first row number>, "values": [...] }`.
2. Run:

   ```bash
   node tools/sheet-import/parse-f1.mjs out.json part1.json part2.json
   ```

   It prints a summary: workouts per week, sets per exercise, skipped
   sessions and anything it could not read.
3. Copy `out.json` to the phone (e.g. `adb push out.json /sdcard/Download/`)
   and import it from the app.

Keep the data files out of the repository: they contain personal training data.

## Rules

- The sheet only has week ranges, so sessions get fixed days: Torso A on
  Monday, Limbs A Tuesday, Torso B Thursday, Limbs B Friday, at 18:00, lasting
  60 minutes. Each imported workout carries a note saying so.
- A session identical, set for set, to the same session of the previous week
  is treated as copied ahead and skipped.
- Spreadsheet spellings are mapped to the app's exercise names (`ALIASES`);
  unknown names are kept as written.
- Pull-ups with a band ("4 elastico nero", "6 el. verde", or any set of
  "Trazioni elastico verde") go to the exercise "Trazioni con elastico".
- `weight * reps` cells accept `,` or `.` as decimal separator and `*`, `x`
  or `"` between the numbers; a bare number is reps at body weight.

## Import file format

```json
{
  "format": "gym-tracker-import",
  "version": 1,
  "workouts": [
    {
      "routine": "Torso A",
      "name": "Torso A",
      "block": "F1-B Cut",
      "date": "2026-11-30",
      "time": "18:00",
      "duration_min": 60,
      "notes": "…",
      "items": [
        {
          "exercise": "Panca piana",
          "bodyweight": false,
          "target_rir": "0",
          "rest_sec": 240,
          "sets": [{ "weight": 82.5, "reps": 3, "rir": 0 }]
        }
      ]
    }
  ]
}
```

Dates and times are local. Workouts already in the app (same name and start
time) are skipped, so importing the same file twice is harmless.
