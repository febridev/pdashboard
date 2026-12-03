# Outline date mentions as due dates — design

Follow-up to `2026-12-03-inline-task-date-priority-design.md`. PR #1 merged.

## Intent

The user inserts dates in Outline via `@` date mentions. The Outline API's markdown never contains the relative word shown in the editor — a date mention is serialized as:

```
- completed report xxx - @[December 7th](mention://<uuid>/date/2026-12-07) - high
```

with the ISO date in the `mention://` URL and a readable label as link text. The current parser only recognizes plain-text dates, so these tasks fell into `No Due Date`.

## Goals

- A ` - `-separated segment that is exactly a date mention parses as the due date: label = the mention's link text as written ("December 7th"), sort key = the ISO date from the URL.
- Mention-date groups sort chronologically with all other date formats (`20 Nov 2026`, ISO, ISO headings).
- Priority parsing unaffected; card text stays clean.

## Non-goals

- No backend changes; no new dependencies.
- Non-date mentions (documents, users) are untouched — a segment must be exactly a date mention to match.
- Datetime modelIds (`2026-12-07T13:00`): the date part is the sort key; the time is ignored.

## My calls

- Both mention URL shapes are accepted (Outline's own parser supports both): 3-segment `mention://<id>/date/<ISO>` and 2-segment `mention://date/<ISO>`.
- `groupPending` stores each subgroup's sort key when the subgroup is created (inline dates use the parsed ISO; heading labels keep `dateSortKey`), instead of re-deriving it from the label at sort time — a heading label like `December 7th` is not plain-parseable, so its sort key must come from the task that created it.
- When a mention label collides with a heading label, first appearance's sort key wins.

## Touched

- `frontend/src/lib/grouping.js` — date-mention pattern in `parseTaskLine`; subgroup sort keys in `groupPending`.
- `frontend/src/lib/grouping.test.js` — parse and sort tests.
