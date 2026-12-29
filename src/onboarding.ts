import { button, h } from './dom'
// First run: folder mode is the default path, a trial needs no folder, the program is optional.
type Folder = typeof import('./folder')
interface Welcome {
  app: HTMLElement
  folder: Folder
  previous?: FileSystemDirectoryHandle | null
  server: string
  useFolder: () => Promise<unknown>
  useTrial: () => Promise<unknown>
  useServer: (url: string) => Promise<unknown>
}

export function onboarding({ app, folder, previous, server, useFolder, useTrial, useServer }: Welcome) {
  const note = h('p', { role: 'status' })
  const attempt = async (action: () => Promise<unknown>) => {
    try { await action() } catch (err) { const { name, message } = err as Error
      if (name !== 'AbortError') note.textContent = message }
  }
  const actions = []
  if (folder.supported) {
    if (previous) actions.push(button(`Open “${previous.name}” again`, () => attempt(async () => {
      if (await folder.reopen(previous, true)) await useFolder()
    }), 'primary'))
    actions.push(button(previous ? 'Choose a different folder' : 'Choose a folder to start', () => attempt(async () => {
      await folder.pick()
      await useFolder()
    }), previous ? '' : 'primary'))
  }
  if (folder.canTry) actions.push(button('Try it first, no folder needed', () => attempt(useTrial), folder.supported ? '' : 'primary'))

  const address = h('input', { value: server || 'http://localhost:8787', ariaLabel: 'Server address' })
  app.replaceChildren(h('div', { className: 'welcome' },
    h('h1', { textContent: 'Your memories, in a folder you own' }),
    h('p', { textContent: folder.supported
      ? 'Pick an empty folder, such as a new one called MemoryScrapbook. Photos stay there and are not uploaded. There is nothing to install.'
      : 'This browser cannot open folders. For your own folder, use Chrome or Edge on a computer.' }),
    ...actions, note,
    h('details', {},
      h('summary', { textContent: 'Optional: invite other people' }),
      h('p', { textContent: 'You only need the Scrapbook program for invites, shared editing and scheduled backup. Got an invite link? Just open it.' }),
      h('ol', {},
        h('li', {}, 'Download it from the ', h('a', { href: 'https://github.com/jefthepogi/memory-scrapbook/releases', textContent: 'releases page' }), '.'),
        h('li', {}, 'Run ', h('code', { textContent: `scrapbook -origin ${location.origin}` })),
        h('li', { textContent: 'Open the owner link it prints, replacing the address before #key with this site’s address.' })),
      address, button('Connect to a running program', () => attempt(() => useServer(address.value.replace(/\/+$/, '')))))))
}

// Shown once for an empty folder or a new trial.
export function setup({ app, folder, done }: { app: HTMLElement; folder: Folder; done: () => Promise<unknown> }) {
  const name = h('input', { value: 'My scrapbook', required: true })
  const theme = h('select', {}, ...[['system', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(([value, textContent]) => h('option', { value, textContent })))
  const sample = h('input', { type: 'checkbox', checked: true })
  const submit = h('button', { textContent: 'Create my scrapbook', className: 'primary' })
  const note = h('p', { role: 'status' })
  app.replaceChildren(h('form', { className: 'welcome', onsubmit: async (e: Event) => {
    e.preventDefault()
    submit.disabled = true
    try {
      await folder.request('/api/settings', 'PUT', JSON.stringify({ Appearance: { Name: name.value, Theme: theme.value } }))
      if (sample.checked) await addSample(folder)
      await done()
    } catch (err) {
      note.textContent = (err as Error).message
      submit.disabled = false
    }
  } },
    h('h1', { textContent: 'Set up your scrapbook' }),
    h('label', {}, 'Name ', name), h('label', {}, 'Theme ', theme),
    h('label', {}, sample, ' Add a sample journal that shows me around'),
    submit, note))
}

// The sample pages are drawn here, so no image files ship with the app.
async function addSample(folder: Folder) {
  const pages = [['#2a9d8f', 'Welcome', 'Drag a corner to turn the page'], ['#e9c46a', 'Add photos', 'Use “Add photos” above'], ['#f4a261', 'New journals', 'Make one from “All journals”'], ['#e76f51', 'Yours to keep', 'Each journal is a plain folder']]
  await folder.request('/api/books/welcome', 'PUT', JSON.stringify({ title: 'Welcome', color: '#2a9d8f', ratio: 'portrait' }), true)
  for (const [color, title, line] of pages) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 750, height: 1050 })
    const g = canvas.getContext('2d')!
    g.fillStyle = color
    g.fillRect(0, 0, 750, 1050)
    g.fillStyle = '#1d1d1f'
    g.textAlign = 'center'
    g.font = '64px system-ui, sans-serif'
    g.fillText(title, 375, 480)
    g.font = '32px system-ui, sans-serif'
    g.fillText(line, 375, 560)
    await folder.request('/api/books/welcome/pages', 'POST', await new Promise<Blob>((r) => canvas.toBlob((blob) => r(blob!), 'image/png')))
  }
}
