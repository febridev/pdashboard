# Inline task date + priority Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Parse ` - `-separated due date and priority from Outline task lines, group pending tasks by header → date (ascending), and badge each card high/medium/low.

**Architecture:** Frontend-only. A `parseTaskLine` helper in `grouping.js` strips trailing date/priority segments from task text; `groupPending` uses the parsed date as the subgroup label (heading-path labels still apply when no inline date), `groupCompleted` passes the clean text and priority through; `TaskCard` renders a colored badge.

**Tech Stack:** React + Vitest + Testing Library, existing `Badge` component (`@/components/ui/badge.jsx`).

**Spec:** `docs/superpowers/specs/2026-12-03-inline-task-date-priority-design.md`

## Global Constraints

- No backend changes; no new dependencies.
- Separator is exactly ` - ` (space-hyphen-space); middle segments are never touched.
- Priority: last segment, `high`/`medium`/`low`, case-insensitive; anything else is not a priority.
- Date: segment before the priority (or last segment if no priority); formats `D MMM YYYY` (English 3-letter or full month names, case-insensitive) and ISO `YYYY-MM-DD`.
- Subgroup order per header: dated labels ascending by sort key, then non-date labels in appearance order, then `No Due Date` last.
- Priority colors: high red, medium orange, low blue — must stay readable in dark mode.

## Review Focus

1. **Date-only line** `complete doc - 20 Nov 2026` → date subgroup, no badge — test in Task 2 Step 1.
2. **Priority-only line** `fix bug - high` → clean text, badge, falls back to heading label / `No Due Date` — test in Task 1 Step 1.
3. **Hyphenated word** `well-known task` stays whole — test in Task 1 Step 1.
4. **Non-date segment before priority** `report - draft v2 - high` → text `report - draft v2`, badge `high` — test in Task 1 Step 1.
5. **Mixed date styles in one header** inline `20 Nov 2026` sorts correctly against heading label `2026-11-25` — test in Task 2 Step 1.

---

### Task 1: `parseTaskLine` and `dateSortKey` helpers

**Files:**
- Modify: `frontend/src/lib/grouping.js`
- Test: `frontend/src/lib/grouping.test.js`

**Interfaces:**
- Produces:
  - `parseTaskLine(text: string) => { text: string, dueDate: { label: string, sortKey: string } | null, priority: 'high' | 'medium' | 'low' | null }`
  - `dateSortKey(label: string) => string | null` — `YYYY-MM-DD` (zero-padded) if the label parses as either date format, else null.

- [ ] **Step 1: Write the failing tests**

In `grouping.test.js`, new `describe('parseTaskLine')` and `describe('dateSortKey')`:

```js
import { dateSortKey, groupCompleted, groupPending, parseTaskLine } from './grouping'

describe('parseTaskLine', () => {
  it('strips date and priority', () => {
    expect(parseTaskLine('complete doc - 20 Nov 2026 - high')).toEqual({
      text: 'complete doc', dueDate: { label: '20 Nov 2026', sortKey: '2026-11-20' }, priority: 'high',
    })
  })
  it('strips a date-only line', () => {
    expect(parseTaskLine('complete doc - 20 Nov 2026')).toEqual({
      text: 'complete doc', dueDate: { label: '20 Nov 2026', sortKey: '2026-11-20' }, priority: null,
    })
  })
  it('strips a priority-only line', () => {
    expect(parseTaskLine('fix bug - HIGH')).toEqual({ text: 'fix bug', dueDate: null, priority: 'high' })
  })
  it('keeps hyphenated words and non-date segments whole', () => {
    expect(parseTaskLine('well-known task')).toEqual({ text: 'well-known task', dueDate: null, priority: null })
    expect(parseTaskLine('report - draft v2 - high')).toEqual({
      text: 'report - draft v2', dueDate: null, priority: 'high',
    })
  })
})

describe('dateSortKey', () => {
  it('accepts D MMM YYYY case-insensitively with full or short months', () => {
    expect(dateSortKey('20 nov 2026')).toBe('2026-11-20')
    expect(dateSortKey('3 January 2027')).toBe('2027-01-03')
  })
  it('accepts ISO and rejects non-dates', () => {
    expect(dateSortKey('2026-11-20')).toBe('2026-11-20')
    expect(dateSortKey('reminder')).toBeNull()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npx vitest run src/lib/grouping.test.js`
Expected: FAIL — `parseTaskLine`/`dateSortKey` are not exported.

- [ ] **Step 3: Implement both helpers at the top of `grouping.js`**

`dateSortKey`: if ISO regex matches, return as-is; else match `/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/` and look the lowercased month up in one map holding both 3-letter and full names (`jan`, `january`, …); return `` `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` ``, else null.

`parseTaskLine`: split on `' - '`; pop the last part as `priority` if it lowercases to high/medium/low (only when at least 2 parts exist); pop the new last part as `dueDate` if `dateSortKey` parses it (again only with ≥2 parts left); rejoin the rest with `' - '`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd frontend && npx vitest run src/lib/grouping.test.js`
Expected: PASS (existing tests untouched so far).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/grouping.js frontend/src/lib/grouping.test.js
git commit -m "feat: parse inline due date and priority from task lines"
```

### Task 2: group by inline date; strip text and pass priority in both groupers

**Files:**
- Modify: `frontend/src/lib/grouping.js` — `groupPending`, `groupCompleted`
- Test: `frontend/src/lib/grouping.test.js`

**Interfaces:**
- Consumes: `parseTaskLine`, `dateSortKey` (Task 1 signatures).
- Produces: `TaskRef` gains `priority: 'high' | 'medium' | 'low' | null`; `groupPending` subgroup label = inline date label when present, else existing heading-path label / `No Due Date`.

- [ ] **Step 1: Write the failing tests**

Extend `nestedFixture` and add cases covering Review Focus 1, 2 and 5:

```js
it('groups by inline due date, sorted with heading dates, and strips text', () => {
  const doc = { tasks: [{ document_title: 'task', groups: [
    { header: 'work', path: ['work'], tasks: [
      { text: 'complete doc - 20 Nov 2026 - high', status: 'Pending' },
      { text: 'plan review - 2026-11-19 - low', status: 'Pending' },
      { text: 'do W', status: 'Pending' },
    ] },
    { header: '2026-11-25', path: ['work', '2026-11-25'], tasks: [
      { text: 'do Z', status: 'Pending' },
    ] },
  ] }] }
  const groups = groupPending(doc)
  expect(groups[0].subgroups.map((s) => s.label)).toEqual(['2026-11-19', '20 Nov 2026', '2026-11-25', 'No Due Date'])
  expect(groups[0].subgroups[1].tasks[0]).toEqual({
    docTitle: 'task', header: 'work', text: 'complete doc', status: 'Pending', path: ['work'], priority: 'high',
  })
})

it('falls back to heading label when the inline date is absent, badge still renders from priority', () => {
  const doc = { tasks: [{ document_title: 'task', groups: [
    { header: 'd', path: ['work', 'reminder'], tasks: [{ text: 'fix bug - high', status: 'Pending' }] },
  ] }] }
  const groups = groupPending(doc)
  expect(groups[0].subgroups.map((s) => s.label)).toEqual(['reminder'])
  expect(groups[0].subgroups[0].tasks[0]).toEqual({
    docTitle: 'task', header: 'd', text: 'fix bug', status: 'Pending', path: ['work', 'reminder'], priority: 'high',
  })
})
```

Also assert in the existing `groupCompleted` test that a completed `complete doc - 20 Nov 2026 - high` task comes through with `text: 'complete doc'` and `priority: 'high'` in its TaskRef.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npx vitest run src/lib/grouping.test.js`
Expected: FAIL — TaskRef has no `priority`, text not stripped, inline date not used as label.

- [ ] **Step 3: Update both groupers**

`groupPending`: `const parsed = parseTaskLine(task.text)`; label = `parsed.dueDate ? parsed.dueDate.label : (group.path.length > 1 ? group.path.slice(1).join(' › ') : NO_DUE_DATE)`; push `{ docTitle, header, text: parsed.text, status, path, priority: parsed.priority }`. Replace the `ISO_DATE`-based sort with `dateSortKey(s.label)` for the dated bucket (same three-bucket order: dated ascending, non-date appearance, `No Due Date` last). The now-unused `ISO_DATE` const is deleted.

`groupCompleted`: same parse; push `text: parsed.text`, `priority: parsed.priority` (dueDate ignored — no date grouping).

Update the existing `toEqual` TaskRef assertions in this file to include `priority: null`.

- [ ] **Step 4: Run the full frontend suite**

Run: `cd frontend && npx vitest run`
Expected: PASS — including `App.test.jsx`, which consumes groupers through mocked responses.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/grouping.js frontend/src/lib/grouping.test.js
git commit -m "feat: group pending tasks by inline due date and carry priority"
```

### Task 3: Priority badge on the task card

**Files:**
- Modify: `frontend/src/components/TaskCard.jsx`
- Test: `frontend/src/components/board.test.jsx`

**Interfaces:**
- Consumes: `taskRef.priority` ('high' | 'medium' | 'low' | null) from Task 2.

- [ ] **Step 1: Write the failing test**

```jsx
it('renders a colored priority badge and clean text', () => {
  const tasks = [{ docTitle: 'task', header: 'work', path: ['work'], text: 'complete doc', status: 'Pending', priority: 'high' }]
  render(<GroupedColumn title="Pending" accent="amber" groups={wrap('work', tasks)} loading={false} />)
  const badge = screen.getByText('high')
  expect(badge).toHaveClass('text-red-600')
  expect(screen.getByText('complete doc')).toBeInTheDocument()
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/components/board.test.jsx`
Expected: FAIL — no badge rendered.

- [ ] **Step 3: Render the badge in `TaskCard`**

One map at the top of the file:

```js
const PRIORITY_STYLE = {
  high: 'bg-red-500/15 text-red-600 dark:text-red-400',
  medium: 'bg-orange-500/15 text-orange-600 dark:text-orange-400',
  low: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
}
```

When `taskRef.priority` is set, render `<Badge variant="secondary" className={PRIORITY_STYLE[taskRef.priority]}>{taskRef.priority}</Badge>` as the first child inside the existing `CardContent` column; omit it when null. The `/15` backgrounds keep all three readable on light and dark themes.

- [ ] **Step 4: Run the full frontend suite**

Run: `cd frontend && npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/TaskCard.jsx frontend/src/components/board.test.jsx
git commit -m "feat: badge pending and completed cards with task priority"
```
