import type { Message } from '@/types'

/**
 * 后台任务唤醒附注（senderId=bgtask 的 user 消息）：模型侧按用户轮次参与上下文
 * （智能体借此被唤醒并汇报结果），界面各视图与导出一律不展示——任务状态由胶囊承载。
 */
export function isBgWakeNote(msg: Message): boolean {
  return msg.senderType === 'user' && msg.senderId === 'bgtask'
}

/**
 * 续跑隐藏消息（senderId=turn_continue 的 user 消息）：模型侧参与上下文（交代中断前进度与工具记录），
 * 界面与导出不展示——中断由「继续」入口承载，续跑完成后用户只需看到后续回复。
 */
export function isTurnContinueNote(msg: Message): boolean {
  return msg.senderType === 'user' && msg.senderId === 'turn_continue'
}

/** 界面/导出不展示的内部用户消息（后台任务唤醒附注、中断续跑通知） */
export function isHiddenUserNote(msg: Message): boolean {
  return isBgWakeNote(msg) || isTurnContinueNote(msg)
}
