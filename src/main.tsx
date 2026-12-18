import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type CSSProperties,
} from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Settings2,
  PanelRight,
  List,
  Maximize,
  Minimize,
  ChevronDown,
  CornerUpLeft,
  PenLine,
  ChevronLeft,
  ChevronRight,
  Plus,
  Bookmark,
  BookmarkCheck,
  ArrowUp,
  Square,
  X,
  Trash2,
  Check,
  Quote,
  Highlighter,
  Undo2,
} from 'lucide-react'
import { starter, db, type Book } from './books'
import {
  answer,
  scopes,
  initialConfig,
  validURL,
  type Config,
  type Turn,
  type Location,
  type Ref,
} from './assistant'
import { Library } from './Library'
import { Landscape } from './Landscape'
import './style.css'

type Saved = { history: Turn[]; notes: Turn[]; marks: Ref[] }
type Panel = '书库' | '书架' | '设置' | '目录' | '排版' | '写笔记' | ''
const defaults = { size: 21, width: 37, theme: '米白', open: true }
const initial: Saved = { history: [], notes: [], marks: [] }
const atKey = (id: string) => 'pos:' + id
async function restore(book: Book) {
  const state: Saved = (await (await db).get('state', book.id)) || initial
  const pos = JSON.parse(localStorage.getItem(atKey(book.id)) || 'null') || {
    c: 0,
    p: book.id === 'classic' ? 1 : 0,
    scroll: 0,
  }
  return { book, state, pos }
}
type Session = Awaited<ReturnType<typeof restore>>
function App({ first }: { first: Session }) {
  const [session, start] = useState(first),
    [panel, show] = useState<Panel>(''),
    [config, setConfig] = useState<Config>({
      ...initialConfig,
      ...JSON.parse(localStorage.ai || '{}'),
    })
  const [prefs, preferences] = useState({
    ...defaults,
    ...JSON.parse(localStorage.prefs || '{}'),
  } as typeof defaults)
  function setPrefs(v: Partial<typeof defaults>) {
    const next = { ...prefs, ...v }
    preferences(next)
    localStorage.prefs = JSON.stringify(next)
  }
  async function open(book: Book) {
    if (book.id !== session.book.id) {
      start(await restore(book))
      localStorage.last = book.id
    }
    show('')
  }
  const [dragging, drag] = useState(false),
    [dropped, drop] = useState<File>()
  const library = panel === '书库' || panel === '书架'
  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          drag(true)
          e.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          drag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        drag(false)
        const file = e.dataTransfer.files.item(0)
        if (!file) return
        drop(file)
        if (!library) show('书库')
      }}
      data-theme={prefs.theme}
      style={
        {
          '--side': prefs.width + '%',
          '--font': prefs.size + 'px',
        } as CSSProperties
      }
    >
      {dragging && (
        <div className="fileHover">
          <div>
            <BookOpen />
            松开即可导入 ZIP、EPUB 或 TXT
          </div>
        </div>
      )}
      <Reader
        key={session.book.id}
        session={session}
        {...{ panel, show, prefs, setPrefs, config, setConfig }}
      />
      {library && (
        <Library
          key={panel}
          shelf={panel === '书架'}
          onOpen={open}
          dropped={dropped}
          clearDrop={() => drop(undefined)}
          close={() => show('')}
        />
      )}
    </div>
  )
}

function Reader({
  session,
  panel,
  show,
  prefs,
  setPrefs,
  config,
  setConfig,
}: {
  session: Session
  panel: Panel
  show: (s: Panel) => void
  prefs: typeof defaults
  setPrefs: (p: Partial<typeof defaults>) => void
  config: Config
  setConfig: (c: Config) => void
}) {
  const { book, pos, state } = session
  const [focus, setFocus] = useState(false)
  const split = prefs.open && !focus
  // Keep the first visible paragraph in place when the columns reflow.
  const anchor = useRef<{ p: number; offset: number } | null>(null)
  function saveAnchor() {
    const el = reading.current!
    const y = el.getBoundingClientRect().top
    const a = Array.from(el.querySelectorAll('article p')).find(
      (n) => n.getBoundingClientRect().bottom > y,
    )
    anchor.current = null
    if (a && el.scrollTop > 0)
      anchor.current = {
        p: Number(a.getAttribute('data-p')),
        offset: a.getBoundingClientRect().top - y,
      }
  }
  function changeFocus(next: boolean) {
    saveAnchor()
    setFocus(next)
    tool(false)
  }
  const [at, locate] = useState<Location>({ c: pos.c, p: pos.p }),
    [selection, select] = useState(''),
    [tools, tool] = useState(false)
  const [saved, save] = useState<Saved>(state),
    [tab, view] = useState('伴读'),
    [scope, range] = useState(0),
    [draft, write] = useState(''),
    [pending, setPending] = useState(''),
    [live, stream] = useState(''),
    [error, fail] = useState('')
  const [previous, back] = useState<Location & { scroll?: number }>(),
    [flash, light] = useState(-1),
    [notice, tell] = useState('')
  const reading = useRef<HTMLDivElement>(null),
    messages = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    controller = useRef<AbortController | null>(null)
  useLayoutEffect(() => {
    const el = reading.current!
    const a = anchor.current
    if (!a) return
    const target = el.querySelectorAll('article p')[a.p]
    if (target)
      el.scrollTop +=
        target.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        a.offset
    anchor.current = null
  }, [focus, split])
  const queued = useRef<number | null>(pos.scroll),
    timer = useRef<number>(0),
    savedRef = useRef(state)
  const chapter = book.chapters[at.c],
    para = chapter.paras[at.p],
    quote = selection || para
  const ref = { ...at, text: quote },
    here = (r: Location) => r.c === at.c && r.p === at.p
  const marked = saved.marks.some(here)
  const preview: Turn | undefined =
    chapter.comments && !selection
      ? {
          id: 'preview-' + at.c + '-' + at.p,
          source: '内置解读',
          question: chapter.comments[at.p][0],
          answer: chapter.comments[at.p][1],
          quote: para,
          refs: [{ ...at, text: para }],
        }
      : undefined
  function persist(change: Partial<Saved>) {
    const data = { ...savedRef.current, ...change }
    savedRef.current = data
    save(data)
    db.then((d) => d.put('state', data, book.id)).catch(() =>
      fail('本机存储失败，请检查剩余空间'),
    )
  }
  function note(turn: Turn) {
    if (!saved.notes.some((n) => n.id === turn.id))
      persist({ notes: [turn, ...saved.notes] })
  }
  function bookmark() {
    persist({
      marks: marked
        ? saved.marks.filter((m) => !here(m))
        : [ref, ...saved.marks],
    })
    tool(false)
  }
  function toggle(open: boolean, next = '伴读') {
    if (open && focus) changeFocus(false)
    else if (open !== split) saveAnchor()
    setPrefs({ open })
    view(next)
    tool(false)
  }
  function jump(r: Location & { scroll?: number }, remember = false) {
    if (remember) back({ ...at, scroll: reading.current?.scrollTop })
    queued.current = r.scroll ?? (r.p === 0 ? 0 : null)
    locate({ c: r.c, p: r.p })
    select('')
    tool(false)
    show('')
    if (remember) {
      light(r.p)
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => light(-1), 1800)
    }
    if (innerWidth < 730 && remember) setPrefs({ open: false })
  }
  function storePosition() {
    const scroll = reading.current?.scrollTop || 0
    localStorage.setItem(atKey(book.id), JSON.stringify({ ...at, scroll }))
  }
  useLayoutEffect(() => {
    const el = reading.current!
    if (queued.current !== null) el.scrollTop = queued.current
    else
      el.querySelectorAll('article p')[at.p]?.scrollIntoView({
        block: 'nearest',
      })
    queued.current = null
    storePosition()
  }, [at])
  useEffect(
    () => () => {
      controller.current?.abort()
      clearTimeout(timer.current)
    },
    [],
  )
  useEffect(() => {
    if (messages.current)
      messages.current.scrollTop =
        tab === '伴读' && (pending || saved.history.length)
          ? messages.current.scrollHeight
          : 0
  }, [saved.history, pending, live, tab, split])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (panel) show('')
        else if (tools) tool(false)
        else if (focus) changeFocus(false)
      }
      if (focus && !panel && !tools && !e.altKey && !e.metaKey && !e.ctrlKey) {
        if (e.key === 'ArrowRight' && at.c < book.chapters.length - 1)
          jump({ c: at.c + 1, p: 0 })
        if (e.key === 'ArrowLeft' && at.c > 0) jump({ c: at.c - 1, p: 0 })
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function pick() {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount) return
    const node = sel.getRangeAt(0).startContainer
    const p = (node instanceof Element ? node : node.parentElement)?.closest(
      'p',
    )
    if (
      !p ||
      !reading.current?.contains(p) ||
      !reading.current.contains(sel.focusNode)
    )
      return
    const text = sel.toString().trim().slice(0, 3000)
    if (text) {
      locate({ ...at, p: Number(p.dataset.p) })
      select(text)
      tool(true)
      range(0)
    }
  }
  async function ask(q: string, s = scope) {
    q = q.trim()
    if (!q || controller.current) return
    const abort = new AbortController()
    controller.current = abort
    setPending(q)
    stream('')
    fail('')
    write('')
    tool(false)
    toggle(true)
    const timeout = setTimeout(() => abort.abort('timeout'), 90000)
    try {
      const turn = await answer(
        book,
        at,
        s,
        q,
        selection,
        config,
        saved.history,
        abort.signal,
        stream,
      )
      if (!abort.signal.aborted)
        persist({ history: [...savedRef.current.history, turn] })
    } catch (e) {
      if (abort.signal.reason === 'timeout') fail('请求超时，请重试')
      else if (!abort.signal.aborted)
        fail(
          (e instanceof Error ? e.message : '请求失败') +
            '。请检查模型设置与跨域访问权限。',
        )
      write(q)
    } finally {
      clearTimeout(timeout)
      controller.current = null
      setPending('')
      stream('')
    }
  }
  const modal = ['设置', '目录', '排版', '写笔记'].includes(panel)
  const thread = saved.history.length
    ? saved.history
    : preview && !pending
      ? [preview]
      : []
  return (
    <>
      <main className={focus ? 'focus' : split ? 'split' : ''}>
        <section className="reader">
          {focus ? (
            <button
              className="leave"
              aria-label="退出专注阅读"
              title="退出专注阅读 (Esc)"
              onClick={() => changeFocus(false)}
            >
              <Minimize />
            </button>
          ) : (
            <header className="toolbar row">
              <div className="brand">
                <i>i</i>Reader
              </div>
              <nav className="row">
                <button onClick={() => show('书库')}>书库</button>
                <button onClick={() => show('书架')}>书架</button>
              </nav>
              <div className="row push readerActions">
                <button
                  title="目录"
                  aria-label="目录"
                  onClick={() => show('目录')}
                >
                  <List />
                </button>
                <button
                  title="调整排版"
                  className="type"
                  aria-label="调整排版"
                  onClick={() => show('排版')}
                >
                  Aa
                </button>
                <button
                  title={marked ? '取消书签' : '保存书签'}
                  aria-label="保存书签"
                  aria-pressed={marked}
                  className={marked ? 'accent' : ''}
                  onClick={bookmark}
                >
                  {marked ? <BookmarkCheck /> : <Bookmark />}
                </button>
                <button
                  title="专注阅读"
                  aria-label="专注阅读"
                  onClick={() => changeFocus(true)}
                >
                  <Maximize />
                </button>
                {!split && (
                  <button
                    aria-label="AI 伴读"
                    className="reopen"
                    onClick={() => toggle(true)}
                  >
                    <PanelRight />
                    <span>伴读</span>
                  </button>
                )}
              </div>
            </header>
          )}
          <div
            className="pages scroll"
            ref={reading}
            onScroll={storePosition}
            onMouseUp={pick}
            onTouchEnd={() => setTimeout(pick, 250)}
          >
            <article>
              <div
                className={
                  'chapterHead' + (chapter.comments ? ' illustrated' : '')
                }
              >
                <div className="headingText">
                  <button
                    className="folio"
                    onClick={() => show('目录')}
                    title="打开目录"
                  >
                    <span className="booktitle">{book.title}</span>
                    <span className="rule" />
                    <i>{String(at.c + 1).padStart(2, '0')}</i>
                  </button>
                  <h1>{chapter.title}</h1>
                  <div className="author">{chapter.author || book.author}</div>
                </div>
                {chapter.comments && <Landscape snow={at.c === 1} />}
              </div>
              {chapter.paras.map((text, p) => (
                <p
                  key={p}
                  data-p={p}
                  className={flash === p ? 'flash' : ''}
                  onClick={() => {
                    if (window.getSelection()?.isCollapsed !== false) {
                      locate({ ...at, p })
                      select('')
                      tool(true)
                      range(0)
                    }
                  }}
                >
                  <span
                    className={
                      (at.p === p && split ? 'chosen ' : '') +
                      (saved.marks.some((r) => r.c === at.c && r.p === p)
                        ? 'marked'
                        : '')
                    }
                  >
                    {text}
                  </span>
                </p>
              ))}
            </article>
          </div>
          {tools && (
            <div className="floating row">
              <button
                onClick={() => {
                  toggle(true)
                  setTimeout(() => input.current?.focus(), 80)
                }}
              >
                <PenLine />问 AI
              </button>
              <button onClick={() => ask('解释这段', 0)}>解释</button>
              <button onClick={bookmark}>
                <Highlighter />
                {marked ? '取消' : '划线'}
              </button>
              <button onClick={() => show('写笔记')}>笔记</button>
              <button aria-label="关闭操作" onClick={() => tool(false)}>
                <X />
              </button>
            </div>
          )}
          <footer className="row">
            <button
              disabled={!at.c}
              onClick={() => jump({ c: at.c - 1, p: 0 })}
            >
              <ChevronLeft />
              上一{chapter.comments ? '篇' : '章'}
            </button>
            {previous && !focus ? (
              <button
                className="jumpBack"
                onClick={() => {
                  jump(previous)
                  back(undefined)
                }}
              >
                <Undo2 />
                返回原处
              </button>
            ) : (
              <button
                className="position"
                onClick={() => show('目录')}
                aria-label="章节进度"
              >
                <i>{String(at.c + 1).padStart(2, '0')}</i>
                <span>
                  <b
                    style={{
                      width: ((at.c + 1) / book.chapters.length) * 100 + '%',
                    }}
                  />
                </span>
                <i>{String(book.chapters.length).padStart(2, '0')}</i>
              </button>
            )}
            <button
              disabled={at.c === book.chapters.length - 1}
              onClick={() => jump({ c: at.c + 1, p: 0 })}
            >
              下一{chapter.comments ? '篇' : '章'}
              <ChevronRight />
            </button>
          </footer>
        </section>
        {split && (
          <>
            <div
              role="separator"
              aria-label="调整分屏"
              aria-orientation="vertical"
              className="divider"
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  setPrefs({
                    width: Math.min(
                      52,
                      Math.max(
                        29,
                        Math.round(100 - (e.clientX / innerWidth) * 100),
                      ),
                    ),
                  })
              }}
            />
            <aside>
              <div className="row tabs">
                <button
                  className={tab === '伴读' ? 'selected' : ''}
                  onClick={() => view('伴读')}
                >
                  伴读
                </button>
                <button
                  className={tab === '笔记' ? 'selected' : ''}
                  onClick={() => view('笔记')}
                >
                  笔记 {saved.notes.length + saved.marks.length || ''}
                </button>
                <button
                  className="push settings"
                  aria-label="模型设置"
                  title="模型设置"
                  onClick={() => {
                    tell('')
                    show('设置')
                  }}
                >
                  <Settings2 />
                </button>
                <button
                  aria-label="收起伴读"
                  title="收起伴读"
                  onClick={() => toggle(false)}
                >
                  <X />
                </button>
              </div>
              {tab === '伴读' ? (
                <>
                  <div
                    className="thread scroll"
                    ref={messages}
                    aria-live="polite"
                  >
                    {!thread.length && !pending && (
                      <div className="empty">
                        <div className="ornament" aria-hidden="true">
                          “
                        </div>
                        <h2>
                          {selection
                            ? '读到这里，有什么想法？'
                            : '从一句话开始'}
                        </h2>
                        <p>
                          {selection
                            ? '已选好原文，可以在下方提问。'
                            : '选中文字，或点一下想讨论的段落。'}
                        </p>
                        {!config.model && (
                          <button
                            className="active"
                            onClick={() => show('设置')}
                          >
                            连接 AI 模型
                          </button>
                        )}
                      </div>
                    )}
                    {thread.map((t) => (
                      <section className="turn" key={t.id}>
                        <h2 className="question">{t.question}</h2>
                        <blockquote>{t.quote}</blockquote>
                        <div className="byline">
                          <span />
                          {t.source}
                        </div>
                        <div className="response">{t.answer}</div>
                        <div className="row actions">
                          {t.refs.map((r, i) => (
                            <button key={i} onClick={() => jump(r, true)}>
                              <CornerUpLeft />
                              {t.refs.length > 1 || 'label' in r
                                ? '[' + ('label' in r ? r.label : i + 1) + '] '
                                : ''}
                              原文 · 第 {r.p + 1} 段
                            </button>
                          ))}
                          <button onClick={() => note(t)}>
                            {saved.notes.some((n) => n.id === t.id) ? (
                              <>
                                <Check />
                                已保存
                              </>
                            ) : (
                              <>
                                <PenLine />
                                存入笔记
                              </>
                            )}
                          </button>
                        </div>
                      </section>
                    ))}
                    {pending && (
                      <section className="turn">
                        <div className="question">{pending}</div>
                        <div className="response">
                          {live || '正在阅读相关段落…'}
                        </div>
                      </section>
                    )}
                    {error && <p role="alert">{error}</p>}
                  </div>
                  <div className="compose">
                    <div className="row prompts">
                      {['解释这段', '换个角度读', '总结本章'].map((q, i) => (
                        <button
                          key={q}
                          disabled={!!pending}
                          onClick={() => ask(q, i === 2 ? 1 : 0)}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                    <div className="field">
                      {selection && (
                        <div className="row quote">
                          <Quote />
                          <span>{selection}</span>
                          <button
                            aria-label="取消选段"
                            onClick={() => select('')}
                          >
                            <X />
                          </button>
                        </div>
                      )}
                      <textarea
                        ref={input}
                        rows={2}
                        maxLength={3000}
                        aria-label="向伴读提问"
                        placeholder="写下你的问题…"
                        value={draft}
                        onChange={(e) => write(e.target.value)}
                        onKeyDown={(e) => {
                          if (
                            e.key === 'Enter' &&
                            !e.shiftKey &&
                            !e.nativeEvent.isComposing
                          ) {
                            e.preventDefault()
                            ask(draft)
                          }
                        }}
                      />
                      <div className="row">
                        <label className="scope">
                          <select
                            aria-label="上下文"
                            value={scope}
                            onChange={(e) => range(+e.target.value)}
                          >
                            {scopes.map((s, i) => (
                              <option key={s} value={i}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <ChevronDown />
                        </label>
                        <small>
                          {scope === 0 ? '第 ' + (at.p + 1) + ' 段' : ''}
                        </small>
                        <button
                          className="primary push send"
                          aria-label={pending ? '停止' : '发送问题'}
                          onClick={() =>
                            pending ? controller.current?.abort() : ask(draft)
                          }
                        >
                          {pending ? <Square /> : <ArrowUp />}
                        </button>
                      </div>
                    </div>
                    <button
                      className="model"
                      onClick={() => {
                        tell('')
                        show('设置')
                      }}
                    >
                      {config.model || '本地检索 · 连接模型'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="thread scroll">
                  <button className="active" onClick={() => show('写笔记')}>
                    <Plus />
                    为当前段落写笔记
                  </button>
                  {saved.notes.map((n) => (
                    <div className="note" key={n.id}>
                      <blockquote>{n.quote}</blockquote>
                      <strong>{n.question}</strong>
                      <div className="response">{n.answer}</div>
                      <div className="row">
                        <button onClick={() => jump(n.refs[0], true)}>
                          <CornerUpLeft />
                          回到原文
                        </button>
                        <button
                          className="push"
                          aria-label="删除笔记"
                          onClick={() =>
                            persist({
                              notes: saved.notes.filter((t) => t.id !== n.id),
                            })
                          }
                        >
                          <Trash2 />
                        </button>
                      </div>
                    </div>
                  ))}
                  {saved.marks.map((r) => (
                    <div className="note" key={r.c + '-' + r.p}>
                      <blockquote>{r.text}</blockquote>
                      <div className="row">
                        <button onClick={() => jump(r, true)}>
                          <Bookmark />第 {r.c + 1} 章 · 第 {r.p + 1} 段
                        </button>
                        <button
                          className="push"
                          aria-label="删除划线"
                          onClick={() =>
                            persist({
                              marks: saved.marks.filter((t) => t !== r),
                            })
                          }
                        >
                          <Trash2 />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </aside>
          </>
        )}
      </main>
      {modal && (
        <div className="veil" onClick={() => show('')}>
          <div
            className="modal scroll"
            role="dialog"
            aria-label={panel}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row">
              <h2>{panel === '设置' ? '模型设置' : panel}</h2>
              <button
                aria-label="关闭"
                className="push"
                onClick={() => show('')}
              >
                <X />
              </button>
            </div>
            {panel === '设置' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const d = new FormData(e.currentTarget)
                  try {
                    const url = validURL(String(d.get('url'))),
                      model = String(d.get('model')).trim(),
                      key = String(d.get('key')).trim()
                    setConfig({ url, model, key })
                    localStorage.ai = JSON.stringify({ url, model })
                    show('')
                    toggle(true)
                    tell('')
                  } catch {
                    tell('请填写 HTTPS 地址或本机服务地址')
                  }
                }}
              >
                <p>
                  使用兼容 OpenAI 的 Chat Completions
                  接口。提问时将相关原文与近期相关对话发给指定服务。请只使用可信地址。
                </p>
                <label>
                  接口根地址
                  <input
                    name="url"
                    type="url"
                    required
                    defaultValue={config.url}
                    onChange={(e) => {
                      const f = e.currentTarget.form!
                      ;(f.elements.namedItem('key') as HTMLInputElement).value =
                        ''
                    }}
                  />
                </label>
                <label>
                  模型名称
                  <input
                    name="model"
                    placeholder="留空使用本地原文检索"
                    defaultValue={config.model}
                  />
                </label>
                <label>
                  API Key · 仅保存在本次会话
                  <input
                    type="password"
                    name="key"
                    autoComplete="off"
                    defaultValue={config.key}
                    placeholder="本机服务可留空"
                  />
                </label>
                <p>
                  本地模型可填写
                  http://localhost:11434/v1。浏览器端需要接口允许跨域访问。
                </p>
                {notice && <p role="alert">{notice}</p>}
                <button className="primary">保存设置</button>
              </form>
            )}
            {panel === '目录' &&
              book.chapters.map((ch, c) => (
                <button
                  key={c}
                  className={'chapter ' + (c === at.c ? 'active' : '')}
                  onClick={() => jump({ c, p: 0 })}
                >
                  {c + 1}. {ch.title}
                </button>
              ))}
            {panel === '排版' && (
              <>
                <label>
                  字号　{prefs.size} px
                  <input
                    type="range"
                    min={16}
                    max={30}
                    value={prefs.size}
                    onChange={(e) => setPrefs({ size: +e.target.value })}
                  />
                </label>
                <label className="panelWidth">
                  伴读区宽度　{prefs.width}%
                  <input
                    type="range"
                    min={29}
                    max={52}
                    value={prefs.width}
                    onChange={(e) => setPrefs({ width: +e.target.value })}
                  />
                </label>
                <div className="row swatches">
                  {['米白', '纸白', '护眼', '夜间'].map((theme) => (
                    <button
                      aria-pressed={prefs.theme === theme}
                      onClick={() => setPrefs({ theme })}
                      key={theme}
                    >
                      <span data-paper={theme} />
                      {theme}
                    </button>
                  ))}
                </div>
              </>
            )}
            {panel === '写笔记' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const text = String(
                    new FormData(e.currentTarget).get('note'),
                  ).trim()
                  if (text) {
                    note({
                      question: chapter.title,
                      quote,
                      answer: text,
                      refs: [ref],
                      id: crypto.randomUUID(),
                      source: '我',
                    })
                    toggle(true, '笔记')
                    show('')
                  }
                }}
              >
                <blockquote>{quote}</blockquote>
                <textarea
                  name="note"
                  autoFocus
                  required
                  placeholder="写下你的想法…"
                  rows={5}
                />
                <button className="primary">保存笔记</button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  )
}
async function init() {
  const id = localStorage.last
  const book =
    id && id !== starter.id ? await (await db).get('books', id) : starter
  createRoot(document.getElementById('root')!).render(
    <App first={await restore(book || starter)} />,
  )
}
init().catch(() => {
  document.getElementById('root')!.textContent =
    '无法打开本机书架。请允许此应用使用本地存储后重试。'
})
