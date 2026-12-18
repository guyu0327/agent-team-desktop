import type { Agent } from '@/types'
import { agentUsage } from '@/api/agent'
import { confirmAction } from '@/composables/confirm'
import { showToast } from '@/composables/toast'
import { t, locale } from '@/i18n'

/** 列表分隔符：跟随当前语言 */
function sep(): string {
  return locale.value === 'en' ? ', ' : '、'
}

/**
 * 删除智能体的确认框（含影响面查询）：仍在场的单聊/群聊与将连带解散的群聊
 * 写进确认文案，查询失败回退通用文案不打扰删除流程。通讯录列表与详情页共用。
 */
export async function confirmDeleteAgent(agent: Pick<Agent, 'id' | 'name'>): Promise<boolean> {
  let message = t('contact.deleteMsg', { name: agent.name })
  try {
    const usage = await agentUsage(agent.id)
    const parts: string[] = []
    if (usage.singles > 0) parts.push(t('contact.usageSingles', { n: usage.singles }))
    if (usage.groups > 0) parts.push(t('contact.usageGroups', { n: usage.groups }))
    if (parts.length > 0) {
      message = t('contact.deleteUsage', { name: agent.name, list: parts.join(sep()) })
    }
    // 将连带解散的群单独成句，避免嵌进「还有…在场」句式里读不顺
    if (usage.dissolves?.length > 0) {
      message += t('contact.usageDissolve', { names: usage.dissolves.join(sep()) })
    }
  } catch {
    // 影响面查询失败，按通用确认文案走
  }
  return confirmAction({
    title: t('contact.deleteWarn'),
    message,
    confirmText: t('contact.deleteOk'),
    danger: true,
  })
}

/** 删除完成后的连带解散提示：让用户知道哪些群因成员不足消失了 */
export function notifyDissolved(names: string[]) {
  if (names.length > 0) {
    showToast(t('contact.dissolvedToast', { names: names.join(sep()) }))
  }
}
