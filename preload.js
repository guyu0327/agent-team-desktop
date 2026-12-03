const { contextBridge, ipcRenderer, webUtils } = require('electron')

// main 通过 webPreferences.additionalArguments 传入桌面模式下的本地后端地址与访问令牌；
// Vite 开发模式没有这些参数，前端走同源代理且后端不校验令牌
const readArg = (name) => {
  const prefix = `--agentteam-${name}=`
  const arg = process.argv.find((a) => a.startsWith(prefix))
  return arg ? arg.slice(prefix.length) : null
}

contextBridge.exposeInMainWorld('agentTeam', {
  apiBase: readArg('api'),
  token: readArg('token'),
  // 桌面壳平台（process.platform），前端据此做 macOS 布局适配；浏览器模式无此字段
  platform: process.platform,
  // 数据管理（非桌面模式下为 undefined，设置页据此隐藏入口）
  exportBackup: (targetDir) => ipcRenderer.invoke('data:export', targetDir ?? null),
  importBackup: (backupDir) => ipcRenderer.invoke('data:import', backupDir ?? null),
  openDataDir: () => ipcRenderer.invoke('data:open-dir'),
  // 打开本机文件/文件夹（工作区文件快捷打开）；返回 { ok, error? }
  openPath: (p) => ipcRenderer.invoke('shell:open-path', p),
  // 在文件管理器中定位文件并高亮（登录态 json 等）；返回 { ok, error? }
  showInFolder: (p) => ipcRenderer.invoke('shell:show-item', p),
  // 粘贴附件支持：statPath 判定是否文件夹；saveClipboardImage 把无源剪贴板图片写入临时文件并返回路径
  statPath: (p) => ipcRenderer.invoke('shell:stat', p),
  saveClipboardImage: (buf) => ipcRenderer.invoke('clipboard:save-image', buf),
  // 原生文件选择：pickFiles 返回路径数组，pickDirectory 返回单个路径，取消均返回 null
  pickFiles: (opts) => ipcRenderer.invoke('dialog:pick', { mode: 'file', ...opts }),
  pickDirectory: (opts) =>
    ipcRenderer.invoke('dialog:pick', { mode: 'dir', ...opts }).then((r) => (r ? r[0] : null)),
  // 文本另存为：系统保存对话框选择位置后写入（聊天记录导出等）；取消返回 { canceled: true }
  saveTextFile: (defaultName, content) => ipcRenderer.invoke('file:save-text', { defaultName, content }),
  // 系统设置：开机自启状态读取与切换（getLoginItem 返回当前是否自启）；主题外观切换并持久化
  getLoginItem: () => ipcRenderer.invoke('app:get-login-item'),
  setLoginItem: (open) => ipcRenderer.invoke('app:set-login-item', open),
  setTheme: (theme) => ipcRenderer.invoke('system:set-theme', theme),
  // 拖拽文件转本机绝对路径（Electron 44 起 File.path 已移除）；非桌面模式下无此方法
  pathForFile: (file) => webUtils.getPathForFile(file),
  // 自绘红绿灯（macOS）：侧边栏顶部按钮触发的窗口控制
  windowMinimize: () => ipcRenderer.send('win:minimize'),
  windowToggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
  // 关闭确认：主进程拦截关闭后通知前端弹应用内样式的确认框，前端回报用户选择；
  // 界面挂载后先上报就绪，此后点关闭不再走原生对话框
  closeUiReady: () => ipcRenderer.send('app:close-ui-ready'),
  onCloseRequest: (cb) => ipcRenderer.on('app:close-request', () => cb()),
  closeChoice: (choice) => ipcRenderer.send('app:close-choice', choice),
})
