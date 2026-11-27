import { useEffect, useRef, useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGrid from '@fullcalendar/daygrid'
import interaction from '@fullcalendar/interaction'
import zhCn from '@fullcalendar/core/locales/zh-cn'
import type { CalendarItem, ScheduleData } from './schedule'
import { completionStatus, findTimeConflict } from './schedule'
import { localDate, sampleItems } from './samples'
import { fullDate, ItemDetails, ItemFormDialog, itemTime } from './ItemDialog'
import { DayList, WeekList } from './ScheduleLists'
import { deleteScheduleCourse, deleteScheduleItem, deleteScheduleSemester, loadSchedule, restoreSchedule, saveCompletion, saveFollowingOccurrences, saveOccurrenceOverride, saveScheduleItem, saveScheduleRecords } from './scheduleStorage'
import { changeFollowingOccurrences, deleteSemester, expandRecurringItems, saveScheduleRecord } from './recurrence'
import type { ScheduleRecord } from './recurrence'
import { RecurrenceDialog } from './RecurrenceDialog'
import { BackupDialog } from './BackupDialog'

const plugins = [dayGrid, interaction]
const views = [
  ['dayGridMonth', '月'],
  ['weekList', '周'],
  ['dayList', '日'],
] as const
const clock = { hour: '2-digit', minute: '2-digit', hour12: false } as const
type OpenDialog = { mode: 'details'; item: CalendarItem } | { mode: 'form'; item?: CalendarItem; following?: boolean }
const allDates = { start: '0100-01-01', end: '9999-12-31' }

function approveConflict(items: CalendarItem[], changed: (item: CalendarItem) => boolean) {
  const conflict = findTimeConflict(items, changed)
  if (!conflict) return true
  const [first, second] = conflict
  return window.confirm(`时间冲突：${first.start.slice(0, 10)}「${first.title}」(${itemTime(first)})与「${second.title}」(${itemTime(second)})重叠。仍要保存吗？`)
}

export function App() {
  const calendar = useRef<FullCalendar>(null)
  const [selectedDate, setSelectedDate] = useState(() => localDate(new Date()))
  const [schedule, setSchedule] = useState<ScheduleData>()
  const [visibleRange, setVisibleRange] = useState({ start: selectedDate, end: selectedDate })
  const [loadFailed, setLoadFailed] = useState(false)
  const [view, setView] = useState<string>(views[0][0])
  const [title, setTitle] = useState('')
  const [dialog, setDialog] = useState<OpenDialog>()
  const [editingRules, setEditingRules] = useState(false)
  const [showBackup, setShowBackup] = useState(false)
  const isMonth = view === 'dayGridMonth'
  const items = schedule && [...schedule.items, ...expandRecurringItems({ ...visibleRange, ...schedule })]
  const selectedItems = items?.filter((item) => item.start.slice(0, 10) === selectedDate)
    .sort((first, second) => first.start.localeCompare(second.start)) ?? []

  useEffect(() => {
    let active = true
    loadSchedule(sampleItems(new Date())).then(
      (saved) => { if (active) setSchedule(saved) },
      () => { if (active) setLoadFailed(true) },
    )
    return () => { active = false }
  }, [])

  function navigate(direction: 'prev' | 'next' | 'today') {
    const api = calendar.current?.getApi()
    if (!api) return
    api[direction]()
    setSelectedDate(localDate(api.getDate()))
  }

  function showDetails(item: CalendarItem) {
    setSelectedDate(item.start.slice(0, 10))
    setDialog({ mode: 'details', item })
  }

  async function saveItem(item: CalendarItem, following: boolean) {
    if (!schedule) throw new Error('Missing schedule snapshot')
    const date = item.start.slice(0, 10)
    const repeating = item.id.includes(':')
    const proposed = following ? changeFollowingOccurrences(schedule, item.id, item) : repeating
      ? { ...schedule, occurrenceOverrides: { ...schedule.occurrenceOverrides, [item.id]: item } }
      : { ...schedule, items: [...schedule.items.filter(({ id }) => id !== item.id), item] }
    if (following || !item.allDay) {
      const range = following ? allDates : { start: date, end: date }
      const slotPrefix = item.id.slice(0, item.id.lastIndexOf(':') + 1)
      if (!approveConflict([...proposed.items, ...expandRecurringItems({ ...range, ...proposed })],
        ({ id }) => following ? id.startsWith(slotPrefix) && id >= item.id : id === item.id)) return false
    }
    const saved = following ? await saveFollowingOccurrences(item.id, item)
      : repeating ? await saveOccurrenceOverride(item.id, item) : await saveScheduleItem(item)
    setSchedule(saved)
    setSelectedDate(date)
    calendar.current?.getApi().gotoDate(date)
    return true
  }

  async function saveRules(record: ScheduleRecord) {
    if (!schedule) throw new Error('Missing schedule snapshot')
    const updated = saveScheduleRecord(schedule, record)
    let editing = false
    if ('weekStart' in record) {
      const previous = schedule.semesters.find(({ id }) => id === record.id)
      editing = !!previous
      if (previous && previous.weekStart !== record.weekStart
        && !window.confirm('修改第一周周一会重新计算课程的单双周，可能清除不再匹配的课次改期和完成记录。继续保存？')) return false
    } else {
      if (!approveConflict([...updated.items, ...expandRecurringItems({ ...allDates, ...updated })],
        ({ id }) => id.startsWith(`${record.id}:`))) return false
      editing = schedule.courses.some(({ id }) => id === record.id)
    }
    setSchedule(await saveScheduleRecords(record, editing))
    return true
  }

  async function removeCourse(id: string) {
    const course = schedule?.courses.find((entry) => entry.id === id)
    if (!course) throw new Error('Course not found')
    if (!window.confirm(`删除整门课程「${course.title}」及其所有课次和完成记录？`)) return false
    setSchedule(await deleteScheduleCourse(id))
    return true
  }

  async function removeSemester(id: string) {
    if (!schedule) throw new Error('Missing schedule snapshot')
    const semester = schedule.semesters.find((entry) => entry.id === id)
    if (!semester) throw new Error('Semester not found')
    deleteSemester(schedule, id)
    if (!window.confirm(`删除空学期「${semester.name}」？`)) return false
    setSchedule(await deleteScheduleSemester(id))
    return true
  }

  async function removeItem(item: CalendarItem, scope: 'single' | 'following' | 'course') {
    if (scope === 'course') {
      if (await removeCourse(item.id.split(':')[0])) setDialog(undefined)
      return
    }
    const following = scope === 'following'
    const recurring = item.id.includes(':')
    const action = following ? '删除本次及之后的' : item.kind === 'course' ? '删除本次' : recurring ? '跳过本次' : '删除'
    if (!window.confirm(`${action}「${item.title}」？`)) return
    const saved = following ? await saveFollowingOccurrences(item.id, null)
      : recurring ? await saveOccurrenceOverride(item.id, null) : await deleteScheduleItem(item.id)
    setSchedule(saved)
    setDialog(undefined)
  }

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <div className="brand"><span className="brand-mark" aria-hidden="true"><span /></span>日历计划</div>
          <div className="header-actions">
            <button className="button primary" disabled={!items} onClick={() => setDialog({ mode: 'form' })}><span aria-hidden="true">＋</span> 新建任务</button>
            <button className="button" disabled={!schedule} onClick={() => setEditingRules(true)}>学期与重复</button>
            <button className="button" disabled={!schedule} onClick={() => setShowBackup(true)}>备份</button>
          </div>
        </div>
      </header>

      <main className={`layout${isMonth ? '' : ' layout-schedule'}`}>
        {!items ? (
          <div className="storage-status">
            {loadFailed ? <><p role="alert">无法读取本地日程。</p><button className="button" onClick={() => location.reload()}>重新加载</button></>
              : <p role="status">正在读取日程…</p>}
          </div>
        ) : null}
        {items && <section className="calendar-panel" aria-label="日历">
          <div className="calendar-toolbar">
            <h1>{title}</h1>
            <div className="navigation" aria-label="日期导航">
              <button className="button arrow" aria-label="上一段" onClick={() => navigate('prev')}><span aria-hidden="true">‹</span></button>
              <button className="button" onClick={() => navigate('today')}>今天</button>
              <button className="button arrow" aria-label="下一段" onClick={() => navigate('next')}><span aria-hidden="true">›</span></button>
            </div>
            <div className="views" role="group" aria-label="视图">
              {views.map(([key, label]) => (
                <button key={key} aria-pressed={view === key} onClick={() => calendar.current?.getApi().changeView(key, selectedDate)}>{label}</button>
              ))}
            </div>
          </div>
          <FullCalendar
            ref={calendar}
            plugins={plugins}
            initialView="dayGridMonth"
            locale={zhCn}
            firstDay={1}
            headerToolbar={false}
            navLinks
            navLinkDayClick={(date) => setSelectedDate(localDate(date))}
            dateClick={({ date }) => setSelectedDate(localDate(date))}
            dayCellClassNames={({ date }) => localDate(date) === selectedDate ? ['selected-date'] : []}
            datesSet={({ view: current, startStr, endStr }) => {
              setView(current.type)
              setTitle(current.title)
              const lastDate = new Date(`${endStr.slice(0, 10)}T00:00:00Z`)
              lastDate.setUTCDate(lastDate.getUTCDate() - 1)
              setVisibleRange({ start: startStr.slice(0, 10), end: lastDate.toISOString().slice(0, 10) })
            }}
            height="auto"
            fixedWeekCount={false}
            dayHeaderFormat={{ weekday: 'short' }}
            views={{
              weekList: {
                duration: { weeks: 1 },
                content: ({ dateProfile }: { dateProfile: { currentRange: { start: Date } } }) => (
                  <WeekList start={dateProfile.currentRange.start} items={items} selectedDate={selectedDate}
                    selectDate={setSelectedDate} showDetails={showDetails} completed={schedule?.completed} />
                ),
              },
              dayList: {
                duration: { days: 1 },
                content: () => <DayList items={selectedItems} showDetails={showDetails} completed={schedule?.completed} />,
              },
            }}
            eventTimeFormat={clock}
            dayMaxEvents={3}
            eventDisplay="block"
            events={items.map((item) => {
              const status = completionStatus(item, schedule?.completed)
              return { ...item, title: status ? `${item.title} · ${status}` : item.title, classNames: [item.kind] }
            })}
            eventClick={({ event }) => {
              const item = items.find(({ id }) => id === event.id)
              if (item) showDetails(item)
            }}
          />
          {isMonth && <div className="legend"><span className="task"><i className="dot" />任务</span><span className="course"><i className="dot" />课程</span></div>}
        </section>}

        {items && isMonth && <aside className="agenda" aria-label="当日日程" role="region">
          <h2>{fullDate.format(new Date(`${selectedDate}T12:00`))}</h2>
          <p className="agenda-count">{selectedItems.length ? `${selectedItems.length} 项日程` : '当天没有日程'}</p>
          {selectedItems.length > 0 && (
            <ul>
              {selectedItems.map((item) => (
                <li key={item.id}>
                  <button className={`agenda-item ${item.kind}`} onClick={() => showDetails(item)}>
                    <span className="dot" /><span><strong>{item.title}</strong><small>{itemTime(item)}{item.trackCompletion && ` · ${completionStatus(item, schedule?.completed)}`}</small></span><span className="agenda-arrow" aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>}
      </main>

      {dialog?.mode === 'form' && (
        <ItemFormDialog date={selectedDate} item={dialog.item} following={dialog.following}
          close={() => setDialog(undefined)} save={(item) => saveItem(item, dialog.following ?? false)} />
      )}
      {dialog?.mode === 'details' && (
        <ItemDetails item={dialog.item} close={() => setDialog(undefined)}
          status={completionStatus(dialog.item, schedule?.completed)}
          toggleCompletion={async () => setSchedule(await saveCompletion(dialog.item.id, !schedule?.completed?.[dialog.item.id]))}
          edit={(following) => setDialog({ mode: 'form', item: dialog.item, following })}
          remove={(scope) => removeItem(dialog.item, scope)} />
      )}
      {editingRules && schedule && <RecurrenceDialog schedule={schedule} close={() => setEditingRules(false)}
        save={saveRules} removeCourse={removeCourse} removeSemester={removeSemester} />}
      {showBackup && <BackupDialog close={() => setShowBackup(false)}
        read={() => loadSchedule(sampleItems(new Date()))}
        restore={async (backup) => setSchedule(await restoreSchedule(backup))} />}
    </>
  )
}
