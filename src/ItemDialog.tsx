import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { earliestTaskDate, itemFromForm } from './schedule'
import type { CalendarItem } from './schedule'

export const fullDate = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })

export function itemTime(item: CalendarItem) {
  return item.allDay ? '全天' : `${item.start.slice(11)} – ${item.end.slice(11)}`
}

function Modal({ title, close, children, busy = false }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])

  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onClose={close} onCancel={(event) => { if (busy) event.preventDefault() }}>
      <div className="dialog-header">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="close" aria-label="关闭" disabled={busy} onClick={() => ref.current?.close()}>×</button>
      </div>
      {children}
    </dialog>
  )
}

export function ItemFormDialog({ date, item, following, close, save }: {
  date: string
  item?: CalendarItem
  following?: boolean
  close: () => void
  save: (item: CalendarItem) => Promise<boolean>
}) {
  const [id] = useState(() => item?.id ?? `task-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`)
  const [allDay, setAllDay] = useState(item?.allDay ?? false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const course = item?.kind === 'course'
  const timed = item && !item.allDay ? item : undefined

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const field = (name: string) => String(fields.get(name) ?? '')
    const updated = itemFromForm({
      title: field('title'), date: field('date'), notes: field('notes'), start: field('start'), end: field('end'), allDay,
    }, id, item?.kind)
    if (typeof updated === 'string') {
      setError(updated)
      return
    }
    setError('')
    setSaving(true)
    try {
      if (await save({ ...updated, trackCompletion: item?.id.includes(':') ? item.trackCompletion : fields.has('trackCompletion') })) {
        form.closest('dialog')?.close()
      } else setSaving(false)
    } catch {
      setError('无法保存到本地。请重试。')
      setSaving(false)
    }
  }

  return (
    <Modal title={following ? '编辑本次及之后' : item ? `编辑${course ? '课程' : '任务'}` : '新建任务'} close={close} busy={saving}>
      <form onSubmit={submit}>
        <label>标题<input name="title" placeholder={course ? '输入课程名称' : '输入任务标题'} defaultValue={item?.title} ref={(input) => input?.setAttribute('autofocus', '')} disabled={saving} required /></label>
        <label>日期<input name="date" type="date" defaultValue={item?.start.slice(0, 10) ?? date} min={earliestTaskDate} disabled={saving} required /></label>
        {!course && <label className="checkbox"><input name="allDay" type="checkbox" checked={allDay} disabled={saving} onChange={(event) => setAllDay(event.target.checked)} />全天事项</label>}
        <fieldset hidden={allDay} disabled={allDay || saving} className="time-fields">
          <label>开始时间<input name="start" type="time" defaultValue={timed?.start.slice(11) ?? '09:00'} required /></label>
          <label>结束时间<input name="end" type="time" defaultValue={timed?.end.slice(11) ?? '10:00'} required /></label>
        </fieldset>
        <label>备注<textarea name="notes" placeholder="选填" rows={3} defaultValue={item?.notes} disabled={saving} /></label>
        {!item?.id.includes(':') && <label className="checkbox"><input name="trackCompletion" type="checkbox" defaultChecked={item?.trackCompletion} disabled={saving} />跟踪完成状态</label>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={saving} onClick={(event) => event.currentTarget.closest('dialog')?.close()}>取消</button>
          <button className="button primary" type="submit" disabled={saving}>{saving ? '保存中…' : item ? '保存修改' : '添加任务'}</button>
        </div>
      </form>
    </Modal>
  )
}

export function ItemDetails({ item, close, edit, remove, status, toggleCompletion }: {
  item: CalendarItem
  close: () => void
  edit: (following: boolean) => void
  remove: (scope: 'single' | 'following' | 'course') => Promise<void>
  status?: string
  toggleCompletion: () => Promise<void>
}) {
  const date = new Date(`${item.start.slice(0, 10)}T12:00`)
  const kind = item.kind === 'course' ? '课程' : '任务'
  const recurring = item.id.includes(':')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function deleteItem(scope: Parameters<typeof remove>[0]) {
    setBusy(true)
    setError('')
    try {
      await remove(scope)
    } catch {
      setError(recurring && item.kind === 'task' && scope === 'single' ? '跳过失败，请重试。' : '删除失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      await toggleCompletion()
    } catch {
      setError('无法保存到本地。请重试。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={item.title} close={close} busy={busy}>
      <p className={`detail-kind ${item.kind}`}><span className="dot" />{kind}</p>
      <dl className="detail-fields">
        <dt>日期</dt><dd>{date.getFullYear()}年{fullDate.format(date)}</dd>
        <dt>时间</dt><dd>{itemTime(item)}</dd>
        {status && <><dt>完成状态</dt><dd>{status}</dd></>}
        {item.notes && <><dt>备注</dt><dd>{item.notes}</dd></>}
      </dl>
      {error && <p role="alert" className="form-error">{error}</p>}
      {status && <div className="form-actions">
        <button className="button" type="button" onClick={toggle} disabled={busy}>标记为{status === '已完成' ? '未完成' : '已完成'}</button>
      </div>}
      <div className="form-actions">
        <button className="button" type="button" onClick={() => deleteItem('single')} disabled={busy}>{item.kind === 'course' ? '删除本次' : recurring ? '跳过本次' : '删除任务'}</button>
        <button className="button primary" type="button" onClick={() => edit(false)} disabled={busy}>{recurring ? '仅编辑本次' : `编辑${kind}`}</button>
      </div>
      {recurring && <div className="form-actions">
        <button className="button" type="button" onClick={() => deleteItem('following')} disabled={busy}>删除本次及之后</button>
        <button className="button" type="button" onClick={() => edit(true)} disabled={busy}>编辑本次及之后</button>
      </div>}
      {recurring && item.kind === 'course' && <div className="form-actions">
        <button className="button" type="button" onClick={() => deleteItem('course')} disabled={busy}>删除整门课程</button>
      </div>}
    </Modal>
  )
}
