import type { Message } from '@/types'

/**
 * 后台任务唤醒附注（senderId=bgtask 的 user 消息）：模型侧按用户轮次参与上下文
 * （智能体借此被唤醒并汇报结果），界面各视图与导出一律不展示——任务状态由胶囊承载。
 */
export function isBgWakeNote(msg: Message): boolean {
  return msg.senderType === 'user' && msg.senderId === 'bgtask'
}
