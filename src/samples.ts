import type { CalendarItem } from './schedule'

export function localDate(date: Date) {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function sampleItems(today: Date): CalendarItem[] {
  const mondayDate = today.getDate() - (today.getDay() + 6) % 7
  const dateAt = (offset: number) => localDate(new Date(today.getFullYear(), today.getMonth(), mondayDate + offset))
  const timed = (id: string, kind: CalendarItem['kind'], title: string, date: string, start: string, end: string, notes = ''): CalendarItem =>
    ({ id, kind, title, allDay: false, start: `${date}T${start}`, end: `${date}T${end}`, notes })

  return [
    timed('sample-previous', 'course', '机器学习', dateAt(-10), '14:00', '15:35', '回顾线性回归。'),
    { id: 'sample-reading', kind: 'task', title: '读书笔记', allDay: true, start: dateAt(-6), notes: '' },
    timed('sample-structure', 'course', '数据结构', dateAt(0), '09:00', '10:35', '第 4 章：树与二叉树。'),
    timed('sample-review', 'task', '准备课堂展示', dateAt(1), '16:00', '17:00'),
    timed('sample-english', 'course', '大学英语', dateAt(2), '10:15', '11:50'),
    timed('sample-lab', 'course', '人工智能实验', dateAt(3), '14:00', '15:35', '带上实验报告。'),
    { id: 'sample-plan', kind: 'task', title: '提交周计划', allDay: true, start: localDate(today), notes: '确定下周的三个优先事项。' },
    timed('sample-notes', 'task', '整理课堂笔记', localDate(today), '14:00', '15:00', '汇总本周课程笔记。'),
    timed('sample-walk', 'task', '晚间散步', localDate(today), '18:30', '19:15'),
    timed('sample-next', 'course', '数据结构讨论课', dateAt(7), '09:00', '10:35'),
  ]
}
