async (controlPage) => {
  const context = await controlPage.context().browser().newContext({ viewport: controlPage.viewportSize() })
  async function openCalendar() {
    const page = await context.newPage()
    await page.clock.setFixedTime(new Date(2026, 10, 27, 12))
    await page.goto(controlPage.url())
    return page
  }
  try {
    let page = await openCalendar()
    const button = (name) => page.getByRole('button', { name, exact: true })
    const dialog = () => page.getByRole('dialog')
    const reading = (status) => page.getByRole('region', { name: '按天周清单' }).getByRole('button', { name: new RegExp(`每周阅读.*${status}`) })
    await button('学期与重复').click()
    await button('每周任务').click()
    await dialog().getByLabel('任务标题').fill('每周阅读')
    await dialog().getByLabel('周一').uncheck()
    await dialog().getByLabel('周五').check()
    await dialog().getByLabel('全天任务').check()
    await dialog().getByLabel('跟踪完成状态').check({ timeout: 5000 })
    await dialog().getByLabel('结束日期').fill('2026-12-04')
    await button('保存安排').click()
    await dialog().waitFor({ state: 'hidden' })
    await button('周').click()
    await reading('未完成').click()
    await button('标记为已完成').click()
    await button('标记为未完成').waitFor()
    await page.close()
    page = await openCalendar()
    await button('周').click()
    await reading('已完成').waitFor()
    await button('下一段').click()
    await reading('未完成').waitFor()
    return '重开后已完成的全天任务仍显示，相邻次数保持未完成。'
  } finally {
    await context.close()
  }
}
