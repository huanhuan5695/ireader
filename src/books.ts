import { openDB } from 'idb'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { classics } from './classics'

export type Chapter = {
  title: string
  author?: string
  paras: string[]
  comments?: string[][]
  summary?: string
}
export type Meta = { id: string; title: string; author: string; format: string }
export type Book = Meta & { chapters: Chapter[] }
export type RecordItem = {
  title: string
  author: string
  url: string
  tags: string[]
}
export const starter: Book = {
  id: 'classic',
  title: '古文选读',
  author: '苏轼 · 张岱',
  format: 'EPUB',
  chapters: classics,
}
export const db = openDB('ireader-v1', 1, {
  upgrade(d) {
    for (const name of ['books', 'files', 'meta', 'state'])
      d.createObjectStore(name)
  },
})

function parse(data: string) {
  const doc = new DOMParser().parseFromString(data, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('EPUB 目录结构有误')
  return doc
}
const path = (base: string, href: string) =>
  decodeURIComponent(
    new URL(href, 'https://epub.local/' + base).pathname.slice(1),
  )
export async function readBook(file: File): Promise<Book> {
  if (file.size > 64 * 1024 ** 2) throw Error('请选择小于 64 MB 的电子书')
  const buf = await file.arrayBuffer()
  const id = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', buf)),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('')
  const name = file.name.replace(/\.(epub|txt)$/i, '')
  const chapters: Chapter[] = []
  if (/\.txt$/i.test(file.name)) {
    let text = new TextDecoder().decode(buf)
    if (text.includes('�')) text = new TextDecoder('gb18030').decode(buf)
    if (text.includes('\u0000')) throw Error('文件不是可读的 TXT')
    for (const line of text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)) {
      if (
        !chapters.length ||
        chapters.at(-1)!.paras.length >= 100 ||
        /^第.{1,8}[章回卷节].{0,36}$/.test(line)
      )
        chapters.push({
          title: /^第.{1,8}[章回卷节]/.test(line)
            ? line
            : '第 ' + (chapters.length + 1) + ' 节',
          paras: [],
        })
      chapters.at(-1)!.paras.push(...(line.match(/[\s\S]{1,1000}/gu) || []))
    }
    if (!chapters.length) throw Error('文本文件为空')
    for (const ch of chapters)
      if (ch.paras.length > 1 && ch.title === ch.paras[0]) ch.paras.shift()
    return { id, title: name, author: '本地导入', format: 'TXT', chapters }
  }
  let total = 0
  const files = unzipSync(new Uint8Array(buf), {
    filter(f) {
      if (!/\.(opf|xml|html?|xhtml|xht)$/i.test(f.name)) return false
      total += f.originalSize
      if (total > 64 * 1024 ** 2) throw Error('解压后的正文过大')
      return true
    },
  })
  if (!files['META-INF/container.xml'])
    throw Error('请选择有效的 EPUB 文件，网盘分享页无法直接导入')
  const root = parse(strFromU8(files['META-INF/container.xml']))
    .querySelector('rootfile')
    ?.getAttribute('full-path')
  if (!root || !files[root]) throw Error('无法找到 EPUB 目录')
  const opf = parse(strFromU8(files[root]))
  const meta = (tag: string) =>
    opf.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim()
  const manifest = new Map(
    [...opf.querySelectorAll('manifest item')].map((n) => [
      n.getAttribute('id'),
      n.getAttribute('href'),
    ]),
  )
  for (const item of opf.querySelectorAll('spine itemref')) {
    const href = manifest.get(item.getAttribute('idref'))
    if (!href) continue
    const raw = files[path(root, href)]
    if (!raw) continue
    // Inert template, never insert book HTML, styles or external resources into the page.
    const t = document.createElement('template')
    t.innerHTML = strFromU8(raw)
    const doc = t.content
    const heading = doc.querySelector('h1,h2,h3,title')?.textContent?.trim()
    doc
      .querySelectorAll(
        'head,script,style,title,iframe,object,svg,link,noscript',
      )
      .forEach((n) => n.remove())
    doc
      .querySelectorAll(
        'p,div,section,article,br,h1,h2,h3,h4,h5,li,blockquote,tr',
      )
      .forEach((n) => n.after('\n'))
    const paras = (doc.textContent || '')
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .flatMap((s) => s.match(/[\s\S]{1,1200}/gu) || [])
    if (paras.length) {
      if (paras.length > 1 && paras[0] === heading) paras.shift()
      chapters.push({
        title: heading || '第 ' + (chapters.length + 1) + ' 节',
        paras,
      })
    }
  }
  if (!chapters.length)
    throw Error('未找到可读取的正文。暂不支持加密或纯图片 EPUB')
  return {
    id,
    title: meta('title') || name,
    author: meta('creator') || '佚名',
    format: 'EPUB',
    chapters,
  }
}
export async function storeBook(book: Book, file: Blob) {
  const { chapters, ...meta } = book
  const tx = (await db).transaction(['books', 'files', 'meta'], 'readwrite')
  await Promise.all([
    tx.objectStore('books').put(book, book.id),
    tx.objectStore('files').put(file, book.id),
    tx.objectStore('meta').put(meta, book.id),
    tx.done,
  ])
}
export function sampleEpub() {
  const titles = classics
    .map((c, i) => '<li><a href="c' + i + '.xhtml">' + c.title + '</a></li>')
    .join('')
  const page = (title: string, body: string) =>
    strToU8(
      '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="zh"><head><title>' +
        title +
        '</title></head><body>' +
        body +
        '</body></html>',
    )
  const zip = zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    ),
    'book.opf': strToU8(
      '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">ireader-classics-1</dc:identifier><dc:title>古文选读</dc:title><dc:creator>苏轼 · 张岱</dc:creator><dc:language>zh</dc:language><meta property="dcterms:modified">2026-12-18T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' +
        classics
          .map(
            (_, i) =>
              '<item id="c' +
              i +
              '" href="c' +
              i +
              '.xhtml" media-type="application/xhtml+xml"/>',
          )
          .join('') +
        '</manifest><spine>' +
        classics.map((_, i) => '<itemref idref="c' + i + '"/>').join('') +
        '</spine></package>',
    ),
    'nav.xhtml': page(
      '目录',
      '<nav epub:type="toc"><ol>' + titles + '</ol></nav>',
    ),
    ...Object.fromEntries(
      classics.map((c, i) => [
        'c' + i + '.xhtml',
        page(
          c.title,
          '<h1>' +
            c.title +
            '</h1>' +
            c.paras.map((p) => '<p>' + p + '</p>').join(''),
        ),
      ]),
    ),
  })
  return new Blob([new Uint8Array(zip)], { type: 'application/epub+zip' })
}
