/**
 * @typedef {{ docTitle: string, header: string, text: string, status: 'Pending' | 'Completed', path: string[], priority: 'high' | 'medium' | 'low' | null }} TaskRef
 */

const NO_DUE_DATE = 'No Due Date'

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
}
const PRIORITIES = new Set(['high', 'medium', 'low'])
const DAY_MONTH_YEAR = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/
// Outline serializes an @ date mention as @[label](mention://<id>/date/<ISO>);
// the 2-segment form has no id. Datetimes carry a T..:.. suffix we ignore.
const DATE_MENTION = /^@\[([^\]]*)\]\(mention:\/\/(?:[a-z0-9-]+\/)?date\/(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2})?\)$/i

/**
 * Parses a due-date label into a zero-padded `YYYY-MM-DD` sort key.
 * Accepts ISO `YYYY-MM-DD` (returned as-is) and English `D MMM YYYY` (full or
 * 3-letter month, case-insensitive). Returns null for anything else.
 *
 * @param {string} label
 * @returns {string | null}
 */
export function dateSortKey(label) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(label)) return label
  const match = DAY_MONTH_YEAR.exec(label)
  if (!match) return null
  const month = MONTHS[match[2].toLowerCase()]
  if (!month) return null
  return `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`
}

/**
 * Splits an inline task line into text, due date, and priority.
 * Segments are separated by ' - '; middle segments are never touched. The last
 * segment is the priority if it lowercases to high/medium/low; the segment
 * before it is the due date if it parses via dateSortKey. Undetected segments
 * stay part of the text (rejoined with ' - ').
 *
 * @param {string} text
 * @returns {{ text: string, dueDate: { label: string, sortKey: string } | null, priority: 'high' | 'medium' | 'low' | null }}
 */
export function parseTaskLine(text) {
  const parts = text.split(' - ')
  let priority = null
  let dueDate = null

  if (parts.length >= 2 && PRIORITIES.has(parts[parts.length - 1].toLowerCase())) {
    priority = parts.pop().toLowerCase()
  }
  if (parts.length >= 2) {
    const label = parts[parts.length - 1]
    const mention = DATE_MENTION.exec(label)
    if (mention) {
      dueDate = { label: mention[1], sortKey: mention[2] }
      parts.pop()
    } else {
      const sortKey = dateSortKey(label)
      if (sortKey) {
        dueDate = { label, sortKey }
        parts.pop()
      }
    }
  }

  return { text: parts.join(' - '), dueDate, priority }
}

/**
 * Groups pending tasks into a name → sub-group hierarchy.
 * Name = path[0]; sub-group label = inline due-date label when present, else
 * path.slice(1).join(' › '), or 'No Due Date' for direct tasks.
 * Name groups keyed by first appearance (merged across docs by name string); within a name:
 * dated labels ascending by sort key, then non-date labels in appearance order, then No Due Date last.
 *
 * @param {{ tasks: Array<{ document_title: string, groups: Array<{ header: string, path: string[], tasks: Array<{ text: string, status: 'Pending' | 'Completed' }> }> }> }} tasksResponse
 * @returns {Array<{ name: string, subgroups: Array<{ label: string, tasks: TaskRef[] }> }>}
 */
export function groupPending(tasksResponse) {
  const byName = new Map()

  for (const doc of tasksResponse.tasks) {
    for (const group of doc.groups) {
      for (const task of group.tasks) {
        if (task.status === 'Completed') continue

        const parsed = parseTaskLine(task.text)
        const name = group.path[0]
        const label = parsed.dueDate ? parsed.dueDate.label : (group.path.length > 1 ? group.path.slice(1).join(' › ') : NO_DUE_DATE)

        if (!byName.has(name)) {
          byName.set(name, new Map())
        }
        const subgroups = byName.get(name)
        if (!subgroups.has(label)) {
          subgroups.set(label, { sortKey: parsed.dueDate ? parsed.dueDate.sortKey : dateSortKey(label), tasks: [] })
        }
        subgroups.get(label).tasks.push({
          docTitle: doc.document_title,
          header: group.header,
          text: parsed.text,
          status: task.status,
          path: group.path,
          priority: parsed.priority,
        })
      }
    }
  }

  const groups = []
  for (const [name, subgroupsByName] of byName) {
    const subgroups = []
    for (const [label, { sortKey, tasks }] of subgroupsByName) {
      subgroups.push({ label, sortKey, tasks })
    }

    // dated labels ascending, then others in appearance order, then No Due Date last
    const dated = subgroups.filter((s) => s.sortKey !== null).sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    const rest = subgroups.filter((s) => s.sortKey === null && s.label !== NO_DUE_DATE)
    const none = subgroups.filter((s) => s.label === NO_DUE_DATE && s.sortKey === null)
    groups.push({
      name,
      subgroups: [...dated, ...rest, ...none].map(({ label, tasks }) => ({ label, tasks })),
    })
  }

  return groups
}

/**
 * Groups completed tasks into a name → single unlabeled subgroup hierarchy.
 * Name = path[0]; sub-group label = null (one subgroup per name, holding all its completed tasks).
 * Name groups keyed by first appearance (merged across docs by name string); tasks in document
 * order within each subgroup. No date logic — completed tasks are not date-sorted.
 *
 * @param {{ tasks: Array<{ document_title: string, groups: Array<{ header: string, path: string[], tasks: Array<{ text: string, status: 'Pending' | 'Completed' }> }> }> }} tasksResponse
 * @returns {Array<{ name: string, subgroups: Array<{ label: null, tasks: TaskRef[] }> }>}
 */
export function groupCompleted(tasksResponse) {
  const byName = new Map()

  for (const doc of tasksResponse.tasks) {
    for (const group of doc.groups) {
      for (const task of group.tasks) {
        if (task.status !== 'Completed') continue

        const name = group.path[0]
        const parsed = parseTaskLine(task.text)

        if (!byName.has(name)) {
          byName.set(name, [])
        }
        byName.get(name).push({
          docTitle: doc.document_title,
          header: group.header,
          text: parsed.text,
          status: task.status,
          path: group.path,
          priority: parsed.priority,
        })
      }
    }
  }

  return Array.from(byName, ([name, tasks]) => ({ name, subgroups: [{ label: null, tasks }] }))
}
