import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const source =
  'https://raw.githubusercontent.com/jbiaojerry/ebook-treasure-chest/main/docs/all-books.json'
const dir = 'public/catalog/'
mkdirSync(dir, { recursive: true })
mkdirSync('work', { recursive: true })
if (!process.argv[2])
  execFileSync(
    'curl',
    [
      '-fsSL',
      '--compressed',
      '--retry',
      '2',
      '--max-time',
      '220',
      source,
      '-o',
      'work/raw.tmp',
    ],
    { stdio: 'inherit' },
  )
const rows = JSON.parse(readFileSync(process.argv[2] || 'work/raw.tmp', 'utf8'))
const items = new Map()
for (const { title, author, link, category } of rows) {
  if (!title || !author || !category) continue
  const url = /^https:\/\/url89\.ctfile\.com\/f\//.test(link) ? link : ''
  const key = url || JSON.stringify([title, author])
  if (!items.has(key)) items.set(key, { title, author, url, tags: [] })
  const { tags } = items.get(key)
  if (!tags.includes(category)) tags.push(category)
}
if (!items.size) throw Error('Empty catalog')
writeFileSync(dir + 'catalog.tmp', JSON.stringify([...items.values()]))
renameSync(dir + 'catalog.tmp', dir + 'books.json')
console.log(rows.length, '条记录 →', items.size, '条书目')
