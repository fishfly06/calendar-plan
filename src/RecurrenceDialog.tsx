import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Course, RecurringTask, ScheduleData, WeekdaySlot } from './schedule'
import type { ScheduleRecord } from './recurrence'
import { ScheduleRuleError } from './recurrence'

const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function RecurrenceDialog({ schedule, close, save, removeCourse, removeSemester }: {
  schedule: ScheduleData
  close: () => void
  save: (record: ScheduleRecord) => Promise<boolean>
  removeCourse: (id: string) => Promise<boolean>
  removeSemester: (id: string) => Promise<boolean>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState<'semester' | 'course' | 'task'>('semester')
  const [semesterId, setSemesterId] = useState(schedule.semesters[0]?.id ?? '')
  const [semesterEditId, setSemesterEditId] = useState('')
  const [courseId, setCourseId] = useState('')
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
    let record: ScheduleRecord
    if (kind === 'semester') {
      record = { id: semesterEditId || id, name: value('name').trim(), weekStart: value('weekStart'), endsOn: value('endsOn') }
    } else {
      const existingCourse = schedule.courses.find(({ id: courseId }) => courseId === value('course'))
      const slots: WeekdaySlot[] = selectedDays.map((weekday) => ({
        id: `weekday-${weekday}`,
        weekdays: [weekday],
        startTime: allDay && kind === 'task' ? '00:00' : value(`start-${weekday}`),
        endTime: allDay && kind === 'task' ? '00:00' : value(`end-${weekday}`),
        startsOn: kind === 'course' && value(`slot-start-${weekday}`) || undefined,
        endsOn: kind === 'course' && value(`slot-end-${weekday}`) || undefined,
        recurrence: kind === 'course' && value(`slot-recurrence-${weekday}`) ?
          value(`slot-recurrence-${weekday}`) as Course['recurrence'] : undefined,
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
          id: existingCourse?.id ?? id, semesterId: semester.id, title: value('title').trim(), notes: value('notes').trim(),
          startsOn: value('startsOn'), endsOn: value('endsOn'),
          recurrence: value('recurrence') as Course['recurrence'],
          slots: slots.map((slot) => {
            const previous = existingCourse?.slots.find(({ id }) => id === slot.id)
            return previous ? { ...previous, ...slot } : slot
          }), trackCompletion: fields.has('trackCompletion'),
        }
        if (course.startsOn < semester.weekStart || course.endsOn > semester.endsOn || course.startsOn > course.endsOn) {
          setError('课程日期必须在学期范围内。')
          return
        }
        if (slots.some((slot) => {
          const start = slot.startsOn ?? course.startsOn
          const end = slot.endsOn ?? course.endsOn
          return start < semester.weekStart || end > semester.endsOn || start > end
        })) {
          setError('时段的起止日期必须有效，且位于学期范围内。')
          return
        }
        record = course
      } else {
        const task: RecurringTask = {
          id, title: value('title').trim(), notes: value('notes').trim(), startsOn: value('startsOn'),
          endsOn: value('endsOn'), allDay, slots, trackCompletion: fields.has('trackCompletion'),
        }
        if (task.startsOn > task.endsOn) {
          setError('结束日期必须晚于开始日期。')
          return
        }
        record = task
      }
    }

    setSaving(true)
    setError('')
    try {
      if (await save(record)) ref.current?.close()
      else setSaving(false)
    } catch (failure) {
      setError(failure instanceof ScheduleRuleError ? failure.message : '无法保存到本地。请重试。')
      setSaving(false)
    }
  }

  const semester = schedule.semesters.find(({ id }) => id === semesterId)
  const editingSemester = schedule.semesters.find(({ id }) => id === semesterEditId)
  const course = schedule.courses.find(({ id }) => id === courseId)

  async function deleteSelectedCourse() {
    setSaving(true)
    setError('')
    try {
      if (await removeCourse(courseId)) ref.current?.close()
    } catch {
      setError('删除失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  async function deleteSelectedSemester() {
    setSaving(true)
    setError('')
    try {
      if (await removeSemester(semesterEditId)) ref.current?.close()
    } catch (failure) {
      setError(failure instanceof ScheduleRuleError ? failure.message : '删除失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby="repeat-title" onClose={close} onCancel={(event) => { if (saving) event.preventDefault() }}>
      <div className="dialog-header">
        <h2 id="repeat-title">重复安排</h2>
        <button className="close" type="button" aria-label="关闭" disabled={saving} onClick={() => ref.current?.close()}>×</button>
      </div>
      <div className="views repeat-tabs" role="group" aria-label="安排类型">
        {([['semester', '学期'], ['course', '课程'], ['task', '每周任务']] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={kind === value} disabled={saving} onClick={() => {
            if (value === kind) return
            setKind(value)
            setCourseId('')
            setSelectedDays([1])
            setAllDay(false)
          }}>{label}</button>
        ))}
      </div>
      <form onSubmit={submit}>
        {kind === 'semester' ? <>
          {schedule.semesters.length > 0 && <label>学期设置<select name="semester-setting" value={semesterEditId}
            onChange={(event) => {
              setSemesterEditId(event.target.value)
              setError('')
            }} disabled={saving}>
            <option value="">新建学期</option>
            {schedule.semesters.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select></label>}
          <label>学期名称<input key={semesterEditId} name="name" placeholder="2026 秋季学期"
            defaultValue={editingSemester?.name} required disabled={saving} /></label>
          <label>第一周周一<input key={`week-start-${semesterEditId}`} name="weekStart" type="date"
            defaultValue={editingSemester?.weekStart ?? '2026-09-07'} required disabled={saving} /></label>
          <label>学期结束日期<input key={`ends-on-${semesterEditId}`} name="endsOn" type="date"
            defaultValue={editingSemester?.endsOn ?? '2027-01-17'} required disabled={saving} /></label>
        </> : <>
          {kind === 'course' && schedule.courses.length > 0 && <label>课程设置<select name="course" value={courseId} onChange={(event) => {
            const selected = schedule.courses.find(({ id }) => id === event.target.value)
            setCourseId(event.target.value)
            setSemesterId(selected?.semesterId ?? schedule.semesters[0]?.id ?? '')
            setSelectedDays(selected?.slots.flatMap(({ weekdays }) => weekdays) ?? [1])
          }} disabled={saving}>
            <option value="">新建课程</option>{schedule.courses.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
          </select></label>}
          {kind === 'course' && <label>学期<select name="semester" value={semesterId} onChange={(event) => setSemesterId(event.target.value)} disabled={saving} required>
            <option value="">选择学期</option>{schedule.semesters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>}
          <label>{kind === 'course' ? '课程名称' : '任务标题'}<input key={`${kind}-${courseId}`} name="title" defaultValue={course?.title} required disabled={saving} /></label>
          <label>备注<textarea key={`${kind}-${courseId}`} name="notes" rows={2} defaultValue={course?.notes} disabled={saving} /></label>
          <label className="checkbox"><input key={`${kind}-${courseId}`} name="trackCompletion" type="checkbox" defaultChecked={course?.trackCompletion} disabled={saving} />跟踪完成状态</label>
          <div className="weekday-options" aria-label="重复星期">
            {days.map((label, index) => <label className="checkbox" key={index}>
              <input type="checkbox" checked={selectedDays.includes(index + 1)} disabled={saving}
                onChange={() => setSelectedDays((current) => current.includes(index + 1) ? current.filter((day) => day !== index + 1) : [...current, index + 1].sort())} />{label}
            </label>)}
          </div>
          {kind === 'task' && <label className="checkbox"><input type="checkbox" checked={allDay} onChange={(event) => setAllDay(event.target.checked)} disabled={saving} />全天任务</label>}
          <div className="weekday-slots" hidden={allDay && kind === 'task'}>
            {selectedDays.map((weekday) => {
              const slot = course?.slots.find(({ weekdays }) => weekdays.includes(weekday))
              return <fieldset className="time-fields weekday-slot" key={`${kind}-${courseId}-${weekday}`} disabled={saving || allDay}>
                <legend>{days[weekday - 1]}</legend>
                <label>开始<input name={`start-${weekday}`} type="time" defaultValue={slot?.startTime ?? '09:00'} required /></label>
                <label>结束<input name={`end-${weekday}`} type="time" defaultValue={slot?.endTime ?? '10:00'} required /></label>
                {kind === 'course' && <>
                  <label>时段重复规则<select name={`slot-recurrence-${weekday}`} defaultValue={slot?.recurrence ?? ''}>
                    <option value="">沿用课程</option><option value="weekly">每周</option><option value="odd">单周</option><option value="even">双周</option>
                  </select></label>
                  <label>时段开始日期<input name={`slot-start-${weekday}`} type="date" defaultValue={slot?.startsOn} /></label>
                  <label>时段结束日期<input name={`slot-end-${weekday}`} type="date" defaultValue={slot?.endsOn} /></label>
                </>}
              </fieldset>
            })}
          </div>
          {kind === 'course' && <label>重复规则<select key={courseId} name="recurrence" defaultValue={course?.recurrence ?? 'weekly'} disabled={saving}>
            <option value="weekly">每周</option><option value="odd">单周</option><option value="even">双周</option>
          </select></label>}
          <label>开始日期<input key={`start-${kind}-${semesterId}-${courseId}`} name="startsOn" type="date" defaultValue={kind === 'course' ? course?.startsOn ?? semester?.weekStart ?? defaultDate : defaultDate} required disabled={saving} /></label>
          <label>结束日期<input key={`end-${kind}-${semesterId}-${courseId}`} name="endsOn" type="date" defaultValue={kind === 'course' ? course?.endsOn ?? semester?.endsOn ?? defaultDate : defaultDate} required disabled={saving} /></label>
        </>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={saving} onClick={() => ref.current?.close()}>取消</button>
          <button className="button primary" type="submit" disabled={saving}>{saving ? '保存中…' : '保存安排'}</button>
        </div>
        {kind === 'course' && course && <div className="form-actions">
          <button className="button" type="button" disabled={saving} onClick={deleteSelectedCourse}>删除整门课程</button>
        </div>}
        {kind === 'semester' && editingSemester && <div className="form-actions">
          <button className="button" type="button" disabled={saving} onClick={deleteSelectedSemester}>删除学期</button>
        </div>}
      </form>
    </dialog>
  )
}
