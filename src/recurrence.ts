import type { CalendarItem, Course, RecurringTask, ScheduleData, Semester, WeekdaySlot } from './schedule'
import { isCalendarDate } from './schedule'

type OccurrenceRange = { start: string; end: string }

const dayMs = 86400000
const timestamp = (date: string) => Date.parse(`${date}T00:00:00Z`)
const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10)

function weekdays(start: number, end: number) {
  const dates: string[] = []
  for (let time = start; time <= end; time += dayMs) {
    dates.push(isoDate(time))
  }
  return dates
}

export function occursOn(date: string, slot: WeekdaySlot, weekStart: string, recurrence: Course['recurrence']) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay() || 7
  if (!slot.weekdays.includes(weekday)) return false
  if (recurrence === 'weekly') return true
  const weeks = (timestamp(date) - timestamp(weekStart)) / (7 * dayMs)
  const weekNumber = Math.floor(weeks) + 1
  return weekNumber % 2 === (recurrence === 'odd' ? 1 : 0)
}

export function hasOccurrence(schedule: ScheduleData, id: string) {
  const [sourceId, slotId, day, extra] = id.split(':')
  if (!day || extra !== undefined) return false
  const source = schedule.courses.find(({ id }) => id === sourceId)
    ?? schedule.recurringTasks.find(({ id }) => id === sourceId)
  const slot = source?.slots.find(({ id }) => id === slotId)
  if (!source || !slot || day < (slot.startsOn ?? source.startsOn) || day > (slot.endsOn ?? source.endsOn)) return false
  const term = 'semesterId' in source ? schedule.semesters.find(({ id }) => id === source.semesterId) : undefined
  if ('semesterId' in source && !term) return false
  return occursOn(day, slot, term?.weekStart ?? source.startsOn,
    slot.recurrence ?? ('recurrence' in source ? source.recurrence : 'weekly'))
}

function instances(source: Course | RecurringTask,
  slot: WeekdaySlot, range: OccurrenceRange, startDate: string, endDate: string, weekStart: string,
  recurrence: Course['recurrence'], kind: CalendarItem['kind'], allDay = false): CalendarItem[] {
  const from = slot.startsOn ?? startDate
  const through = slot.endsOn ?? endDate
  const changes = [{ from, replacement: undefined }, ...slot.changes ?? []]
  return changes.flatMap(({ from: activeFrom, replacement }, index) => {
    if (replacement === null) return []
    const offset = replacement ? timestamp(replacement.start.slice(0, 10)) - timestamp(activeFrom) : 0
    const start = Math.max(timestamp(from), timestamp(activeFrom), timestamp(range.start) - offset)
    const next = changes[index + 1]
    const end = Math.min(timestamp(through), timestamp(range.end) - offset, next ? timestamp(next.from) - dayMs : Infinity)
    const isAllDay = replacement?.allDay ?? allDay
    const timed = replacement && !replacement.allDay ? replacement : undefined
    const startTime = timed?.start.slice(11) ?? slot.startTime
    const endTime = timed?.end.slice(11) ?? slot.endTime
    return weekdays(start, end).filter((date) => occursOn(date, slot, weekStart, slot.recurrence ?? recurrence)).map((date) => {
      const actualDate = isoDate(timestamp(date) + offset)
      const item = { id: `${source.id}:${slot.id}:${date}`, title: replacement?.title ?? source.title,
        notes: replacement?.notes ?? source.notes, kind, trackCompletion: source.trackCompletion }
      return isAllDay
        ? { ...item, allDay: true as const, start: actualDate }
        : { ...item, allDay: false as const,
          start: `${actualDate}T${startTime}`, end: `${actualDate}T${endTime}` }
    })
  })
}

export function changeFollowingOccurrences(schedule: ScheduleData, id: string, replacement: CalendarItem | null) {
  const [sourceId, slotId, from] = id.split(':')
  const change = <T extends Course | RecurringTask>(source: T): T => source.id !== sourceId ? source : {
    ...source,
    slots: source.slots.map((slot) => slot.id !== slotId ? slot : {
      ...slot, changes: [...(slot.changes ?? []).filter((entry) => entry.from < from), { from, replacement }],
    }),
  }
  const beforeCutoff = (key: string) => {
    const [owner, slot, date] = key.split(':')
    return owner !== sourceId || slot !== slotId || date < from
  }
  const overrides = Object.entries(schedule.occurrenceOverrides ?? {}).filter(([key]) => beforeCutoff(key) || replacement && key !== id)
  const completed = replacement ? schedule.completed : Object.fromEntries(Object.entries(schedule.completed ?? {}).filter(([key]) => beforeCutoff(key)))
  return { ...schedule, courses: schedule.courses.map(change), recurringTasks: schedule.recurringTasks.map(change),
    occurrenceOverrides: Object.fromEntries(overrides), completed }
}

export type ScheduleRecord = Semester | Course | RecurringTask

export class ScheduleRuleError extends Error {}

export function deleteCourse(schedule: ScheduleData, courseId: string): ScheduleData {
  const courses = schedule.courses.filter(({ id }) => id !== courseId)
  if (courses.length === schedule.courses.length) throw new Error('Course not found')
  const keep = ([key]: [string, unknown]) => !key.startsWith(`${courseId}:`)
  return { ...schedule, courses,
    occurrenceOverrides: Object.fromEntries(Object.entries(schedule.occurrenceOverrides ?? {}).filter(keep)),
    completed: Object.fromEntries(Object.entries(schedule.completed ?? {}).filter(keep)),
  }
}

export function deleteSemester(schedule: ScheduleData, semesterId: string): ScheduleData {
  if (schedule.courses.some(({ semesterId: id }) => id === semesterId)) {
    throw new ScheduleRuleError('请先处理该学期的课程，再删除学期。')
  }
  const semesters = schedule.semesters.filter(({ id }) => id !== semesterId)
  if (semesters.length === schedule.semesters.length) throw new Error('Semester not found')
  return { ...schedule, semesters }
}

function fitsSemester(course: Course, semester: Semester) {
  const fits = (start: string, end: string) => start >= semester.weekStart && end <= semester.endsOn && start <= end
  return fits(course.startsOn, course.endsOn)
    && course.slots.every((slot) => fits(slot.startsOn ?? course.startsOn, slot.endsOn ?? course.endsOn))
}

function saveSemester(schedule: ScheduleData, semester: Semester): ScheduleData {
  if (!semester.name.trim() || !isCalendarDate(semester.weekStart) || !isCalendarDate(semester.endsOn)
    || new Date(`${semester.weekStart}T00:00:00Z`).getUTCDay() !== 1 || semester.weekStart > semester.endsOn) {
    throw new ScheduleRuleError('请填写学期名称和有效日期。第一周须从周一开始，结束日期须在当日或之后。')
  }

  const previous = schedule.semesters.find(({ id }) => id === semester.id)
  if (!previous) return { ...schedule, semesters: [...schedule.semesters, semester] }
  const courses = schedule.courses.filter(({ semesterId }) => semesterId === semester.id)
  if (courses.some((course) => !fitsSemester(course, semester))) {
    throw new ScheduleRuleError('现有课程或时段超出新学期范围，请先调整课程日期。')
  }

  const updated = { ...schedule, semesters: schedule.semesters.map((entry) => entry.id === semester.id ? semester : entry) }
  if (previous.weekStart === semester.weekStart || !courses.length) return updated
  const courseIds = new Set(courses.map(({ id }) => id))
  const keep = ([key]: [string, unknown]) => !courseIds.has(key.split(':')[0]) || hasOccurrence(updated, key)
  return { ...updated,
    occurrenceOverrides: Object.fromEntries(Object.entries(schedule.occurrenceOverrides ?? {}).filter(keep)),
    completed: Object.fromEntries(Object.entries(schedule.completed ?? {}).filter(keep)),
  }
}

export function saveScheduleRecord(schedule: ScheduleData, record: ScheduleRecord): ScheduleData {
  if ('weekStart' in record) return saveSemester(schedule, record)
  if (!('semesterId' in record)) return { ...schedule, recurringTasks: [...schedule.recurringTasks, record] }
  const semester = schedule.semesters.find(({ id }) => id === record.semesterId)
  if (!semester) throw new Error('Course semester not found')
  if (!fitsSemester(record, semester)) throw new ScheduleRuleError('课程及各时段的日期必须在学期范围内。')
  if (!schedule.courses.some(({ id }) => id === record.id)) return { ...schedule, courses: [...schedule.courses, record] }
  const { startsOn, endsOn, recurrence } = record
  const { weekStart } = semester
  const slots = new Map(record.slots.map((slot) => [slot.id, slot]))
  function keep(key: string) {
    const [sourceId, slotId, date] = key.split(':')
    if (sourceId !== record.id) return true
    const slot = slots.get(slotId)
    return !!slot && date >= (slot.startsOn ?? startsOn) && date <= (slot.endsOn ?? endsOn)
      && occursOn(date, slot, weekStart, slot.recurrence ?? recurrence)
  }
  return { ...schedule, courses: schedule.courses.map((course) => course.id === record.id ? record : course),
    occurrenceOverrides: Object.fromEntries(Object.entries(schedule.occurrenceOverrides ?? {}).filter(([key]) => keep(key))),
    completed: Object.fromEntries(Object.entries(schedule.completed ?? {}).filter(([key]) => keep(key))),
  }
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
