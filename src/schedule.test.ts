import { describe, expect, it } from 'vitest'
import { taskFromForm } from './schedule'

const input = { title: ' 复习英语 ', date: '2026-11-27', notes: ' 第五单元 ', start: '09:05', end: '09:40' }

describe('任务表单转换', () => {
  it('生成保留分钟与备注的本地定时任务', () => {
    expect(taskFromForm({ ...input, allDay: false }, 'new-task')).toEqual({
      id: 'new-task', title: '复习英语', kind: 'task', notes: '第五单元',
      allDay: false, start: '2026-11-27T09:05', end: '2026-11-27T09:40',
    })
  })

  it('生成只有日期的全天任务', () => {
    expect(taskFromForm({ ...input, allDay: true }, 'new-task')).toEqual({
      id: 'new-task', title: '复习英语', kind: 'task', notes: '第五单元',
      allDay: true, start: '2026-11-27',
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
    expect(taskFromForm({ ...input, ...changes, allDay: false }, 'new-task')).toBe(message)
  })
})
