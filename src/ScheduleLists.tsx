import { itemTime } from './ItemDialog'
import { completionStatus, groupWeekItems } from './schedule'
import type { CalendarItem, ScheduleData } from './schedule'

const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'UTC' })

type ScheduleItemsProps = {
  items: CalendarItem[]
  completed?: ScheduleData['completed']
  showDetails: (item: CalendarItem) => void
}

function ScheduleItems({ items, showDetails, completed }: ScheduleItemsProps) {
  return (
    <ul className="schedule-items">
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" className={`schedule-item ${item.kind}`} onClick={() => showDetails(item)}>
            <span className="schedule-time">{itemTime(item)}</span>
            <strong>{item.title}{item.trackCompletion && <small> · {completionStatus(item, completed)}</small>}</strong>
            <span className="schedule-kind">{item.kind === 'course' ? '课程' : '任务'}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function DayList({ items, showDetails, completed }: ScheduleItemsProps) {
  const sections = [
    { label: '全天', allDay: true, items: items.filter((item) => item.allDay) },
    { label: '定时', allDay: false, items: items.filter((item) => !item.allDay) },
  ]

  return (
    <section className="schedule-list" aria-label="每日清单">
      {sections.map(({ label, allDay, items: sectionItems }) => (
        <section className={allDay ? 'day-section day-all-day' : 'day-section'} aria-label={label} key={label}>
          <h2>{label}</h2>
          {sectionItems.length ? <ScheduleItems items={sectionItems} showDetails={showDetails} completed={completed} />
            : <p className="schedule-empty">无{label}事项</p>}
        </section>
      ))}
    </section>
  )
}

export function WeekList({ start, items, selectedDate, selectDate, showDetails, completed }: {
  start: Date
  selectedDate: string
  selectDate: (date: string) => void
} & ScheduleItemsProps) {
  return (
    <section className="schedule-list" aria-label="按天周清单">
      {groupWeekItems(start, items).map(({ date, items: dailyItems }) => (
        <div className="week-day" key={date}>
          <button className="week-date" type="button" aria-pressed={selectedDate === date} onClick={() => selectDate(date)}>
            <time dateTime={date}>{Number(date.slice(8))}日</time><span>{weekday.format(new Date(date))}</span>
          </button>
          {dailyItems.length ? <ScheduleItems items={dailyItems} showDetails={showDetails} completed={completed} />
            : <p className="schedule-empty">无日程</p>}
        </div>
      ))}
    </section>
  )
}
