import { useEffect, useState, useMemo, useRef } from 'react'
import {
  ArrowUpRight,
  ArrowLeft,
  BookOpen,
  Download,
  Search,
  Upload,
  X,
  ChevronLeft,
  ChevronRight,
  Link2,
  Plus,
  Check,
} from 'lucide-react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import {
  db,
  readBook,
  sampleEpub,
  starter,
  storeBook,
  type Book,
  type Meta,
  type RecordItem,
} from './books'
import { editions, enrich, maxBytes, type Edition } from './archive'
import { DownloadDialog } from './DownloadDialog'
import { validURL } from './assistant'

export function Library({
  shelf,
  onOpen,
  close,
  dropped,
  clearDrop,
}: {
  dropped?: File
  clearDrop: () => void
  shelf: boolean
  onOpen: (b: Book) => void
  close: () => void
}) {
  const [catalog, setCatalog] = useState<RecordItem[]>([]),
    [locals, setLocals] = useState<Meta[]>([starter])
  const [query, search] = useState(''),
    [tag, filter] = useState(''),
    [page, go] = useState(0),
    [error, warn] = useState(''),
    [loading, busy] = useState(false)
  const [want, setWant] = useState<RecordItem[]>(() =>
    JSON.parse(localStorage.want || '[]'),
  )
  const [url, setURL] = useState(''),
    [showLink, toggle] = useState(false),
    [selected, select] = useState<RecordItem>()
  const [options, setOptions] = useState<Edition[]>([])
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    db.then((d) => d.getAll('meta')).then((list) =>
      setLocals([starter, ...list.reverse()]),
    )
    if (!shelf)
      fetch('/catalog/books.json')
        .then((res) => res.json())
        .then(setCatalog)
        .catch(() =>
          warn('书目尚未同步，请运行 npm run catalog 后重新打开书库。'),
        )
  }, [shelf])
  const source = shelf ? want : catalog
  const tags = useMemo(() => {
    const count = new Map<string, number>()
    source.forEach((b) =>
      b.tags.forEach((t) => count.set(t, (count.get(t) || 0) + 1)),
    )
    return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)!)
  }, [source])
  const terms = query.trim().toLowerCase().split(/\s+/)
  const results = source.filter(
    (b) =>
      (!tag || b.tags.includes(tag)) &&
      terms.every((w) =>
        (b.title + ' ' + b.author + ' ' + b.tags.join(' '))
          .toLowerCase()
          .includes(w),
      ),
  )
  async function capture(job: () => Promise<void>) {
    try {
      busy(true)
      warn('')
      await job()
    } catch (e) {
      warn(
        e instanceof Error
          ? e.message
          : typeof e === 'string'
            ? e
            : '操作失败，请检查文件或网络',
      )
    } finally {
      busy(false)
    }
  }
  async function importOne(edition: Edition, name: string) {
    const file = edition.extract()
    const parsed = await readBook(file)
    const list = catalog.length
      ? catalog
      : await fetch('/catalog/books.json')
          .then((r) => r.json())
          .catch(() => [])
    const book = enrich(parsed, name, list, selected)
    await storeBook(book, file)
    await onOpen(book)
  }
  async function load(file: File) {
    setOptions([])
    const choices = await editions(file)
    if (choices.length > 1) {
      setOptions(choices)
      return
    }
    await importOne(choices[0], file.name)
  }
  useEffect(() => {
    if (!dropped) return
    clearDrop()
    if (!loading) capture(() => load(dropped))
  }, [dropped])
  const localFor = (b: RecordItem) =>
    locals.find((m) => m.title === b.title && m.author === b.author)
  function inspect(b: RecordItem) {
    warn('')
    const local = localFor(b)
    if (local)
      capture(async () => onOpen(await (await db).get('books', local.id)))
    else select(b)
  }
  async function download() {
    const addr = new URL(url)
    if (addr.username || addr.password) throw Error('地址中不能包含账号或密码')
    validURL(addr.origin)
    const res = await fetch(addr, {
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(90000),
    })
    if (!res.ok || res.headers.get('content-type')?.includes('text/html'))
      throw Error('此链接没有返回电子书文件，请选择 ZIP、EPUB 或 TXT 直链')
    if (Number(res.headers.get('content-length')) > maxBytes)
      throw Error('文件超过 64 MB')
    const reader = res.body?.getReader()
    if (!reader) throw Error('未收到文件')
    const chunks: BlobPart[] = []
    let size = 0
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        throw Error('文件超过 64 MB')
      }
      chunks.push(new Uint8Array(value))
    }
    const file = new File(
      chunks,
      decodeURIComponent(addr.pathname.split('/').pop() || '书籍.epub'),
    )
    await load(file)
  }
  async function save(b: Meta) {
    const blob =
      b.id === 'classic' ? sampleEpub() : await (await db).get('files', b.id)
    const name = b.title + '.' + b.format.toLowerCase()
    if (isTauri()) {
      const dest = await invoke<string>('export_book', {
        name,
        data: Array.from(new Uint8Array(await blob.arrayBuffer())),
      })
      warn('已保存到 ' + dest)
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
  }
  function collect(b: RecordItem) {
    const next = want.some((v) => v.title === b.title && v.url === b.url)
      ? want.filter((v) => v.title !== b.title || v.url !== b.url)
      : [b, ...want]
    setWant(next)
    localStorage.want = JSON.stringify(next)
    go(0)
  }
  return (
    <div className="library scroll">
      <div className="wrap">
        <div className="row libnav">
          <div className="brand">
            <i>i</i>Reader
          </div>
          <button className="push" aria-label="返回阅读" onClick={close}>
            <ArrowLeft />
            返回阅读
          </button>
        </div>
        <div className="row libhead">
          <div>
            <h1>{shelf ? '我的书架' : '探索书库'}</h1>
          </div>
          <div className="row">
            <button onClick={() => toggle(!showLink)}>
              <Link2 />
              直链下载
            </button>
            <button
              className="primary"
              title="导入 ZIP、EPUB 或 TXT"
              onClick={() => input.current?.click()}
            >
              <Upload />
              导入书籍
            </button>
          </div>
        </div>
        <input
          hidden
          type="file"
          accept=".epub,.txt,.zip"
          ref={input}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) capture(() => load(f))
            e.target.value = ''
          }}
        />
        {showLink && (
          <form
            className="row search"
            onSubmit={(e) => {
              e.preventDefault()
              capture(download)
            }}
          >
            <Link2 />
            <input
              type="url"
              required
              placeholder="可跨域下载的 ZIP / EPUB / TXT 文件地址"
              value={url}
              onChange={(e) => setURL(e.target.value)}
            />
            <button className="primary" disabled={loading}>
              下载到书架
            </button>
          </form>
        )}
        {loading && <p>正在处理书籍…</p>}
        {error && !selected && !options.length && (
          <p role="status" className="notice">
            {error}
          </p>
        )}
        <div className="row search">
          <Search />
          <input
            aria-label="搜索书籍"
            placeholder="搜索书名、作者或分类"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              go(0)
            }}
          />
          {query && (
            <button
              onClick={() => {
                search('')
                go(0)
              }}
              aria-label="清空"
            >
              <X />
            </button>
          )}
        </div>
        {!tag && (
          <div className="grid">
            {locals
              .filter((b) =>
                terms.every((w) =>
                  (b.title + ' ' + b.author).toLowerCase().includes(w),
                ),
              )
              .map((b) => (
                <div className="local row" key={b.id}>
                  <button
                    className="read"
                    onClick={() =>
                      capture(async () =>
                        onOpen(
                          b.id === 'classic'
                            ? starter
                            : await (await db).get('books', b.id),
                        ),
                      )
                    }
                  >
                    <span className="cover" aria-hidden="true">
                      <span>{b.title.slice(0, 8)}</span>
                    </span>
                    <span>
                      <strong>{b.title}</strong>
                      <small>
                        {b.author} · {b.format}
                      </small>
                      <em>
                        打开阅读 <ArrowUpRight />
                      </em>
                    </span>
                  </button>
                  <button
                    aria-label={'导出 ' + b.title}
                    title="下载文件"
                    onClick={() => capture(() => save(b))}
                  >
                    <Download />
                  </button>
                </div>
              ))}
          </div>
        )}
        <div className="row filters">
          <strong>
            {shelf ? '想读' : '全部书目'}{' '}
            <i>{results.length.toLocaleString()}</i>
          </strong>
          {['', ...tags.slice(0, 7)].map((t) => (
            <button
              key={t}
              className={tag === t ? 'active' : ''}
              onClick={() => {
                filter(t)
                go(0)
              }}
            >
              {t || '全部'}
            </button>
          ))}
          <select
            aria-label="更多分类"
            value={tag}
            onChange={(e) => {
              filter(e.target.value)
              go(0)
            }}
          >
            <option value="">更多分类</option>
            {tags.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        {results.slice(page * 24, page * 24 + 24).map((b, i) => (
          <div className="listing row" key={i}>
            <button className="entry" onClick={() => inspect(b)}>
              <i className="number" aria-hidden="true">
                {String(page * 24 + i + 1).padStart(2, '0')}
              </i>
              <span>
                <strong>{b.title}</strong>
                <small>
                  {b.author}　·　{b.tags.join(' / ')}
                </small>
              </span>
            </button>
            <button onClick={() => collect(b)}>
              {want.some((v) => v.title === b.title && v.url === b.url) ? (
                <>
                  <Check />
                  已想读
                </>
              ) : (
                <>
                  <Plus />
                  想读
                </>
              )}
            </button>
            <button className="accent" onClick={() => inspect(b)}>
              {localFor(b) ? (
                <>
                  打开阅读
                  <BookOpen />
                </>
              ) : (
                <>
                  {b.url ? '前往网盘' : '缺少链接'}
                  <ArrowUpRight />
                </>
              )}
            </button>
          </div>
        ))}
        {!results.length && (
          <p className="empty">
            {shelf
              ? '可以在书库中添加想读的书。'
              : catalog.length
                ? '没有匹配的书目'
                : '正在读取书目…'}
          </p>
        )}
        {results.length > 24 && (
          <div className="row pagination">
            <button
              aria-label="上一页"
              disabled={!page}
              onClick={() => go(page - 1)}
            >
              <ChevronLeft />
            </button>
            {page + 1} / {Math.ceil(results.length / 24)}
            <button
              aria-label="下一页"
              disabled={(page + 1) * 24 >= results.length}
              onClick={() => go(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      {options.length > 0 ? (
        <div
          className="veil"
          onClick={() => {
            setOptions([])
            warn('')
          }}
        >
          <div
            role="dialog"
            aria-label="选择书籍"
            className="modal transfer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row">
              <h2>选择要阅读的书</h2>
              <button
                aria-label="取消选择"
                className="push"
                onClick={() => {
                  setOptions([])
                  warn('')
                }}
              >
                <X />
              </button>
            </div>
            <p>压缩包中有 {options.length} 个可读文件</p>
            {options.map((item) => (
              <button
                key={item.name}
                className="edition"
                disabled={loading}
                onClick={() => capture(() => importOne(item, item.name))}
              >
                <BookOpen />
                <span>{item.name}</span>
                <small>{(item.size / 1024 / 1024).toFixed(2)} MB</small>
              </button>
            ))}
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
      ) : (
        selected && (
          <DownloadDialog
            book={selected}
            close={() => {
              select(undefined)
              warn('')
            }}
            choose={() => input.current?.click()}
            {...{ load, capture, error, loading }}
          />
        )
      )}
    </div>
  )
}
