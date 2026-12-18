import { unzipSync } from 'fflate'
import type { Book, RecordItem } from './books'

export const maxBytes = 64 * 1024 ** 2
export type Edition = { name: string; size: number; extract: () => File }
const utf8 = new TextDecoder('utf-8', { fatal: true })
function filenameDecoder(bytes: Uint8Array) {
  try {
    return utf8.decode(bytes)
  } catch {
    return new TextDecoder('gb18030').decode(bytes)
  }
}
function scan(bytes: Uint8Array, filter: Parameters<typeof unzipSync>[1]) {
  try {
    return unzipSync(bytes, { ...filter, filenameDecoder })
  } catch {
    throw Error(
      '无法打开 ZIP，请确认下载完整且没有加密。也可以直接导入解压后的 EPUB。',
    )
  }
}

export async function editions(file: File): Promise<Edition[]> {
  if (file.size > maxBytes) throw Error('请选择不超过 64 MB 的文件')
  const single = [{ name: file.name, size: file.size, extract: () => file }]
  if (/\.txt$/i.test(file.name)) return single
  const sig = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  if (sig[0] !== 80 || sig[1] !== 75)
    throw Error('请选择有效的 ZIP、EPUB 或 TXT 文件')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const names = new Map<string, number>()
  let epub = false,
    count = 0
  // Read the central directory only. Never unpack the whole archive or write paths to disk.
  scan(bytes, {
    filter(f) {
      if (++count > 15000) throw Error()
      if (f.name === 'META-INF/container.xml') epub = true
      const parts = f.name.split(/[\\/]/)
      const name = parts.at(-1)!
      if (
        parts.some((p) => p.startsWith('.') || p === '__MACOSX') ||
        !f.originalSize
      )
        return false
      if (!/\.(epub|txt)$/i.test(name)) return false
      if (
        /^(?:免责声明|版权声明|使用说明|下载说明|解压密码|必读|read[ _-]?me|license|说明文档|请先阅读|网址|广告|声明|书籍简介|目录|说明).*\.txt$/i.test(
          name,
        )
      )
        return false
      if (names.has(f.name)) throw Error()
      names.set(
        f.name,
        Math.max(f.originalSize, f.compression === 0 ? f.size : 0),
      )
      return false
    },
  })
  if (epub) return single
  const all = [...names.keys()]
  const epubs = all.filter((name) => /\.epub$/i.test(name))
  if (!all.length)
    throw Error(
      'ZIP 里没有可读的 EPUB 或 TXT。暂不支持仅含 MOBI、AZW3 或 PDF 的压缩包。',
    )
  return (epubs.length ? epubs : all).map((name) => ({
    name,
    size: names.get(name)!,
    extract() {
      if (names.get(name)! > maxBytes) throw Error('压缩包中的电子书超过 64 MB')
      const data = scan(bytes, { filter: (f) => f.name === name })[name]
      if (!data?.length || data.length !== names.get(name))
        throw Error('解压失败，请检查压缩包是否完整')
      return new File([new Uint8Array(data)], name.split(/[\\/]/).pop()!)
    },
  }))
}

// Only replace promotional suffixes and missing metadata on an unambiguous match.
export function enrich(
  book: Book,
  filename: string,
  source: RecordItem[],
  selected?: RecordItem,
) {
  const hint = filename
    .replace(/\.(zip|epub|txt)$/i, '')
    .replace(/ \(\d+\)$/, '')
    .replace(/^\d+-/, '')
  const match = (b: RecordItem) =>
    book.title === b.title ||
    book.title.startsWith(b.title + '（') ||
    book.title.startsWith(b.title + '(')
  const candidates = source.filter((b) => b.title === hint && match(b))
  const item =
    selected && match(selected)
      ? selected
      : candidates.length === 1
        ? candidates[0]
        : undefined
  if (!item) return book
  return {
    ...book,
    title: item.title,
    author: /^(?:未知|佚名|本地导入|unknown)$/i.test(book.author)
      ? item.author
      : book.author,
  }
}
