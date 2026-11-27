import { describe, expect, it } from 'vitest'
import { groupWeekItems, itemFromForm } from './schedule'
import type { CalendarItem } from './schedule'

const input = { title: ' 复习英语 ', date: '2026-11-27', notes: ' 第五单元 ', start: '09:05', end: '09:40' }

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
