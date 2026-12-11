import { desktop } from '@/api/desktop'
import { setSystemLanguage } from '@/api/settings'
import { setLocale, type AppLang } from '@/i18n'

/** 主题外观与语言：localStorage 持久化（渲染层），主题另经桌面壳持久化并同步原生标题栏配色 */
export type ThemeMode = 'system' | 'dark' | 'light'
export type { AppLang }

const THEME_KEY = 'system-theme'
const LANG_KEY = 'system-lang'

/** 操作系统深浅色（跟随系统模式解析用） */
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')

export function currentTheme(): ThemeMode {
  const v = localStorage.getItem(THEME_KEY)
  return v === 'dark' || v === 'light' ? v : 'system'
}

/** 偏好解析为实际主题：system 跟随操作系统，其余按偏好 */
export function resolvedTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode !== 'system') return mode
  return systemDark.matches ? 'dark' : 'light'
}

/** 把解析后的实际主题落到 DOM，并通知桌面壳同步原生标题条（themeSource 记录用户偏好） */
function applyResolved(mode: ThemeMode) {
  document.documentElement.dataset.theme = resolvedTheme(mode)
  void desktop?.setTheme?.(mode)
}

let systemListenerBound = false

export function applyTheme(mode: ThemeMode) {
  localStorage.setItem(THEME_KEY, mode)
  // 跟随系统模式下，操作系统切换深浅色时实时换肤（监听只绑一次，回调按当前偏好决定是否生效）
  if (!systemListenerBound) {
    systemDark.addEventListener('change', () => {
      if (currentTheme() === 'system') applyResolved('system')
    })
    systemListenerBound = true
  }
  applyResolved(mode)
}

export function currentLang(): AppLang {
  return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'zh'
}

export function applyLang(lang: AppLang) {
  localStorage.setItem(LANG_KEY, lang)
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'
  setLocale(lang)
  // 同步给后端：智能体的回复语言跟随系统语言（失败静默，不影响界面语言切换）
  setSystemLanguage(lang).catch(() => {})
}
