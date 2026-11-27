async (controlPage) => {
  const context = await controlPage.context().browser().newContext()
  const firstTab = await context.newPage()
  const secondTab = await context.newPage()
  const tabs = [firstTab, secondTab]
  try {
    await Promise.all(tabs.map(async (tab) => {
      await tab.clock.setFixedTime(new Date(2026, 10, 27, 12))
      await tab.goto('http://127.0.0.1:5173/')
      await tab.getByRole('button', { name: '新建任务' }).click()
    }))

    const titles = ['先打开的标签页', '后打开的标签页']
    await Promise.all(tabs.map(async (tab, index) => {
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
