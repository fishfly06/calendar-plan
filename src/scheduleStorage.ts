import type { CalendarItem } from './schedule'

const databaseName = 'calendar-plan'
const storeName = 'schedule'
const snapshotKey = 'current'
const version = 1

type Snapshot = { version: number; items: CalendarItem[] }

function openSchedule() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, version)
    let blocked = false
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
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

async function updateSchedule(update: (items: CalendarItem[] | undefined) => CalendarItem[]) {
  const db = await openSchedule()
  try {
    return await new Promise<CalendarItem[]>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite')
      const store = transaction.objectStore(storeName)
      const read = store.get(snapshotKey)
      let next: CalendarItem[]
      let failure: unknown

      transaction.oncomplete = () => resolve(next)
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Schedule transaction aborted'))
      read.onsuccess = () => {
        try {
          const saved = read.result as Snapshot | undefined
          if (saved !== undefined && (saved?.version !== version || !Array.isArray(saved.items))) {
            throw new Error('Unsupported schedule snapshot')
          }
          next = update(saved?.items)
          if (next !== saved?.items) store.put({ version, items: next }, snapshotKey)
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
  return updateSchedule((saved) => saved ?? samples)
}

export function saveScheduleItem(item: CalendarItem) {
  return updateSchedule((saved) => {
    if (!saved) throw new Error('Missing schedule snapshot')
    const index = saved.findIndex((entry) => entry.id === item.id)
    if (index < 0) return [...saved, item]
    const next = [...saved]
    next[index] = item
    return next
  })
}
