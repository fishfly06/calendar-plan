async (controlPage) => {
  const context = await controlPage.context().browser().newContext()
  async function openCalendar() {
    const page = await context.newPage()
    await page.clock.setFixedTime(new Date(2026, 8, 14, 12))
    await page.goto('http://127.0.0.1:5173/')
    return page
  }
  try {
    let page = await openCalendar()
    const button = (name) => page.getByRole('button', { name, exact: true })
    const dialog = () => page.getByRole('dialog')
    const slot = (date, title) => page.locator(`.week-day:has(time[datetime="${date}"])`).getByRole('button', { name: title })
    await button('学期与重复').click()
    await dialog().getByLabel('学期名称').fill('秋季学期')
    await button('保存安排').click()
    await dialog().waitFor({ state: 'hidden' })
    await button('学期与重复').click()
    await button('课程').click()
    await dialog().getByLabel('课程名称').fill('计算机')
    await dialog().getByLabel('周三').check()
    await dialog().locator('[name="start-3"]').fill('14:00')
    await dialog().locator('[name="end-3"]').fill('15:00')
    await button('保存安排').click()
    await dialog().waitFor({ state: 'hidden' })

    await button('周').click()
    await button('下一段').click()
    await slot('2026-09-23', /14:00.*计算机/).click()
    await button('编辑本次及之后').click({ timeout: 5000 })
    await dialog().getByLabel('日期').fill('2026-09-24')
    await dialog().getByLabel('标题').fill('计算机实验')
    await button('保存修改').click()
    await dialog().waitFor({ state: 'hidden' })
    await slot('2026-09-24', /计算机实验/).waitFor()
    await button('下一段').click()
    await slot('2026-10-01', /计算机实验/).click()
    page.once('dialog', (prompt) => prompt.accept())
    await button('删除本次及之后').click()
    await dialog().waitFor({ state: 'hidden' })
    await page.close()
    page = await openCalendar()
    await button('周').click()
    await slot('2026-09-16', /14:00.*计算机/).waitFor()
    await button('下一段').click()
    await slot('2026-09-24', /计算机实验/).waitFor()
    await button('下一段').click()
    await slot('2026-09-28', /计算机/).waitFor()
    if (await slot('2026-10-01', /计算机实验/).count()) throw new Error('重开后已删除的实验课仍显示')
    return '切分、删除及重开保留过去实验课和周一理论课。'
  } finally {
    await context.close()
  }
}
