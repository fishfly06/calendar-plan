import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { earliestTaskDate, taskFromForm } from './schedule'
import type { CalendarItem } from './schedule'

export const fullDate = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })

export function itemTime(item: CalendarItem) {
  return item.allDay ? '全天' : `${item.start.slice(11)} – ${item.end.slice(11)}`
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])

  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onClose={close}>
      <div className="dialog-header">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="close" aria-label="关闭" onClick={() => ref.current?.close()}>×</button>
      </div>
      {children}
    </dialog>
  )
}

export function TaskDialog({ id, date, close, add }: {
  id: string
  date: string
  close: () => void
  add: (item: CalendarItem) => void
}) {
  const [allDay, setAllDay] = useState(false)
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const field = (name: string) => String(fields.get(name) ?? '')
    const item = taskFromForm({
      title: field('title'), date: field('date'), notes: field('notes'), start: field('start'), end: field('end'), allDay,
    }, id)
    if (typeof item === 'string') {
      setError(item)
      return
    }
    event.currentTarget.closest('dialog')?.close()
    add(item)
  }

  return (
    <Modal title="新建任务" close={close}>
      <form onSubmit={submit}>
        <label>标题<input name="title" placeholder="输入任务标题" ref={(input) => input?.setAttribute('autofocus', '')} required /></label>
        <label>日期<input name="date" type="date" defaultValue={date} min={earliestTaskDate} required /></label>
        <label className="checkbox"><input name="allDay" type="checkbox" checked={allDay} onChange={(event) => setAllDay(event.target.checked)} />全天事项</label>
        <fieldset hidden={allDay} disabled={allDay} className="time-fields">
          <label>开始时间<input name="start" type="time" defaultValue="09:00" required /></label>
          <label>结束时间<input name="end" type="time" defaultValue="10:00" required /></label>
        </fieldset>
        <label>备注<textarea name="notes" placeholder="选填" rows={3} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" onClick={(event) => event.currentTarget.closest('dialog')?.close()}>取消</button>
          <button className="button primary" type="submit">添加任务</button>
        </div>
      </form>
    </Modal>
  )
}

export function ItemDetails({ item, close }: { item: CalendarItem; close: () => void }) {
  const date = new Date(`${item.start.slice(0, 10)}T12:00`)
  return (
    <Modal title={item.title} close={close}>
      <p className={`detail-kind ${item.kind}`}><span className="dot" />{item.kind === 'course' ? '课程' : '任务'}</p>
      <dl className="detail-fields">
        <dt>日期</dt><dd>{date.getFullYear()}年{fullDate.format(date)}</dd>
        <dt>时间</dt><dd>{itemTime(item)}</dd>
        {item.notes && <><dt>备注</dt><dd>{item.notes}</dd></>}
      </dl>
    </Modal>
  )
}
