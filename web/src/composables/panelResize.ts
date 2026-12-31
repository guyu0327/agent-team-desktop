/** 左侧列表栏宽度：拖右边界调整、双击还原默认，localStorage 记忆并跨页面共用同一宽度 */

export const PANEL_WIDTH_KEY = 'list-panel-width'
export const PANEL_DEFAULT_WIDTH = 260
export const PANEL_MIN_WIDTH = 200
export const PANEL_MAX_WIDTH = 480

/** 夹紧到合法范围：下限 200，上限 480 且给右侧内容区至少留 360px */
export function clampPanelWidth(w: number): number {
  const viewportMax = Math.max(PANEL_MIN_WIDTH, window.innerWidth - 360)
  return Math.min(Math.max(Math.round(w), PANEL_MIN_WIDTH), Math.min(PANEL_MAX_WIDTH, viewportMax))
}

/** 应用宽度到全局 CSS 变量；传 null 还原默认（移除覆盖，回落 SCSS 中的 260px） */
export function applyPanelWidth(w: number | null): void {
  if (w == null) {
    document.documentElement.style.removeProperty('--panel-width')
    return
  }
  document.documentElement.style.setProperty('--panel-width', `${clampPanelWidth(w)}px`)
}

/** 启动时应用上次拖出的宽度，避免首屏/切页闪一下默认宽度 */
export function initPanelWidth(): void {
  try {
    const saved = Number(localStorage.getItem(PANEL_WIDTH_KEY))
    if (Number.isFinite(saved) && saved > 0) applyPanelWidth(saved)
  } catch {
    /* localStorage 不可用时使用默认宽度 */
  }
}

export function savePanelWidth(w: number): void {
  const clamped = clampPanelWidth(w)
  applyPanelWidth(clamped)
  try {
    localStorage.setItem(PANEL_WIDTH_KEY, String(clamped))
  } catch {
    /* 记忆失败不影响本次使用 */
  }
}

export function resetPanelWidth(): void {
  applyPanelWidth(null)
  try {
    localStorage.removeItem(PANEL_WIDTH_KEY)
  } catch {
    /* 清理失败不影响本次还原 */
  }
}