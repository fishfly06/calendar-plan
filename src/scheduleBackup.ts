import type { CalendarItem, Course, RecurringTask, ScheduleData, Semester, WeekdaySlot } from './schedule'
import { earliestTaskDate, isCalendarDate, minuteTime } from './schedule'
import { occursOn } from './recurrence'

const version = 1
const fieldsError = '备份中的日程字段、日期或时间无效。'
const referenceError = '备份中的日程引用无效。'

export function exportScheduleBackup(schedule: ScheduleData) {
  return JSON.stringify({
    version,
    schedule: { ...schedule, occurrenceOverrides: schedule.occurrenceOverrides ?? {}, completed: schedule.completed ?? {} },
  }, null, 2)
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function record(value: unknown, fields: string): value is Record<string, unknown> {
  const keys = fields.split(' ')
  return object(value) && Object.keys(value).every((key) => keys.includes(key))
}

function named(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function id(value: unknown): value is string {
  return named(value) && !value.includes(':') && value !== '__proto__'
}

const date = isCalendarDate

function time(value: unknown): value is string {
  return typeof value === 'string' && value.length === 5 && minuteTime.test(value)
}

function recurrence(value: unknown): value is Course['recurrence'] {
  return value === 'weekly' || value === 'odd' || value === 'even'
}

function itemFields(value: Record<string, unknown>) {
  return named(value.title) && typeof value.notes === 'string'
    && (value.trackCompletion === undefined || typeof value.trackCompletion === 'boolean')
}

function calendarItem(value: unknown): value is CalendarItem {
  if (!record(value, 'id title notes kind trackCompletion allDay start end') || !named(value.id) || !itemFields(value)
    || (value.kind !== 'task' && value.kind !== 'course')) return false
  if (value.allDay === true) return date(value.start) && value.start >= earliestTaskDate && value.end === undefined
  if (value.allDay !== false || typeof value.start !== 'string' || typeof value.end !== 'string') return false
  const day = value.start.slice(0, 10)
  return date(day) && day >= earliestTaskDate && value.start[10] === 'T' && value.end.startsWith(`${day}T`)
    && time(value.start.slice(11)) && time(value.end.slice(11)) && value.start < value.end
}

function semester(value: unknown): value is Semester {
  return record(value, 'id name weekStart endsOn') && id(value.id) && named(value.name)
    && date(value.weekStart) && date(value.endsOn) && value.weekStart <= value.endsOn
    && new Date(`${value.weekStart}T00:00:00Z`).getUTCDay() === 1
}

function slot(value: unknown, allDay: boolean): value is WeekdaySlot {
  if (!record(value, 'id weekdays startTime endTime startsOn endsOn recurrence changes') || !id(value.id)
    || !Array.isArray(value.weekdays) || !value.weekdays.length
    || !value.weekdays.every((day) => Number.isInteger(day) && day >= 1 && day <= 7)
    || new Set(value.weekdays).size !== value.weekdays.length || !time(value.startTime) || !time(value.endTime)
    || (!allDay && value.startTime >= value.endTime)
    || (value.startsOn !== undefined && !date(value.startsOn)) || (value.endsOn !== undefined && !date(value.endsOn))
    || (value.recurrence !== undefined && !recurrence(value.recurrence))) return false
  if (value.changes === undefined) return true
  if (!Array.isArray(value.changes)) return false
  let previous = ''
  for (const change of value.changes) {
    if (!record(change, 'from replacement') || !date(change.from) || change.from <= previous
      || (change.replacement !== null && !calendarItem(change.replacement))) return false
    previous = change.from
  }
  return true
}

function repeating(value: Record<string, unknown>, allDay: boolean) {
  if (!id(value.id) || !itemFields(value) || !date(value.startsOn) || !date(value.endsOn)
    || value.startsOn > value.endsOn || !Array.isArray(value.slots) || !value.slots.length) return false
  return value.slots.every((entry) => slot(entry, allDay)) && uniqueIds(value.slots)
}

function course(value: unknown): value is Course {
  return record(value, 'id title notes startsOn endsOn trackCompletion slots recurrence semesterId')
    && recurrence(value.recurrence) && id(value.semesterId) && repeating(value, false)
}

function task(value: unknown): value is RecurringTask {
  return record(value, 'id title notes startsOn endsOn trackCompletion slots allDay')
    && typeof value.allDay === 'boolean' && repeating(value, value.allDay)
}

function uniqueIds(records: { id: string }[]) {
  return new Set(records.map((entry) => entry.id)).size === records.length
}

function arrayOf<T>(value: unknown, valid: (entry: unknown) => entry is T): value is T[] {
  return Array.isArray(value) && value.every(valid)
}

export function parseScheduleBackup(text: string): ScheduleData {
  let backup: unknown
  try {
    backup = JSON.parse(text)
  } catch {
    throw new Error('无法解析 JSON 备份。')
  }
  if (!object(backup) || backup.version !== version) throw new Error('不支持此备份版本。')
  if (!record(backup.schedule, 'items semesters courses recurringTasks occurrenceOverrides completed')) throw new Error(fieldsError)
  const { items, semesters, courses, recurringTasks, occurrenceOverrides, completed } = backup.schedule
  if (!arrayOf(items, calendarItem) || !items.every((item) => id(item.id))
    || !arrayOf(semesters, semester) || !arrayOf(courses, course) || !arrayOf(recurringTasks, task)
    || !object(occurrenceOverrides) || !object(completed)
    || !uniqueIds([...items, ...semesters, ...courses, ...recurringTasks])) throw new Error(fieldsError)

  const semesterById = new Map(semesters.map((entry) => [entry.id, entry]))
  const slotsByKey = new Map<string, { slot: WeekdaySlot; from: string; through: string; weekStart: string;
    recurrence: Course['recurrence']; kind: CalendarItem['kind'] }>()
  for (const source of [...courses, ...recurringTasks]) {
    const term = 'semesterId' in source ? semesterById.get(source.semesterId) : undefined
    if ('semesterId' in source && !term) throw new Error(referenceError)
    if (term && (source.startsOn < term.weekStart || source.endsOn > term.endsOn)) throw new Error(fieldsError)
    const kind = 'semesterId' in source ? 'course' : 'task'
    for (const slot of source.slots) {
      const from = slot.startsOn ?? source.startsOn
      const through = slot.endsOn ?? source.endsOn
      if (from > through || (term && (from < term.weekStart || through > term.endsOn))) throw new Error(fieldsError)
      const key = `${source.id}:${slot.id}`
      const rule = slot.recurrence ?? ('recurrence' in source ? source.recurrence : 'weekly')
      slotsByKey.set(key, { slot, from, through, weekStart: term?.weekStart ?? source.startsOn, recurrence: rule, kind })
      // Course settings can leave a saved split outside the current occurrence range.
      for (const { from, replacement } of slot.changes ?? []) {
        if (replacement && (replacement.id !== `${key}:${from}` || replacement.kind !== kind)) throw new Error(referenceError)
      }
    }
  }

  function occurrence(key: string) {
    const [source, slot, day, extra] = key.split(':')
    const entry = slotsByKey.get(`${source}:${slot}`)
    if (extra === undefined && entry && date(day) && day >= entry.from && day <= entry.through
      && occursOn(day, entry.slot, entry.weekStart, entry.recurrence)) return entry
  }

  for (const [key, replacement] of Object.entries(occurrenceOverrides)) {
    const entry = occurrence(key)
    if (!entry || (replacement !== null && (!calendarItem(replacement) || replacement.id !== key || replacement.kind !== entry.kind))) {
      throw new Error(referenceError)
    }
  }
  const itemIds = new Set(items.map((item) => item.id))
  for (const [key, done] of Object.entries(completed)) {
    if (done !== true || (!itemIds.has(key) && !occurrence(key))) throw new Error(referenceError)
  }
  return { items, semesters, courses, recurringTasks,
    occurrenceOverrides: occurrenceOverrides as ScheduleData['occurrenceOverrides'], completed: completed as ScheduleData['completed'] }
}
