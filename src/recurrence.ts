import type { CalendarItem, Course, RecurringTask, Semester, WeekdaySlot } from './schedule'

type OccurrenceRange = { start: string; end: string }

function weekdays(start: string, end: string) {
  const dates: string[] = []
  for (let date = new Date(`${start}T00:00:00Z`); date.toISOString().slice(0, 10) <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    dates.push(date.toISOString().slice(0, 10))
  }
  return dates
}

function occursOn(date: string, slot: WeekdaySlot, weekStart: string, recurrence: Course['recurrence']) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay() || 7
  if (!slot.weekdays.includes(weekday)) return false
  if (recurrence === 'weekly') return true
  const weeks = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${weekStart}T00:00:00Z`)) / 604800000
  const weekNumber = Math.floor(weeks) + 1
  return weekNumber % 2 === (recurrence === 'odd' ? 1 : 0)
}

function instances(source: Pick<Course, 'id' | 'title' | 'notes'> | Pick<RecurringTask, 'id' | 'title' | 'notes'>,
  slot: WeekdaySlot, range: OccurrenceRange, startDate: string, endDate: string, weekStart: string,
  recurrence: Course['recurrence'], kind: CalendarItem['kind'], allDay = false): CalendarItem[] {
  const start = range.start > startDate ? range.start : startDate
  const end = range.end < endDate ? range.end : endDate
  if (start > end) return []
  return weekdays(start, end).filter((date) => occursOn(date, slot, weekStart, recurrence)).map((date) => {
    const item = { id: `${source.id}:${slot.id}:${date}`, title: source.title, notes: source.notes, kind } as const
    return allDay
      ? { ...item, allDay: true as const, start: date }
      : { ...item, allDay: false as const, start: `${date}T${slot.startTime}`, end: `${date}T${slot.endTime}` }
  })
}

export function expandRecurringItems({ start, end, ...data }: OccurrenceRange & {
  semesters?: Semester[]
  courses?: Course[]
  recurringTasks?: RecurringTask[]
  occurrenceOverrides?: Record<string, CalendarItem | null>
}) {
  const semesterById = new Map((data.semesters ?? []).map((semester) => [semester.id, semester]))
  const courses = (data.courses ?? []).flatMap((course) => {
    const semester = semesterById.get(course.semesterId)
    if (!semester) return []
    return course.slots.flatMap((slot) => instances(course, slot, { start, end }, course.startsOn, course.endsOn,
      semester.weekStart, course.recurrence, 'course'))
  })
  const tasks = (data.recurringTasks ?? []).flatMap((task) => task.slots.flatMap((slot) =>
    instances(task, slot, { start, end }, task.startsOn, task.endsOn, task.startsOn, 'weekly', 'task', task.allDay)))
  const overrides = data.occurrenceOverrides ?? {}
  const moved = Object.values(overrides).filter((item): item is CalendarItem => {
    const date = item?.start.slice(0, 10)
    return date !== undefined && date >= start && date <= end
  })
  return [...courses, ...tasks].filter(({ id }) => !Object.hasOwn(overrides, id)).concat(moved)
}
