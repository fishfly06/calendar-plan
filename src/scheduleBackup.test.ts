import { describe, expect, it } from 'vitest'
import type { CalendarItem, ScheduleData } from './schedule'
import { exportScheduleBackup, parseScheduleBackup } from './scheduleBackup'

const item: CalendarItem = { id: 'task', title: '备忘', notes: '', kind: 'task', allDay: true, start: '2026-09-07' }
const moved: CalendarItem = { id: 'course:lab:2026-09-16', title: '实验改期', notes: '', kind: 'course',
  allDay: false, start: '2026-09-17T13:30', end: '2026-09-17T14:45' }
const schedule: ScheduleData = {
  items: [item],
  semesters: [{ id: 'term', name: '秋季', weekStart: '2026-09-07', endsOn: '2027-01-17' }],
  courses: [{ id: 'course', semesterId: 'term', title: '实验', notes: '', startsOn: '2026-09-07',
    endsOn: '2026-12-31', recurrence: 'weekly', trackCompletion: true, slots: [
      { id: 'theory', weekdays: [1], startTime: '09:00', endTime: '10:00', changes: [
        { from: '2026-10-12', replacement: null },
      ] },
      { id: 'lab', weekdays: [3], startTime: '13:00', endTime: '14:00', recurrence: 'even' },
    ] }],
  recurringTasks: [{ id: 'weekly', title: '周记', notes: '', startsOn: '2026-09-07',
    endsOn: '2026-12-31', allDay: true, slots: [{ id: 'fri', weekdays: [5], startTime: '00:00', endTime: '00:00' }] }],
  occurrenceOverrides: { 'course:theory:2026-09-07': null, [moved.id]: moved },
  completed: { [moved.id]: true, 'weekly:fri:2026-09-11': true },
}

describe('schedule backup', () => {
  it('preserves complete data and gives the backup its own format version', () => {
    const text = exportScheduleBackup(schedule)
    expect(JSON.parse(text).version).toBe(1)
    expect(parseScheduleBackup(text)).toEqual(schedule)
  })

  it('exports optional maps even when they are missing from storage', () => {
    const older = { ...schedule, occurrenceOverrides: undefined, completed: undefined }
    expect(parseScheduleBackup(exportScheduleBackup(older))).toEqual({
      ...older, occurrenceOverrides: {}, completed: {},
    })
  })

  it('preserves saved course splits after course settings narrow the date range', () => {
    const changed = structuredClone(schedule)
    changed.courses[0].endsOn = '2026-10-01'
    expect(parseScheduleBackup(exportScheduleBackup(changed))).toEqual(changed)
  })

  it('keeps early dates already accepted by the recurrence form', () => {
    const older = { ...schedule, semesters: [...schedule.semesters,
      { id: 'early', name: '旧学期', weekStart: '0099-01-05', endsOn: '0099-06-01' }] }
    expect(parseScheduleBackup(exportScheduleBackup(older))).toEqual(older)
  })

  it.each(['not JSON', 'null', '{"version":2}', '{"version":1,"schedule":{}}'])('rejects malformed or unsupported files (%s)', (text) => {
    expect(() => parseScheduleBackup(text)).toThrow()
  })

  it.each([
    { items: [{ ...item, start: '2026-02-30' }] },
    { items: [{ ...item, allDay: false, start: '2026-09-07T10:00', end: '2026-09-08T11:00' }] },
    { items: [item, item] },
    { items: [{ ...item, id: '__proto__' }] },
    { semesters: [{ ...schedule.semesters[0], weekStart: '2026-09-08' }] },
    { courses: [{ ...schedule.courses[0], semesterId: 'missing' }] },
    { courses: [{ ...schedule.courses[0], slots: [{ ...schedule.courses[0].slots[0], weekdays: [8] }] }] },
    { courses: [{ ...schedule.courses[0], slots: [{ ...schedule.courses[0].slots[0], changes: [
      { from: '2026-10-12', replacement: moved },
    ] }] }] },
    { occurrenceOverrides: { 'course:lab:2026-09-09': null } },
    { occurrenceOverrides: { [moved.id]: { ...moved, id: item.id } } },
    { completed: { 'course:missing:2026-09-16': true } },
    { completed: { [item.id]: false } },
  ])('rejects invalid dates, fields and references (%j)', (mutation) => {
    expect(() => parseScheduleBackup(JSON.stringify({ version: 1, schedule: { ...schedule, ...mutation } }))).toThrow()
  })
})
