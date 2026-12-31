const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, shell, nativeImage, nativeTheme, session, desktopCapturer } = require('electron')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const net = require('net')
const crypto = require('crypto')

// 控制台输出可能因脱离终端/父进程退出而变成断管：同步写入和异步 error 事件都要兜住，
// 否则任何模块（后端日志、electron-updater 等）往 stdout 写一行都可能弹主进程未捕获异常框。
function isBrokenPipe(err) {
  return !!err && (err.code === 'EPIPE' || err.code === 'EBADF')
}
function ignoreBrokenPipe(err) {
  if (isBrokenPipe(err)) return
  try { console.error(err) } catch { /* ignore secondary broken pipe */ }
}
for (const stream of [process.stdout, process.stderr]) {
  stream.on?.('error', ignoreBrokenPipe)
  const originalWrite = stream.write.bind(stream)
  stream.write = (chunk, ...args) => {
    try {
      return originalWrite(chunk, ...args)
    } catch (err) {
      if (isBrokenPipe(err)) return true
      throw err
    }
  }
}
function safeConsoleWrite(stream, text) {
  return stream.write(text)
}

// 开发模式：npm run dev，加载 Vite 开发服务器（需先 npm run dev:web，并自行启动后端 8080）
// 桌面模式：npm start，自动拉起 resources/server 下的后端并加载 web/dist 前端构建产物
const isDev = process.argv.includes('--dev')

// 视觉验收用：AGENTTEAM_CDP=1 时开启 Chromium 远程调试口（仅本机），供会话内截图验收界面
if (process.env.AGENTTEAM_CDP) {
  app.commandLine.appendSwitch('remote-debugging-port', '9222')
  // 调试会话常在窗口被遮挡/最小化时截图，禁用遮挡判定与后台节流，保证 compositor 持续出帧
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
}

// ---------- 主题外观（深色/浅色，系统设置里切换，持久化到 userData） ----------

const SYSTEM_SETTINGS_FILE = 'system-settings.json'

const TITLEBAR_THEMES = {
  dark: { color: '#1f1f1f', symbolColor: '#999999' },
  light: { color: '#e8e9eb', symbolColor: '#666666' },
}

function systemSettingsPath() {
  return path.join(app.getPath('userData'), SYSTEM_SETTINGS_FILE)
}

function loadSystemSettings() {
  try {
    return JSON.parse(fs.readFileSync(systemSettingsPath(), 'utf8'))
  } catch {
    return {}
  }
}

function saveSystemSetting(key, value) {
  const settings = loadSystemSettings()
  settings[key] = value
  fs.writeFileSync(systemSettingsPath(), JSON.stringify(settings), 'utf8')
}

/** 解析偏好为实际主题：system 跟随操作系统（未设置时默认跟随系统） */
function resolveTheme(theme) {
  if (theme === 'system' || theme == null) {
    return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
  }
  return theme === 'light' ? 'light' : 'dark'
}

/** 同步原生侧主题：themeSource 记录用户偏好（含 system），Windows 自绘标题条 overlay 按解析后的实际配色 */
function applyNativeTheme(pref) {
  nativeTheme.themeSource = pref === 'system' || pref === 'light' ? pref : 'dark'
  const t = resolveTheme(pref)
  if (process.platform === 'win32') {
    for (const win of BrowserWindow.getAllWindows()) {
      try {
        win.setTitleBarOverlay(TITLEBAR_THEMES[t])
      } catch {
        /* 平台不支持或 overlay 未启用时忽略 */
      }
    }
  }
}

// 启动即应用上次选择的主题（默认跟随系统），避免重启时闪色
applyNativeTheme(loadSystemSettings().theme ?? 'system')

// 跟随系统模式下，操作系统切换深浅色时同步标题条 overlay 配色
// （themeSource=system 时 Electron 自动换原生组件；overlay 需在事件里手动重刷）
nativeTheme.on('updated', () => {
  if ((loadSystemSettings().theme ?? 'system') === 'system') {
    applyNativeTheme('system')
  }
})

// 打包态资源在 <安装目录>/resources（extraResources），开发态在项目 resources/ 下
const RESOURCE_ROOT = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'resources')
// 固定数据目录名，避免打包后因 productName 变化导致数据目录漂移
if (app.isPackaged) app.setName('agent-team-desktop')

/** @type {import('child_process').ChildProcess | null} */
let backend = null
/** 后端健康检查通过（真正可用）：启动期崩溃由 startBackend 统一报错，exit 回调不再重复弹框 */
let backendStarted = false
let backendPort = null
let backendToken = null
let quitting = false
// 前端界面是否已就绪（就绪后关闭按钮由前端弹应用内确认框）
let closeUiReady = false
/** @type {import('electron').Tray | null} */
let tray = null

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port
      srv.close(() => resolve(port))
    })
    srv.on('error', reject)
  })
}

function javaExecutable() {
  // 打包时可将 jlink 裁剪的 JRE 放到 resources/jre/<os>（win/mac，与 electron-builder 的 ${os} 宏一致），自动优先使用
  const osDir = process.platform === 'win32' ? 'win' : 'mac'
  const bundled = path.join(RESOURCE_ROOT, 'jre', osDir, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
  return fs.existsSync(bundled) ? bundled : 'java'
}

/** 终止后端：Windows 上 kill() 只终止 java 本体，后端拉起的 MCP stdio 子进程（npx 等）
 *  会残留为孤儿，按 PID 连进程树一起终止；非 Windows 原样 kill */
function stopBackend() {
  if (!backend || backend.exitCode !== null) return
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/PID', String(backend.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    } catch {
      backend.kill()
    }
  } else {
    backend.kill()
  }
}

/** 本地访问令牌：首次启动生成并持久化，防止本机其他进程/网页访问后端 */
function loadOrCreateToken() {
  const file = path.join(app.getPath('userData'), 'token')
  if (fs.existsSync(file)) {
    const token = fs.readFileSync(file, 'utf8').trim()
    if (token) return token
  }
  const token = crypto.randomBytes(32).toString('hex')
  // 0o600 收紧权限（Windows 忽略无害，macOS 下不让同机其他账户读到）
  fs.writeFileSync(file, token, { encoding: 'utf8', mode: 0o600 })
  return token
}

async function startBackend() {
  const userData = app.getPath('userData')
  const toUrl = (p) => p.replace(/\\/g, '/')
  const dbUrl = `jdbc:sqlite:${toUrl(path.join(userData, 'data', 'agent_team.db'))}`

  const args = [
    // 出站代理「跟随系统」模式的检测开关：让 JDK 默认 ProxySelector 读取操作系统代理设置
    '-Djava.net.useSystemProxies=true',
    '-jar',
    path.join(RESOURCE_ROOT, 'server', 'agent-team-server.jar'),
    `--server.port=${backendPort}`,
    `--spring.datasource.url=${dbUrl}`,
    `--app.workspace.root=${path.join(userData, 'workspace')}`,
    // 后台任务输出日志目录：与数据库同级的 data/bgtasks（不传后端默认相对 CWD，打包态会落错位置）
    `--app.background-task.log-dir=${path.join(userData, 'data', 'bgtasks')}`,
    // 模型能力目录运行时快照目录：与数据库同级的 data/catalog（同上，不传会落错位置）
    `--app.catalog.dir=${path.join(userData, 'data', 'catalog')}`,
    `--app.security.token=${backendToken}`,
    // 安装目录传给后端：主工作区禁止设置到安装目录内（重装/卸载会清空该目录）
    // 注意 Spring 程序参数必须放在 -jar 之后，放前面会被 JVM 当作自身选项拒绝启动
    `--app.install.dir=${path.dirname(app.getPath('exe'))}`,
  ]

  // Playwright Java 在 create() 时默认自动下载自带 Chromium（国内网络下会反复超时卡死数分钟），
  // 后端浏览器工具只用 channel 启动系统 Edge/Chrome，用不到自带浏览器，直接跳过下载
  backend = spawn(javaExecutable(), args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1' },
  })
  backend.stdout.on('data', (d) => safeConsoleWrite(process.stdout, `[server] ${d}`))
  backend.stderr.on('data', (d) => safeConsoleWrite(process.stderr, `[server] ${d}`))
  backend.on('exit', (code) => {
    // 启动过程中的崩溃由 startBackend 的健康检查统一报错（启动失败弹框），不在这里重复弹
    if (!quitting && backendStarted) {
      // 后端意外退出：提示并退出应用，避免窗口处于不可用状态
      dialog.showErrorBox('服务异常', `后端服务意外退出（code=${code}），应用即将关闭。`)
      app.quit()
    }
  })

  // 健康检查：/api/user 返回即就绪（空库会自动建默认用户）
  const url = `http://127.0.0.1:${backendPort}/api/user`
  const deadline = Date.now() + 60_000
  for (;;) {
    // 启动期间用户主动关窗（quitting=true）：静默退出，不再弹误导性的「启动失败」错误框
    if (quitting) return
    if (backend.exitCode !== null) throw new Error('后端进程在启动过程中退出')
    if (Date.now() > deadline) throw new Error('后端服务启动超时')
    try {
      const res = await fetch(url, { headers: { 'X-AT-Token': backendToken } })
      if (res.ok) {
        backendStarted = true
        return
      }
    } catch { /* 尚未就绪，继续等待 */ }
    await new Promise((r) => setTimeout(r, 500))
  }
}

/** 显示并聚焦主窗口（从任务栏恢复 / 从托盘唤回共用） */
function showMain(win) {
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/** 系统托盘：左键唤回主窗口，右键菜单（显示/退出）。Windows 上 setContextMenu 会让左键也弹菜单，故分开处理 */
function createTray(win) {
  // 图标唯一来源是 build/icon.ico/png：开发态直接读源文件，打包态经 extraResources 复制到安装目录 resources
  // macOS 的 Tray 不支持 ico，改用同源 png 并缩放到菜单栏尺寸（Retina 下自动按倍率取质量）
  const icon = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const iconPath = app.isPackaged ? path.join(RESOURCE_ROOT, icon) : path.join(__dirname, 'build', icon)
  const trayImage = nativeImage.createFromPath(iconPath)
  if (process.platform !== 'win32') trayImage.resize({ height: 22 })
  tray = new Tray(trayImage)
  tray.setToolTip('智群 AgentTeam')
  const menu = Menu.buildFromTemplate([
    { label: '显示主窗口', click: () => showMain(win) },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        quitting = true
        app.quit()
      },
    },
  ])
  tray.on('click', () => showMain(win))
  tray.on('right-click', () => tray.popUpContextMenu(menu))
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    autoHideMenuBar: true,
    title: '智群 AgentTeam',
    // Windows：隐藏原生标题栏，最小化/最大化/关闭三钮也由前端自绘（.titlebar-controls，跟随主题，
    // 系统截屏与页面截图都可见）；图标+标题同样由前端自绘成低亮度样式；mac/linux 保持原生栏不受影响
    ...(process.platform === 'win32' ? { titleBarStyle: 'hidden' } : {}),
    show: false,
    // macOS 隐藏标题栏（Windows 保持系统标题栏）；红绿灯由前端侧边栏自绘，原生的一组比侧边栏宽、会戳进内容区
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' } : {}),
    // 开发模式的窗口/任务栏图标；打包后任务栏图标随 exe 资源
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: backendPort
        ? [`--agentteam-api=http://127.0.0.1:${backendPort}`, `--agentteam-token=${backendToken}`]
        : [],
    },
  })

  // macOS 自绘红绿灯：隐藏原生红绿灯，宽度才能与 56px 侧边栏对齐
  if (process.platform === 'darwin') win.setWindowButtonVisibility(false)

  if (isDev) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173')
    win.show()
  } else {
    // 先显示启动等待页，后端就绪后由 whenReady 切换到前端
    win.loadFile(path.join(__dirname, 'boot.html'))
    win.show()
  }

  // 外部链接（如模型控制台）与 mailto/tel 一律交给系统处理，不在应用内开新窗口
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(?:https?:|mailto:|tel:)/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  // 新窗口之外的第二道防线：当前窗口的页内跳转（消息里的普通 <a href> 链接等）。
  // 只允许应用自身页面（同文件路径导航/站内 hash；dev 下同源 http）存活，其余一律拦截：
  // http(s)/mailto/tel 转系统处理，相对路径/file:/其它协议直接阻断——既防外部网页把应用窗口
  // 整个顶掉，也防相对链接把窗口导航到磁盘/未知页面（窗口里注入着带本地访问令牌的 API 桥）
  win.webContents.on('will-navigate', (e, url) => {
    const cur = win.webContents.getURL()
    const base = (u) => u.split('#')[0].split('?')[0]
    let internal = false
    if (url.startsWith('file://')) {
      internal = base(url) === base(cur)
    } else if (/^https?:/i.test(url) && /^https?:/i.test(cur)) {
      try {
        internal = new URL(url).origin === new URL(cur).origin
      } catch {
        internal = false
      }
    }
    if (!internal) {
      e.preventDefault()
      if (/^(?:https?:|mailto:|tel:)/i.test(url)) shell.openExternal(url)
    }
  })

  // 点关闭按钮先询问：界面就绪后交给前端弹应用内样式的确认框；引导页阶段（后端启动中）直接退出
  win.on('close', (e) => {
    if (quitting) return
    e.preventDefault()
    if (closeUiReady && !win.webContents.isCrashed()) {
      win.webContents.send('app:close-request')
    } else {
      quitting = true
      app.quit()
    }
  })
  // 最大化状态变化推给前端：Windows 自绘窗口控制按钮据此切换最大化/还原图标
  win.on('maximize', () => win.webContents.send('win:maximized', true))
  win.on('unmaximize', () => win.webContents.send('win:maximized', false))

  createTray(win)
  return win
}

// ---------- 数据备份/恢复（设置页「数据管理」通过 preload 调用） ----------

/** 调用本地后端 API（自动携带访问令牌）；带超时，后端假死时不再永久挂起 */
async function backendApi(pathname) {
  const res = await fetch(`http://127.0.0.1:${backendPort}${pathname}`, {
    headers: { 'X-AT-Token': backendToken },
    signal: AbortSignal.timeout(120_000),
  })
  if (!res.ok) throw new Error(`后端接口 ${pathname} 返回 ${res.status}`)
  return res
}

/** 未显式指定目录时弹系统目录选择框 */
async function pickDir(title, specified) {
  if (specified) return specified
  const [win] = BrowserWindow.getAllWindows()
  const r = await dialog.showOpenDialog(win, {
    title,
    properties: ['openDirectory', 'createDirectory'],
  })
  return r.canceled || r.filePaths.length === 0 ? null : r.filePaths[0]
}

/**
 * 导出备份：数据库快照（后端 VACUUM INTO，含未落 WAL 的数据）+ workspace/ 拷入目标目录。
 * 传入 targetDir 可跳过弹窗（自动化测试用）。
 */
ipcMain.handle('data:export', async (_e, targetDir) => {
  try {
    const dir = await pickDir('选择备份保存位置', targetDir)
    if (!dir) return { canceled: true }
    const res = await backendApi('/api/settings/backup/database')
    fs.writeFileSync(path.join(dir, 'agent_team.db'), Buffer.from(await res.arrayBuffer()))
    const wsSrc = path.join(app.getPath('userData'), 'workspace')
    if (fs.existsSync(wsSrc)) fs.cpSync(wsSrc, path.join(dir, 'workspace'), { recursive: true })
    return { ok: true, dir }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

/**
 * 从备份目录恢复：校验 → 确认 → 停后端 → 覆盖数据库（含清除 -wal/-shm 残留）与 workspace → 整体重启。
 * 传入 backupDir 可跳过弹窗（自动化测试用）。
 */
ipcMain.handle('data:import', async (_e, backupDir) => {
  try {
    const dir = await pickDir('选择备份目录', backupDir)
    if (!dir) return { canceled: true }
    const dbSrc = path.join(dir, 'agent_team.db')
    if (!fs.existsSync(dbSrc)) {
      return { ok: false, error: '所选目录中没有 agent_team.db，不是有效的备份目录' }
    }
    const [win] = BrowserWindow.getAllWindows()
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      message: '确定从该备份恢复吗？',
      detail: `将覆盖当前全部数据（数据库与工作区文件），完成后应用会自动重启：\n${dir}`,
      buttons: ['取消', '恢复并重启'],
      defaultId: 1,
      cancelId: 0,
    })
    if (response !== 1) return { canceled: true }

    const dataDir = path.join(app.getPath('userData'), 'data')
    fs.mkdirSync(dataDir, { recursive: true })
    // 停后端：先置 quitting，避免触发"后端意外退出"弹窗
    quitting = true
    if (backend && backend.exitCode === null) {
      stopBackend()
      await new Promise((resolve) => backend.once('exit', resolve))
    }
    // WAL/SHM 残留会污染恢复后的库，必须一并清掉
    for (const suffix of ['', '-wal', '-shm']) {
      fs.rmSync(path.join(dataDir, `agent_team.db${suffix}`), { force: true })
    }
    fs.copyFileSync(dbSrc, path.join(dataDir, 'agent_team.db'))
    // 工作区先拷到暂存目录再整体替换：先删后拷在中途失败（磁盘满等）会留下半恢复状态
    const wsSrc = path.join(dir, 'workspace')
    const wsDest = path.join(app.getPath('userData'), 'workspace')
    const wsStaging = path.join(app.getPath('userData'), 'workspace.restore-tmp')
    fs.rmSync(wsStaging, { recursive: true, force: true })
    if (fs.existsSync(wsSrc)) fs.cpSync(wsSrc, wsStaging, { recursive: true })
    fs.rmSync(wsDest, { recursive: true, force: true })
    if (fs.existsSync(wsStaging)) fs.renameSync(wsStaging, wsDest)
    else fs.mkdirSync(wsDest, { recursive: true })

    app.relaunch()
    app.exit(0)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('data:open-dir', async () => {
  await shell.openPath(app.getPath('userData'))
  return { ok: true }
})

// 用系统默认方式打开本机文件/文件夹（工作区文件快捷打开）；openPath 成功返回 ''，失败返回错误描述
ipcMain.handle('shell:open-path', async (_e, p) => {
  if (typeof p !== 'string' || !p.trim()) return { ok: false, error: '路径为空' }
  const err = await shell.openPath(p)
  return err ? { ok: false, error: err } : { ok: true }
})

// 在文件管理器中定位文件（高亮显示，如登录态 json）；路径不存在时静默成功由调用方兜底
ipcMain.handle('shell:show-item', (_e, p) => {
  if (typeof p !== 'string' || !p.trim()) return { ok: false, error: '路径为空' }
  shell.showItemInFolder(p)
  return { ok: true }
})

// 粘贴附件：File API 区分不了文件夹，由主进程 stat 判定
ipcMain.handle('shell:stat', (_e, p) => {
  try {
    return { ok: true, isDir: fs.statSync(p).isDirectory() }
  } catch {
    return { ok: false }
  }
})

// 无源文件的剪贴板图片（截图、聊天里复制的图片）落盘临时目录，返回可附件化的路径
ipcMain.handle('clipboard:save-image', (_e, data) => {
  try {
    const dir = path.join(app.getPath('temp'), 'agent-team-paste')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `paste-${Date.now()}.png`)
    fs.writeFileSync(file, Buffer.from(data))
    return { ok: true, path: file }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

// ---------- 系统设置（开机自启 / 主题外观） ----------

ipcMain.handle('app:get-login-item', () => app.getLoginItemSettings().openAtLogin)

ipcMain.handle('app:set-login-item', (_e, open) => {
  app.setLoginItemSettings({ openAtLogin: !!open })
  return app.getLoginItemSettings().openAtLogin
})

ipcMain.handle('system:set-theme', (_e, theme) => {
  // 存用户偏好（含 system）：overlay 配色在 applyNativeTheme 内解析
  const pref = theme === 'system' || theme === 'light' || theme === 'dark' ? theme : 'system'
  applyNativeTheme(pref)
  saveSystemSetting('theme', pref)
  return pref
})

// ---------- 应用更新（设置页「关于」+ 全局弹窗）：逻辑在 update-service.js（main 与更新自测脚本共用） ----------

const updateService = require('./update-service')

// ---------- 原生文件选择（系统资源管理器对话框） ----------

/**
 * mode=file：openFile，multi 时可多选；mode=dir：openDirectory。
 * 返回路径数组（目录也是数组单项）；取消返回 null。
 */
ipcMain.handle('dialog:pick', async (_e, opts) => {
  const { mode = 'file', title, defaultPath, multi = false } = opts ?? {}
  const [win] = BrowserWindow.getAllWindows()
  const r = await dialog.showOpenDialog(win, {
    title: title ?? (mode === 'dir' ? '选择文件夹' : '选择文件'),
    defaultPath: defaultPath || undefined,
    properties:
      mode === 'dir'
        ? ['openDirectory', 'createDirectory']
        : multi
          ? ['openFile', 'multiSelections']
          : ['openFile'],
  })
  return r.canceled || r.filePaths.length === 0 ? null : r.filePaths
})

/**
 * 文本另存为（聊天记录导出等）：系统保存对话框选择位置后写入；取消返回 { canceled: true }。
 */
ipcMain.handle('file:save-text', async (_e, { defaultName, content }) => {
  try {
    const [win] = BrowserWindow.getAllWindows()
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: '导出聊天记录',
      defaultPath: defaultName,
      filters: [
        { name: 'Markdown', extensions: ['md'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    })
    if (canceled || !filePath) return { canceled: true }
    fs.writeFileSync(filePath, content, 'utf-8')
    return { ok: true, path: filePath }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

// ---------- 自绘红绿灯（macOS 侧边栏顶部的窗口控制按钮） ----------

ipcMain.on('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize())

ipcMain.on('win:toggle-maximize', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  if (!win) return
  if (win.isMaximized()) win.unmaximize()
  else win.maximize()
})

// ---------- 关闭确认（应用内样式弹窗，由渲染进程绘制与响应） ----------

ipcMain.on('app:close-ui-ready', () => {
  closeUiReady = true
  // 前端界面就绪：此时更新弹窗组件已挂载，启动自动检查的结果推送能送达（每次启动检查一次，失败静默）
  updateService.startupCheck()
})

ipcMain.on('app:close-choice', (_e, choice) => {
  const [win] = BrowserWindow.getAllWindows()
  if (choice === 'minimize') {
    if (win) win.hide()
  } else {
    quitting = true
    app.quit()
  }
})

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (win) showMain(win)
  })

  app.whenReady().then(async () => {
    // 音乐律动：getDisplayMedia 系统回环采集（Windows）免弹窗自动放行——渲染层只取音轨做频谱，视频轨立即关闭。
    // 只在本应用的 session 内生效；屏幕画面不会流出到任何地方。
    // Windows 直接回传合成的最小屏幕源，不走 desktopCapturer.getSources：
    // 该调用在 Windows 上每次都会同步阻塞主进程约 2 秒（实测 1.6–2.6s），期间点击/键盘/窗口按钮/托盘 IPC 全部排队；
    // 旧实现靠 5 分钟 TTL 的屏幕源缓存在正常情况下掩盖了它，但后台超时或系统掐断回环音轨后的首次重试会撞上冷枚举，
    // 表现就是「后台一段时间回来卡几秒」。渲染层拿到流即停视频轨，只需主屏能开回环音频，合成源足够且零阻塞。
    if (process.platform === 'win32') {
      session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
        callback({ video: { id: 'screen:0:0', name: 'Screen' }, audio: 'loopback' })
      })
    } else {
      // 非 Windows 保留屏幕源枚举与缓存（不会产生回环音轨，仅维持原有行为）
      let screenCache = null
      let screenCacheAt = 0
      const SCREEN_CACHE_TTL = 5 * 60_000
      session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
        const now = Date.now()
        const cached = screenCache && now - screenCacheAt < SCREEN_CACHE_TTL
        const lookup = cached ? Promise.resolve(screenCache) : desktopCapturer.getSources({ types: ['screen'] })
        lookup.then((sources) => {
          if (!cached) { screenCache = sources; screenCacheAt = now }
          if (sources.length) callback({ video: sources[0], audio: 'loopback' })
          else callback({})
        }).catch(() => callback({}))
      })
      setTimeout(() => {
        desktopCapturer.getSources({ types: ['screen'] }).then((sources) => {
          screenCache = sources
          screenCacheAt = Date.now()
        }).catch(() => {})
      }, 5000)
    }
    if (isDev) {
      createWindow()
    } else {
      try {
        // 端口与令牌必须在创建窗口前确定：webPreferences.additionalArguments 只能创建时传入
        backendPort = await getFreePort()
        backendToken = loadOrCreateToken()
        const win = createWindow()
        await startBackend()
        // 前端产物：打包态在 extraResources 的 resources/web，开发态直接读 web/dist（vite 构建输出）
        win.loadFile(app.isPackaged
          ? path.join(RESOURCE_ROOT, 'web', 'index.html')
          : path.join(__dirname, 'web', 'dist', 'index.html'))
      } catch (err) {
        // 启动期间用户主动关窗（quitting=true）时后端是被我们停掉的：静默退出不弹误导错误框
        if (!quitting) {
          dialog.showErrorBox('启动失败', `后端服务未能启动：\n${err.message}`)
        }
        app.quit()
        return
      }
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('before-quit', () => {
    quitting = true
    stopBackend()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
