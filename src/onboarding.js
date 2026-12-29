// First-run screen: pick folder mode (private) or server mode (collaborative).
export function onboarding({ h, button, app, folder, previous, server, useFolder, useServer }) {
  const note = h('p', { role: 'status' })
  const attempt = async (action) => {
    try { await action() } catch (err) { if (err.name !== 'AbortError') note.textContent = err.message }
  }
  const choose = button('Choose a folder', () => attempt(async () => { await folder.pick(); await useFolder() }), 'primary')
  choose.disabled = !folder.supported
  const reopen = previous && button(`Reopen “${previous.name}”`, () => attempt(async () => {
    if (await folder.reopen(previous, true)) await useFolder()
  }), 'primary')
  const address = h('input', { value: server || 'http://localhost:8787', ariaLabel: 'Server address' })
  const command = `scrapbook -origin ${location.origin}`
  app.replaceChildren(h('div', { className: 'welcome' },
    h('h1', { textContent: 'How do you want to keep your scrapbook?' }),
    h('section', {},
      h('h2', { textContent: 'Folder mode: personal and private' }),
      h('p', { textContent: 'Nothing to install. Your photos stay in a folder you choose and are not uploaded.' }),
      h('ol', {}, h('li', { textContent: 'Make or pick a folder used only for your scrapbook.' }), h('li', { textContent: 'Allow this site to view and edit it.' }), h('li', { textContent: 'To use it on another computer, keep the folder in Dropbox, Google Drive or Syncthing.' })),
      ...(reopen ? [reopen] : []), choose,
      ...(folder.supported ? [] : [h('small', { textContent: 'This browser cannot open folders. Use Chrome or Edge on a computer, or the option below.' })])),
    h('section', {},
      h('h2', { textContent: 'Server mode: collaborative' }),
      h('p', { textContent: 'Run the Scrapbook program to invite people as viewers or editors.' }),
      h('ol', {},
        h('li', {}, 'Get it from the ', h('a', { href: 'https://github.com/jefthepogi/memory-scrapbook/releases', textContent: 'releases page' }), ', or run it from the source code.'),
        h('li', {}, 'Start it: ', h('code', { textContent: command })),
        h('li', { textContent: 'Open the owner link it prints, with this site’s address in place of the local one. Guests open their invite link.' })),
      address, button('Connect', () => attempt(() => useServer(address.value.replace(/\/+$/, ''))))),
    note))
}
