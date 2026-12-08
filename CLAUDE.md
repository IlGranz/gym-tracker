@AGENTS.md

# Working in this repo

Project rules (Expo, builds, the phone) are in `AGENTS.md`, imported above. This file is about saving the owner's usage.

## Use light models for simple work

Send simple, well-defined work to a lighter model.

- **Haiku**: mechanical work. Committing and pushing, checking git state, `adb install` of an APK that is already built, renaming, small text edits in docs, running lint and typecheck and reporting the result.
- **Sonnet**: clear tasks with a known fix. A small bug in one screen, one Italian UI text, a color or spacing value, a change that follows an existing pattern in the code.
- **Your own model**: design and motion work, new screens or components, the database and the Google Sheets sync (`src/lib/sheets.ts`, `google-apps-script/`), native modules and build problems, changes across several files, anything where the right result is not obvious yet.

How:
- Inside a session, use a subagent (the Agent tool) with `model: "haiku"` or `model: "sonnet"` and a precise brief: the files, the change, what done looks like. Check its result before reporting it. Do not delegate when the work is only a few tool calls: briefing a subagent costs more than doing it.
- Starting a separate session for a simple task: pass a lighter `model`.
- When the owner opens a new chat for something simple, remind them in one line that they can pick Sonnet or Haiku in the app's model selector.

## Keep sessions short

Long chats cost more per message. When a task is done and the next one is unrelated, suggest a new chat. Read an excerpt (Grep, or Read with offset and limit) when that is enough, not whole files.

## Avoid slow loops

- For UI and other JavaScript-only changes, use the dev build and Metro (see `AGENTS.md`), not a new release APK.
- Run Gradle builds in the background and wait for the notification; do not poll their output.
