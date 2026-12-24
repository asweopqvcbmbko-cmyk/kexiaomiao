const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

module.exports = function registerAI(getWindow, webDist, runtime = require('electron')) {
  const { app, ipcMain, safeStorage } = runtime
  const active = new Map()
  const policy = import('./ai-policy.mjs')
  const handle = (name, fn) => ipcMain.handle('ai:' + name, async (event, input) => {
    const sender = getWindow()?.webContents
    if (!sender || event.sender !== sender || event.senderFrame !== sender.mainFrame ||
        sender.getURL().split('#')[0] !== pathToFileURL(webDist).href ||
        !/^[a-z0-9-]{1,64}$/.test(input?.id)) throw new Error('AI request rejected')
    const file = path.join(app.getPath('userData'), 'ai-' + input.id + '.enc')
    try {
      return await fn(input, file, sender)
    } catch {
      throw new Error('AI request failed')
    }
  })
  function secure() {
    if (!safeStorage.isEncryptionAvailable() ||
        (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
      throw new Error('Encryption unavailable')
    }
  }
  handle('save', async ({ url, key }, file) => {
    secure()
    if (!key || /[\r\n]/.test(key)) throw new Error()
    const dest = (await policy).endpoint(url)
    const encrypted = safeStorage.encryptString(JSON.stringify({ dest, key }))
    fs.writeFileSync(file, encrypted, { mode: 0o600 })
  })
  handle('remove', (_, file) => fs.rmSync(file, { force: true }))
  handle('stop', ({ id }) => active.get(id)?.abort())
  handle('start', async ({ id, url, body }, file, sender) => {
    secure()
    const dest = (await policy).endpoint(url)
    const saved = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))
    if (dest !== saved.dest || active.has(id) || typeof body !== 'string' || body.length > 128000) throw new Error()
    const controller = new AbortController()
    active.set(id, controller)
    const abort = () => controller.abort()
    sender.once('destroyed', abort)
    const timer = setTimeout(abort, 180000)
    try {
      const response = await fetch(dest, {
        method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + saved.key }, body
      })
      if (!response.ok || !response.body) throw new Error()
      const decoder = new TextDecoder()
      let size = 0
      for await (const chunk of response.body) {
        size += chunk.byteLength
        if (size > 2000000) throw new Error()
        sender.send('ai:chunk', { id, text: decoder.decode(chunk, { stream: true }) })
      }
      sender.send('ai:chunk', { id, text: decoder.decode() })
    } finally {
      clearTimeout(timer)
      sender.removeListener('destroyed', abort)
      controller.abort()
      active.delete(id)
    }
  })
}
