import { createBook } from './flip.js'
import * as folder from './folder.js'
import { onboarding, setup } from './onboarding.js'
import './style.css'

const RATIOS = { portrait: 5 / 7, landscape: 7 / 5, square: 1 }
const app = document.querySelector('#app')
let server = localStorage.server ?? import.meta.env.VITE_API_BASE ?? (location.hostname.endsWith('.vercel.app') ? 'http://localhost:8787' : '')
let books = [], role = 0, cleanup
const key = () => localStorage.getItem(`key:${server}`) ?? ''
// People who already signed in to a server stay in server mode.
let mode = localStorage.mode ?? (Object.keys(localStorage).some((k) => k.startsWith('key:')) ? 'server' : '')
const local = () => mode === 'folder' || mode === 'trial'
const base = () => (local() ? '' : server)
const setMode = (value) => { mode = localStorage.mode = value }

const h = (tag, props = {}, ...kids) => {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...kids)
  return el
}
const button = (text, onclick, className = '') => h('button', { type: 'button', textContent: text, onclick, className })

async function api(path, method = 'GET', body) {
  if (local()) return folder.request(path, method, body)
  const res = await fetch(server + path, { method, body, headers: { Authorization: `Bearer ${key()}` } })
  if (!res.ok) throw Object.assign(new Error(await res.text()), { status: res.status })
  return (res.headers.get('Content-Type') ?? '').includes('json') ? res.json() : true
}

const FONTS = { sans: "'Avenir Next', 'Nunito Sans', system-ui, sans-serif", serif: "Georgia, 'Times New Roman', serif", rounded: "ui-rounded, 'Arial Rounded MT Bold', system-ui, sans-serif", mono: 'ui-monospace, monospace' }
const COVERS = { small: '12rem', medium: '16rem', large: '20rem' }
let settings

function apply({ Theme, Accent, Font, Cover }) {
  const root = document.documentElement
  root.dataset.theme = Theme
  root.style.setProperty('--accent', Accent)
  root.style.setProperty('--cover', COVERS[Cover] ?? COVERS.medium)
  root.style.fontFamily = FONTS[Font] ?? FONTS.sans
}

function configure() {
  const { Appearance: a, Backup: b = { Destination: '', Method: 'copy', Minutes: 0, Last: '0001' } } = settings
  const field = (label, el) => h('label', {}, label, el)
  const text = (value, type = 'text') => h('input', { type, value })
  const pick = (value, options) => Object.assign(h('select', {}, ...Object.entries(options).map(([v, t]) => h('option', { value: v, textContent: t }))), { value })
  const inputs = {
    Name: text(a.Name), Theme: pick(a.Theme, { system: 'Follow system', light: 'Light', dark: 'Dark' }), Accent: text(a.Accent, 'color'),
    Font: pick(a.Font, { sans: 'Sans', serif: 'Serif', rounded: 'Rounded', mono: 'Mono' }), Cover: pick(a.Cover, { small: 'Small', medium: 'Medium', large: 'Large' }),
  }
  const dest = text(b.Destination)
  dest.placeholder = 'Full path, e.g. a drive or synced folder'
  const method = pick(b.Method, { copy: 'Copy new files (one-way)', sync: 'Sync both ways', zip: 'Dated zip snapshots' })
  const minutes = pick(String(b.Minutes), { 0: 'Only when I ask', 15: 'Every 15 minutes', 60: 'Hourly', 1440: 'Daily' })
  const status = h('small', { textContent: b.Last.startsWith('0001') ? 'Never backed up.' : `Last backup: ${new Date(b.Last).toLocaleString()}` })
  const save = async () => {
    const next = { Appearance: Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value])), Backup: { Destination: dest.value.trim(), Method: method.value, Minutes: +minutes.value } }
    await api('/api/settings', 'PUT', JSON.stringify(next))
  }
  const run = async (backup) => {
    try {
      await save()
      if (backup) await api('/api/backup', 'POST')
      dialog.close()
      load()
    } catch (err) { status.textContent = err.message }
  }
  const dialog = h('dialog', { onclose: () => dialog.remove() })
  dialog.append(h('form', { onsubmit: (e) => { e.preventDefault(); run(false) } },
    h('strong', { textContent: 'Appearance' }), field('Library name', inputs.Name), field('Theme', inputs.Theme), field('Accent color', inputs.Accent), field('Font', inputs.Font), field('Cover size', inputs.Cover),
    ...(local() ? [] : [h('strong', { textContent: 'Backup and sync' }), field('Destination', dest), field('Method', method), field('Schedule', minutes),
    h('small', { textContent: 'Deletions are never copied. Share keys and settings stay here.' }), status, button('Back up now', () => run(true))]),
    button('Cancel', () => dialog.close()), h('button', { textContent: 'Save' })))
  document.body.append(dialog)
  dialog.showModal()
}

async function share(object, label) {
  const relation = h('select', { ariaLabel: 'Access' }, h('option', { value: 'viewer', textContent: 'Can view' }), h('option', { value: 'editor', textContent: 'Can edit' }))
  const link = h('input', { readOnly: true, ariaLabel: 'Invite link' })
  const create = async () => {
    const { code } = await api('/api/invites', 'POST', JSON.stringify({ relation: relation.value, object }))
    const q = new URLSearchParams({ join: code, server: new URL(server || '/', location.href).origin })
    link.value = `${location.origin}${location.pathname}#${q}`
    link.select()
    navigator.clipboard?.writeText(link.value)
  }
  const members = (await api('/api/members')).filter((m) => m.object === object).map((m) => {
    const row = h('div', {}, `${m.name} (${m.relation}) `, button('Remove from library', async () => { await api(`/api/members/${m.user}`, 'DELETE'); row.remove() }))
    return row
  })
  const dialog = h('dialog', { onclose: () => dialog.remove() })
  dialog.append(h('form', {}, h('strong', { textContent: `Share ${label}` }), relation, button('Copy invite link', create), link,
    h('small', { textContent: /localhost|127\.0\.0\.1/.test(server || location.host) ? 'This address only works on this computer. See docs/setup.md to share with others.' : 'Each link works once, for 7 days.' }),
    ...members, button('Close', () => dialog.close())))
  document.body.append(dialog)
  dialog.showModal()
}

function edit(book = { title: 'New journal', color: '#2a9d8f', ratio: 'portrait' }) {
  const title = h('input', { value: book.title, required: true, ariaLabel: 'Title' })
  const color = h('input', { type: 'color', value: book.color, ariaLabel: 'Cover color' })
  const ratio = h('select', { ariaLabel: 'Page shape' }, ...Object.keys(RATIOS).map((r) => h('option', { textContent: r })))
  ratio.value = book.ratio
  const dialog = h('dialog', { onclose: () => dialog.remove() })
  const save = async (e) => {
    e.preventDefault()
    const body = JSON.stringify({ title: title.value, color: color.value, ratio: ratio.value })
    try {
      await api(`/api/books${book.id ? `/${encodeURIComponent(book.id)}` : ''}`, book.id ? 'PUT' : 'POST', body)
      dialog.close()
      load()
    } catch (err) { alert(err.message) }
  }
  dialog.append(h('form', { onsubmit: save }, title, color, ratio,
    button('Cancel', () => dialog.close()), h('button', { textContent: 'Save' })))
  document.body.append(dialog)
  dialog.showModal()
}

function shelf() {
  app.replaceChildren(
    ...(mode === 'trial' ? [h('p', { className: 'banner' }, 'Trial: saved only in this browser, which may erase it. ', ...(folder.supported ? [button('Keep it in a folder', welcome)] : []))] : []),
    h('header', {}, h('h1', { textContent: settings.Appearance.Name }), ...(role >= 2 ? [button('New journal', () => edit())] : []), ...(role === 3 && !local() ? [button('Share workspace', () => share('workspace', 'workspace'))] : []), ...(role === 3 ? [button('Settings', configure)] : []), button('Change mode', welcome)),
    h('div', { className: 'shelf' }, ...books.map((b) => {
      const cover = h('a', { href: `#${encodeURIComponent(b.id)}`, className: 'cover', ariaLabel: `Open ${b.title}` })
      cover.style.backgroundColor = b.color
      if (b.pages?.[0]) cover.append(h('img', { src: base() + b.pages[0], alt: '' }))
      return h('figure', {}, cover, h('figcaption', {}, b.title, ...(b.role >= 2 ? [button('Edit', () => edit(b))] : [])))
    })))
}

function reader(book, start) {
  const pages = book.pages ?? []
  const clamp = (i) => Math.max(0, Math.min(i, pages.length - 1))
  let page = clamp(start), flip, timer
  const stage = h('div', { className: 'stage' })
  const slider = h('input', { type: 'range', min: 0, max: Math.max(pages.length - 1, 0), ariaLabel: 'Page', oninput: () => { flip?.goto(+slider.value); show(+slider.value) } })
  const count = h('output')
  const show = (i) => {
    page = i
    slider.value = i
    count.value = pages.length ? `${i + 1} of ${pages.length}` : ''
    history.replaceState(null, '', `#${encodeURIComponent(book.id)}/${i + 1}`)
  }
  const thumbs = h('nav', { className: 'thumbs', hidden: true }, ...pages.map((src, i) => {
    const b = button('', () => { flip?.goto(i); show(i); thumbs.hidden = true })
    b.append(h('img', { src: base() + src, alt: `Page ${i + 1}`, loading: 'lazy' }))
    return b
  }))
  const draw = () => {
    flip?.destroy()
    flip = null
    stage.replaceChildren()
    if (!pages.length) return stage.append(h('p', { textContent: 'No pages yet. Add photos, or copy images into this journal’s folder and reload.' }))
    const r = RATIOS[book.ratio] ?? RATIOS.portrait
    const sides = stage.clientWidth < 700 ? 1 : 2
    const height = Math.floor(Math.min(stage.clientHeight / 1.27, stage.clientWidth / (sides * r + 0.27)))
    const width = Math.floor(height * r)
    flip = createBook(stage, { urls: pages.map((src) => base() + src), width, height, sides, start: page, onPage: show })
  }
  const files = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async () => {
    try {
      for (const f of files.files) await api(`/api/books/${encodeURIComponent(book.id)}/pages`, 'POST', f)
    } catch (err) { alert(err.message) }
    load()
  } })
  app.replaceChildren(
    h('header', {}, h('a', { href: '#', textContent: 'All journals' }), h('h1', { textContent: book.title }), ...(book.role >= 2 ? [button('Add photos', () => files.click()), files] : []), ...(role === 3 && !local() ? [button('Share', () => share(`journal:${book.id}`, book.title))] : [])),
    stage, thumbs,
    h('footer', {}, button('Previous', () => flip?.prev()), slider, count, button('Next', () => flip?.next()),
      button('All pages', () => { thumbs.hidden = !thumbs.hidden }),
      button('Full screen', () => document.fullscreenElement ? document.exitFullscreen() : app.requestFullscreen?.())))
  const keys = (e) => {
    if (e.target.matches('input')) return
    if (e.key === 'ArrowLeft') flip?.prev()
    if (e.key === 'ArrowRight') flip?.next()
  }
  const resize = () => { clearTimeout(timer); timer = setTimeout(draw, 150) }
  addEventListener('keydown', keys)
  addEventListener('resize', resize)
  show(page)
  draw()
  return () => { removeEventListener('keydown', keys); removeEventListener('resize', resize); clearTimeout(timer); flip?.destroy() }
}

function route() {
  cleanup?.()
  cleanup = null
  const [id, page] = location.hash.slice(1).split('/')
  const book = books.find((b) => encodeURIComponent(b.id) === id)
  if (book) cleanup = reader(book, (+page || 1) - 1)
  else shelf()
}

// Handles the owner link and invite links, then removes the secret from the address bar.
async function accept() {
  const q = new URLSearchParams(location.hash.slice(1))
  if (!q.has('key') && !q.has('join')) return
  history.replaceState(null, '', location.pathname)
  if (q.has('key') && import.meta.env.DEV) server = localStorage.server = '' // use the Vite proxy
  if (q.has('key')) return localStorage.setItem(`key:${server}`, q.get('key'))
  const target = q.get('server') === location.origin ? '' : q.get('server')
  if (target && target !== server && !confirm(`Connect to the library at ${target}?`)) return
  server = localStorage.server = target ?? ''
  const name = prompt('Your name, so the owner knows who joined')
  if (!name) return
  try {
    const res = await api('/api/join', 'POST', JSON.stringify({ code: q.get('join'), name }))
    localStorage.setItem(`key:${server}`, res.key)
  } catch (err) { alert(err.message) }
}

async function welcome() {
  cleanup?.()
  cleanup = null
  books = []
  history.replaceState(null, '', location.pathname)
  onboarding({
    h, button, app, folder, server,
    previous: folder.supported ? await folder.saved().catch(() => null) : null,
    useFolder: async () => {
      await folder.takeTrial()
      setMode('folder')
      return start()
    },
    useTrial: async () => { await folder.useTrial(); setMode('trial'); return start() },
    useServer: (url) => { setMode('server'); server = localStorage.server = url; return load() },
  })
}

// An empty library gets the setup step first.
async function start() {
  if (await folder.isEmpty()) return setup({ h, app, folder, done: load })
  return load()
}

async function load() {
  try {
    // Owner and invite links always mean server mode.
    if (/^#(key|join)=/.test(location.hash)) setMode('server')
    if (!mode) return welcome()
    if (mode === 'folder') {
      const handle = await folder.saved()
      if (!handle || !(await folder.reopen(handle))) return welcome()
    }
    if (mode === 'trial') await folder.useTrial()
    await accept()
    ;({ books, role } = await api('/api/books'))
    settings = await api('/api/settings')
    apply(settings.Appearance)
    route()
  } catch (err) {
    if (local()) {
      alert(`Can’t read the folder: ${err.message}`)
      return welcome()
    }
    const url = h('input', { value: server || location.origin, ariaLabel: 'Server address' })
    app.replaceChildren(h('p', { textContent: err.status === 401 ? 'Open the owner link printed by the server, or an invite link.' : 'Can’t reach your library. Start the scrapbook server, then connect.' }), url,
      button('Connect', () => { server = localStorage.server = url.value.replace(/\/+$/, ''); load() }), button('Change mode', welcome))
  }
}
addEventListener('hashchange', () => /^#(key|join)=/.test(location.hash) ? load() : route())
load()
