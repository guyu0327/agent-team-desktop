import { ref } from 'vue'

/** 全局秒级心跳：所有卡牌倒计时共用一个 ticker，避免每卡一个定时器。
 *  过期卡过滤也读它——Date.now() 不具响应性，卡片列表的 computed 不会因超时而重算 */
export const now = ref(Date.now())
let started = false

export function ensureTicker() {
  if (started) return
  started = true
  setInterval(() => {
    now.value = Date.now()
  }, 1000)
}

/** 卡片截止时刻（收到事件时 + waitSeconds）；无 waitSeconds 的旧事件返回 null（不显示倒计时也不过滤） */
export function deadlineOf(waitSeconds: number | undefined): number | null {
  if (!waitSeconds || waitSeconds <= 0) return null
  return Date.now() + waitSeconds * 1000
}

export function remainingSeconds(deadline: number | null | undefined): number | null {
  if (!deadline) return null
  ensureTicker()
  return Math.max(0, Math.ceil((deadline - now.value) / 1000))
}

/** mm:ss 倒计时文案 */
export function formatRemaining(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
