import { t } from '@/i18n'

/** 应用更新状态机（主进程推送，全局更新弹窗与设置页「关于」红标签共用）：idle→checking→latest/available→downloading→downloaded；任一步失败进 error */
export interface UpdateState {
  phase: 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'downloaded' | 'error'
  currentVersion?: string
  latestVersion?: string
  /** 更新内容（与 GitHub Release 正文同源的 markdown 文本） */
  notes?: string
  percent?: number
  speed?: number
  transferred?: number
  total?: number
  error?: string
}

/** Electron 桌面壳通过 preload 注入的原生能力（window.agentTeam） */
export interface DesktopBridge {
  apiBase: string
  token: string
  /** 桌面壳平台（process.platform），浏览器模式无此字段 */
  platform?: string
  /** 数据管理 */
  exportBackup: (targetDir?: string) => Promise<{ ok: boolean; dir?: string; error?: string; canceled?: boolean }>
  importBackup: (backupDir?: string) => Promise<{ ok: boolean; error?: string; canceled?: boolean }>
  openDataDir: () => Promise<{ ok: boolean }>
  /** 用系统默认方式打开本机文件/文件夹（工作区文件快捷打开） */
  openPath?: (p: string) => Promise<{ ok: boolean; error?: string }>
  /** 在文件管理器中定位文件并高亮（登录态 json 等） */
  showInFolder?: (p: string) => Promise<{ ok: boolean; error?: string }>
  /** 判定路径是否文件夹（粘贴附件时 File API 区分不了） */
  statPath?: (p: string) => Promise<{ ok: boolean; isDir?: boolean }>
  /** 无源剪贴板图片（截图等）落盘临时文件，返回可附件化路径 */
  saveClipboardImage?: (buf: Uint8Array) => Promise<{ ok: boolean; path?: string; error?: string }>
  /** 原生文件选择：返回所选路径数组，取消返回 null */
  pickFiles: (opts?: { title?: string; defaultPath?: string; multi?: boolean }) => Promise<string[] | null>
  pickDirectory: (opts?: { title?: string; defaultPath?: string }) => Promise<string | null>
  /** 文本另存为：系统保存对话框选位置后写入（聊天记录导出等），取消返回 canceled */
  saveTextFile?: (
    defaultName: string,
    content: string,
  ) => Promise<{ ok?: boolean; path?: string; error?: string; canceled?: boolean }>
  /** 系统设置：开机自启。getLoginItem 返回当前状态；setLoginItem 切换并返回实际生效状态 */
  getLoginItem?: () => Promise<boolean>
  setLoginItem?: (open: boolean) => Promise<boolean>
  /** 系统设置：切换主题外观（同步原生标题栏配色并持久化），返回实际生效主题 */
  setTheme?: (theme: 'system' | 'dark' | 'light') => Promise<'system' | 'dark' | 'light'>
  /** 应用更新：检查新版 → 全局弹窗里 前往下载页手动装 或 立即更新应用内下载（完成后询问退出安装）；浏览器模式无此组方法 */
  checkForUpdate?: () => Promise<{ ok: boolean; error?: string }>
  openUpdatePage?: () => Promise<{ ok: boolean }>
  downloadUpdate?: () => Promise<{ ok: boolean; error?: string }>
  cancelUpdate?: () => Promise<{ ok: boolean; error?: string }>
  installUpdate?: () => Promise<{ ok: boolean; error?: string }>
  getUpdateState?: () => Promise<UpdateState>
  /** 订阅主进程状态推送，返回解绑函数 */
  onUpdateEvent?: (cb: (s: UpdateState) => void) => () => void
  /** 拖拽文件转本机绝对路径（同步），仅桌面模式可用 */
  pathForFile?: (file: File) => string
  /** 自绘窗口控制（macOS 红绿灯 / Windows 标题条三钮）：窗口最小化 / 最大化-还原切换 */
  windowMinimize: () => void
  windowToggleMaximize: () => void
  /** 最大化状态变化推送（Windows 三钮切最大化/还原图标），返回解绑函数；浏览器模式无此方法 */
  onMaximizedChange?: (cb: (v: boolean) => void) => () => void
  /** 关闭确认：界面就绪上报后，点关闭由前端弹应用内确认框 */
  closeUiReady: () => void
  onCloseRequest: (cb: () => void) => void
  closeChoice: (choice: 'minimize' | 'quit') => void
}

export const desktop = (window as any).agentTeam as DesktopBridge

/** 用系统默认方式打开本机文件/文件夹；返回错误文案，null 表示成功（浏览器模式不支持） */
export async function openLocalPath(path: string): Promise<string | null> {
  if (!desktop?.openPath) return t('common.openDesktopOnly')
  const r = await desktop.openPath(path)
  return r?.ok ? null : r?.error || t('common.openFailed')
}

/** 在文件管理器中定位文件并高亮（登录态 json 等）；返回错误文案，null 表示成功 */
export async function showLocalItem(path: string): Promise<string | null> {
  if (!desktop?.showInFolder) return t('common.openDesktopOnly')
  const r = await desktop.showInFolder(path)
  return r?.ok ? null : r?.error || t('common.openFailed')
}

/** 从路径提取文件/文件夹名（兼容 \ 与 /） */
export function pathBasename(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '')
  const idx = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'))
  return idx >= 0 ? trimmed.slice(idx + 1) : trimmed
}
