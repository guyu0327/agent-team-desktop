// 更新链路自测壳：与 main.js 共用 update-service.js，独立 userData（不碰正在运行的安装版）
// 用法：AGENTTEAM_UPDATE_FEED=http://127.0.0.1:8800/ npx electron test-updater.js
// 流程：起窗 → checkNow → available 后自动 downloadNow → downloaded 后打印结果退出（不安装）
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')

// forceDevUpdateConfig 的 dev 机制要求 feed 配置写在 app 根的 dev-app-update.yml（仅自测用，已 gitignore）
if (process.env.AGENTTEAM_UPDATE_FEED) {
  fs.writeFileSync(
    path.join(app.getAppPath(), 'dev-app-update.yml'),
    `provider: generic\nurl: ${process.env.AGENTTEAM_UPDATE_FEED}\n`,
  )
}

const svc = require('./update-service')

// 测试专用 userData：与真实应用（agent-team-desktop）和安装版隔离
app.setPath('userData', app.getPath('temp') + '/agentteam-updater-test')

let win = null

function logState(tag) {
  const s = svc.getUpdateState()
  const line = `[${tag}] ${JSON.stringify(s)}`
  console.log(line)
  if (win && !win.isDestroyed()) {
    win.webContents.executeJavaScript(
      `document.body.textContent = ${JSON.stringify(line)}`
    ).catch(() => {})
  }
  return s
}

app.whenReady().then(async () => {
  win = new BrowserWindow({ width: 720, height: 220, show: true })
  win.loadURL('data:text/html,<body style="background:%23222;color:%23ddd;font:14px monospace;padding:16px">starting…</body>')
  await new Promise((r) => setTimeout(r, 800))
  logState('init')

  svc.checkNow()
  logState('after-check')

  let phase = ''
  const timer = setInterval(() => {
    const s = logState('tick')
    if (s.phase === phase) return
    phase = s.phase
    if (s.phase === 'available') {
      setTimeout(() => { svc.downloadNow(); logState('download-started') }, 1000)
    }
    if (s.phase === 'downloaded') {
      clearInterval(timer)
      console.log('RESULT: UPDATE-DOWNLOADED OK v' + s.latestVersion)
      setTimeout(() => app.exit(0), 1500)
    }
    if (s.phase === 'error') {
      clearInterval(timer)
      console.log('RESULT: ERROR ' + (s.error || ''))
      setTimeout(() => app.exit(1), 1500)
    }
  }, 700)

  // 整体超时保护：5 分钟未完成按失败退出
  setTimeout(() => {
    console.log('RESULT: TIMEOUT')
    app.exit(2)
  }, 300_000)
})
