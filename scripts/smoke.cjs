const { chromium } = require('playwright-core')
const fs = require('node:fs')
const { zipSync, strToU8 } = require('fflate')
fs.mkdirSync('work', { recursive: true })
const assert = require('node:assert/strict')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 825 } })
    p.setDefaultTimeout(4000)
    const err = []
    p.on('pageerror', (e) => {
      err.push(e)
      console.log('pageerror', e.message)
    })
    const bt = (name) => p.getByRole('button', { name, exact: true }).first()
    const click = async (name) => bt(name).click()
    const check = async (txt) =>
      p.getByText(txt, { exact: false }).first().waitFor()
    await p.goto('http://127.0.0.1:5173')
    await check('院子里')
    await p.waitForTimeout(350)
    await p.screenshot({ path: 'work/home.png' })
    await click('专注阅读')
    assert.equal(await p.locator('aside').count(), 0)
    await p.keyboard.press('ArrowRight')
    await check('湖心亭看雪')
    await p.keyboard.press('ArrowLeft')
    await p.keyboard.press('Escape')
    await p.locator('aside').waitFor()
    await p.locator('article p').nth(1).click()
    await click('关闭操作')
    await click('调整排版')
    await click('夜间')
    assert.equal(await p.locator('.app').getAttribute('data-theme'), '夜间')
    await click('米白')
    await click('关闭')
    await click('存入笔记')
    await click('笔记 1')
    await check('回到原文')
    await click('回到原文')
    await click('伴读')
    await p.locator('article p').last().click()
    await click('解释')
    await check('一点自嘲')
    await click('下一篇')
    await check('湖心亭看雪')
    await p.reload()
    await check('湖心亭看雪')
    await check('一点自嘲')
    console.log('Notes, chat history, chapter OK')
    await click('书库')
    await check('全部书目')
    await p.getByLabel('搜索书籍').fill('极简算法史')
    await check('吕克')
    await click('想读')
    await click('前往网盘')
    await check('城通网盘')
    await click('关闭详情')
    await p.screenshot({ path: 'work/library.png' })
    await click('返回阅读')
    await click('书架')
    await check('极简算法史')
    const down = p.waitForEvent('download')
    await click('导出 古文选读')
    const f = await down
    await f.saveAs('work/sample.epub')
    await p.locator('input[type=file]').setInputFiles('work/sample.epub')
    await check('记承天寺夜游')
    await click('下一章')
    await check('湖心亭看雪')
    console.log('Catalog, wanted, export + reimport EPUB OK')
    const zip = (entries) => ({
      name: 'sample.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipSync(entries)),
    })
    const drag = await p.evaluateHandle(
      (bytes) => {
        const transfer = new DataTransfer()
        transfer.items.add(
          new File([new Uint8Array(bytes)], 'book.zip', {
            type: 'application/zip',
          }),
        )
        return transfer
      },
      Array.from(
        zip({
          '__MACOSX/._book.epub': strToU8('ignored'),
          '书籍/book.epub': fs.readFileSync('work/sample.epub'),
          'book.azw3': strToU8('ignored'),
          '免责声明.txt': strToU8('ignored'),
          'link.url': strToU8('ignored'),
        }).buffer,
      ),
    )
    await click('书架')
    await p.locator('.local .read').first().click()
    await p.locator('.app').dispatchEvent('dragover', { dataTransfer: drag })
    await p.locator('.fileHover').waitFor()
    await p.locator('.app').dispatchEvent('drop', { dataTransfer: drag })
    await click('上一章')
    await check('记承天寺夜游')
    await click('书架')
    const upload = p.locator('input[type=file]')
    await upload.setInputFiles(
      zip({
        'bad.mobi': strToU8('ignored'),
        '免责声明.txt': strToU8('ignored'),
      }),
    )
    await check('ZIP 里没有可读的')
    await upload.setInputFiles(
      zip({
        '第一本.txt': strToU8('这本没选'),
        '第二本.txt': strToU8('选中文本成功'),
      }),
    )
    await p.locator('.edition').filter({ hasText: '第二本.txt' }).click()
    await check('选中文本成功')
    console.log(
      'ZIP drag, format priority, unsupported archive, multiple choices OK',
    )
    await click('书架')
    await p.route('https://example.org/book.epub', (route) =>
      route.fulfill({
        path: 'work/sample.epub',
        contentType: 'application/epub+zip',
        headers: { 'Access-Control-Allow-Origin': '*' },
      }),
    )
    await click('直链下载')
    await p.locator('input[type=url]').fill('https://example.org/book.epub')
    await click('下载到书架')
    await p.locator('.library').waitFor({ state: 'hidden' })
    await click('书架')
    await p.locator('input[type=file]').setInputFiles({
      name: '通读.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(
        '第一章 测试\n第一段在这里。\n第二段是月光。\n第二章 尾声\n以后的事。',
      ),
    })
    await check('第二段是月光')
    await p.locator('article p').last().click()
    await click('问 AI')
    let body
    await p.route('https://example.org/v1/chat/completions', async (route) => {
      body = route.request().postDataJSON()
      await route.fulfill({
        contentType: 'text/event-stream',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: 'data: {"choices":[{"delta":{"content":"月光来自窗外 [1]"}}]}\n\ndata: [DONE]\n\n',
      })
    })
    await click('模型设置')
    await p.locator('[name=url]').fill('https://example.org/v1')
    await p.locator('[name=model]').fill('mock-ai')
    await click('保存设置')
    await p.locator('.field textarea').fill('这是什么？')
    await click('发送问题')
    await check('月光来自窗外')
    assert(!JSON.stringify(body).includes('以后的事'))
    await click('存入笔记')
    await p.reload()
    await check('月光来自窗外')
    await check('第二段是月光')
    console.log('TXT, mock SSE, scoped context, persisted history OK')
    await p.setViewportSize({ width: 390, height: 820 })
    await p.screenshot({ path: 'work/phone.png' })
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      390,
    )
    const send = await bt('发送问题').boundingBox()
    assert(
      send && send.y + send.height <= 820,
      'send button should stay on screen',
    )
    await click('收起伴读')
    await click('下一章')
    await check('以后的事')
    console.log('Mobile OK')
    await p.setViewportSize({ width: 1200, height: 800 })
    await click('书架')
    await p.locator('input[type=file]').setInputFiles({
      name: '长文.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(
        Array.from({ length: 75 }, (_, i) => '第' + i + '段。').join('\n'),
      ),
    })
    await check('第74段。')
    await p.locator('.pages').evaluate((el) => (el.scrollTop = 1050))
    await p.waitForTimeout(150)
    await p.reload()
    await check('第74段。')
    assert.equal(await p.locator('.pages').evaluate((el) => el.scrollTop), 1050)
    const firstVisible = () =>
      p.evaluate(() => {
        const top = document.querySelector('.pages').getBoundingClientRect().top
        return Array.from(document.querySelectorAll('article p')).find(
          (el) => el.getBoundingClientRect().bottom > top,
        ).dataset.p
      })
    const paragraph = await firstVisible()
    await click('专注阅读')
    assert.equal(await firstVisible(), paragraph)
    await click('退出专注阅读')
    assert.equal(await firstVisible(), paragraph)
    console.log('Reading position and focus mode OK')
    // Simulate returning from a system browser with a completed download.
    await p.evaluate(() => {
      let matched = false
      window.isTauri = true
      window.__TAURI_INTERNALS__ = {
        invoke: async (cmd, { title }) => {
          if (cmd === 'open_source') {
            matched = true
            return
          }
          if (cmd === 'find_download')
            return matched ? '1234-' + title + '.zip' : null
          if (cmd === 'read_download')
            return (await fetch('/mock-download.zip')).arrayBuffer()
          throw Error(cmd)
        },
      }
    })
    await p.route('**/mock-download.zip', (r) =>
      r.fulfill({
        body: zip({ '测试书.txt': strToU8('成功读取匹配的文件') }).buffer,
      }),
    )
    await click('书库')
    await p.getByLabel('搜索书籍').fill('极简算法史')
    await click('前往网盘')
    await click('打开网盘')
    await p.evaluate(() => window.dispatchEvent(new Event('focus')))
    await check('1234-极简算法史.zip')
    await click('导入并阅读')
    await check('成功读取匹配的文件')
    console.log('Simulated desktop download handoff OK')
    assert.equal(err.length, 0)
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
