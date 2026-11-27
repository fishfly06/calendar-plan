async (controlPage) => {
  const context = await controlPage.context().browser().newContext({ viewport: { width: 320, height: 760 } })
  async function openCalendar() {
    const page = await context.newPage()
    await page.clock.setFixedTime(new Date(2026, 10, 27, 12))
    await page.goto(new URL('/', controlPage.url()).href)
    return page
  }
  try {
    let page = await openCalendar()
    const button = (name) => page.getByRole('button', { name, exact: true })
    const dialog = () => page.getByRole('dialog')
    const title = (name) => page.getByRole('region', { name: '按天周清单' }).getByRole('button', { name })
    async function save(name) {
      await button(name).click()
      await dialog().waitFor({ state: 'hidden', timeout: 5000 })
    }
    async function addTask(name) {
      await page.getByRole('button', { name: '新建任务' }).click()
      await dialog().getByLabel('标题').fill(name)
      await dialog().getByLabel('全天事项').check()
      await dialog().getByLabel('跟踪完成状态').check()
      await save('添加任务')
    }
    async function exportFile() {
      await button('备份').click({ timeout: 5000 })
      const downloadEvent = page.waitForEvent('download')
      await button('导出 JSON').click()
      const download = await downloadEvent
      const stream = await download.createReadStream()
      const chunks = []
      for await (const chunk of stream) chunks.push(chunk)
      await dialog().getByRole('button', { name: '关闭' }).click()
      return Buffer.concat(chunks)
    }
    async function restore(buffer, confirm) {
      await button('备份').click()
      await dialog().getByLabel('选择 JSON 备份').setInputFiles({
        name: 'calendar-backup.json', mimeType: 'application/json', buffer,
      })
      if (confirm !== undefined) page.once('dialog', (prompt) => confirm ? prompt.accept() : prompt.dismiss())
      await button('恢复日程').click()
    }

    await addTask('备份里的普通任务')
    await button('学期与重复').click()
    await dialog().getByLabel('学期名称').fill('备份里的学期')
    await save('保存安排')
    await button('学期与重复').click()
    await button('课程').click()
    await dialog().getByLabel('课程名称').fill('备份里的课程')
    await dialog().locator('[name="start-1"]').fill('07:00')
    await dialog().locator('[name="end-1"]').fill('08:00')
    await save('保存安排')
    await button('学期与重复').click()
    await button('每周任务').click()
    await dialog().getByLabel('任务标题').fill('备份里的每周任务')
    await dialog().getByLabel('周一').uncheck()
    await dialog().getByLabel('周五').check()
    await dialog().getByLabel('全天任务').check()
    await dialog().getByLabel('跟踪完成状态').check()
    await dialog().getByLabel('结束日期').fill('2026-12-11')
    await save('保存安排')
    await button('周').click()
    await title(/备份里的每周任务/).click()
    await button('仅编辑本次').click()
    await dialog().getByLabel('日期').fill('2026-11-28')
    await save('保存修改')
    await title(/备份里的每周任务/).click()
    await button('标记为已完成').click()
    await button('标记为未完成').waitFor()
    await dialog().getByRole('button', { name: '关闭' }).click()

    const backup = await exportFile()
    const { version, schedule } = JSON.parse(backup.toString())
    if (version !== 1 || schedule.semesters.length !== 1 || schedule.courses.length !== 1
      || schedule.recurringTasks.length !== 1 || Object.keys(schedule.occurrenceOverrides).length !== 1
      || Object.keys(schedule.completed).length !== 1) throw new Error('导出的快照缺少备份数据')

    await addTask('恢复前新增任务')
    await page.close()
    page = await openCalendar()
    await button('周').click()
    await title(/恢复前新增任务/).waitFor()

    async function assertOriginal() {
      const current = JSON.parse((await exportFile()).toString())
      if (!current.schedule.items.some(({ title }) => title === '恢复前新增任务')) throw new Error('原日程被清除')
      const remaining = { ...current.schedule, items: current.schedule.items.filter(({ title }) => title !== '恢复前新增任务') }
      if (JSON.stringify(remaining) !== JSON.stringify(schedule)) throw new Error('原日程发生变化')
    }

    await restore(Buffer.from('{broken JSON'))
    await dialog().getByRole('alert').getByText('无法解析 JSON 备份。').waitFor()
    await dialog().getByRole('button', { name: '关闭' }).click()
    await assertOriginal()

    await restore(backup, false)
    await dialog().getByRole('status').getByText('已取消恢复。').waitFor()
    await dialog().getByRole('button', { name: '关闭' }).click()
    await assertOriginal()

    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args) {
        IDBObjectStore.prototype.put = put
        const request = put.apply(this, args)
        request.addEventListener('success', () => this.transaction.abort(), { once: true })
        return request
      }
    })
    await restore(backup, true)
    await dialog().getByRole('alert').getByText('无法恢复到本地。请重试。').waitFor()
    await title(/恢复前新增任务/).waitFor()
    await page.close()
    page = await openCalendar()
    await assertOriginal()

    const stale = await openCalendar()
    await stale.getByRole('button', { name: '周', exact: true }).click()
    await stale.getByRole('region', { name: '按天周清单' }).getByRole('button', { name: /恢复前新增任务/ }).click()
    await restore(backup, true)
    await dialog().getByRole('status').getByText('日程已恢复。').waitFor()
    await dialog().getByRole('button', { name: '关闭' }).click()
    await button('周').click()
    await title(/备份里的普通任务/).waitFor()
    await title(/备份里的课程/).waitFor()
    await title(/备份里的每周任务.*已完成/).waitFor()
    if (await title(/恢复前新增任务/).count()) throw new Error('恢复后仍显示备份外的任务')
    await stale.getByRole('button', { name: '标记为已完成' }).click()
    await stale.getByRole('alert').getByText('无法保存到本地。请重试。').waitFor({ timeout: 5000 })
    await stale.close()
    await page.close()
    page = await openCalendar()
    if (!(await exportFile()).equals(backup)) throw new Error('重开后快照应与原备份一致')
    return '320px 窄屏完成导出与恢复，重开后数据一致，无效文件、取消和写入中止均保留原快照。'
  } finally {
    await context.close()
  }
}
