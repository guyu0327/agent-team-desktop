import { t } from '@/i18n'
import type { RoundStats } from '@/types'

/** 秒/分时长文案：{n}秒 与 {m}分{s}秒 */
export function formatDuration(ms: number): string {
  const total = Math.max(1, Math.round(ms / 1000))
  if (total < 60) return t('chat.durSec', { n: total })
  return t('chat.durMin', { m: Math.floor(total / 60), s: total % 60 })
}

/** 「本轮 4 次工具 · 1 次被拒 · 耗时3分12秒」样式；被拒为 0 时省略中间段 */
export function formatRoundStats(s: RoundStats): string {
  const parts = [t('chat.roundTools', { n: s.toolCalls })]
  if (s.deniedOps > 0) parts.push(t('chat.roundDenied', { n: s.deniedOps }))
  parts.push(t('chat.roundDuration', { d: formatDuration(s.durationMs) }))
  return parts.join(' · ')
}
