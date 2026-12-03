# Outline date mentions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Parse Outline `@` date mentions (`@[December 7th](mention://id/date/2026-12-07)`) as due dates and sort them chronologically with all other date formats.

**Architecture:** Frontend-only, one task. A date-mention pattern joins `parseTaskLine`'s trailing-segment date check; `groupPending` carries a sort key per subgroup from creation instead of re-deriving it from labels at sort time.

**Tech Stack:** React + Vitest, existing `grouping.js` helpers.

**Spec:** `docs/superpowers/specs/2026-12-04-outline-date-mention-design.md`

## Global Constraints

- Segment must be *exactly* a date mention to match: `@[<label>](mention://<optional-id>/date/<ISO or ISO+T.hh:mm>)`.
- Label = the mention's link text as written; sort key = the ISO date from the URL (date part only for datetimes).
- Both URL shapes accepted: 3-segment `mention://<id>/date/…` and 2-segment `mention://date/…`.
- Non-date mentions must not match; a mention embedded mid-text (not a whole segment) stays part of the text.
- Subgroup output shape stays `{ label, tasks }` — components are untouched.
- No backend changes; no new dependencies.

---

### Task 1: date-mention parsing + subgroup sort keys

**Files:**
- Modify: `frontend/src/lib/grouping.js`
- Test: `frontend/src/lib/grouping.test.js`

**Interfaces:**
- Produces: `parseTaskLine` now returns `dueDate: { label, sortKey }` where label is the mention link text and sortKey the ISO date, for whole-segment date mentions. No signature change.

- [ ] **Step 1: Write the failing tests**

```js
// inside describe('parseTaskLine'):
it('parses an Outline date mention segment as the due date', () => {
  expect(parseTaskLine('completed report xxx - @[December 7th](mention://a1b2c3d4/date/2026-12-07) - high')).toEqual({
    text: 'completed report xxx',
    dueDate: { label: 'December 7th', sortKey: '2026-12-07' },
    priority: 'high',
  })
})
it('accepts 2-segment mention URLs and keeps the date part of datetimes', () => {
  expect(parseTaskLine('sync - @[Tomorrow](mention://date/2026-12-04T13:00)')).toEqual({
    text: 'sync', dueDate: { label: 'Tomorrow', sortKey: '2026-12-04' }, priority: null,
  })
})
it('leaves non-date mentions and mid-text mentions untouched', () => {
  expect(parseTaskLine('review @[spec](mention://id/doc/abc) - high')).toEqual({
    text: 'review @[spec](mention://id/doc/abc)', dueDate: null, priority: 'high',
  })
})

// new describe or existing groupPending describe:
it('sorts mention labels chronologically with all other date formats', () => {
  const doc = { tasks: [{ document_title: 'task', groups: [
    { header: 'work', path: ['work'], tasks: [
      { text: 'a - @[December 7th](mention://id1/date/2026-12-07) - low', status: 'Pending' },
      { text: 'b - 20 Nov 2026 - high', status: 'Pending' },
      { text: 'c - 2026-11-19 - medium', status: 'Pending' },
      { text: 'd', status: 'Pending' },
    ] },
  ] }] }
  const groups = groupPending(doc)
  expect(groups[0].subgroups.map((s) => s.label)).toEqual(['2026-11-19', '20 Nov 2026', 'December 7th', 'No Due Date'])
  expect(groups[0].subgroups[2].tasks[0].text).toBe('a')
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npx vitest run src/lib/grouping.test.js`
Expected: 4 new failures — mention not parsed, mention label in the non-dated bucket.

- [ ] **Step 3: Implement in `grouping.js`**

One const next to the existing patterns:

```js
const DATE_MENTION = /^@\[([^\]]*)\]\(mention:\/\/(?:[a-z0-9-]+\/)?date\/(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2})?\)$/i
```

`parseTaskLine`'s date step: try `DATE_MENTION.exec(label)` first — on match, `dueDate = { label: match[1], sortKey: match[2] }` and pop; else the existing `dateSortKey` path.

`groupPending`: the per-name subgroup map values become `{ sortKey, tasks }` — on subgroup creation, `sortKey = parsed.dueDate ? parsed.dueDate.sortKey : dateSortKey(label)`; the dated/rest buckets in the final sort use the stored `sortKey` instead of `dateSortKey(s.label)`; the built subgroups output `{ label, tasks }` only.

- [ ] **Step 4: Run the full frontend suite**

Run: `cd frontend && npx vitest run`
Expected: PASS (52 prior + 4 new).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/grouping.js frontend/src/lib/grouping.test.js
git commit -m "feat: parse Outline date mentions as due dates"
```
