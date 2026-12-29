// Folder mode: answers the same requests as the Go server, straight from a folder on this device.
const IMAGES = /\.(jpe?g|png|gif|webp)$/i
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' }
const DEFAULTS = { Name: 'Memory scrapbook', Theme: 'system', Accent: '#2a9d8f', Font: 'sans', Cover: 'medium' }
export const supported = 'showDirectoryPicker' in window
let root, urls = new Map()

// The chosen folder is remembered in IndexedDB.
function remembered(value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('scrapbook', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('folder')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('folder', value ? 'readwrite' : 'readonly')
      const req = value ? tx.objectStore('folder').put(value, 'root') : tx.objectStore('folder').get('root')
      tx.oncomplete = () => { open.result.close(); resolve(req.result) }
      tx.onerror = () => reject(tx.error)
    }
  })
}

export const saved = () => remembered()

// Must run from a click: browsers only grant folder access after one.
export async function pick() {
  const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
  await remembered(handle)
  root = handle
}

export const canTry = !!navigator.storage?.getDirectory && 'createWritable' in (window.FileSystemFileHandle?.prototype ?? {})

// The trial library lives in the browser's private storage.
const trialDir = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('trial', { create: true })
export async function useTrial() { root = await trialDir() }

async function copy(from, to) {
  for await (const [name, entry] of from.entries()) {
    if (entry.kind === 'directory') await copy(entry, await to.getDirectoryHandle(name, { create: true }))
    else if (!(await to.getFileHandle(name).catch(() => null))) await write(to, name, await entry.getFile())
  }
}

// Moves trial journals into the chosen folder. The trial is cleared only after everything copied.
export async function takeTrial() {
  if (!canTry) return
  const trial = await trialDir()
  await copy(trial, root)
  for await (const name of trial.keys()) await trial.removeEntry(name, { recursive: true })
}

export async function isEmpty() {
  for await (const [name, entry] of root.entries()) {
    if (name === '.settings.json' || (entry.kind === 'directory' && !name.startsWith('.'))) return false
  }
  return true
}

export async function reopen(handle, ask) {
  const options = { mode: 'readwrite' }
  let state = await handle.queryPermission(options)
  if (state !== 'granted' && ask) state = await handle.requestPermission(options)
  if (state === 'granted') root = handle
  return state === 'granted'
}

async function readJSON(dir, name, fallback) {
  let file
  try {
    file = await (await dir.getFileHandle(name)).getFile()
  } catch (err) {
    if (err.name === 'NotFoundError') return fallback
    throw err
  }
  try { return JSON.parse(await file.text()) } catch { return fallback }
}

async function write(dir, name, data) {
  const out = await (await dir.getFileHandle(name, { create: true })).createWritable()
  await out.write(data)
  await out.close()
}

async function list() {
  const books = [], next = new Map()
  for await (const [id, dir] of root.entries()) {
    if (dir.kind !== 'directory' || id.startsWith('.')) continue
    const files = []
    for await (const [name, entry] of dir.entries()) {
      if (entry.kind === 'file' && !name.startsWith('.') && IMAGES.test(name)) files.push([name, entry])
    }
    files.sort(([a], [b]) => (a < b ? -1 : 1))
    const pages = []
    for (const [name, entry] of files) {
      const file = await entry.getFile()
      const key = `${id}/${name}/${file.size}/${file.lastModified}`
      next.set(key, urls.get(key) ?? URL.createObjectURL(file))
      pages.push(next.get(key))
    }
    const meta = await readJSON(dir, 'book.json', {})
    books.push({ title: id, color: '#2a9d8f', ratio: 'portrait', ...meta, id, pages, role: 3 })
  }
  for (const [key, url] of urls) if (!next.has(key)) URL.revokeObjectURL(url)
  urls = next
  books.sort((a, b) => (a.id < b.id ? -1 : 1))
  return { role: 3, books }
}

const random = () => crypto.randomUUID().slice(0, 8)
let count = 0

export async function request(path, method, body, create = false) {
  if (path === '/api/books' && method === 'GET') return list()
  if (path === '/api/settings') {
    const current = await readJSON(root, '.settings.json', {})
    if (method === 'GET') return { Appearance: { ...DEFAULTS, ...current.Appearance } }
    // Keep the Go program's backup settings untouched.
    await write(root, '.settings.json', JSON.stringify({ ...current, Appearance: JSON.parse(body).Appearance }, null, 2))
    return true
  }
  const [, , , id, pages] = path.split('/')
  const dir = await root.getDirectoryHandle(id ? decodeURIComponent(id) : random(), { create: !id || create })
  if (pages) {
    const ext = TYPES[body.type]
    if (!ext) throw new Error('Only JPEG, PNG, GIF and WebP images are accepted')
    const n = String(count++ % 10000).padStart(4, '0')
    await write(dir, `${Math.floor(Date.now() / 1000)}-${n}-${random()}.${ext}`, body)
  } else {
    await write(dir, 'book.json', body)
  }
  return true
}
