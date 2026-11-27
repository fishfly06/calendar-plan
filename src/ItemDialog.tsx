import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { earliestTaskDate, itemFromForm } from './schedule'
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

export function ItemFormDialog({ id, date, item, close, save }: {
  id: string
  date: string
  item?: CalendarItem
  close: () => void
  save: (item: CalendarItem) => void
}) {
  const [allDay, setAllDay] = useState(item?.allDay ?? false)
  const [error, setError] = useState('')
  const course = item?.kind === 'course'
  const timed = item && !item.allDay ? item : undefined

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const field = (name: string) => String(fields.get(name) ?? '')
    const updated = itemFromForm({
      title: field('title'), date: field('date'), notes: field('notes'), start: field('start'), end: field('end'), allDay,
    }, id, item?.kind)
    if (typeof updated === 'string') {
      setError(updated)
      return
    }
    event.currentTarget.closest('dialog')?.close()
    save(updated)
  }

  return (
    <Modal title={item ? `编辑${course ? '课程' : '任务'}` : '新建任务'} close={close}>
      <form onSubmit={submit}>
        <label>标题<input name="title" placeholder={course ? '输入课程名称' : '输入任务标题'} defaultValue={item?.title} ref={(input) => input?.setAttribute('autofocus', '')} required /></label>
        <label>日期<input name="date" type="date" defaultValue={item?.start.slice(0, 10) ?? date} min={earliestTaskDate} required /></label>
        {!course && <label className="checkbox"><input name="allDay" type="checkbox" checked={allDay} onChange={(event) => setAllDay(event.target.checked)} />全天事项</label>}
        <fieldset hidden={allDay} disabled={allDay} className="time-fields">
          <label>开始时间<input name="start" type="time" defaultValue={timed?.start.slice(11) ?? '09:00'} required /></label>
          <label>结束时间<input name="end" type="time" defaultValue={timed?.end.slice(11) ?? '10:00'} required /></label>
        </fieldset>
        <label>备注<textarea name="notes" placeholder="选填" rows={3} defaultValue={item?.notes} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" onClick={(event) => event.currentTarget.closest('dialog')?.close()}>取消</button>
          <button className="button primary" type="submit">{item ? '保存修改' : '添加任务'}</button>
        </div>
      </form>
    </Modal>
  )
}

export function ItemDetails({ item, close, edit }: { item: CalendarItem; close: () => void; edit: () => void }) {
  const date = new Date(`${item.start.slice(0, 10)}T12:00`)
  const kind = item.kind === 'course' ? '课程' : '任务'
  return (
    <Modal title={item.title} close={close}>
      <p className={`detail-kind ${item.kind}`}><span className="dot" />{kind}</p>
      <dl className="detail-fields">
        <dt>日期</dt><dd>{date.getFullYear()}年{fullDate.format(date)}</dd>
        <dt>时间</dt><dd>{itemTime(item)}</dd>
        {item.notes && <><dt>备注</dt><dd>{item.notes}</dd></>}
      </dl>
      <div className="form-actions">
        <button className="button primary" type="button" onClick={(event) => {
          event.currentTarget.closest('dialog')?.close()
          edit()
        }}>编辑{kind}</button>
      </div>
    </Modal>
  )
}
