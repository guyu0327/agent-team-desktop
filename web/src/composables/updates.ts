import { computed, ref } from 'vue'
import { desktop, type UpdateState } from '@/api/desktop'

// 应用更新全局状态：全局更新弹窗、设置页关于红标签与红点提醒共用同一状态源（主进程推送）
const state = ref<UpdateState | null>(null)
let unbind: (() => void) | null = null

// 弹窗关闭标记：用户 × / 稍后 关掉后不再自动弹；发现新版、下载完成询问、下载失败时重新弹出
const dismissed = ref(false)
const updateStarting = ref(false)
const updateStartFailed = ref(false)

if (desktop?.getUpdateState) {
  desktop
    .getUpdateState()
    .then((s) => {
      state.value = s
    })
    .catch(() => {
      state.value = null
    })
  unbind = desktop.onUpdateEvent?.((s) => {
    state.value = s
    if (s.phase !== 'available' && s.phase !== 'error') { updateStarting.value = false; updateStartFailed.value = false }
    if (s.phase === 'available' || s.phase === 'downloading') updateStartFailed.value = false
    if (s.phase === 'error') updateStarting.value = false
    // 需要用户知悉的推进（发现新版 / 下载完成询问 / 下载失败）都重弹：用户上次关掉的是旧状态
    if (s.phase === 'available' || s.phase === 'downloaded' || s.phase === 'error') dismissed.value = false
  }) ?? null
}

export const updateState = state

/** 点击「立即更新」后的前端即时反馈：在 IPC/主进程开始下载前就让按钮离开可点击态 */
export { updateStarting, updateStartFailed }

export function beginUpdateDownload() {
  if (updatePhase.value !== 'available' && updatePhase.value !== 'error') return false
  // 连续点击保护：首次点击已进入启动中，后续点击不再重复发起 IPC（避免失败回调误报）
  if (updateStarting.value) return false
  updateStarting.value = true
  updateStartFailed.value = false
  return true
}

export function finishUpdateDownloadStart() {
  updateStarting.value = false
}

export function failUpdateDownloadStart() {
  updateStarting.value = false
  updateStartFailed.value = true
}

export const updatePhase = computed(() => state.value?.phase ?? 'idle')

// 有待处理的新版本（已发现 / 下载中 / 已就绪；下载失败但拿得到版本也算——红标签是重试入口）：
// 侧边栏设置入口红点、设置页「关于」导航项红点与红标签共用这一依据，只要没装上新版本就一直亮着
export const hasUpdatePending = computed(() => {
  const s = state.value
  if (!s) return false
  if (s.phase === 'available' || s.phase === 'downloading' || s.phase === 'downloaded') return true
  return s.phase === 'error' && !!s.latestVersion
})

// 弹窗显示：发现新版直接弹；下载中延续显示进度（中途关掉则后台继续，完成时重新弹出询问）；
// 下载完成弹询问；下载失败弹提示与重试
export const showUpdateModal = computed(() => {
  const s = state.value
  if (!s || dismissed.value) return false
  if (s.phase === 'available' || s.phase === 'downloading' || s.phase === 'downloaded') return true
  return s.phase === 'error' && !!s.latestVersion
})

export function dismissUpdateModal() {
  dismissed.value = true
}

/** 从设置页关于红标签重新打开弹窗（状态在主进程，重开不丢） */
export function openUpdateModal() {
  dismissed.value = false
}

if (import.meta.env.DEV) {
  // HMR/热重载时解绑避免重复订阅
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      unbind?.()
    })
  }
}
