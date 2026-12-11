import { request } from './http'
import type { BackgroundTask } from '@/types'

/** 某会话的后台任务全量列表（胶囊打开时拉取，之后靠 bgtask_end 事件与轮询增量更新） */
export function listBackgroundTasks(conversationId: string): Promise<BackgroundTask[]> {
  return request(`/conversations/${conversationId}/background-tasks`)
}

/** 用户手动终止后台任务：不经过模型审批链，直接向进程树发终止信号 */
export function stopBackgroundTask(taskId: string): Promise<{ result: string }> {
  return request(`/background-tasks/${taskId}`, { method: 'DELETE' })
}
