// ---------- 应用更新服务（main.js 与更新自测壳共用） ----------
// 全局更新弹窗（启动自动检查或发现新版时弹出）：「前往下载页」手动装，或「立即更新」应用内下载——
// 下载完成后不自动安装，弹窗询问「是否关闭应用并安装」，确认后才交给系统安装器。
// 无签名事实：electron-updater 下载的安装包不带浏览器下载标记，运行安装器不触发 SmartScreen 提醒，
// 与手动下载安装相比反而少一步警告；更新走 GitHub Releases，发布时必须同时上传
// 安装包 + latest.yml + blockmap 三件套，缺 latest.yml 时旧版本检查会失败。
// 更新弹窗正文来自 latest.yml 的 releaseNotes 字段——打包时 electron-builder 约定读取
// build/release-notes.md 自动注入（该文件与 GitHub Release 正文保持一致，不取按日 changelog）。

const { app, BrowserWindow, ipcMain, shell } = require('electron')
const { autoUpdater } = require('electron-updater')
const { CancellationToken } = require('builder-util-runtime')

const UPDATE_RELEASE_PAGE = 'https://github.com/guyu0327/agent-team-desktop/releases/latest'
// 更新源可用环境变量覆盖为本地 generic 源联调（不必真发版）：AGENTTEAM_UPDATE_FEED=http://127.0.0.1:8800/
const UPDATE_FEED = process.env.AGENTTEAM_UPDATE_FEED

// 状态机：idle→checking→latest/available→downloading→downloaded；任一步失败进 error（可重试下载或重新检查）
let updateState = { phase: 'idle' }
// 启动自动检查进行中：失败静默回到 idle，不把 error 展示给用户
let startupCheckInProgress = false
// 当前应用内下载的取消令牌：取消只终止本次下载，保留 available 状态供重试
let activeDownloadToken = null
// 单次下载会话标记：异步设置代理期间用户可能已经取消或重新发起，旧回调不能改动新状态
let downloadGeneration = 0
// 最近一次用户取消对应的代次：旧下载的 update-cancelled / error 到达时若代次已前进（已发起新下载）则忽略
let cancelledDownloadGeneration = 0
// electron-updater 当前在途的下载任务（取消后可能尚未清理完）；新下载必须等它收尾再启动，
// 否则 downloadUpdate() 会直接复用仍在取消中的旧 downloadPromise
let downloadTask = null
// 当前代次的 downloadUpdate 是否已真正启动（等待系统代理 / 等旧任务收尾期间为 false）
let downloadRunning = false

/** 打包态（或显式配置本地联调源）才支持检查；dev 态 electron-updater 会直接跳过导致前端卡在 checking */
function updateSupported() {
  return app.isPackaged || !!UPDATE_FEED
}

function setUpdateState(patch) {
  updateState = { ...updateState, ...patch }
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('update:event', updateState)
  }
}

/** electron-updater 的 releaseNotes 有两种形态：字符串，或 [{version, note}] 数组（atom feed 聚合多版本）。原样透传，前端兼容渲染 */
function normalizeNotes(notes) {
  if (typeof notes === 'string' && notes.trim()) {
    return notes
  }
  if (Array.isArray(notes) && notes.length) {
    return notes
      .filter((n) => n && n.note)
      .map((n) => (n.version ? `【v${n.version}】${n.note}` : n.note))
      .join('\n\n')
  }
  return ''
}

function setupUpdater() {
  autoUpdater.logger = null
  autoUpdater.autoDownload = false
  // 下载完成后不偷偷装：退出时正常退出，装不装、何时装由用户点「退出并安装」或「立即更新」决定
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.disableWebInstaller = true
  // 显式联调源用 setFeedURL，dev 态仅放行检查，不在源码根写临时配置文件
  if (!app.isPackaged && UPDATE_FEED) {
    const fs = require('fs')
    const path = require('path')
    const devConfigDir = app.getPath('userData')
    fs.mkdirSync(devConfigDir, { recursive: true })
    const devConfigPath = path.join(devConfigDir, 'dev-app-update.yml')
    fs.writeFileSync(devConfigPath, `provider: generic\nurl: ${UPDATE_FEED}\n`, 'utf8')
    autoUpdater.updateConfigPath = devConfigPath
    autoUpdater.forceDevUpdateConfig = true
  }
  autoUpdater.setFeedURL(UPDATE_FEED
    ? { provider: 'generic', url: UPDATE_FEED }
    : { provider: 'github', owner: 'guyu0327', repo: 'agent-team-desktop' })
  autoUpdater.on('update-available', (info) => {
    startupCheckInProgress = false
    setUpdateState({
      phase: 'available',
      latestVersion: info.version,
      notes: normalizeNotes(info.releaseNotes),
      error: undefined,
    })
  })
  autoUpdater.on('update-not-available', (info) => {
    startupCheckInProgress = false
    setUpdateState({ phase: 'latest', latestVersion: info.version, error: undefined })
  })
  autoUpdater.on('download-progress', (p) => {
    // 取消后旧下载可能还会补发一次进度；非当前运行中的下载事件不覆盖状态
    if (!downloadRunning || updateState.phase !== 'downloading') return
    setUpdateState({
      phase: 'downloading',
      percent: Math.round(p.percent),
      speed: p.bytesPerSecond,
      transferred: p.transferred,
      total: p.total,
    })
  })
  autoUpdater.on('update-downloaded', (info) => {
    downloadRunning = false
    activeDownloadToken = null
    setUpdateState({ phase: 'downloaded', latestVersion: info.version, error: undefined })
  })
  autoUpdater.on('update-cancelled', () => {
    // 旧下载的取消事件若晚于新下载发起（代次已前进），不得把新下载状态改回 available
    if (downloadRunning || downloadGeneration !== cancelledDownloadGeneration) return
    activeDownloadToken = null
    setUpdateState({ phase: 'available', error: undefined, percent: undefined, speed: undefined, transferred: undefined, total: undefined })
  })
  autoUpdater.on('error', (err) => {
    // 用户取消后旧下载的收尾错误 / 新下载等待旧任务收尾期间旧任务的错误：不改写当前可重试或下载中状态
    const cancelStale = cancelledDownloadGeneration > 0 && downloadGeneration === cancelledDownloadGeneration
    if ((updateState.phase === 'available' && cancelStale) || (updateState.phase === 'downloading' && !downloadRunning)) {
      activeDownloadToken = null
      return
    }
    // 报错分层：界面只给短文案，完整错误链进运行日志（前端悬浮 title 也只放 message）
    downloadRunning = false
    activeDownloadToken = null
    console.error('[updater] 更新流程出错:', err)
    const message = err?.message || String(err)
    if (startupCheckInProgress) {
      // 启动时的自动检查失败属常态（离线/网络受限）：静默回 idle，不打扰用户
      startupCheckInProgress = false
      setUpdateState({ phase: 'idle', error: undefined })
    } else {
      setUpdateState({ phase: 'error', error: message })
    }
  })
}

setupUpdater()

function triggerCheck() {
  setUpdateState({ phase: 'checking', error: undefined })
  autoUpdater.checkForUpdates().catch(() => { /* 错误已由 error 事件上报 */ })
}

// 启动自动检查：前端界面就绪后触发一次（弹窗组件此时才挂载，状态推送能收到）。
// dev 态不打扰开发；显式配置了联调源则与打包态同待遇（联调即测真实启动路径）。
function startupCheck() {
  if (!updateSupported() || startupCheckInProgress) {
    return
  }
  if (updateState.phase === 'checking' || updateState.phase === 'downloading' || updateState.phase === 'downloaded') {
    return
  }
  startupCheckInProgress = true
  triggerCheck()
}

// 检查由事件驱动回填状态（update-available / update-not-available / error），这里只触发
ipcMain.handle('update:check', () => {
  if (!updateSupported()) {
    return { ok: false, error: '当前为开发模式，未配置联调源时不可检查更新' }
  }
  if (updateState.phase === 'checking' || updateState.phase === 'downloading') {
    return { ok: false, error: '检查或下载进行中' }
  }
  startupCheckInProgress = false
  triggerCheck()
  return { ok: true }
})

ipcMain.handle('update:open-page', () => {
  shell.openExternal(UPDATE_RELEASE_PAGE)
  return { ok: true }
})

// 应用内下载：弹窗「立即更新」发起；error 态保留 latestVersion 时允许重试（下载失败后再点立即更新）
function beginDownload() {
  if ((updateState.phase !== 'available' && updateState.phase !== 'error') || !updateState.latestVersion) {
    return { ok: false, error: '当前状态不可下载' }
  }
  const generation = ++downloadGeneration
  const token = new CancellationToken()
  activeDownloadToken = token
  downloadRunning = false
  // 先同步把状态推给渲染进程，点击「立即更新」当帧即显示进度与取消入口；
  // 系统代理设置和下载启动在后台异步进行，不阻塞本次 IPC 返回。
  setUpdateState({ phase: 'downloading', error: undefined, percent: 0, speed: undefined, transferred: undefined, total: undefined })
  ;(async () => {
    try {
      await autoUpdater.netSession?.setProxy({ mode: 'system' })
    } catch (err) {
      console.warn('[updater] 设置系统代理失败，将使用默认网络设置:', err?.message || err)
    }
    if (generation !== downloadGeneration) return
    // 上一次被取消的下载可能还在收尾：先等它结束，否则 downloadUpdate 会复用旧的 downloadPromise
    if (downloadTask) {
      try {
        await downloadTask
      } catch {
        /* 旧任务错误已由 error 事件上报或取消时忽略 */
      }
    }
    if (generation !== downloadGeneration || activeDownloadToken !== token) return
    downloadRunning = true
    const task = autoUpdater.downloadUpdate(token)
    downloadTask = task
    task
      .catch(() => {
        /* 错误已由 error 事件上报 */
      })
      .finally(() => {
        if (downloadTask === task) {
          downloadTask = null
          downloadRunning = false
        }
      })
  })()
  return { ok: true }
}

ipcMain.handle('update:download', () => beginDownload())

// 取消进行中的下载：立刻恢复到可重试状态；实际取消任务异步收尾（旧事件按代次忽略）
function cancelActiveDownload() {
  if (updateState.phase !== 'downloading' || !activeDownloadToken) {
    return { ok: false, error: '当前没有正在进行的更新下载' }
  }
  downloadGeneration += 1
  cancelledDownloadGeneration = downloadGeneration
  const token = activeDownloadToken
  activeDownloadToken = null
  downloadRunning = false
  token.cancel()
  setUpdateState({ phase: 'available', error: undefined, percent: undefined, speed: undefined, transferred: undefined, total: undefined })
  return { ok: true }
}

// 退出并安装：before-quit 会先置 quitting、停后端再交给安装器（quitting 由 main.js 管理）
ipcMain.handle('update:cancel', () => cancelActiveDownload())

ipcMain.handle('update:install', () => {
  if (updateState.phase !== 'downloaded') {
    return { ok: false, error: '安装包尚未下载完成' }
  }
  autoUpdater.quitAndInstall()
  return { ok: true }
})

ipcMain.handle('update:state', () => ({ ...updateState, currentVersion: app.getVersion() }))

module.exports = {
  getUpdateState: () => ({ ...updateState }),
  startupCheck,
  /** 供自测壳直接驱动状态机（与 IPC check 同一实现路径） */
  checkNow: () => {
    setUpdateState({ phase: 'checking', error: undefined })
    autoUpdater.checkForUpdates().catch(() => { /* 错误已由 error 事件上报 */ })
  },
  downloadNow: () => beginDownload(),
  cancelNow: () => {
    cancelActiveDownload()
  },
}
