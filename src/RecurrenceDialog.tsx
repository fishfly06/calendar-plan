import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Course, RecurringTask, ScheduleData, Semester, WeekdaySlot } from './schedule'

const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function RecurrenceDialog({ schedule, close, save }: {
  schedule: ScheduleData
  close: () => void
  save: (schedule: ScheduleData, sourceId?: string) => Promise<boolean>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState<'semester' | 'course' | 'task'>('semester')
  const [semesterId, setSemesterId] = useState(schedule.semesters[0]?.id ?? '')
  const [selectedDays, setSelectedDays] = useState<number[]>([1])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [allDay, setAllDay] = useState(false)
  const defaultDate = today()

  useEffect(() => { ref.current?.showModal() }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const value = (name: string) => String(fields.get(name) ?? '')
    const id = `repeat-${crypto.getRandomValues(new Uint32Array(3)).join('-')}`
    let updated = schedule
    if (kind === 'semester') {
      const semester: Semester = { id, name: value('name').trim(), weekStart: value('weekStart'), endsOn: value('endsOn') }
      if (!semester.name || !semester.weekStart || new Date(`${semester.weekStart}T00:00:00Z`).getUTCDay() !== 1 || semester.weekStart > semester.endsOn) {
        setError('请填写名称，并确认第一周从周一开始，且结束日期不早于周一。')
        return
      }
      updated = { ...schedule, semesters: [...schedule.semesters, semester] }
    } else {
      const slots: WeekdaySlot[] = selectedDays.map((weekday) => ({
        id: `weekday-${weekday}`,
        weekdays: [weekday],
        startTime: allDay && kind === 'task' ? '00:00' : value(`start-${weekday}`),
        endTime: allDay && kind === 'task' ? '00:00' : value(`end-${weekday}`),
      }))
      if (!value('title').trim() || !slots.length || !allDay && slots.some((slot) => !slot.startTime || slot.endTime <= slot.startTime)) {
        setError('请填写标题、至少一个星期，并设置有效的时段。')
        return
      }

      if (kind === 'course') {
        const semester = schedule.semesters.find(({ id: candidate }) => candidate === value('semester'))
        if (!semester) {
          setError('请先创建学期。')
          return
        }
        const course: Course = {
          id, semesterId: semester.id, title: value('title').trim(), notes: value('notes').trim(),
          startsOn: value('startsOn'), endsOn: value('endsOn'),
          recurrence: value('recurrence') as Course['recurrence'], slots, trackCompletion: fields.has('trackCompletion'),
        }
        if (course.startsOn < semester.weekStart || course.endsOn > semester.endsOn || course.startsOn > course.endsOn) {
          setError('课程日期必须在学期范围内。')
          return
        }
        updated = { ...schedule, courses: [...schedule.courses, course] }
      } else {
        const task: RecurringTask = {
          id, title: value('title').trim(), notes: value('notes').trim(), startsOn: value('startsOn'),
          endsOn: value('endsOn'), allDay, slots, trackCompletion: fields.has('trackCompletion'),
        }
        if (task.startsOn > task.endsOn) {
          setError('结束日期必须晚于开始日期。')
          return
        }
        updated = { ...schedule, recurringTasks: [...schedule.recurringTasks, task] }
      }
    }

    setSaving(true)
    setError('')
    try {
      if (await save(updated, kind === 'semester' ? undefined : id)) ref.current?.close()
      else setSaving(false)
    } catch {
      setError('无法保存到本地。请重试。')
      setSaving(false)
    }
  }

  const semester = schedule.semesters.find(({ id }) => id === semesterId)

  return (
    <dialog ref={ref} aria-labelledby="repeat-title" onClose={close} onCancel={(event) => { if (saving) event.preventDefault() }}>
      <div className="dialog-header">
        <h2 id="repeat-title">重复安排</h2>
        <button className="close" type="button" aria-label="关闭" disabled={saving} onClick={() => ref.current?.close()}>×</button>
      </div>
      <div className="views repeat-tabs" role="group" aria-label="安排类型">
        {([['semester', '学期'], ['course', '课程'], ['task', '每周任务']] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => {
            setKind(value)
            setSelectedDays([1])
            setAllDay(false)
          }}>{label}</button>
        ))}
      </div>
      <form onSubmit={submit}>
        {kind === 'semester' ? <>
          <label>学期名称<input name="name" placeholder="2026 秋季学期" required disabled={saving} /></label>
          <label>第一周周一<input name="weekStart" type="date" defaultValue="2026-09-07" required disabled={saving} /></label>
          <label>学期结束日期<input name="endsOn" type="date" defaultValue="2027-01-17" required disabled={saving} /></label>
        </> : <>
          {kind === 'course' && <label>学期<select name="semester" value={semesterId} onChange={(event) => setSemesterId(event.target.value)} disabled={saving} required>
            <option value="">选择学期</option>{schedule.semesters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>}
          <label>{kind === 'course' ? '课程名称' : '任务标题'}<input name="title" required disabled={saving} /></label>
          <label>备注<textarea name="notes" rows={2} disabled={saving} /></label>
          <label className="checkbox"><input name="trackCompletion" type="checkbox" disabled={saving} />跟踪完成状态</label>
          <div className="weekday-options" aria-label="重复星期">
            {days.map((label, index) => <label className="checkbox" key={index}>
              <input type="checkbox" checked={selectedDays.includes(index + 1)} disabled={saving}
                onChange={() => setSelectedDays((current) => current.includes(index + 1) ? current.filter((day) => day !== index + 1) : [...current, index + 1].sort())} />{label}
            </label>)}
          </div>
          {kind === 'task' && <label className="checkbox"><input type="checkbox" checked={allDay} onChange={(event) => setAllDay(event.target.checked)} disabled={saving} />全天任务</label>}
          <div className="weekday-slots" hidden={allDay && kind === 'task'}>
            {selectedDays.map((weekday) => <fieldset className="time-fields weekday-slot" key={weekday} disabled={saving}>
              <legend>{days[weekday - 1]}</legend>
              <label>开始<input name={`start-${weekday}`} type="time" defaultValue="09:00" required /></label>
              <label>结束<input name={`end-${weekday}`} type="time" defaultValue="10:00" required /></label>
            </fieldset>)}
          </div>
          {kind === 'course' && <label>重复规则<select name="recurrence" defaultValue="weekly" disabled={saving}>
            <option value="weekly">每周</option><option value="odd">单周</option><option value="even">双周</option>
          </select></label>}
          <label>开始日期<input key={`start-${kind}-${semesterId}`} name="startsOn" type="date" defaultValue={kind === 'course' ? semester?.weekStart ?? defaultDate : defaultDate} required disabled={saving} /></label>
          <label>结束日期<input key={`end-${kind}-${semesterId}`} name="endsOn" type="date" defaultValue={kind === 'course' ? semester?.endsOn ?? defaultDate : defaultDate} required disabled={saving} /></label>
        </>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={saving} onClick={() => ref.current?.close()}>取消</button>
          <button className="button primary" type="submit" disabled={saving}>{saving ? '保存中…' : '保存安排'}</button>
        </div>
      </form>
    </dialog>
  )
}
