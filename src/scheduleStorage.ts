import type { CalendarItem, ScheduleData } from './schedule'
import { changeFollowingOccurrences, deleteCourse, deleteSemester, hasOccurrence, saveScheduleRecord } from './recurrence'
import type { ScheduleRecord } from './recurrence'

const databaseName = 'calendar-plan'
const storeName = 'schedule'
const snapshotKey = 'current'
const version = 2

type Snapshot = ScheduleData & { version: number }
const emptySchedule = (): ScheduleData => ({ items: [], semesters: [], courses: [], recurringTasks: [] })

function openSchedule() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, version)
    let blocked = false
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName)) request.result.createObjectStore(storeName)
    }
    request.onblocked = () => {
      blocked = true
      reject(new Error('Schedule database upgrade is blocked'))
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      if (blocked) db.close()
      else resolve(db)
    }
  })
}

async function updateSchedule(update: (data: ScheduleData | undefined) => ScheduleData) {
  const db = await openSchedule()
  try {
    return await new Promise<ScheduleData>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite')
      const store = transaction.objectStore(storeName)
      const read = store.get(snapshotKey)
      let next: ScheduleData
      let failure: unknown

      transaction.oncomplete = () => resolve(next)
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Schedule transaction aborted'))
      read.onsuccess = () => {
        try {
          const saved = read.result as (Snapshot | { version: 1; items: CalendarItem[] }) | undefined
          if (saved !== undefined && (saved?.version !== 1 && saved?.version !== version || !Array.isArray(saved.items))) {
            throw new Error('Unsupported schedule snapshot')
          }
          const data = saved ? {
            items: saved.items,
            semesters: 'semesters' in saved ? saved.semesters : [],
            courses: 'courses' in saved ? saved.courses : [],
            recurringTasks: 'recurringTasks' in saved ? saved.recurringTasks : [],
            occurrenceOverrides: 'occurrenceOverrides' in saved ? saved.occurrenceOverrides : undefined,
            completed: 'completed' in saved ? saved.completed : undefined,
          } : undefined
          next = update(data)
          if (next !== data || saved?.version === 1) store.put({ ...next, version }, snapshotKey)
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
    })
  } finally {
    db.close()
  }
}

export function loadSchedule(samples: CalendarItem[]) {
  return updateSchedule((saved) => saved ?? { ...emptySchedule(), items: samples })
}

export function restoreSchedule(schedule: ScheduleData) {
  return updateSchedule(() => schedule)
}

export function saveScheduleItem(item: CalendarItem) {
  return updateSchedule((data) => {
    const saved = data?.items
    if (!saved) throw new Error('Missing schedule snapshot')
    const index = saved.findIndex((entry) => entry.id === item.id)
    const items = [...saved]
    if (index < 0) items.push(item)
    else items[index] = item
    return { ...data, items }
  })
}

export function deleteScheduleItem(id: string) {
  return updateSchedule((data) => {
    if (!data) throw new Error('Missing schedule snapshot')
    const items = data.items.filter((item) => item.id !== id)
    if (items.length === data.items.length) throw new Error('Schedule item not found')
    const completed = { ...data.completed }
    delete completed[id]
    return { ...data, items, completed }
  })
}

export function deleteScheduleCourse(id: string) {
  return updateSchedule((saved) => {
    if (!saved) throw new Error('Missing schedule snapshot')
    return deleteCourse(saved, id)
  })
}

export function deleteScheduleSemester(id: string) {
  return updateSchedule((saved) => {
    if (!saved) throw new Error('Missing schedule snapshot')
    return deleteSemester(saved, id)
  })
}

export function saveScheduleRecords(record: ScheduleRecord, editing: boolean) {
  return updateSchedule((saved) => {
    const records = 'weekStart' in record ? saved?.semesters : saved?.courses
    if (editing && !records?.some(({ id }) => id === record.id)) throw new Error('Schedule record not found')
    return saveScheduleRecord(saved ?? emptySchedule(), record)
  })
}

export function saveOccurrenceOverride(id: string, replacement: CalendarItem | null) {
  return updateSchedule((saved) => {
    if (!saved || !hasOccurrence(saved, id)) throw new Error('Schedule occurrence not found')
    return { ...saved, occurrenceOverrides: { ...saved.occurrenceOverrides, [id]: replacement } }
  })
}

export function saveFollowingOccurrences(id: string, replacement: CalendarItem | null) {
  return updateSchedule((saved) => {
    if (!saved || !hasOccurrence(saved, id)) throw new Error('Schedule occurrence not found')
    return changeFollowingOccurrences(saved, id, replacement)
  })
}

export function saveCompletion(id: string, done: boolean) {
  return updateSchedule((saved) => {
    if (!saved || !(id.includes(':') ? hasOccurrence(saved, id) : saved.items.some((item) => item.id === id))) {
      throw new Error('Schedule item not found')
    }
    const completed = { ...saved.completed }
    if (done) completed[id] = true
    else delete completed[id]
    return { ...saved, completed }
  })
}
