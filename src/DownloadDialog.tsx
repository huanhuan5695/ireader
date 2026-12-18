import { useEffect, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  FileArchive,
  RefreshCw,
  X,
} from 'lucide-react'
import type { RecordItem } from './books'

export function DownloadDialog({
  book,
  close,
  choose,
  load,
  capture,
  error,
  loading,
}: {
  book: RecordItem
  close: () => void
  choose: () => void
  load: (file: File) => Promise<void>
  capture: (job: () => Promise<void>) => Promise<void>
  error: string
  loading: boolean
}) {
  const [waiting, wait] = useState(false),
    [matched, setMatch] = useState(''),
    [reason, setReason] = useState(''),
    [retry, refresh] = useState(0)
  useEffect(() => {
    if (!isTauri()) return
    let stopped = false,
      active = false
    async function check() {
      if (active || document.hidden) return
      active = true
      try {
        const name = await invoke<string | null>('find_download', {
          title: book.title,
        })
        if (!stopped) {
          setMatch(name || '')
          setReason('')
        }
      } catch {
        if (!stopped) {
          setReason('无法访问“下载”文件夹，可直接选择文件或拖入窗口。')
          setMatch('')
        }
      } finally {
        active = false
      }
    }
    check()
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    const id =
      waiting && !matched && !reason ? setInterval(check, 3000) : undefined
    return () => {
      stopped = true
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
      clearInterval(id)
    }
  }, [book.title, waiting, matched, reason, retry])
  async function openSource() {
    if (isTauri()) await invoke('open_source', { url: book.url })
    else window.open(book.url, '_blank', 'noopener,noreferrer')
    wait(true)
  }
  async function openDownload() {
    const data = await invoke<ArrayBuffer>('read_download', {
      title: book.title,
      name: matched,
    })
    await load(new File([data], matched))
  }
  return (
    <div className="veil" onClick={close}>
      <section
        className="modal transfer"
        role="dialog"
        aria-label="获取书籍"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row">
          <h2>{book.title}</h2>
          <button className="push" aria-label="关闭详情" onClick={close}>
            <X />
          </button>
        </div>
        <small>
          {book.author}　·　{book.tags.join(' / ')}
        </small>
        {matched ? (
          <div className="match">
            <div className="row">
              <CheckCircle2 />
              <strong>已在下载文件夹中找到</strong>
            </div>
            <p>{matched}</p>
            <button
              className="primary"
              disabled={loading}
              onClick={() => capture(openDownload)}
            >
              <BookOpen />
              导入并阅读
            </button>
          </div>
        ) : book.url ? (
          <div className="transferStep">
            <strong>
              {waiting ? '下载完成后，回到这里' : '从城通网盘获取'}
            </strong>
            <p>
              {isTauri() && !reason
                ? '在浏览器完成下载，iReader 会在本机“下载”文件夹中匹配同名文件。'
                : '在浏览器完成下载后，把 ZIP 拖回这里，无需解压。'}
            </p>
            <div className="row">
              <button
                className={waiting ? '' : 'primary'}
                disabled={loading}
                onClick={() => capture(openSource)}
              >
                {waiting ? '重新打开网盘' : '打开网盘'}
                <ArrowUpRight />
              </button>
              {waiting && isTauri() && (
                <button onClick={() => refresh((i) => i + 1)}>
                  <RefreshCw />
                  重新匹配
                </button>
              )}
            </div>
          </div>
        ) : (
          <p>这条书目暂无链接，可导入本地文件。</p>
        )}
        <button className="dropbox" disabled={loading} onClick={choose}>
          <FileArchive />
          <span>{matched ? '选择其他文件' : '拖入 ZIP 或点击选择文件'}</span>
          <small>自动提取 EPUB，也支持 TXT</small>
        </button>
        {reason && <p>{reason}</p>}
        {matched && book.url && (
          <button onClick={() => capture(openSource)}>
            打开网盘
            <ArrowUpRight />
          </button>
        )}
        {loading && <p role="status">正在读取电子书…</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  )
}
