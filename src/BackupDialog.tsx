import { useEffect, useRef, useState } from 'react'
import type { ScheduleData } from './schedule'
import { exportScheduleBackup, parseScheduleBackup } from './scheduleBackup'
import { localDate } from './samples'

export function BackupDialog({ close, read, restore }: {
  close: () => void
  read: () => Promise<ScheduleData>
  restore: (backup: ScheduleData) => Promise<void>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [file, setFile] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => { ref.current?.showModal() }, [])

  async function download() {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const json = exportScheduleBackup(await read())
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `日历备份-${localDate(new Date())}.json`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setError('无法导出日程。请重试。')
    } finally {
      setBusy(false)
    }
  }

  async function restoreFile() {
    if (!file) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const text = await file.text().catch(() => { throw new Error('无法读取备份文件。请重新选择。') })
      const backup = parseScheduleBackup(text)
      if (!window.confirm('备份校验通过。恢复会完整替换当前设备的本地日程。确认恢复？')) {
        setStatus('已取消恢复。')
        return
      }
      await restore(backup).catch(() => { throw new Error('无法恢复到本地。请重试。') })
      setStatus('日程已恢复。')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法恢复日程。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby="backup-title" onClose={close} onCancel={(event) => { if (busy) event.preventDefault() }}>
      <div className="dialog-header">
        <h2 id="backup-title">备份与恢复</h2>
        <button className="close" type="button" aria-label="关闭" disabled={busy} onClick={() => ref.current?.close()}>×</button>
      </div>
      <label>选择 JSON 备份
        <input type="file" accept=".json,application/json" disabled={busy}
          onChange={(event) => {
            setFile(event.target.files?.[0])
            setError('')
            setStatus('')
          }} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      <div className="form-actions">
        <button className="button" type="button" disabled={busy} onClick={download}>导出 JSON</button>
        <button className="button primary" type="button" disabled={busy || !file} onClick={restoreFile}>恢复日程</button>
      </div>
    </dialog>
  )
}
