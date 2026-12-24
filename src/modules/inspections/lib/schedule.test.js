import { describe, it, expect } from 'vitest'
import {
  ON_DEMAND,
  FREQUENCIES,
  RECURRING_FREQUENCIES,
  ASSIGNMENT_FREQUENCIES,
  isOnDemand,
  getPendingOccurrences,
  buildScheduledTasks,
  normalizeTemplateField,
  normalizeTemplateFields,
  normalizeCategory,
  templateCategories,
  usesCategories,
  groupFieldsByCategory,
  UNCATEGORIZED,
} from './schedule'

// An on-demand form is defined by what it does NOT do, and the danger is that
// "does nothing" is indistinguishable from "quietly does the default".
// addFrequencyToDate falls back to +1 month for any frequency it does not
// recognise, so an unguarded 'On Demand' would lay itself out monthly — looking
// exactly like a form someone meant to schedule.
describe('the On Demand frequency', () => {
  it('is offered on a form but not on an assignment', () => {
    expect(FREQUENCIES).toContain(ON_DEMAND)
    // An assignment IS a date; 'One-off' is already the no-cycle answer there.
    expect(ASSIGNMENT_FREQUENCIES).not.toContain(ON_DEMAND)
    expect(ASSIGNMENT_FREQUENCIES[0]).toBe('One-off')
  })

  it('leaves the real cycles untouched', () => {
    expect(RECURRING_FREQUENCIES).toEqual(
      ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Bi-Annually', 'Annually'],
    )
    RECURRING_FREQUENCIES.forEach((f) => expect(isOnDemand(f)).toBe(false))
  })

  it('produces no occurrences even given a wide open window', () => {
    const occ = getPendingOccurrences({
      assignedFrom: '2026-01-01',
      assignedTo: '2027-01-01',
      frequency: ON_DEMAND,
      rangeEnd: new Date(2026, 11, 31),
    })
    expect(occ).toEqual([])
  })

  // The regression guard for the fallback: the same window on a real cycle must
  // still produce dates, or the guard above has been written too broadly.
  it('does not stop a recurring form scheduling', () => {
    // `today` is pinned inside the window. It used to be left to the real
    // clock, which passed only while the fixture happened to sit near it — and
    // the lookback floor made that dependence visible by breaking it.
    const occ = getPendingOccurrences({
      assignedFrom: '2026-01-01',
      assignedTo: '2026-06-01',
      frequency: 'Monthly',
      rangeEnd: new Date(2026, 5, 1),
      today: new Date(2026, 0, 15),
    })
    expect(occ.length).toBeGreaterThan(1)
    expect(occ[0].dateString).toBe('2026-01-01')
  })

  it('keeps an on-demand form off the calendar, and a monthly one on it', () => {
    // buildScheduledTasks drops a window whose assignedTo is before today, and
    // only expands occurrences inside the lookback from today. A fixture dated
    // 2026-12-01 / March 2026 started failing the day that window closed.
    const now = new Date()
    const assignedFrom = `${now.getFullYear()}-01-01`
    const assignedTo = `${now.getFullYear() + 1}-12-31`
    const base = {
      status: 'Active',
      assignedFrom,
      assignedTo,
      siteId: 's1',
      siteName: 'Plant 1',
      fields: [],
      assignments: [],
    }
    const tasks = buildScheduledTasks({
      templates: [
        { ...base, id: 'onDemand', title: 'Spill response check', frequency: ON_DEMAND },
        { ...base, id: 'monthly', title: 'Monthly fire check', frequency: 'Monthly' },
      ],
      records: [],
      currentMonth: new Date(now.getFullYear(), now.getMonth(), 1),
    })
    expect(tasks.some((t) => t.templateId === 'monthly')).toBe(true)
    expect(tasks.some((t) => t.templateId === 'onDemand')).toBe(false)
  })
})

describe('question categories', () => {
  it('are kept on a field, trimmed, and default to empty', () => {
    expect(normalizeTemplateField({ label: 'Q', category: '  Fire Safety  ' }).category).toBe('Fire Safety')
    expect(normalizeTemplateField({ label: 'Q' }).category).toBe('')
    expect(normalizeCategory(null)).toBe('')
    expect(normalizeCategory(undefined)).toBe('')
  })

  it('survive a round trip through normalizeTemplateFields', () => {
    const out = normalizeTemplateFields([
      { label: 'A', category: 'PPE' },
      { label: 'B' },
    ])
    expect(out.map((f) => f.category)).toEqual(['PPE', ''])
  })

  it('are listed in first-use order, without blanks or duplicates', () => {
    const fields = [
      { label: 'A', category: 'Fire' },
      { label: 'B', category: '' },
      { label: 'C', category: 'PPE' },
      { label: 'D', category: 'Fire' },
    ]
    expect(templateCategories(fields)).toEqual(['Fire', 'PPE'])
  })

  it('only count as "in use" once one is actually set', () => {
    expect(usesCategories([{ label: 'A' }, { label: 'B', category: '  ' }])).toBe(false)
    expect(usesCategories([{ label: 'A', category: 'Fire' }])).toBe(true)
  })
})

describe('grouping a form by category', () => {
  const fields = [
    { id: 'q1', label: 'Exits clear?', category: 'Fire' },
    { id: 'q2', label: 'Helmet worn?', category: 'PPE' },
    { id: 'q3', label: 'Extinguisher in date?', category: 'Fire' },
    { id: 'q4', label: 'Anything else?' },
  ]

  it('merges questions that share a category, wherever they sit on the form', () => {
    const groups = groupFieldsByCategory(fields)
    expect(groups.map((g) => g.category)).toEqual(['Fire', 'PPE', UNCATEGORIZED])
    expect(groups[0].fields.map((f) => f.field.id)).toEqual(['q1', 'q3'])
  })

  // The property that matters most. Submission errors say "Question 3 is
  // unanswered" and a record is read back against the printed form, so a
  // question's number has to be its position on the WHOLE form — not its
  // position inside whichever group it landed in.
  it('numbers questions by their place on the form, not in the group', () => {
    const groups = groupFieldsByCategory(fields)
    const fire = groups[0].fields
    expect(fire.map((f) => f.index)).toEqual([0, 2])
    const flat = groups.flatMap((g) => g.fields)
    expect(flat.map((f) => f.index).sort((a, b) => a - b)).toEqual([0, 1, 2, 3])
    expect(new Set(flat.map((f) => f.index)).size).toBe(fields.length)
  })

  it('files an uncategorised question under General', () => {
    const groups = groupFieldsByCategory([{ id: 'q1', label: 'Solo' }])
    expect(groups).toHaveLength(1)
    expect(groups[0].category).toBe(UNCATEGORIZED)
  })

  it('loses no question, whatever the mix', () => {
    const groups = groupFieldsByCategory(fields)
    expect(groups.flatMap((g) => g.fields)).toHaveLength(fields.length)
  })

  it('copes with an empty form', () => {
    expect(groupFieldsByCategory([])).toEqual([])
    expect(groupFieldsByCategory()).toEqual([])
  })
})

// ── The lookback floor ───────────────────────────────────────────────────────
//
// The cursor started at assignedFrom and walked forward one interval at a time.
// A Daily template assigned three years ago produced roughly a thousand overdue
// tasks for that one template, and then stopped at the safety counter — both
// enormous and incomplete, with nothing saying either.
describe('a long-running cycle is bounded, and lines up with its own schedule', () => {
  const daily = (over = {}) => getPendingOccurrences({
    assignedFrom: '2023-01-01',
    frequency: 'Daily',
    rangeEnd: new Date(2026, 8, 30),
    today: new Date(2026, 8, 4),
    ...over,
  })

  it('does not expand three years of dailies', () => {
    // 90 days back plus the range ahead — not the ~1000 the safety cap used to
    // hand back.
    expect(daily().length).toBeLessThan(200)
  })

  it('reaches back far enough to catch a recently missed one', () => {
    expect(daily()[0].dateString >= '2026-06-01').toBe(true)
  })

  it('stays ON the original schedule rather than starting from today', () => {
    // The floor is reached by advancing along the frequency grid, so the dates
    // are still the ones the assignment actually falls on. A monthly cycle from
    // the 1st keeps landing on the 1st.
    const monthly = getPendingOccurrences({
      assignedFrom: '2023-01-01',
      frequency: 'Monthly',
      rangeEnd: new Date(2026, 8, 30),
      today: new Date(2026, 8, 4),
    })
    for (const o of monthly) expect(o.dateString.slice(-2)).toBe('01')
  })

  it('still starts at assignedFrom when that is inside the window', () => {
    const recent = getPendingOccurrences({
      assignedFrom: '2026-08-20',
      frequency: 'Weekly',
      rangeEnd: new Date(2026, 8, 30),
      today: new Date(2026, 8, 4),
    })
    expect(recent[0].dateString).toBe('2026-08-20')
  })

  it('yields nothing for a window that closed before the lookback', () => {
    // Deliberate: an inspection missed in 2023 is a gap in the RECORD, not work
    // to schedule today, and the records screen is where that is asked.
    const old = getPendingOccurrences({
      assignedFrom: '2023-01-01',
      assignedTo: '2023-06-01',
      frequency: 'Monthly',
      rangeEnd: new Date(2026, 8, 30),
      today: new Date(2026, 8, 4),
    })
    expect(old).toEqual([])
  })

  it('still skips a slot that was actually completed', () => {
    const withRecord = daily({ pastRecords: [{ scheduledFor: '2026-09-04' }] })
    expect(withRecord.map((o) => o.dateString)).not.toContain('2026-09-04')
  })
})
