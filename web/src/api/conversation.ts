import type { AskRequest, Attachment, BrowseActivityItem, Conversation, CustomCommand, Message, MessageQuote, OpGrant, OpRequest, PlanRequest, RoundStats, TodoItem, ToolActivityItem, TurnState, WebActivityItem } from '@/types'
import { t } from '@/i18n'
import { API_TOKEN, apiHeaders, apiUrl } from './base'
import { request } from './http'

export interface MessagePage {
  list: Message[]
  hasMore: boolean
}

/** 联网活动实时事件（web_activity）：phase=start 执行中，phase=end 带结果（搜索站点/页面标题） */
export interface WebActivityEvent extends WebActivityItem {
  phase: 'start' | 'end'
  agentId: string
  agentName: string
  conversationId: string
}

/** 浏览器操作实时事件（browser_activity）：phase=end 带结果与自动截图路径 */
export interface BrowseActivityEvent extends BrowseActivityItem {
  phase: 'start' | 'end'
  agentId: string
  agentName: string
  conversationId: string
}

/** 通用工具调用实时事件（tool_activity）：文件/命令/技能等非自展示工具 */
export interface ToolActivityEvent extends ToolActivityItem {
  phase: 'start' | 'end'
  agentId: string
  agentName: string
  conversationId: string
}

export function listConversations(): Promise<Conversation[]> {
  return request('/conversations')
}

/** 定时任务会话（category=task），任务页左侧列表用 */
export function listTaskConversations(): Promise<Conversation[]> {
  return request('/tasks/conversations')
}

/** 历史会话（已归档）列表，按归档时间倒序；agentId 非空时只回与其绑定的会话 */
export function listArchivedConversations(agentId?: string): Promise<Conversation[]> {
  const query = agentId ? `?archived=true&agentId=${encodeURIComponent(agentId)}` : '?archived=true'
  return request(`/conversations${query}`)
}

/** 归档到历史会话（后端会先中断进行中的回复/协作） */
export function archiveConversation(id: string): Promise<void> {
  return request(`/conversations/${id}/archive`, { method: 'POST', body: {} })
}

/** 从历史会话恢复到消息列表（单聊冲突时原活跃会话自动入历史） */
export function restoreConversation(id: string): Promise<Conversation> {
  return request(`/conversations/${id}/restore`, { method: 'POST', body: {} })
}

/** 重置群聊：旧群归档进历史会话，原群名/成员/聊天模式重建新群 */
export function resetGroupConversation(id: string): Promise<Conversation> {
  return request(`/conversations/${id}/reset`, { method: 'POST', body: {} })
}

export function createSingle(agentId: string): Promise<Conversation> {
  return request('/conversations/single', { method: 'POST', body: { agentId } })
}

export function createGroup(
  name: string,
  memberIds: string[],
  chatMode: 'passive' | 'free' = 'passive',
  hostAgentId?: string | null,
  workspace?: string | null,
): Promise<Conversation> {
  return request('/conversations/group', {
    method: 'POST',
    body: { name, memberIds, chatMode, hostAgentId, workspace: workspace || null },
  })
}

/** 设置/更换/清除群聊工作区：workspace 传 null/空串清除；未手动改名的群自动跟随目录名 */
export function setConversationWorkspace(id: string, workspace: string | null): Promise<Conversation> {
  return request(`/conversations/${id}/workspace`, { method: 'PUT', body: { workspace: workspace || '' } })
}

/** 设置/更换群聊编排者（会话角色）：agentId 传空串清除，回到全员依次回复 */
export function setConversationHost(id: string, agentId: string): Promise<void> {
  return request(`/conversations/${id}/host`, { method: 'PUT', body: { agentId } })
}

export function renameConversation(id: string, name: string): Promise<void> {
  return request(`/conversations/${id}/name`, { method: 'PUT', body: { name } })
}

/** 手动重新生成 AI 会话标题（历史会话详情页）：服务端同步概括对话主题，返回新名称 */
export function regenerateConversationTitle(id: string): Promise<{ name: string }> {
  return request(`/conversations/${id}/title`, { method: 'POST', body: {} })
}

export function pinConversation(id: string, pinned: boolean): Promise<void> {
  return request(`/conversations/${id}/pin`, { method: 'PUT', body: { pinned } })
}

/**
 * 会话级模型/推理强度切换（单聊）：一次只改一个字段，另一个传 undefined（后端 null=保持不变）。
 * modelName 传预设内模型 ID，空串清掉回落预设默认；reasoningEffort 传 low/medium/high，空串清掉跟随预设
 */
export function setConversationModel(
  id: string,
  payload: { modelName?: string | null; reasoningEffort?: string | null },
): Promise<void> {
  return request(`/conversations/${id}/model`, { method: 'PUT', body: payload })
}

export function setConversationMode(id: string, mode: 'passive' | 'free'): Promise<void> {
  return request(`/conversations/${id}/mode`, { method: 'PUT', body: { mode } })
}

/** 任务计划确认开关（开启时编排协作 create_team/delegate 前需提交计划经用户批准） */
export function setPlanConfirm(id: string, enabled: boolean): Promise<void> {
  return request(`/conversations/${id}/plan-confirm`, { method: 'PUT', body: { enabled } })
}

/** 计划卡决定：approve 批准 / cancel 取消；返回是否命中在等的请求（false=已超时或已终止） */
export function answerPlan(requestId: string, decision: 'approve' | 'cancel'): Promise<{ answered: boolean }> {
  return request('/conversations/plan-answer', { method: 'POST', body: { requestId, decision } })
}

/** 会话分叉：uptoMessageId 缺省 = 整卷分叉；返回创建的全新活跃会话 */
export async function forkConversation(id: string, uptoMessageId?: string): Promise<Conversation> {
  return request(`/conversations/${id}/fork`, { method: 'POST', body: { uptoMessageId: uptoMessageId ?? null } })
}

export function markRead(id: string): Promise<void> {
  return request(`/conversations/${id}/read`, { method: 'POST', body: {} })
}

/** 标记未读：服务端把 lastReadAt 回拨到最后一条非用户消息之前，未读数 ≥1，打开会话即恢复已读 */
export function markUnread(id: string): Promise<void> {
  return request(`/conversations/${id}/unread`, { method: 'POST', body: {} })
}

export function addMembers(id: string, agentIds: string[]): Promise<Conversation> {
  return request(`/conversations/${id}/members`, { method: 'POST', body: { agentIds } })
}

export function removeMember(id: string, agentId: string): Promise<{ deleted: boolean }> {
  return request(`/conversations/${id}/members/${agentId}`, { method: 'DELETE' })
}

export function deleteConversation(id: string): Promise<void> {
  return request(`/conversations/${id}`, { method: 'DELETE' })
}

export function resetMessages(id: string): Promise<void> {
  return request(`/conversations/${id}/messages`, { method: 'DELETE' })
}

export function stopOrchestration(id: string): Promise<{ stopped: boolean }> {
  return request(`/conversations/${id}/stop`, { method: 'POST', body: {} })
}

/** 审批卡片决定受控操作：decision = once（允许一次）| conversation（本会话允许）| deny（拒绝）| whitelist（浏览器域名加入白名单并放行） */
export function decideOperation(
  id: string,
  requestId: string,
  decision: 'once' | 'conversation' | 'deny' | 'whitelist',
): Promise<{ applied: boolean }> {
  return request(`/conversations/${id}/op-grant`, { method: 'POST', body: { requestId, decision } })
}

/** 本会话已授予的工具授权（审批卡片「本会话允许」落库的类型级授权） */
export function listOpGrants(id: string): Promise<OpGrant[]> {
  return request(`/conversations/${id}/op-grants`)
}

/** 手动开启本会话某类工具授权（工具授权弹层开关），等同审批卡「本会话允许」 */
export function grantOp(id: string, opType: OpGrant['opType']): Promise<{ granted: boolean }> {
  return request(`/conversations/${id}/op-grants/${opType}`, { method: 'PUT' })
}

/** 撤销本会话某一类工具授权（write/edit/shell/browser/computer），撤销即时生效 */
export function revokeOpGrant(id: string, opType: OpGrant['opType']): Promise<{ revoked: boolean }> {
  return request(`/conversations/${id}/op-grants/${opType}`, { method: 'DELETE' })
}

/** 本会话智能审批开关状态：开启时未经会话授权的受控操作申请先由审批官裁决 */
export function getReviewEnabled(id: string): Promise<{ enabled: boolean }> {
  return request(`/conversations/${id}/review`)
}

/** 设置本会话智能审批开关；开启后未授权操作的申请由审批官自动裁决，拿不准才弹卡 */
export function setReviewEnabled(id: string, enabled: boolean): Promise<{ enabled: boolean }> {
  return request(`/conversations/${id}/review`, { method: 'PUT', body: { enabled } })
}

/** 提问卡片回答：answer 为所选项文本或「其他」自由输入；applied=false 表示问题已超时失效 */
export function answerAsk(id: string, requestId: string, answer: string): Promise<{ applied: boolean }> {
  return request(`/conversations/${id}/ask-answer`, { method: 'POST', body: { requestId, answer } })
}

export function listMessages(id: string, before?: number, limit = 50, taskId?: string): Promise<MessagePage> {
  const params = new URLSearchParams()
  if (before !== undefined) params.set('before', String(before))
  params.set('limit', String(limit))
  if (taskId) params.set('taskId', taskId)
  return request(`/conversations/${id}/messages?${params.toString()}`)
}

/** 进入/刷新会话时重算上下文指示（与回合开始同一口径），刷新后不必等下一轮回复才有数值 */
export function getContextSize(id: string): Promise<{
  conversationId: string
  chars: number
  budget: number
  /** 系统提示词等固定注入 */
  sys: number
  /** 工具定义 schema（面板分项） */
  tools: number
  /** 对话历史（面板分项，压缩真正作用的对象） */
  msgs: number
}> {
  return request(`/conversations/${id}/context-size`)
}

/** 会话的回合统计列表（历史详情按 lastMessageId 挂到对应轮次末尾显示） */
export async function getRoundStats(conversationId: string): Promise<RoundStats[]> {
  return request(`/conversations/${conversationId}/round-stats`)
}

export interface SendStreamHandlers {
  onUserMessage?(msg: Message): void
  /** 消息所属会话由 e.conversationId 指定（编排协作时成员消息可能进入其他会话） */
  onReplyStart?(e: { messageId: string; agentId: string; conversationId?: string; taskId?: string; taskName?: string }): void
  /** 一位成员即将开始回复（模型思考窗口，含接龙/依次回复的间隔期，比 reply_start 早） */
  onReplyPending?(e: { agentId: string; conversationId: string }): void
  /** 推理模型的思考过程增量：带 messageId 时渲染进气泡，否则在思考条内展示（不落库、不重放） */
  onThinkingDelta?(e: { agentId: string; conversationId: string; messageId?: string; delta: string }): void
  onDelta?(e: { messageId: string; delta: string; conversationId?: string; replay?: boolean }): void
  onReplyEnd?(e: { messageId: string; agentId: string; content: string; conversationId?: string; webActivity?: WebActivityItem[]; browseActivity?: BrowseActivityItem[]; toolActivity?: ToolActivityItem[]; thinking?: string }): void
  onReplyError?(e: { messageId?: string; agentId?: string; error: string; conversationId?: string }): void
  /** 编排协作中后端新建了项目群 */
  onConversationCreated?(conv: Conversation): void
  /** 编排协作中会话对象有变（如 add_member 中途拉人进群），携带最新会话 */
  onConversationUpdated?(conv: Conversation): void
  /** 编排者开始/结束协调（会话级状态）。mode：task=单聊执行任务 / team=团队协作（缺省 team） */
  onCoordinationStart?(e: { agentId: string; conversationId: string; mode?: 'task' | 'team' }): void
  onCoordinationEnd?(e: { agentId: string; conversationId: string }): void
  /** 自由讨论接龙开始/结束（会话级状态） */
  onDiscussionStart?(e: { conversationId: string }): void
  onDiscussionEnd?(e: { conversationId: string }): void
  /** 受控操作审批请求（写入/修改/执行命令时触发，智能体原地等待决定） */
  onOpRequest?(e: OpRequest): void
  /** 智能体提问卡片（ask_user）：插入消息流等待用户作答，AI 暂停在该问题上 */
  onAskUser?(e: AskRequest): void
  /** 文生图开始/结束（generate_image 执行窗口，按会话展示生成动画） */
  onImageStart?(e: { agentId: string; agentName: string; conversationId: string }): void
  onImageEnd?(e: { conversationId: string }): void
  /** 联网活动（web_search / fetch_webpage 执行上报：搜索词、来源站点、抓取 URL 与结果） */
  onWebActivity?(e: WebActivityEvent): void
  /** 浏览器操作（browser_* 工具执行上报：打开/点击/输入等，end 带自动截图） */
  onBrowseActivity?(e: BrowseActivityEvent): void
  /** 通用工具调用（文件/命令/图片/技能等执行上报，end 带结果状态） */
  onToolActivity?(e: ToolActivityEvent): void
  /** 系统标注消息（微信通道切换处理智能体等），渲染为居中分隔条 */
  onSystemNote?(msg: Message): void
  /** 回合开始/模型调用结束时推送本轮注入上下文与压缩预算（输入区指示条显示「离压缩还有多远」）；real=true 即总量为 provider 实测 token（精确值） */
  onContextSize?(e: { conversationId: string; chars: number; budget: number; sys: number; tools: number; msgs: number; real?: boolean }): void
  /** 上下文压缩开始（后台执行不阻塞回复：上下文指示条上转圈） */
  onCompressStart?(e: { conversationId: string }): void
  /** 压缩结束；ok=false 即失败（本轮按预算截断历史照常回复，指示条转圈变红色叹号、error 点击可看） */
  onCompressEnd?(e: { conversationId: string; ok: boolean; error?: string }): void
  /** 后台任务终结（自然退出/被终止）：任务胶囊刷新状态；自然成功结束还会另有唤醒回合进来 */
  onBgTaskEnd?(e: { conversationId: string; taskId: string; ok: boolean; stopped: boolean; exitCode: number }): void
  /** 任务清单更新（update_todo 写入后实时推送）：全量替换，前端按会话展示进度条 */
  onTodoUpdated?(e: { conversationId: string; todos: TodoItem[] }): void
  /** 回合结束；e.interjected=true 为插话回执流（消息已落库并扇出，主轮仍在流式，勿做回合收尾）；
   *  e.roundStats 为本轮统计（耗时/工具调用/被拒审批），输入区上方浅色一行展示 */
  onDone?(e?: { interjected?: boolean; roundStats?: RoundStats }): void
  /** SSE 断开（EventSource 自动重连）：软中断——只清可由快照重放恢复的瞬态，保留审批/计划/提问卡
   *  （重放不含卡类事件，清了即永久丢失；卡片到点由响应式过期过滤自行消失） */
  onInterrupt?(): void
  /** 任务计划确认卡（编排者 submit_plan 提交，批准/取消后协作才推进） */
  onPlanRequest?(e: PlanRequest): void
}

interface SseBlock {
  event: string
  data: string
}

/**
 * 发送消息并消费后端 SSE 流。resolve 表示流正常走完（含 agent 回复出错但已持久化的情况）；
 * reject 仅在请求本身失败（网络/HTTP 错误）时发生。
 */
export async function sendMessageStream(
  conversationId: string,
  content: string,
  handlers: SendStreamHandlers,
  attachments: Attachment[] = [],
  quote?: MessageQuote | null,
): Promise<void> {
  const res = await fetch(apiUrl(`/api/conversations/${conversationId}/messages`), {
    method: 'POST',
    headers: apiHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      content,
      attachments: attachments.map((a) => ({ path: a.path })),
      quote: quote ? { senderType: quote.senderType, senderName: quote.senderName ?? '', content: quote.content } : undefined,
    }),
  })
  await consumeSse(res, handlers)
}

/** 继续被中断的回合：与发消息同构的 SSE 流（服务端生成隐藏续跑消息并开启新回合） */
export async function continueConversationStream(
  conversationId: string,
  handlers: SendStreamHandlers,
  mode?: 'resume' | 'replan',
): Promise<void> {
  const query = mode ? `?mode=${encodeURIComponent(mode)}` : ''
  const res = await fetch(apiUrl(`/api/conversations/${conversationId}/continue${query}`), {
    method: 'POST',
    headers: apiHeaders({ Accept: 'text/event-stream' }),
  })
  if (!res.ok || !res.body) {
    let message = `${t('chat.continueFailed')} (${res.status})`
    try {
      const data = await res.json()
      if (typeof data?.message === 'string') message = data.message
    } catch {
      /* 非 JSON 错误体 */
    }
    throw new Error(message)
  }
  await consumeSse(res, handlers)
}

/** 回合状态：最新回合是否因应用退出/重启而中断（前端显示「继续」入口） */
export function getTurnState(conversationId: string): Promise<TurnState> {
  return request(`/conversations/${conversationId}/turn-state`)
}

/** 会话任务清单（进入会话/历史详情时拉取；实时更新走 SSE todo_updated） */
export function listTodos(conversationId: string): Promise<TodoItem[]> {
  return request(`/conversations/${conversationId}/todos`)
}

/** 自定义斜杠命令列表（全局 + 当前会话工作区项目命令，同名项目覆盖全局） */
export function listCommands(conversationId: string): Promise<CustomCommand[]> {
  return request(`/conversations/${conversationId}/commands`)
}

/** 手动清空会话任务清单（折叠条清空按钮） */
export function clearTodos(conversationId: string): Promise<{ removed: number }> {
  return request(`/conversations/${conversationId}/todos`, { method: 'DELETE' })
}

async function consumeSse(res: Response, handlers: SendStreamHandlers): Promise<void> {
  const body = res.body!
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let idx: number
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      const block = parseBlock(buffer.slice(0, idx))
      buffer = buffer.slice(idx + 2)
      if (block) dispatch(block, handlers)
    }
  }
}

function parseBlock(block: string): SseBlock | null {
  let event = 'message'
  const dataLines: string[] = []
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
  }
  if (dataLines.length === 0) return null
  return { event, data: dataLines.join('\n') }
}

function dispatch(block: SseBlock, handlers: SendStreamHandlers) {
  let payload: any
  try {
    payload = JSON.parse(block.data)
  } catch {
    return
  }
  switch (block.event) {
    case 'user_message':
      handlers.onUserMessage?.(payload as Message)
      break
    case 'reply_start':
      handlers.onReplyStart?.(payload)
      break
    case 'reply_pending':
      handlers.onReplyPending?.(payload)
      break
    case 'thinking_delta':
      handlers.onThinkingDelta?.(payload)
      break
    case 'delta':
      handlers.onDelta?.(payload)
      break
    case 'reply_end':
      handlers.onReplyEnd?.(payload)
      break
    case 'reply_error':
      handlers.onReplyError?.(payload)
      break
    case 'conversation_created':
      handlers.onConversationCreated?.(payload as Conversation)
      break
    case 'conversation_updated':
      handlers.onConversationUpdated?.(payload as Conversation)
      break
    case 'coordination_start':
      handlers.onCoordinationStart?.(payload)
      break
    case 'coordination_end':
      handlers.onCoordinationEnd?.(payload)
      break
    case 'discussion_start':
      handlers.onDiscussionStart?.(payload)
      break
    case 'discussion_end':
      handlers.onDiscussionEnd?.(payload)
      break
    case 'op_request':
      handlers.onOpRequest?.(payload as OpRequest)
      break
    case 'ask_user':
      handlers.onAskUser?.(payload as AskRequest)
      break
    case 'image_start':
      handlers.onImageStart?.(payload)
      break
    case 'image_end':
      handlers.onImageEnd?.(payload)
      break
    case 'web_activity':
      handlers.onWebActivity?.(payload as WebActivityEvent)
      break
    case 'browser_activity':
      handlers.onBrowseActivity?.(payload as BrowseActivityEvent)
      break
    case 'tool_activity':
      handlers.onToolActivity?.(payload as ToolActivityEvent)
      break
    case 'system_note':
      handlers.onSystemNote?.(payload as Message)
      break
    case 'context_size':
      handlers.onContextSize?.(payload)
      break
    case 'compress_start':
      handlers.onCompressStart?.(payload)
      break
    case 'compress_end':
      handlers.onCompressEnd?.(payload)
      break
    case 'bgtask_end':
      handlers.onBgTaskEnd?.(payload)
      break
    case 'todo_updated':
      handlers.onTodoUpdated?.(payload)
      break
    case 'done':
      handlers.onDone?.(payload)
      break
    case 'plan_request':
      handlers.onPlanRequest?.(payload)
      break
  }
}

const STREAM_EVENTS = [
  'user_message', 'reply_start', 'reply_pending', 'thinking_delta', 'delta', 'reply_end', 'reply_error',
  'conversation_created', 'conversation_updated', 'coordination_start', 'coordination_end',
  'discussion_start', 'discussion_end', 'op_request', 'ask_user',
  'image_start', 'image_end',
  'web_activity', 'browser_activity', 'tool_activity', 'system_note', 'context_size',
  'compress_start', 'compress_end', 'bgtask_end', 'todo_updated', 'done', 'plan_request',
] as const

/**
 * 常驻订阅某会话的后端扇出事件（定时任务触发时实时可见）。
 * 返回取消订阅函数；令牌走 query 参数（EventSource 无法带自定义头）。
 */
export function subscribeConversationEvents(conversationId: string, handlers: SendStreamHandlers): () => void {
  const token = API_TOKEN ? `?token=${encodeURIComponent(API_TOKEN)}` : ''
  const es = new EventSource(apiUrl(`/api/conversations/${conversationId}/events${token}`))
  for (const name of STREAM_EVENTS) {
    es.addEventListener(name, (ev) => {
      dispatch({ event: name, data: (ev as MessageEvent).data ?? '' }, handlers)
    })
  }
  es.onerror = () => {
    // 瞬断/异常断开：不做回合收尾（计划/审批/提问卡不可由重放恢复，按 done 清场会永久丢卡），
    // 只软中断可恢复的瞬态；EventSource 自动重连后由快照重放恢复「进行中」状态
    handlers.onInterrupt?.()
  }
  return () => es.close()
}
