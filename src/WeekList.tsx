import { itemTime } from './ItemDialog'
import { groupWeekItems } from './schedule'
import type { CalendarItem } from './schedule'

const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'UTC' })

export function WeekList({ start, items, selectedDate, selectDate, showDetails }: {
  start: Date
  items: CalendarItem[]
  selectedDate: string
  selectDate: (date: string) => void
  showDetails: (item: CalendarItem) => void
}) {
  return (
    <section className="week-list" aria-label="按天周清单">
      {groupWeekItems(start, items).map(({ date, items: dailyItems }) => (
        <div className="week-day" key={date}>
          <button className="week-date" type="button" aria-pressed={selectedDate === date} onClick={() => selectDate(date)}>
            <time dateTime={date}>{Number(date.slice(8))}日</time><span>{weekday.format(new Date(date))}</span>
          </button>
          {dailyItems.length ? (
            <ul className="week-items">
              {dailyItems.map((item) => (
                <li key={item.id}>
                  <button type="button" className={`week-item ${item.kind}`} onClick={() => showDetails(item)}>
                    <span className="week-time">{itemTime(item)}</span>
                    <strong>{item.title}</strong>
                    <span className="week-kind">{item.kind === 'course' ? '课程' : '任务'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="week-empty">无日程</p>}
        </div>
      ))}
    </section>
  )
}
