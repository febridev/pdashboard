# Inline task date + priority — design

## Intent

Tasks are written in Outline with due date and priority inside the task line, separated by ` - `:

```
- complete doc - 20 Nov 2026 - high
```

The dashboard Pending column should group by header → due date (chronological), and each card shows a priority badge. Date sub-headings in Outline (`## 2026-11-23`) keep working as they do today.

## Goals

- Group pending tasks by header, then by due date parsed from the task line, sorted ascending.
- Priority badge on each card: high = red, medium = orange, low = blue.
- Card text shows only the clean task ("complete doc"); date and priority are stripped.

## Non-goals

- No backend changes — parsing stays in the frontend (`grouping.js`), where grouping already lives.
- No date grouping in the Completed column (existing behavior).

## Parsing rules (my calls, correct me if wrong)

- Separator is ` - ` (space-hyphen-space), so hyphenated words never break.
- Priority: last segment, only if it is `high` / `medium` / `low` (case-insensitive).
- Date: the segment before the priority (or the last segment if no priority). Accepted formats: `20 Nov 2026` (D MMM YYYY, English 3-letter or full month names, case-insensitive) and ISO `2026-11-20`. Anything else is not a date — it stays part of the task text.
- Missing priority → no badge. Missing date → task lands in the existing "No Due Date" subgroup (last).
- Identical labels merge: an inline `20 Nov 2026` and a heading `## 2026-11-20` are two separate subgroups (labels differ as written; sorting puts them in the right order together).

## Rendering

- Subgroup order per header: dated labels ascending by parsed date, then non-date labels in appearance order, then "No Due Date" last (extends current sort).
- `TaskCard` uses the existing `Badge` component with color classes: high `destructive`-red, medium orange, low blue. Completed cards keep their green left border; their text is also stripped and badged for consistency.

## Touched

- `frontend/src/lib/grouping.js` — new `parseTaskLine`, pending grouping keyed by parsed date.
- `frontend/src/components/TaskCard.jsx` — badge + clean text.
- `frontend/src/lib/grouping.test.js` — tests for the parse and grouping.
