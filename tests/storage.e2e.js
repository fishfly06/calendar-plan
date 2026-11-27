async (controlPage) => {
  const legacyContext = await controlPage.context().browser().newContext({ viewport: controlPage.viewportSize() })
  const legacyPage = await legacyContext.newPage()
  await legacyPage.goto(controlPage.url())
  await legacyPage.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('calendar-plan', 2)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const transaction = request.result.transaction('schedule', 'readwrite')
      transaction.objectStore('schedule').put({ version: 1, items: [
        { id: 'legacy-task', title: '升级保留任务', notes: '来自第二阶段', kind: 'task', allDay: true, start: '2026-11-27' },
      ] }, 'current')
      transaction.oncomplete = () => { request.result.close(); resolve() }
      transaction.onerror = () => reject(transaction.error)
    }
  }))
  await legacyPage.reload()
  await legacyPage.getByRole('button', { name: '日', exact: true }).click()
  await legacyPage.getByRole('region', { name: '全天', exact: true }).getByText('升级保留任务').waitFor({ timeout: 5000 })
  const migrated = await legacyPage.evaluate(() => new Promise((resolve) => {
    const request = indexedDB.open('calendar-plan', 2)
    request.onsuccess = () => { const read = request.result.transaction('schedule').objectStore('schedule').get('current'); read.onsuccess = () => resolve(read.result); read.addEventListener('success', () => request.result.close(), { once: true }) }
  }))
  if (migrated.version !== 2 || migrated.items[0].id !== 'legacy-task' || !Array.isArray(migrated.courses)) throw new Error('升级应保留旧事项并扩展新记录字段 ' + JSON.stringify(migrated))
  await legacyContext.close()

  const context = await controlPage.context().browser().newContext({ viewport: controlPage.viewportSize() })
  const firstTab = await context.newPage()
  const secondTab = await context.newPage()
  const tabs = [firstTab, secondTab]
  try {
    await Promise.all(tabs.map(async (tab) => {
      await tab.clock.setFixedTime(new Date(2026, 10, 27, 12))
      await tab.goto(controlPage.url())
      await tab.getByRole('button', { name: '新建任务' }).click()
    }))

    const titles = ['先打开的标签页', '后打开的标签页']
    await Promise.all(tabs.map(async (tab, index) => {
      tab.on('dialog', (prompt) => prompt.accept())
      const dialog = tab.getByRole('dialog')
      await dialog.getByLabel('标题').fill(titles[index])
      await dialog.getByRole('button', { name: '添加任务' }).click()
      await dialog.waitFor({ state: 'hidden', timeout: 5000 })
    }))

    await secondTab.reload()
    await secondTab.getByRole('button', { name: '日', exact: true }).click()
    const day = secondTab.getByRole('region', { name: '每日清单' })
    for (const title of titles) await day.getByText(title, { exact: true }).waitFor({ timeout: 5000 })

    await secondTab.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args) {
        const request = put.apply(this, args)
        request.addEventListener('success', () => this.transaction.abort(), { once: true })
        IDBObjectStore.prototype.put = put
        return request
      }
    })

    await secondTab.getByRole('button', { name: '新建任务' }).click()
    const dialog = secondTab.getByRole('dialog')
    await dialog.getByLabel('标题').fill('重试保存事项')
    await dialog.getByRole('button', { name: '添加任务' }).click()
    await dialog.getByRole('alert').getByText('无法保存到本地。请重试。').waitFor({ timeout: 5000 })
    if (await dialog.getByLabel('标题').inputValue() !== '重试保存事项') throw new Error('保存失败时表单应保留输入')
    if (await day.getByText('重试保存事项', { exact: true }).count()) throw new Error('提交失败的事项不应出现在日历')
    await dialog.getByRole('button', { name: '添加任务' }).click()
    await day.getByText('重试保存事项', { exact: true }).waitFor({ timeout: 5000 })
    await secondTab.reload()
    await secondTab.getByRole('button', { name: '日', exact: true }).click()
    for (const title of [...titles, '重试保存事项']) await day.getByText(title, { exact: true }).waitFor({ timeout: 5000 })
    return '两个标签页并发保存后都能找回，事务中止时保留输入且可重试。'
  } finally {
    await context.close()
  }
}
