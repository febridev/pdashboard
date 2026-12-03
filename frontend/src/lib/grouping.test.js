import { describe, it, expect } from 'vitest'
import { dateSortKey, groupCompleted, groupPending, parseTaskLine } from './grouping'

const nestedFixture = {
  tasks: [
    {
      document_title: 'task',
      groups: [
        { header: 'smthk-amdb', path: ['smthk-amdb'], tasks: [{ text: 'do W', status: 'Pending' }] },
        { header: '2026-11-25', path: ['smthk-amdb', '2026-11-25'], tasks: [{ text: 'do Z', status: 'Pending' }] },
        { header: '2026-11-23', path: ['smthk-amdb', '2026-11-23'], tasks: [
          { text: 'do X', status: 'Pending' },
          { text: 'do Y', status: 'Completed' },
          { text: 'complete doc - 20 Nov 2026 - high', status: 'Completed' },
        ] },
        { header: 'other', path: ['other'], tasks: [{ text: 'do O', status: 'Pending' }] },
      ],
    },
  ],
}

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
  it('keeps an unparseable date segment in the text but still strips a trailing priority', () => {
    expect(parseTaskLine('complete doc - 20 Foo 2026 - high')).toEqual({
      text: 'complete doc - 20 Foo 2026', dueDate: null, priority: 'high',
    })
  })
  it('keeps hyphenated words and non-date segments whole', () => {
    expect(parseTaskLine('well-known task')).toEqual({ text: 'well-known task', dueDate: null, priority: null })
    expect(parseTaskLine('report - draft v2 - high')).toEqual({
      text: 'report - draft v2', dueDate: null, priority: 'high',
    })
  })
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

describe('groupPending', () => {
  it('groups pending by name, sorts dated subgroups chronologically, No Due Date last', () => {
    const groups = groupPending(nestedFixture)
    expect(groups.map((g) => g.name)).toEqual(['smthk-amdb', 'other'])
    const smb = groups[0]
    expect(smb.subgroups.map((s) => s.label)).toEqual(['2026-11-23', '2026-11-25', 'No Due Date'])
    expect(smb.subgroups[0].tasks.map((t) => t.text)).toEqual(['do X']) // completed do Y excluded
    expect(smb.subgroups[2].tasks.map((t) => t.text)).toEqual(['do W']) // direct tasks → No Due Date
    expect(smb.subgroups[0].tasks[0]).toEqual({
      docTitle: 'task', header: '2026-11-23', text: 'do X', status: 'Pending', path: ['smthk-amdb', '2026-11-23'], priority: null,
    })
  })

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

  it('keeps non-ISO subgroup labels in appearance order after dated ones', () => {
    const doc = (paths) => ({ tasks: [{ document_title: 'task', groups: paths.map(([h, ...rest], i) => ({
      header: h, path: [h, ...rest], tasks: [{ text: `t${i}`, status: 'Pending' }] })) }] })
    const groups = groupPending(doc([
      ['smthk-amdb', '2026-11-25'],
      ['smthk-amdb', 'reminder'],
      ['smthk-amdb', '2026-11-23'],
    ]))
    expect(groups[0].subgroups.map((s) => s.label)).toEqual(['2026-11-23', '2026-11-25', 'reminder'])
  })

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

  it('renders each task once even when a mention label is literally No Due Date', () => {
    const doc = { tasks: [{ document_title: 'task', groups: [
      { header: 'work', path: ['work'], tasks: [
        { text: 'a - @[No Due Date](mention://date/2026-12-04) - high', status: 'Pending' },
        { text: 'b - 2026-11-19 - low', status: 'Pending' },
        { text: 'c', status: 'Pending' },
      ] },
    ] }] }
    const groups = groupPending(doc)
    expect(groups[0].subgroups.flatMap((s) => s.tasks.map((t) => t.text))).toEqual(['b', 'a', 'c'])
  })

  it('merges a mention label with an identical heading label, first sort key wins', () => {
    const doc = { tasks: [{ document_title: 'task', groups: [
      { header: 'Tomorrow', path: ['work', 'Tomorrow'], tasks: [
        { text: 'a', status: 'Pending' },
      ] },
      { header: 'work', path: ['work'], tasks: [
        { text: 'b - @[Tomorrow](mention://date/2026-12-04) - high', status: 'Pending' },
        { text: 'c - 2026-11-19 - low', status: 'Pending' },
      ] },
    ] }] }
    const groups = groupPending(doc)
    expect(groups[0].subgroups.map((s) => s.label)).toEqual(['2026-11-19', 'Tomorrow'])
    expect(groups[0].subgroups[1].tasks.map((t) => t.text)).toEqual(['a', 'b'])
  })

  it('merges duplicate name sections across the doc, preserving subgroup appearance', () => {
    const doc = {
      tasks: [
        { document_title: 'task', groups: [
          { header: 'a', path: ['a', 'later'], tasks: [{ text: 't1', status: 'Pending' }] },
          { header: 'b', path: ['b'], tasks: [{ text: 't2', status: 'Pending' }] },
          { header: 'a', path: ['a', 'soon'], tasks: [{ text: 't3', status: 'Pending' }] },
        ] },
        { document_title: 'task2', groups: [
          { header: 'a', path: ['a', 'later'], tasks: [{ text: 't4', status: 'Pending' }] },
        ] },
      ],
    }
    const groups = groupPending(doc)
    expect(groups.map((g) => g.name)).toEqual(['a', 'b'])
    expect(groups[0].subgroups.map((s) => s.label)).toEqual(['later', 'soon']) // non-ISO keeps appearance
    expect(groups[0].subgroups[0].tasks.map((t) => t.text)).toEqual(['t1', 't4']) // merged across docs
  })

  it('returns [] for an empty response', () => {
    expect(groupPending({ tasks: [] })).toEqual([])
  })
})

describe('groupCompleted', () => {
  it('groups completed by name with one unlabeled subgroup, document order within', () => {
    const groups = groupCompleted(nestedFixture)
    expect(groups).toEqual([
      { name: 'smthk-amdb', subgroups: [{ label: null, tasks: [
        { docTitle: 'task', header: '2026-11-23', text: 'do Y', status: 'Completed', path: ['smthk-amdb', '2026-11-23'], priority: null },
        { docTitle: 'task', header: '2026-11-23', text: 'complete doc', status: 'Completed', path: ['smthk-amdb', '2026-11-23'], priority: 'high' },
      ] }] },
    ])
  })

  it('merges duplicate names across docs and keeps document order', () => {
    const doc = {
      tasks: [
        { document_title: 't1', groups: [
          { header: 'a', path: ['a'], tasks: [{ text: 'c1', status: 'Completed' }] },
          { header: 'b', path: ['b', 'd1'], tasks: [{ text: 'c2', status: 'Completed' }, { text: 'p1', status: 'Pending' }] },
        ] },
        { document_title: 't2', groups: [
          { header: 'a', path: ['a', 'd2'], tasks: [{ text: 'c3', status: 'Completed' }] },
        ] },
      ],
    }
    const groups = groupCompleted(doc)
    expect(groups.map((g) => g.name)).toEqual(['a', 'b'])
    expect(groups[0].subgroups).toEqual([{ label: null, tasks: [
      { docTitle: 't1', header: 'a', text: 'c1', status: 'Completed', path: ['a'], priority: null },
      { docTitle: 't2', header: 'a', text: 'c3', status: 'Completed', path: ['a', 'd2'], priority: null },
    ] }])
    expect(groups[1].subgroups[0].tasks.map((t) => t.text)).toEqual(['c2']) // pending p1 excluded
  })

  it('returns [] for an empty response', () => {
    expect(groupCompleted({ tasks: [] })).toEqual([])
  })
})
