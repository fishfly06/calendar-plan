type ItemForm = { title: string; date: string; notes: string; start: string; end: string; allDay: boolean }

export type CalendarItem = {
  id: string
  title: string
  notes: string
  kind: 'task' | 'course'
  trackCompletion?: boolean
} & ({ allDay: true; start: string } | { allDay: false; start: string; end: string })

export type WeekdaySlot = {
  id: string
  weekdays: number[]
  startTime: string
  endTime: string
  startsOn?: string
  endsOn?: string
  recurrence?: Course['recurrence']
  changes?: { from: string; replacement: CalendarItem | null }[]
}

export type Semester = { id: string; name: string; weekStart: string; endsOn: string }

export type Course = {
  id: string
  semesterId: string
  title: string
  notes: string
  startsOn: string
  endsOn: string
  recurrence: 'weekly' | 'odd' | 'even'
  slots: WeekdaySlot[]
  trackCompletion?: boolean
}

export type RecurringTask = {
  id: string
  title: string
  notes: string
  startsOn: string
  endsOn: string
  allDay: boolean
  slots: WeekdaySlot[]
  trackCompletion?: boolean
}

export type ScheduleData = {
  items: CalendarItem[]
  semesters: Semester[]
  courses: Course[]
  recurringTasks: RecurringTask[]
  occurrenceOverrides?: Record<string, CalendarItem | null>
  completed?: Record<string, true>
}

export function completionStatus(item: CalendarItem, completed?: ScheduleData['completed']) {
  if (item.trackCompletion) return completed?.[item.id] === true ? '已完成' : '未完成'
}

export function findTimeConflict(items: CalendarItem[], changed: (item: CalendarItem) => boolean) {
  const timed = items.filter((item) => !item.allDay).sort((a, b) => a.start.localeCompare(b.start))
  for (const [index, first] of timed.entries()) {
    for (let next = index + 1; next < timed.length && timed[next].start < first.end; next++) {
      const second = timed[next]
      if (first.id === second.id) continue
      if (changed(first)) return [first, second]
      if (changed(second)) return [second, first]
    }
  }
}

export const minuteTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/
// shortcut: FullCalendar 6 offsets years 00–99, revisit when upgrading the calendar adapter.
export const earliestTaskDate = '0100-01-01'

export function isCalendarDate(date: unknown): date is string {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}

export function groupWeekItems(start: Date, items: CalendarItem[]) {
  return Array.from({ length: 7 }, (_, offset) => {
    // FullCalendar's range markers encode local calendar dates in UTC fields.
    const day = new Date(start)
    day.setUTCDate(day.getUTCDate() + offset)
    const date = day.toISOString().slice(0, 10)
    return {
      date,
      items: items.filter((item) => item.start.slice(0, 10) === date)
        .sort((first, second) => first.start.localeCompare(second.start)),
    }
  })
}

export function itemFromForm(input: ItemForm, id: string, kind: CalendarItem['kind'] = 'task'): CalendarItem | string {
  const { date, start, end } = input
  const title = input.title.trim()
  if (!title) return kind === 'course' ? '请输入课程名称。' : '请输入任务标题。'

  if (!isCalendarDate(date)) return '请选择有效日期。'
  if (date < earliestTaskDate) return '请选择 0100 年或之后的日期。'

  const item = { id, title, notes: input.notes.trim(), kind }
  if (input.allDay) return { ...item, allDay: true, start: date }
  if (!minuteTime.test(start) || !minuteTime.test(end)) return '请输入有效的开始和结束时间。'
  if (end <= start) return '结束时间必须晚于开始时间。'
  return { ...item, allDay: false, start: `${date}T${start}`, end: `${date}T${end}` }
}
