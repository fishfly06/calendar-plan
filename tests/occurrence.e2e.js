async (controlPage) => {
  const context = await controlPage.context().browser().newContext({ viewport: { width: 390, height: 844 } })
  async function openCalendar() {
    const page = await context.newPage()
    await page.clock.setFixedTime(new Date(2026, 10, 27, 12))
    await page.goto('http://127.0.0.1:5173/')
    return page
  }
  try {
    let page = await openCalendar()
    await page.getByRole('button', { name: '学期与重复' }).click()
    let dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: '每周任务' }).click()
    await dialog.getByLabel('任务标题').fill('晨间阅读')
    await dialog.getByLabel('周一').uncheck()
    await dialog.getByLabel('周五').check()
    await dialog.getByLabel('全天任务').check()
    await dialog.getByLabel('结束日期').fill('2026-12-11')
    await dialog.getByRole('button', { name: '保存安排' }).click()
    await dialog.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: '日', exact: true }).click()
    const reading = () => page.getByRole('region', { name: '每日清单' }).getByRole('button', { name: /晨间阅读/ })
    await reading().click()
    await dialog.getByRole('button', { name: '仅编辑本次' }).click({ timeout: 5000 })
    await dialog.getByLabel('日期').fill('2026-11-28')
    await dialog.getByRole('button', { name: '保存修改' }).click()
    await dialog.waitFor({ state: 'hidden' })
    await reading().waitFor()
    await page.getByRole('button', { name: '上一段' }).click()
    if (await reading().count()) throw new Error('改期后原日期仍有重复事项')

    await page.close()
    page = await openCalendar()
    dialog = page.getByRole('dialog')
    await page.getByRole('button', { name: '日', exact: true }).click()
    await page.getByRole('button', { name: '下一段' }).click()
    await reading().click()
    page.once('dialog', (prompt) => prompt.accept())
    await dialog.getByRole('button', { name: '跳过本次' }).click()
    await dialog.waitFor({ state: 'hidden' })
    await page.close()
    page = await openCalendar()
    await page.getByRole('button', { name: '日', exact: true }).click()
    await page.getByRole('button', { name: '下一段' }).click()
    if (await reading().count()) throw new Error('重开后仍显示已跳过的事项')
    await page.getByRole('button', { name: '周', exact: true }).click()
    await page.getByRole('button', { name: '下一段' }).click()
    await page.getByRole('region', { name: '按天周清单' }).getByRole('button', { name: /晨间阅读/ }).waitFor()
    return '单次改期、跳过和重开已验证。'
  } finally {
    await context.close()
  }
}
