import { describe, expect, it } from 'vitest'
import { completionStatus, findTimeConflict, groupWeekItems, itemFromForm } from './schedule'
import type { CalendarItem } from './schedule'
import { changeFollowingOccurrences, deleteCourse, deleteSemester, expandRecurringItems, saveScheduleRecord } from './recurrence'
import type { ScheduleData } from './schedule'

const input = { title: ' 复习英语 ', date: '2026-11-27', notes: ' 第五单元 ', start: '09:05', end: '09:40' }

describe('重复事项展开', () => {
  it('以学期周一为基准生成单双周课程，并遵守每个时段的截止日', () => {
    const items = expandRecurringItems({
      start: '2026-09-07', end: '2026-09-20',
      semesters: [{ id: 'semester', name: '秋季学期', weekStart: '2026-09-07', endsOn: '2026-09-20' }],
      courses: [
        { id: 'theory', semesterId: 'semester', title: '理论课', notes: '', startsOn: '2026-09-07', endsOn: '2026-09-20', recurrence: 'weekly', slots: [{ id: 'monday', weekdays: [1], startTime: '09:00', endTime: '10:35' }] },
        { id: 'lab', semesterId: 'semester', title: '实验课', notes: '', startsOn: '2026-09-07', endsOn: '2026-09-16', recurrence: 'even', slots: [{ id: 'wednesday', weekdays: [3], startTime: '14:00', endTime: '15:35' }] },
      ],
    })
    expect(items.map(({ id, start }) => [id, start])).toEqual([
      ['theory:monday:2026-09-07', '2026-09-07T09:00'],
      ['theory:monday:2026-09-14', '2026-09-14T09:00'],
      ['lab:wednesday:2026-09-16', '2026-09-16T14:00'],
    ])
  })

  it('每周重复任务按各星期独立时段并裁切到查询范围', () => {
    const items = expandRecurringItems({
      start: '2026-09-07', end: '2026-09-13',
      recurringTasks: [
        { id: 'task-weekly', title: '复习', notes: '', startsOn: '2026-09-07', endsOn: '2026-10-31', allDay: false, slots: [
          { id: 'mon', weekdays: [1], startTime: '08:15', endTime: '08:45' },
          { id: 'fri', weekdays: [5], startTime: '17:00', endTime: '18:00' },
        ] },
      ],
    })
    expect(items.map(({ id, start }) => [id, start])).toEqual([
      ['task-weekly:mon:2026-09-07', '2026-09-07T08:15'],
      ['task-weekly:fri:2026-09-11', '2026-09-11T17:00'],
    ])
  })

  it('按周重复的全天任务仍只生成日期，不产生时段', () => {
    expect(expandRecurringItems({ start: '2026-09-07', end: '2026-09-13', recurringTasks: [
      { id: 'reading', title: '读书', notes: '', startsOn: '2026-09-07', endsOn: '2026-09-20', allDay: true,
        slots: [{ id: 'friday', weekdays: [5], startTime: '00:00', endTime: '00:00' }] },
    ] })).toMatchObject([{ id: 'reading:friday:2026-09-11', allDay: true, start: '2026-09-11' }])
  })
})

it('同一周跨年时保留七个日期，全天事项在当天时段前显示', () => {
  const items: CalendarItem[] = [
    { id: 'timed', title: '复习', kind: 'task', notes: '', allDay: false, start: '2026-01-01T08:00', end: '2026-01-01T09:00' },
    { id: 'all-day', title: '提交计划', kind: 'task', notes: '', allDay: true, start: '2026-01-01' },
    { id: 'other-week', title: '读书', kind: 'task', notes: '', allDay: true, start: '2026-01-05' },
  ]
  const days = groupWeekItems(new Date('2025-12-29T00:00:00Z'), items)
  expect(days.map(({ date }) => date)).toEqual([
    '2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04',
  ])
  expect(days.map(({ items: dayItems }) => dayItems.map(({ id }) => id))).toEqual([[], [], [], ['all-day', 'timed'], [], [], []])
})

describe('任务表单转换', () => {
  it('生成保留分钟与备注的本地定时任务', () => {
    expect(itemFromForm({ ...input, allDay: false }, 'new-task')).toEqual({
      id: 'new-task', title: '复习英语', kind: 'task', notes: '第五单元',
      allDay: false, start: '2026-11-27T09:05', end: '2026-11-27T09:40',
    })
  })

  it('生成只有日期的全天任务', () => {
    expect(itemFromForm({ ...input, allDay: true }, 'new-task')).toEqual({
      id: 'new-task', title: '复习英语', kind: 'task', notes: '第五单元',
      allDay: true, start: '2026-11-27',
    })
  })

  it('修改课程时保留事项 ID 和课程类型', () => {
    expect(itemFromForm({ ...input, title: '数据结构实验', allDay: false }, 'course-1', 'course')).toEqual({
      id: 'course-1', title: '数据结构实验', kind: 'course', notes: '第五单元',
      allDay: false, start: '2026-11-27T09:05', end: '2026-11-27T09:40',
    })
  })

  it.each([
    [{ title: '  ' }, '请输入任务标题。'],
    [{ date: '2026-02-30' }, '请选择有效日期。'],
    [{ date: '0099-01-01' }, '请选择 0100 年或之后的日期。'],
    [{ start: '24:00' }, '请输入有效的开始和结束时间。'],
    [{ end: '' }, '请输入有效的开始和结束时间。'],
    [{ end: '09:05' }, '结束时间必须晚于开始时间。'],
    [{ end: '09:04' }, '结束时间必须晚于开始时间。'],
  ])('校验无效输入 %j', (changes, message) => {
    expect(itemFromForm({ ...input, ...changes, allDay: false }, 'new-task')).toBe(message)
  })
})

it('按原定日期应用跳过及改期，并在目标范围显示同一实例', () => {
  const recurringTasks = [{
    id: 'read', title: '阅读', notes: '', startsOn: '2026-09-07', endsOn: '2026-10-01', allDay: true,
    slots: [{ id: 'monday', weekdays: [1], startTime: '00:00', endTime: '00:00' }],
  }]
  const occurrenceOverrides: Record<string, CalendarItem | null> = {
    'read:monday:2026-09-07': null,
    'read:monday:2026-09-14': { id: 'read:monday:2026-09-14', kind: 'task', title: '阅读', notes: '', allDay: true, start: '2026-09-17' },
  }
  expect(expandRecurringItems({ start: '2026-09-07', end: '2026-09-16', recurringTasks, occurrenceOverrides })).toEqual([])
  expect(expandRecurringItems({ start: '2026-09-17', end: '2026-09-21', recurringTasks, occurrenceOverrides })
    .map(({ id, start }) => [id, start])).toEqual([
    ['read:monday:2026-09-21', '2026-09-21'],
    ['read:monday:2026-09-14', '2026-09-17'],
  ])
})

const semesterSchedule: ScheduleData = {
  items: [], recurringTasks: [],
  semesters: [{ id: 'fall', name: '秋季', weekStart: '2026-09-07', endsOn: '2026-10-31' }],
  courses: [{ id: 'cs', semesterId: 'fall', title: '计算机', notes: '', startsOn: '2026-09-07',
    endsOn: '2026-10-11', recurrence: 'weekly', slots: [
      { id: 'theory', weekdays: [1], startTime: '09:00', endTime: '10:00' },
      { id: 'lab', weekdays: [3], startTime: '14:00', endTime: '15:00', recurrence: 'even' },
    ] }],
}

it('从原定日期起修改同一时段，保留过去实例及学期周次', () => {
  const id = 'cs:lab:2026-09-30'
  const moved: CalendarItem = { id, kind: 'course', title: '新实验', notes: '', allDay: false, start: '2026-10-01T16:00', end: '2026-10-01T17:00' }
  const schedule = changeFollowingOccurrences(semesterSchedule, id, moved)
  const items = expandRecurringItems({ ...schedule, start: '2026-09-14', end: '2026-10-11' })
  expect(items.filter(({ id }) => id.startsWith('cs:lab:')).map(({ id, start, title }) => [id, start, title])).toEqual([
    ['cs:lab:2026-09-16', '2026-09-16T14:00', '计算机'],
    ['cs:lab:2026-09-30', '2026-10-01T16:00', '新实验'],
  ])
  expect(items.filter(({ id }) => id.startsWith('cs:theory:'))).toHaveLength(4)
  expect(expandRecurringItems({ ...schedule, start: '2026-10-01', end: '2026-10-01' })).toMatchObject([{ id }])
})

it('从原定日期起删除同一时段及已改期的未来例外', () => {
  const id = 'cs:lab:2026-09-30'
  const moved: CalendarItem = { id, kind: 'course', title: '计算机', notes: '', allDay: false, start: '2026-09-15T16:00', end: '2026-09-15T17:00' }
  const schedule = changeFollowingOccurrences({ ...semesterSchedule, occurrenceOverrides: { [id]: moved } }, id, null)
  const items = expandRecurringItems({ ...schedule, start: '2026-09-14', end: '2026-10-11' })
  expect(items.filter(({ id }) => id.startsWith('cs:lab:')).map(({ id }) => id)).toEqual(['cs:lab:2026-09-16'])
  expect(items.filter(({ id }) => id.startsWith('cs:theory:'))).toHaveLength(4)
})

it('完成跟踪默认关闭，启用时仅应用当前实例的完成记录', () => {
  const items = expandRecurringItems({
    start: '2026-09-07', end: '2026-09-14',
    recurringTasks: [{
      id: 'read', title: '阅读', notes: '', startsOn: '2026-09-07', endsOn: '2026-09-14', allDay: true,
      trackCompletion: true, slots: [{ id: 'mon', weekdays: [1], startTime: '00:00', endTime: '00:00' }],
    }],
  })
  const records = { 'read:mon:2026-09-07': true as const }
  expect(items.map((item) => completionStatus(item, records))).toEqual(['已完成', '未完成'])
  expect(completionStatus({ ...items[0], trackCompletion: false }, records)).toBeUndefined()
})

it('检测实际时段部分重叠，忽略本身、相接时段和全天事项', () => {
  const candidate: CalendarItem = { id: 'moved', title: '改期', notes: '', kind: 'course', allDay: false,
    start: '2026-09-17T10:00', end: '2026-09-17T11:00' }
  const adjacent = { ...candidate, id: 'adjacent', start: '2026-09-17T09:00', end: '2026-09-17T10:00' }
  const overlapping = { ...candidate, id: 'overlap', start: '2026-09-17T10:45', end: '2026-09-17T11:45' }
  const allDay: CalendarItem = { ...candidate, id: 'all-day', allDay: true, start: '2026-09-17' }
  expect(findTimeConflict([candidate, adjacent, allDay], (item) => item.id === candidate.id)).toBeUndefined()
  expect(findTimeConflict([candidate, adjacent, overlapping], (item) => item.id === candidate.id)).toEqual([candidate, overlapping])
})

it('更新整门课时保留仍有效的例外和完成记录，清除已移除时段的记录', () => {
  const labId = 'cs:lab:2026-09-16'
  const theoryId = 'cs:theory:2026-09-14'
  const moved: CalendarItem = { id: labId, title: '实验', notes: '', kind: 'course', allDay: false,
    start: '2026-09-17T14:00', end: '2026-09-17T15:00' }
  const schedule: ScheduleData = { ...semesterSchedule, occurrenceOverrides: { [labId]: moved, [theoryId]: null },
    completed: { [labId]: true, [theoryId]: true } }
  const course = schedule.courses[0]
  const updated = saveScheduleRecord(schedule, { ...course, title: '计算机基础', slots: [course.slots[0]] })
  expect(updated.courses).toHaveLength(1)
  expect(updated.occurrenceOverrides).toEqual({ [theoryId]: null })
  expect(updated.completed).toEqual({ [theoryId]: true })
  expect(expandRecurringItems({ ...updated, start: '2026-09-14', end: '2026-09-21' }))
    .toMatchObject([{ id: 'cs:theory:2026-09-21', title: '计算机基础' }])
})

it('删除整门课时清除全部时段的例外和完成记录，保留其他日程', () => {
  const labId = 'cs:lab:2026-09-16'
  const theoryId = 'cs:theory:2026-09-14'
  const otherId = 'cs-extra:theory:2026-09-14'
  const [course] = semesterSchedule.courses
  const other = { ...course, id: 'cs-extra' }
  const schedule: ScheduleData = {
    ...semesterSchedule, courses: [course, other],
    occurrenceOverrides: { [labId]: null, [otherId]: null },
    completed: { [labId]: true, [theoryId]: true, [otherId]: true },
  }
  expect(deleteCourse(schedule, course.id)).toEqual({
    ...schedule, courses: [other], occurrenceOverrides: { [otherId]: null }, completed: { [otherId]: true },
  })
})

it('编辑学期时沿用 ID 并按调整后的周次清理失效记录', () => {
  const [semester] = semesterSchedule.semesters
  const labId = 'cs:lab:2026-09-16'
  const theoryId = 'cs:theory:2026-09-14'
  const schedule: ScheduleData = { ...semesterSchedule, occurrenceOverrides: { [labId]: null },
    completed: { [labId]: true, [theoryId]: true } }
  const edited = { ...semester, name: '调整后的秋季学期', weekStart: '2026-08-31' }
  const saved = saveScheduleRecord(schedule, edited)
  expect(saved.semesters).toEqual([edited])
  expect(saved.courses).toEqual(schedule.courses)
  expect(saved.occurrenceOverrides).toEqual({})
  expect(saved.completed).toEqual({ [theoryId]: true })
  expect(expandRecurringItems({ ...saved, start: '2026-09-07', end: '2026-09-09' }))
    .toContainEqual(expect.objectContaining({ id: 'cs:lab:2026-09-09' }))
})

it('学期日期须覆盖课程及时段，且不能删除仍有课程的学期', () => {
  const [semester] = semesterSchedule.semesters
  expect(() => saveScheduleRecord(semesterSchedule, { ...semester, weekStart: '2026-09-08' })).toThrow('周一')
  const [course] = semesterSchedule.courses
  const schedule = { ...semesterSchedule, courses: [{ ...course, slots: [
    { ...course.slots[0], endsOn: '2026-10-26' },
  ] }] }
  expect(() => saveScheduleRecord(schedule, { ...semester, endsOn: '2026-10-18' })).toThrow('时段')
  expect(() => deleteSemester(schedule, semester.id)).toThrow('课程')
  expect(deleteSemester({ ...schedule, courses: [] }, semester.id).semesters).toEqual([])
})
