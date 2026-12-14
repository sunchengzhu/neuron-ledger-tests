// 只载入本地组件，无钱包主进程、无预加载脚本。
const { app, BrowserWindow, session } = require('electron')
const path = require('node:path')

const profile = process.env.TEST_PROFILE
app.setPath('userData', profile)
app.setPath('sessionData', profile)

app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest(({ url }, done) => {
    done({ cancel: !url.startsWith('file:') && !url.startsWith('data:') })
  })
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.loadFile(path.join(profile, 'renderer', 'index.html'))
})
