import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { t } from '@/i18n'
import { showToast } from '@/composables/toast'
import type { AskRequest, Attachment, BackgroundTask, Conversation, Message, MessageQuote, OpRequest, PlanRequest, QueuedMessage, QueuedMessageInput, RoundStats, TodoItem, TurnState } from '@/types'
import { listBackgroundTasks } from '@/api/backgroundTask'
import {
  addMembers,
  answerAsk,
  archiveConversation as apiArchive,
  createGroup as apiCreateGroup,
  answerPlan,
  continueConversationStream,
  createSingle,
  decideOperation,
  deleteConversation,
  getContextSize,
  clearTodos as apiClearTodos,
  getTurnState,
  listConversations,
  listTodos,
  listMessages,
  listTaskConversations,
  markRead,
  pinConversation,
  removeMember,
  renameConversation,
  resetMessages,
  sendMessageStream,
  setConversationHost,
  setConversationWorkspace,
  setConversationMode,
  setConversationModel,
  setPlanConfirm,
  subscribeConversationEvents,
} from '@/api/conversation'
import { deadlineOf, now as nowTick } from '@/utils/countdown'
import type { BrowseActivityEvent, SendStreamHandlers, ToolActivityEvent, WebActivityEvent } from '@/api/conversation'
import { useAgentStore } from '@/stores/agent'

/** 提取 URL 的小写主机名（白名单域名匹配用），解析失败返回 null */
function urlHost(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}

export const useConversationStore = defineStore('conversation', () => {
  const agentStore = useAgentStore()

  const conversations = ref<Conversation[]>([])
  /** 定时任务会话（category=task 的线程/群），只在任务页使用 */
  const taskConversations = ref<Conversation[]>([])
  const messagesMap = ref<Record<string, Message[]>>({})
  /** 会话 -> 是否还有更早未加载的消息（首屏只取最近 50 条，「显示更早的对话」按钮据此显隐） */
  const hasOlderMap = ref<Record<string, boolean>>({})
  const activeId = ref<string | null>(null)
  /** 任务会话内按任务筛选消息（taskId，null=全部） */
  const taskFilter = ref<string | null>(null)
  const typingByConv = ref<Record<string, boolean>>({})
  /** 定时任务执行中（reply_start 带任务轮标记才置位）：与「会话在回复」区分——任务会话里手动聊天不算任务执行 */
  const taskRunningByConv = ref<Record<string, boolean>>({})
  /** 会话 -> 正在协调的编排者（agentId + 横幅模式：task=单聊执行任务 / team=团队协作） */
  const orchestratingByConv = ref<Record<string, { agentId: string; mode: 'task' | 'team' }>>({})
  /** 会话 -> 是否正在自由讨论接龙 */
  const discussingByConv = ref<Record<string, boolean>>({})
  /** 会话 -> 正在生成图片的智能体名（generate_image 执行窗口，结束即清除） */
  const imageGenByConv = ref<Record<string, string>>({})
  /** 会话 -> 最近一次联网活动（web_search/fetch_webpage 执行窗口，reply_start 或回合结束清除） */
  const webActivityByConv = ref<Record<string, WebActivityEvent | null>>({})
  /** 会话 -> 最近一次浏览器操作（browser_* 工具执行窗口，reply_start 或回合结束清除） */
  const browseActivityByConv = ref<Record<string, BrowseActivityEvent | null>>({})
  /** 会话 -> 最近一次通用工具调用（文件/命令/技能等执行窗口，reply_start 或回合结束清除） */
  const toolActivityByConv = ref<Record<string, ToolActivityEvent | null>>({})
  /** 会话 -> 待用户决定的受控操作审批请求（智能体调用 write/edit/execute 时产生） */
  const opRequestsByConv = ref<Record<string, OpRequest[]>>({})
  /** 会话 -> 最近一轮回复的统计（done 事件携带，消息区底部浅色一行；下一轮发送时清除） */
  const roundStatsByConv = ref<Record<string, RoundStats | undefined>>({})
  /** 会话 -> 最新回合状态（仅 interrupted 时前端显示「继续」入口；进入会话/回合收尾时刷新） */
  const turnStateByConv = ref<Record<string, TurnState | undefined>>({})
  /** 会话 -> 任务清单（update_todo 写入；SSE todo_updated 实时更新，进入会话时拉取回显） */
  const todosByConv = ref<Record<string, TodoItem[]>>({})
  /** 会话 -> 待回答的智能体提问（ask_user，逐个弹卡；回答后移除，AI 继续该回合） */
  const asksByConv = ref<Record<string, AskRequest[]>>({})
  /** 会话 -> 待决定的任务计划卡（submit_plan，批准/取消后协作才推进；终止时后端按取消唤醒并关闭） */
  const planRequestsByConv = ref<Record<string, PlanRequest[]>>({})
  /** 会话 -> 即将发言的智能体（reply_pending 到 reply_start 的思考窗口，独立思考条据此显示是谁） */
  const pendingReplyByConv = ref<Record<string, string>>({})
  /** 会话 -> 思考过程流文本（thinking_delta，气泡未打开的思考窗口期在思考条内展示；reply_start/回合结束清除；不落库不重放） */
  const thinkingByConv = ref<Record<string, { agentId: string; text: string }>>({})

  /** 会话 -> 当前正在流式输出的消息 id（reply_start 记下，reply_end/error 清除）：
   *  思考条据此区分「气泡正在流正文（气泡内反馈接管）」与「上段已完、会话仍在生成（思考条回归）」 */
  const activeMsgIdByConv = ref<Record<string, string>>({})
  /** 消息 -> 思考过程流文本（占位气泡已打开的思考窗口在气泡内展示；首个正文增量/回合结束清除） */
  const thinkingByMsg = ref<Record<string, string>>({})
  /** 会话 -> 最近一轮注入模型的上下文分项与压缩预算（context_size 事件回合开始/模型调用结束时推送，输入区圆片/明细面板显示；进入/刷新会话时由 refreshContextSize 重算；real=true 总量为 provider 实测） */
  const contextSizeByConv = ref<Record<string, { chars: number; budget: number; sys?: number; tools?: number; msgs?: number; real?: boolean }>>({})
  /** 会话 -> 正在压缩上下文（compress_start 到 compress_end，上下文指示条上转圈） */
  const compressingByConv = ref<Record<string, boolean>>({})
  /** 会话 -> 最近一次压缩失败原因（compress_end ok=false 带回，指示条红色叹号点击可看） */
  const compressErrorByConv = ref<Record<string, string>>({})
  /** 会话 -> 后台任务列表（run_in_background 启动的脱管进程；胶囊打开时拉取，bgtask_end 事件/轮询刷新） */
  const bgTasksByConv = ref<Record<string, BackgroundTask[]>>({})
  /** 会话 -> 用户最近一次发送消息的时间：胶囊据此隐藏「上轮已结束」的后台任务条目（进行中的不受影响） */
  const roundAtByConv = ref<Record<string, number>>({})
  /** 会话 -> 输入区草稿（仅内存：切页/切会话互不干扰且保留，重启软件即清空，刻意不落盘） */
  const chatDraftByConv = ref<Record<string, string>>({})

  /** 保存输入区草稿：键入即同步，发送清空也走这里 */
  function setChatDraft(conversationId: string, text: string) {
    chatDraftByConv.value[conversationId] = text
  }

  /** 会话 -> 排队待发送消息（回合进行中默认排队，回合结束后自动依次发送；仅内存，重启即清） */
  const queuedByConv = ref<Record<string, QueuedMessage[]>>({})
  let queuedSeq = 0
  /** 正在自动发送队列消息的会话（防重入）：新一轮结束触发的 flush 先记入 pending，当前发送收尾后再接着发 */
  const queueFlushingConvs = new Set<string>()
  const queueFlushPendingConvs = new Set<string>()

  /** 当前会话是否有回合在运行（排队/立即插话的分界）：覆盖回复流、协作、讨论与图片生成窗口 */
  function isRoundBusy(conversationId: string): boolean {
    return (
      activeSendConvs.has(conversationId) ||
      !!typingByConv.value[conversationId] ||
      !!pendingReplyByConv.value[conversationId] ||
      !!activeMsgIdByConv.value[conversationId] ||
      !!orchestratingByConv.value[conversationId] ||
      !!discussingByConv.value[conversationId] ||
      !!imageGenByConv.value[conversationId]
    )
  }

  /** 追加一条排队消息（默认排队路径） */
  function enqueueMessage(conversationId: string, input: QueuedMessageInput): QueuedMessage {
    const item: QueuedMessage = {
      id: `queued-${Date.now()}-${++queuedSeq}`,
      raw: input.raw,
      content: input.content,
      attachments: input.attachments.map((a) => ({ ...a })),
      quote: input.quote ? { ...input.quote } : null,
    }
    const list = queuedByConv.value[conversationId]
    queuedByConv.value[conversationId] = list ? [...list, item] : [item]
    return item
  }

  /** 移除指定排队消息并返回（重新编辑回输入框用）；不存在返回 null */
  function removeQueuedMessage(conversationId: string, id: string): QueuedMessage | null {
    const list = queuedByConv.value[conversationId]
    if (!list) return null
    const idx = list.findIndex((x) => x.id === id)
    if (idx === -1) return null
    const [item] = list.slice(idx, idx + 1)
    const next = list.slice()
    next.splice(idx, 1)
    if (next.length === 0) delete queuedByConv.value[conversationId]
    else queuedByConv.value[conversationId] = next
    return item
  }

  function clearQueuedMessages(conversationId: string) {
    delete queuedByConv.value[conversationId]
    queueFlushPendingConvs.delete(conversationId)
  }

  /** 立即发送排队消息（现有插话语义：后端决定开新轮还是插话）；失败放回原位并抛出 */
  async function sendQueuedNow(conversationId: string, id: string): Promise<boolean> {
    const list = queuedByConv.value[conversationId]
    if (!list) return false
    const idx = list.findIndex((x) => x.id === id)
    if (idx === -1) return false
    const item = list[idx]
    const next = list.slice()
    next.splice(idx, 1)
    if (next.length === 0) delete queuedByConv.value[conversationId]
    else queuedByConv.value[conversationId] = next
    try {
      await doSend(conversationId, item.content, item.attachments, item.quote)
      return true
    } catch (err) {
      const cur = queuedByConv.value[conversationId] ?? []
      const at = Math.min(idx, cur.length)
      queuedByConv.value[conversationId] = [...cur.slice(0, at), item, ...cur.slice(at)]
      throw err
    }
  }

  /** 请求在回合结束后自动发送队首消息：回合仍在进行或正在自动发送时跳过（发送收尾后由 pending 接力） */
  function requestQueueFlush(conversationId: string) {
    if (queueFlushingConvs.has(conversationId)) {
      queueFlushPendingConvs.add(conversationId)
      return
    }
    void flushQueued(conversationId)
  }

  async function flushQueued(conversationId: string) {
    if (queueFlushingConvs.has(conversationId)) {
      queueFlushPendingConvs.add(conversationId)
      return
    }
    if (isRoundBusy(conversationId)) return
    const list = queuedByConv.value[conversationId]
    if (!list || list.length === 0) return
    const item = list[0]
    const next = list.slice(1)
    if (next.length === 0) delete queuedByConv.value[conversationId]
    else queuedByConv.value[conversationId] = next
    queueFlushingConvs.add(conversationId)
    let failed = false
    try {
      await doSend(conversationId, item.content, item.attachments, item.quote)
    } catch (err) {
      failed = true
      // 发送失败放回队首，不自动重试（避免失败循环），由用户重新编辑或点立即发送重试
      queuedByConv.value[conversationId] = [item, ...(queuedByConv.value[conversationId] ?? [])]
      showToast(err instanceof Error ? err.message : t('chat.sendFailed'))
    } finally {
      queueFlushingConvs.delete(conversationId)
    }
    if (!failed && queueFlushPendingConvs.delete(conversationId)) {
      void flushQueued(conversationId)
    } else {
      queueFlushPendingConvs.delete(conversationId)
    }
  }

  /** 拉取会话的后台任务列表（胶囊挂载/事件/轮询共用）；失败静默——胶囊还在就靠下一轮再试 */
  async function loadBgTasks(conversationId: string) {
    try {
      bgTasksByConv.value[conversationId] = await listBackgroundTasks(conversationId)
    } catch {
      /* 忽略：后端不可达时胶囊保持现有数据 */
    }
  }

  /** 拉取会话最新回合状态（中断检测）；失败静默，不阻塞会话打开 */
  async function loadTurnState(conversationId: string) {
    try {
      const state = await getTurnState(conversationId)
      if (state.interrupted) {
        turnStateByConv.value[conversationId] = state
      } else {
        delete turnStateByConv.value[conversationId]
      }
    } catch {
      /* 忽略：下次进入会话或回合收尾再刷新 */
    }
  }

  /** 拉取会话任务清单（进入会话/任务页/历史详情回显）；失败静默 */
  async function loadTodos(conversationId: string) {
    try {
      todosByConv.value[conversationId] = await listTodos(conversationId)
    } catch {
      /* 忽略：SSE 到达或下次进入再刷新 */
    }
  }

  /** 手动清空会话任务清单（终止任务后残留的旧清单可直接清除） */
  async function clearTodos(conversationId: string) {
    await apiClearTodos(conversationId)
    todosByConv.value[conversationId] = []
  }

  /** 是否还有运行中的后台任务（订阅保活判定用：有任务在跑就不释放 SSE，结束事件能实时刷到） */
  function hasRunningBgTask(conversationId: string): boolean {
    return (bgTasksByConv.value[conversationId] ?? []).some((x) => x.status === 'running')
  }

  /** 本地发送回合（POST 响应流）在途的会话：响应流事件不向观察者扇出、切页重挂载后也无重放，
   *  store 里的思考/流式状态全靠它实时维护，重挂载清理时必须跳过这些会话 */
  const activeSendConvs = new Set<string>()

  const sortedConversations = computed(() =>
    [...conversations.value].sort((a, b) => {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
      return (b.lastMessageTime ?? 0) - (a.lastMessageTime ?? 0)
    }),
  )

  const totalUnread = computed(() => conversations.value.reduce((sum, c) => sum + c.unreadCount, 0))
  /** 任务会话未读结果总和（侧边栏定时任务图标角标）：任务跑完落库即计入，打开对应任务会话即清 */
  const totalTaskUnread = computed(() => taskConversations.value.reduce((sum, c) => sum + c.unreadCount, 0))

  const currentMessages = computed(() =>
    activeId.value ? (messagesMap.value[activeId.value] ?? []) : [],
  )

  function isTyping(conversationId: string): boolean {
    return !!typingByConv.value[conversationId]
  }

  /** 定时任务正在执行（任务触发的回合进行中）：任务页「进行中」状态据此区分于「已启动」 */
  function isTaskRunning(conversationId: string): boolean {
    return !!taskRunningByConv.value[conversationId]
  }

  /** 正在生成图片的智能体名，无则为空串 */
  function isGeneratingImage(conversationId: string): string {
    return imageGenByConv.value[conversationId] ?? ''
  }

  function isCoordinating(conversationId: string): boolean {
    return !!orchestratingByConv.value[conversationId]
  }

  function isDiscussing(conversationId: string): boolean {
    return !!discussingByConv.value[conversationId]
  }

  function pendingOpRequests(conversationId: string): OpRequest[] {
    // 已过截止时刻的卡片不再展示（服务端已按拒绝收场）；过滤读秒级心跳 now：
    // Date.now() 非响应式，computed 不重算会让 0:00 卡滞留
    return (opRequestsByConv.value[conversationId] ?? []).filter(
      (r) => !r.deadline || r.deadline > nowTick.value,
    )
  }

  function onOpRequest(e: OpRequest) {
    const list = opRequestsByConv.value[e.conversationId] ?? []
    if (!list.some((r) => r.requestId === e.requestId)) {
      list.push({ ...e, deadline: deadlineOf(e.waitSeconds) ?? undefined })
    }
    opRequestsByConv.value[e.conversationId] = list
  }

  function pendingAsks(conversationId: string): AskRequest[] {
    return (asksByConv.value[conversationId] ?? []).filter(
      (a) => !a.deadline || a.deadline > nowTick.value,
    )
  }

  function onAskUser(e: AskRequest) {
    const list = asksByConv.value[e.conversationId] ?? []
    if (!list.some((a) => a.requestId === e.requestId)) {
      list.push({ ...e, deadline: deadlineOf(e.waitSeconds) ?? undefined })
    }
    asksByConv.value[e.conversationId] = list
  }

  /** 回答提问：答案作为 ask_user 工具结果返回给 AI，该回合无缝继续 */
  async function answerAskCard(conversationId: string, ask: AskRequest, answer: string) {
    try {
      return await answerAsk(conversationId, ask.requestId, answer)
    } finally {
      const list = asksByConv.value[conversationId]
      if (!list) return
      const remaining = list.filter((a) => a.requestId !== ask.requestId)
      if (remaining.length > 0) asksByConv.value[conversationId] = remaining
      else delete asksByConv.value[conversationId]
    }
  }

  function clearOpRequests(conversationId: string) {
    delete opRequestsByConv.value[conversationId]
  }

  function clearAsks(conversationId: string) {
    delete asksByConv.value[conversationId]
  }

  function onPlanRequest(e: PlanRequest) {
    const list = planRequestsByConv.value[e.conversationId] ?? []
    if (!list.some((p) => p.requestId === e.requestId)) {
      // deadline 与审批/提问卡同口径：到点卡片自动消失（服务端 5 分钟超时按取消收场）
      list.push({ ...e, deadline: deadlineOf(e.waitSeconds) ?? undefined })
    }
    planRequestsByConv.value[e.conversationId] = list
  }

  function pendingPlans(conversationId: string): PlanRequest[] {
    return (planRequestsByConv.value[conversationId] ?? []).filter(
      (p) => !p.deadline || p.deadline > nowTick.value,
    )
  }

  /** 计划卡决定：批准/取消都本地关卡（服务端已唤醒等待；未命中=已超时或已终止，同样关卡） */
  async function answerPlanAction(conversationId: string, requestId: string, decision: 'approve' | 'cancel') {
    try {
      await answerPlan(requestId, decision)
    } catch {
      /* 决定已提交失败也关卡：后端超时会按取消收场 */
    }
    const list = planRequestsByConv.value[conversationId] ?? []
    planRequestsByConv.value[conversationId] = list.filter((p) => p.requestId !== requestId)
  }

  async function setPlanConfirmAction(conversationId: string, enabled: boolean) {
    await setPlanConfirm(conversationId, enabled)
    const conv = findConv(conversationId)
    if (conv) conv.planConfirm = enabled
  }

  /**
   * 审批卡片决定。「本会话允许」时后端会一并放行该会话同类型的其他待审批请求，
   * 这里同步关闭其余同类卡片；「加入白名单」时后端会一并放行同会话命中该域名的浏览器请求，
   * 同步关闭同域名（含子域名）的浏览器卡片；请求已超时失效（applied=false）时静默移除卡片，不再弹提示。
   */
  async function decideOpRequest(
    conversationId: string,
    request: OpRequest,
    decision: 'once' | 'conversation' | 'deny' | 'whitelist',
  ) {
    // applied=false 表示本卡已超时失效（后端未执行决定、也未做同类批量放行）：
    // 此时只移除本卡，不能误关其余真实在等的同类卡
    let applied = true
    try {
      const res = await decideOperation(conversationId, request.requestId, decision)
      applied = res.applied !== false
    } catch {
      /* 决定提交失败也按原行为关卡：后端超时会按取消收场 */
    }
    const list = opRequestsByConv.value[conversationId]
    if (!list) return
    const whitelistHost = decision === 'whitelist' ? urlHost(request.target) : null
    const remaining = list.filter((r) => {
      if (r.requestId === request.requestId) return false
      if (!applied) return true
      if (decision === 'conversation') return r.opType !== request.opType
      if (decision === 'whitelist') {
        if (r.opType !== 'browser') return true
        const host = urlHost(r.target)
        return !host || !whitelistHost || !(host === whitelistHost || host.endsWith('.' + whitelistHost))
      }
      return true
    })
    if (remaining.length > 0) opRequestsByConv.value[conversationId] = remaining
    else clearOpRequests(conversationId)
  }

  function findConv(id: string): Conversation | undefined {
    return conversations.value.find((c) => c.id === id) ?? taskConversations.value.find((c) => c.id === id)
  }

  async function loadConversations() {
    conversations.value = await listConversations()
    pruneMessages()
  }

  /** 任务页左侧列表：定时任务会话（服务端按最近消息倒序返回） */
  async function loadTaskConversations() {
    const next = await listTaskConversations()
    // 常驻轮询也会拉这里：内容没变不替换引用，避免任务页 watch 空转重拉任务组
    if (JSON.stringify(next) !== JSON.stringify(taskConversations.value)) {
      taskConversations.value = next
    }
  }

  async function setActive(id: string) {
    activeId.value = id
    await openMessages(id)
  }

  function setTaskFilter(taskId: string | null) {
    taskFilter.value = taskId
    if (activeId.value) openMessages(activeId.value).catch(() => {})
  }

  async function openMessages(id: string) {
    void loadTurnState(id)
    void loadTodos(id)
    // 记录请求时的筛选条件：响应回来若筛选已变（快速切换任务/会话），丢弃本次结果，
    // 避免旧条件的（可能为空的）结果覆盖新内容——表现为内容闪一下后消失
    const filter = taskFilter.value ?? undefined
    const page = await listMessages(id, undefined, 50, filter)
    if (activeId.value !== id) return
    if ((taskFilter.value ?? undefined) !== filter) return
    const existing = messagesMap.value[id] ?? []
    // 合并而非整体替换：流式中的消息要等段落收尾才落库，服务端副本内容为空，
    // 直接替换会丢掉已累积的增量（切走再切回时输出消失，直到 reply_end 全文覆盖才恢复）。
    // 同 ID 保留内容更完整的一份（即本地流式对象，后续 delta 继续拼在它上面）
    messagesMap.value[id] = page.list.map((m) => {
      const local = existing.find((e) => e.id === m.id)
      return local && local.content.length > m.content.length ? local : m
    })
    hasOlderMap.value[id] = page.hasMore
    const conv = findConv(id)
    if (conv && conv.unreadCount > 0) {
      conv.unreadCount = 0
      markRead(id).catch(() => {})
    }
  }

  function hasOlder(id: string): boolean {
    return hasOlderMap.value[id] !== false
  }

  /** 向前翻页加载更早的消息（before 游标 = 当前最旧一条的时间戳），去重后前插；返回是否还有更早的 */
  async function loadOlder(id: string): Promise<boolean> {
    const filter = taskFilter.value ?? undefined
    const existing = messagesMap.value[id] ?? []
    if (!existing.length) return false
    const page = await listMessages(id, existing[0].timestamp, 50, filter)
    // 响应回来若会话/筛选已变，丢弃本次结果（与 openMessages 同防竞态口径）
    if (activeId.value !== id) return false
    if ((taskFilter.value ?? undefined) !== filter) return false
    const known = new Set((messagesMap.value[id] ?? []).map((e) => e.id))
    const older = page.list.filter((m) => !known.has(m.id))
    if (older.length) messagesMap.value[id] = [...older, ...(messagesMap.value[id] ?? [])]
    hasOlderMap.value[id] = page.hasMore
    return page.hasMore
  }

  function pruneMessages() {
    // 任务线程的消息缓存也要保留：否则任何一次 loadConversations
    // （如切换任务会话时上一会话的 finish）都会把任务页正在看的内容清空
    const ids = new Set(
      [...conversations.value, ...taskConversations.value].map((c) => c.id),
    )
    for (const key of Object.keys(messagesMap.value)) {
      if (!ids.has(key)) delete messagesMap.value[key]
    }
    for (const key of Object.keys(hasOlderMap.value)) {
      if (!ids.has(key)) delete hasOlderMap.value[key]
    }
  }

  function applyPreview(conv: Conversation, msg: Pick<Message, 'senderId' | 'senderType' | 'content' | 'timestamp'>) {
    if (!msg.content) return
    // 后台任务唤醒通知（senderId=bgtask）在消息流里按系统分隔条隐藏，列表预览同样跳过：
    // 显示多行附注全文与「结束通知不在消息流展示」口径冲突（服务端 setLastMessage 同款过滤）；
    // 智能体随后的汇报会以自己的文本刷新预览与时间戳
    if (msg.senderId === 'bgtask' || msg.senderId === 'turn_continue') return
    conv.lastMessage =
      conv.type === 'group' && msg.senderType === 'agent'
        ? `${agentStore.getById(msg.senderId)?.name ?? t('common.member')}: ${msg.content}`
        : msg.content
    conv.lastMessageTime = msg.timestamp
  }

  function pushMessage(msg: Message) {
    const list = messagesMap.value[msg.conversationId]
    if (list) {
      // 插话消息双路到达（发送回执流 + 观察者扇出）：按 id 去重，后到者整条丢弃
      if (list.some((m) => m.id === msg.id)) return
      list.push(msg)
    } else {
      messagesMap.value[msg.conversationId] = [msg]
    }
    const conv = findConv(msg.conversationId)
    if (conv) {
      applyPreview(conv, msg)
      // 实时未读：非正在查看的会话，智能体新消息到达即计红点（口径同服务端：不含自己发的）
      if (msg.conversationId !== activeId.value && msg.senderType !== 'user') conv.unreadCount++
    }
  }

  function sendMessage(content: string, attachments: Attachment[] = [], quote?: MessageQuote | null): Promise<void> {
    const conversationId = activeId.value
    if (!conversationId) return Promise.resolve()
    // 立即发送（新回合或插话）：回合进行中的默认排队由 ChatView enqueueMessage 走排队区，
    // 排队项自动发送 / 点箭头立即插话都复用 doSend 的现有提交链路
    return doSend(conversationId, content, attachments, quote)
  }

  /** 一轮流式回复的公共事件处理：本地发送（doSend）与任务扇出订阅（watchConversation）共用 */
  function streamHandlers(conversationId: string) {
    // 编排协作时消息可能进入新建的项目群，结束时要清理这些会话的 typing/coordination 状态
    const typingCids = new Set<string>([conversationId])
    const coordCids = new Set<string>()
    const imgCids = new Set<string>()
    const webCids = new Set<string>()
    const browseCids = new Set<string>()
    const toolCids = new Set<string>()
    const state = { needsResync: false }
    const cidOf = (e: { conversationId?: string }) => e.conversationId ?? conversationId
    const handlers: SendStreamHandlers = {
      onUserMessage: (msg) => pushMessage(msg),
      onSystemNote: (msg) => {
        // 系统标注（微信切换等）只补进消息流渲染分隔条：不当新消息，不更新预览、不计未读
        let list = messagesMap.value[msg.conversationId]
        if (!list) {
          // 会话尚未建表（典型：编排协作刚建的项目群，首条成员消息的 reply_start 才建）：
          // 标注已落库、重进会补显，但「拉进了群聊」在实时视图凭空消失体验很差——就地建表接住
          list = []
          messagesMap.value[msg.conversationId] = list
        }
        if (list.some((m) => m.id === msg.id)) return
        list.push(msg)
      },
      onReplyStart: (e) => {
        const cid = cidOf(e)
        typingByConv.value[cid] = true
        if (e.taskId) taskRunningByConv.value[cid] = true
        typingCids.add(cid)
        // 占位气泡出现，思考窗口结束，气泡内打字点接管
        delete pendingReplyByConv.value[cid]
        activeMsgIdByConv.value[cid] = e.messageId
        // 思考先于正文：气泡开启即把已积累的思考全文挂到折叠条（不等 reply_end），
        // 否则思考快正文慢的消息在流出期间像没思考过一样
        const thinkText = thinkingByConv.value[cid]?.text
        delete thinkingByConv.value[cid]
        // 新段落开始 = 工具执行窗口结束，实时联网提示让位给持久化折叠条（reply_end 随消息到达）
        delete webActivityByConv.value[cid]
        delete browseActivityByConv.value[cid]
        delete toolActivityByConv.value[cid]
        // 观察者重连时后端会重放进行中的段（reply_start），本地已有同 ID 气泡则不重复插
        const list = messagesMap.value[cid] ?? []
        if (list.some((m) => m.id === e.messageId)) return
        pushMessage({
          id: e.messageId,
          conversationId: cid,
          senderType: 'agent',
          senderId: e.agentId,
          content: '',
          timestamp: Date.now(),
          type: 'text',
          thinking: thinkText || undefined,
        })
      },
      onDelta: (e) => {
        const msg = (messagesMap.value[cidOf(e)] ?? []).find((m) => m.id === e.messageId)
        if (!msg) return
        // 正文开始，本消息的思考已完成：气泡内实时思考全文（delegate 成员轮）立即转正到折叠条
        const liveThink = thinkingByMsg.value[e.messageId]
        if (liveThink) {
          msg.thinking = liveThink
          delete thinkingByMsg.value[e.messageId]
        }
        delete thinkingByConv.value[cidOf(e)]
        // replay 标记的是重连时补发的该段全量快照（本地在断开期间的增量已不可信），替换而非追加
        if (e.replay) msg.content = e.delta
        else msg.content += e.delta
      },
      onReplyEnd: (e) => {
        const msg = (messagesMap.value[cidOf(e)] ?? []).find((m) => m.id === e.messageId)
        if (msg) {
          msg.content = e.content
          if (e.webActivity?.length) msg.webActivity = e.webActivity
          if (e.browseActivity?.length) msg.browseActivity = e.browseActivity
          if (e.toolActivity?.length) msg.toolActivity = e.toolActivity
          if (e.thinking) msg.thinking = e.thinking
        }
        delete thinkingByMsg.value[e.messageId]
        delete thinkingByConv.value[cidOf(e)]
        delete activeMsgIdByConv.value[cidOf(e)]
      },
      onReplyError: (e) => {
        if (e.messageId) {
          const msg = (messagesMap.value[cidOf(e)] ?? []).find((m) => m.id === e.messageId)
          if (msg) {
            msg.type = 'error'
            msg.content = e.error
          }
          delete thinkingByMsg.value[e.messageId]
        } else {
          // 该错误消息已由后端持久化但前端没有其 ID，需要重拉消息对齐
          state.needsResync = true
        }
        delete thinkingByConv.value[cidOf(e)]
        delete activeMsgIdByConv.value[cidOf(e)]
      },
      onConversationCreated: (conv) => {
        replaceConv(conv)
        loadTaskConversations().catch(() => {})
      },
      // 编排者协作中途调整会话（add_member 拉人进群）：上洗会话对象，成员列表即时刷新
      onConversationUpdated: (conv) => {
        replaceConv(conv)
      },
      onCoordinationStart: (e) => {
        orchestratingByConv.value[e.conversationId] = { agentId: e.agentId, mode: e.mode ?? 'team' }
        coordCids.add(e.conversationId)
      },
      onCoordinationEnd: (e) => {
        delete orchestratingByConv.value[e.conversationId]
        // 协作结束时后端已终止/唤醒全部审批与提问等待，残留卡片均已失效
        clearOpRequests(e.conversationId)
        clearAsks(e.conversationId)
      },
      onDiscussionStart: (e) => {
        discussingByConv.value[e.conversationId] = true
        coordCids.add(e.conversationId)
      },
      onDiscussionEnd: (e) => {
        delete discussingByConv.value[e.conversationId]
        clearOpRequests(e.conversationId)
        clearAsks(e.conversationId)
      },
      onOpRequest: (e) => onOpRequest(e),
      onAskUser: (e) => onAskUser(e),
      onPlanRequest: (e) => onPlanRequest(e),
      onReplyPending: (e) => {
        pendingReplyByConv.value[e.conversationId] = e.agentId
      },
      onThinkingDelta: (e) => {
        if (e.messageId) {
          thinkingByMsg.value[e.messageId] = (thinkingByMsg.value[e.messageId] ?? '') + e.delta
        } else {
          const cur = thinkingByConv.value[e.conversationId] ?? { agentId: e.agentId, text: '' }
          cur.text += e.delta
          thinkingByConv.value[e.conversationId] = cur
        }
      },
      onImageStart: (e) => {
        imageGenByConv.value[e.conversationId] = e.agentName
        imgCids.add(e.conversationId)
      },
      onImageEnd: (e) => {
        delete imageGenByConv.value[e.conversationId]
      },
      onWebActivity: (e) => {
        webActivityByConv.value[e.conversationId] = e
        webCids.add(e.conversationId)
      },
      onBrowseActivity: (e) => {
        browseActivityByConv.value[e.conversationId] = e
        browseCids.add(e.conversationId)
      },
      onToolActivity: (e) => {
        // 审批官结论不进实时条（end 带 ok=false 会被通用文案显示成「执行失败」造成误导）：
        // start 正常转圈提示，end 直接收起——结论折叠条随下一条发言消息持久化出现
        if (e.tool === 'smart_review' && e.phase === 'end') {
          delete toolActivityByConv.value[e.conversationId]
          return
        }
        toolActivityByConv.value[e.conversationId] = e
        toolCids.add(e.conversationId)
      },
      onContextSize: (e) => {
        contextSizeByConv.value[e.conversationId] = {
          chars: e.chars,
          budget: e.budget,
          sys: e.sys,
          tools: e.tools,
          msgs: e.msgs,
          real: e.real,
        }
      },
      onCompressStart: (e) => {
        delete compressErrorByConv.value[e.conversationId]
        compressingByConv.value[e.conversationId] = true
      },
      onCompressEnd: (e) => {
        delete compressingByConv.value[e.conversationId]
        delete compressErrorByConv.value[e.conversationId]
        if (!e.ok) {
          // 失败不弹窗：指示条转圈原地变红色叹号，点击看原因（本轮已按预算截断历史照常回复）
          compressErrorByConv.value[e.conversationId] = e.error || t('chat.compressFailed')
        } else {
          // 压缩生效即重算注入量：指示条数字当场下降，压缩可感知
          void refreshContextSize(e.conversationId)
        }
      },
      onBgTaskEnd: (e) => {
        // 任务终结即刷新列表（状态点/计时/终止按钮当场变化）；自然成功结束的唤醒回合随后由消息流照常进来
        void loadBgTasks(e.conversationId)
      },
      onTodoUpdated: (e) => {
        todosByConv.value[e.conversationId] = e.todos
      },
      onInterrupt: () => {
        // SSE 瞬断/异常断开（EventSource 自动重连）：与回合收尾（finish）的区别在于不清
        // 计划/审批/提问卡——后端快照重放不含卡类事件，清了即永久丢失；清掉的瞬态若回合
        // 实际仍在进行，重连后由重放恢复，若已结束则保持清零（下一次 done/刷新兜底）
        for (const cid of typingCids) {
          typingByConv.value[cid] = false
          delete taskRunningByConv.value[cid]
          delete pendingReplyByConv.value[cid]
          delete thinkingByConv.value[cid]
          delete activeMsgIdByConv.value[cid]
          for (const m of messagesMap.value[cid] ?? []) delete thinkingByMsg.value[m.id]
        }
        for (const cid of coordCids) delete orchestratingByConv.value[cid]
        for (const cid of imgCids) delete imageGenByConv.value[cid]
        for (const cid of webCids) delete webActivityByConv.value[cid]
        for (const cid of browseCids) delete browseActivityByConv.value[cid]
        for (const cid of toolCids) delete toolActivityByConv.value[cid]
        loadConversations().catch(() => {})
      },
    }
    async function finish() {
      for (const cid of typingCids) {
        typingByConv.value[cid] = false
        delete taskRunningByConv.value[cid]
        delete pendingReplyByConv.value[cid]
        delete thinkingByConv.value[cid]
        delete activeMsgIdByConv.value[cid]
        for (const m of messagesMap.value[cid] ?? []) delete thinkingByMsg.value[m.id]
      }
      for (const cid of coordCids) delete orchestratingByConv.value[cid]
      for (const cid of imgCids) delete imageGenByConv.value[cid]
      for (const cid of webCids) delete webActivityByConv.value[cid]
      for (const cid of browseCids) delete browseActivityByConv.value[cid]
      for (const cid of toolCids) delete toolActivityByConv.value[cid]
      // 计划卡：回合收尾（正常结束/终止）时后端已按决定或取消收场，这里同步关卡
      for (const cid of typingCids) delete planRequestsByConv.value[cid]
      for (const cid of coordCids) delete planRequestsByConv.value[cid]
      // 压缩转圈不在此清：后台压缩比回合长寿，转圈跟随压缩全程（compress_start → compress_end），
      // 提前清会让「转圈变红叹号」断档；回合结束的清理交给 compress_end 事件本身
      // 回合结束即重算上下文指示：AI 回复此刻已落库、注入量已变，不等刷新/切换会话
      // （发起方与观察者走同一收尾路径，两边指示条都当场更新；压缩随后完成时
      // compress_end 仍会再刷新一次，以后到者为准；失败静默）
      void refreshContextSize(conversationId)
      for (const cid of typingCids) {
        if (cid !== conversationId) void refreshContextSize(cid)
      }
      try {
        // 协作/讨论会把消息写进原会话之外的新会话（如自动建的项目群）：
        // 凡此刻正在查看的会话都要标记已读，否则稍后 loadConversations 会用服务端
        // 旧计数把正在阅读的会话重新标成未读
        const touched = new Set<string>([...typingCids, ...coordCids, ...imgCids])
        for (const cid of touched) {
          if (activeId.value === cid) await markRead(cid)
        }
      } catch {
        /* 已读标记失败可忽略 */
      }
      loadConversations().catch(() => {})
      loadTaskConversations().catch(() => {})
      void loadTurnState(conversationId)
      void loadTodos(conversationId)
      if (state.needsResync && activeId.value === conversationId) {
        openMessages(conversationId).catch(() => {})
      }
      // 本轮正式收尾：自动发送队首排队消息（协作/讨论/定时任务触发的回合同样适用）
      requestQueueFlush(conversationId)
    }
    return { handlers, finish }
  }

  async function doSend(conversationId: string, content: string, attachments: Attachment[], quote?: MessageQuote | null) {
    const { handlers, finish } = streamHandlers(conversationId)
    // 用户开启下一轮：上一轮已结束的后台任务从此不再出现在胶囊里（进行中的继续显示）
    roundAtByConv.value[conversationId] = Date.now()
    // 插话回执流（done 带 interjected:true）：消息已落库并扇出，主轮仍在流式——只补列表与
    // 指示条刷新，不动主轮的思考/接龙状态（收尾由主轮自己的 finish 负责），清了会半路掐灭指示条
    let interjected = false
    handlers.onDone = (e) => {
      if (e?.interjected) interjected = true
      if (e?.roundStats) roundStatsByConv.value[conversationId] = e.roundStats
    }
    activeSendConvs.add(conversationId)
    // 新一轮开始：清掉上一轮的统计行与中断横幅，等本轮 done 带回新数据
    delete roundStatsByConv.value[conversationId]
    delete turnStateByConv.value[conversationId]
    try {
      // 思考中状态从发出消息即开始（此前要到 reply_start 才置位，而 reply_start 与首个
      // 文本增量几乎同时到达，动画基本不可见），直到本轮流式回复结束由 finally 清理
      typingByConv.value[conversationId] = true
      await sendMessageStream(conversationId, content, handlers, attachments, quote)
    } finally {
      activeSendConvs.delete(conversationId)
      if (interjected) {
        if (activeId.value === conversationId) markRead(conversationId).catch(() => {})
        loadConversations().catch(() => {})
        void refreshContextSize(conversationId)
      } else {
        await finish()
      }
    }
  }

  /** 继续被中断的回合：与 doSend 同构的本地流，服务端按中断前工具日志生成续跑提示 */
  async function continueRound(conversationId: string, mode?: 'resume' | 'replan') {
    const { handlers, finish } = streamHandlers(conversationId)
    let interjected = false
    handlers.onDone = (e) => {
      if (e?.interjected) interjected = true
      if (e?.roundStats) roundStatsByConv.value[conversationId] = e.roundStats
    }
    activeSendConvs.add(conversationId)
    delete roundStatsByConv.value[conversationId]
    delete turnStateByConv.value[conversationId]
    try {
      typingByConv.value[conversationId] = true
      await continueConversationStream(conversationId, handlers, mode)
    } finally {
      activeSendConvs.delete(conversationId)
      if (interjected) {
        if (activeId.value === conversationId) markRead(conversationId).catch(() => {})
        loadConversations().catch(() => {})
        void refreshContextSize(conversationId)
      } else {
        await finish()
      }
    }
  }

  /**
   * 进入/刷新会话时重算上下文指示（GET context-size）：后端按回合开始同一口径
   * （首个应答者的系统提示 + 历史注入量）现算现回，刷新后立即有数值，
   * 不必等下一轮回复的 context_size 事件。失败静默（指示条等下次回合恢复）。
   */
  async function refreshContextSize(conversationId: string) {
    try {
      const e = await getContextSize(conversationId)
      contextSizeByConv.value[e.conversationId] = {
        chars: e.chars,
        budget: e.budget,
        sys: e.sys,
        tools: e.tools,
        msgs: e.msgs,
        real: (e as { real?: boolean }).real,
      }
    } catch {
      /* 预设缺失/会话异常等场景忽略 */
    }
  }

  /**
   * 常驻订阅会话的扇出事件：定时任务触发的回合没有任何本地发送方，
   * 正在查看该会话的前端靠它实时看到流式输出。返回取消订阅函数。
   */
  /** 活跃订阅表：回合进行期间跨会话切换保活，增量（正文/思考/工具活动）持续进 store，切回来内容不丢 */
  const watchers = new Map<string, () => void>()

  /** 回合是否仍在进行（判定订阅保活/释放） */
  function roundActive(conversationId: string): boolean {
    return (
      activeSendConvs.has(conversationId) ||
      !!orchestratingByConv.value[conversationId] ||
      !!discussingByConv.value[conversationId] ||
      !!typingByConv.value[conversationId] ||
      !!pendingReplyByConv.value[conversationId] ||
      !!activeMsgIdByConv.value[conversationId] ||
      !!compressingByConv.value[conversationId] ||
      !!imageGenByConv.value[conversationId] ||
      hasRunningBgTask(conversationId)
    )
  }

  /** 释放会话订阅；回合仍在进行时保留（增量继续积累，切回来不丢内容） */
  function releaseWatch(conversationId: string) {
    if (roundActive(conversationId)) return
    const stop = watchers.get(conversationId)
    if (stop) {
      watchers.delete(conversationId)
      stop()
    }
  }

  function watchConversation(conversationId: string): () => void {
    // 幂等：该会话已在订阅中（跨切换保活）直接复用，避免重复事件与状态清理误伤
    if (watchers.has(conversationId)) {
      return () => releaseWatch(conversationId)
    }
    // 新订阅且回合状态可能残留（本地发送回合在途时不能清：它不向观察者扇出、没有重放，
    // 思考条/头像/流式气泡的状态由响应流在 store 里实时维护，清掉就永远丢失了）
    if (!activeSendConvs.has(conversationId)) {
      delete orchestratingByConv.value[conversationId]
      delete discussingByConv.value[conversationId]
      typingByConv.value[conversationId] = false
      delete taskRunningByConv.value[conversationId]
      delete pendingReplyByConv.value[conversationId]
      delete thinkingByConv.value[conversationId]
      delete activeMsgIdByConv.value[conversationId]
      delete compressingByConv.value[conversationId]
      delete compressErrorByConv.value[conversationId]
      for (const m of messagesMap.value[conversationId] ?? []) delete thinkingByMsg.value[m.id]
    }
    const { handlers, finish } = streamHandlers(conversationId)
    // 回合结束（done 事件）才做收尾清理；非当前查看的会话顺手释放保活订阅，
    // 正在查看的保持订阅（定时任务等后续触发仍实时扇出）
    handlers.onDone = (e) => {
      if (e?.roundStats) roundStatsByConv.value[conversationId] = e.roundStats
      finish().catch(() => {})
      if (activeId.value !== conversationId) releaseWatch(conversationId)
    }
    const stop = subscribeConversationEvents(conversationId, handlers)
    watchers.set(conversationId, stop)
    return () => releaseWatch(conversationId)
  }

  async function togglePinned(conversationId: string) {
    const conv = findConv(conversationId)
    if (!conv) return
    const next = !conv.pinned
    conv.pinned = next
    try {
      await pinConversation(conversationId, next)
    } catch (e) {
      conv.pinned = !next
      throw e
    }
  }

  /** 会话级模型切换（单聊）：先落本地再请求，失败回滚重抛 */
  async function switchModel(conversationId: string, modelName: string) {
    const conv = findConv(conversationId)
    if (!conv) return
    const prev = conv.modelName ?? null
    conv.modelName = modelName || null
    try {
      await setConversationModel(conversationId, { modelName })
    } catch (e) {
      conv.modelName = prev
      throw e
    }
  }

  /** 会话级推理强度切换（单聊）：空串=清除跟随预设；乐观更新失败回滚 */
  async function switchEffort(conversationId: string, effort: string) {
    const conv = findConv(conversationId)
    if (!conv) return
    const prev = conv.reasoningEffort ?? null
    conv.reasoningEffort = effort || null
    try {
      await setConversationModel(conversationId, { reasoningEffort: effort })
    } catch (e) {
      conv.reasoningEffort = prev
      throw e
    }
  }

  async function resetConversation(conversationId: string) {
    await resetMessages(conversationId)
    messagesMap.value[conversationId] = []
    hasOlderMap.value[conversationId] = false
    delete opRequestsByConv.value[conversationId]
    clearQueuedMessages(conversationId)
    const conv = findConv(conversationId)
    if (conv) {
      conv.lastMessage = ''
      conv.lastMessageTime = null
      conv.unreadCount = 0
    }
  }

  async function removeConversation(conversationId: string) {
    await deleteConversation(conversationId)
    conversations.value = conversations.value.filter((c) => c.id !== conversationId)
    delete messagesMap.value[conversationId]
    delete hasOlderMap.value[conversationId]
    delete opRequestsByConv.value[conversationId]
    clearQueuedMessages(conversationId)
    if (activeId.value === conversationId) activeId.value = null
  }

  async function renameGroup(conversationId: string, name: string) {
    const trimmed = name.trim()
    if (!trimmed) return
    await renameConversation(conversationId, trimmed)
    const conv = findConv(conversationId)
    if (conv) conv.name = trimmed
  }

  async function setChatMode(conversationId: string, mode: 'passive' | 'free') {
    await setConversationMode(conversationId, mode)
    const conv = findConv(conversationId)
    if (conv) conv.chatMode = mode
  }

  /** 设置/更换群聊编排者（会话角色），本地同步会话对象 */
  async function setGroupHost(conversationId: string, agentId: string) {
    await setConversationHost(conversationId, agentId)
    const conv = findConv(conversationId)
    if (conv) conv.hostAgentId = agentId.trim() ? agentId : null
  }

  /** 设置/清除群聊工作区：后端可能联动改了群名（未手动改名时跟随目录名），以返回的会话为准同步 */
  async function setGroupWorkspace(conversationId: string, workspace: string | null) {
    const conv = await setConversationWorkspace(conversationId, workspace)
    replaceConv(conv)
  }

  async function addGroupMembers(conversationId: string, agentIds: string[]) {
    const conv = await addMembers(conversationId, agentIds)
    replaceConv(conv)
  }

  async function removeGroupMember(conversationId: string, agentId: string) {
    const res = await removeMember(conversationId, agentId)
    if (res.deleted) {
      conversations.value = conversations.value.filter((c) => c.id !== conversationId)
      delete messagesMap.value[conversationId]
      delete hasOlderMap.value[conversationId]
      clearQueuedMessages(conversationId)
      if (activeId.value === conversationId) activeId.value = null
    } else {
      await loadConversations()
    }
  }

  async function openConversationWith(agentId: string): Promise<string> {
    const conv = await createSingle(agentId)
    replaceConv(conv)
    return conv.id
  }

  async function createGroup(
    name: string,
    memberIds: string[],
    chatMode: 'passive' | 'free' = 'passive',
    hostAgentId?: string | null,
    workspace?: string | null,
  ): Promise<Conversation> {
    const conv = await apiCreateGroup(name.trim() || t('message.unnamed'), memberIds, chatMode, hostAgentId, workspace)
    conversations.value.push(conv)
    return conv
  }

  /** 后端已级联处理会话，这里只需重新对齐列表 */
  async function handleAgentRemoved() {
    await loadConversations()
    if (activeId.value && !findConv(activeId.value)) activeId.value = null
  }

  /** 归档到历史会话：本地清理与删除一致（后端会先中断进行中的回复/协作） */
  async function archiveConversation(conversationId: string) {
    await apiArchive(conversationId)
    conversations.value = conversations.value.filter((c) => c.id !== conversationId)
    delete messagesMap.value[conversationId]
    delete hasOlderMap.value[conversationId]
    delete opRequestsByConv.value[conversationId]
    clearQueuedMessages(conversationId)
    if (activeId.value === conversationId) activeId.value = null
  }

  function replaceConv(conv: Conversation) {
    const idx = conversations.value.findIndex((c) => c.id === conv.id)
    if (idx !== -1) conversations.value[idx] = conv
    else conversations.value.push(conv)
  }

  return {
    conversations,
    sortedConversations,
    totalUnread,
    currentMessages,
    activeId,
    hasOlder,
    loadOlder,
    findConv,
    typingByConv,
    isTyping,
    isTaskRunning,
    totalTaskUnread,
    roundStatsByConv,
    turnStateByConv,
    loadTurnState,
    continueRound,
    todosByConv,
    loadTodos,
    clearTodos,
    planRequestsByConv,
    pendingPlans,
    answerPlanAction,
    setPlanConfirm: setPlanConfirmAction,
    releaseWatch,
    chatDraftByConv,
    setChatDraft,
    queuedByConv,
    isRoundBusy,
    enqueueMessage,
    removeQueuedMessage,
    clearQueuedMessages,
    sendQueuedNow,
    imageGenByConv,
    isGeneratingImage,
    webActivityByConv,
    browseActivityByConv,
    toolActivityByConv,
    orchestratingByConv,
    isCoordinating,
    discussingByConv,
    isDiscussing,
    opRequestsByConv,
    pendingReplyByConv,
    thinkingByConv,
    thinkingByMsg,
    contextSizeByConv,
    compressingByConv,
    compressErrorByConv,
    bgTasksByConv,
    roundAtByConv,
    loadBgTasks,
    refreshContextSize,
    activeMsgIdByConv,
    pendingOpRequests,
    pendingAsks,
    answerAskCard,
    decideOpRequest,
    clearOpRequests,
    loadConversations,
    taskConversations,
    loadTaskConversations,
    setActive,
    taskFilter,
    setTaskFilter,
    watchConversation,
    sendMessage,
    pushMessage,
    openConversationWith,
    createGroup,
    handleAgentRemoved,
    togglePinned,
    switchModel,
    switchEffort,
    resetConversation,
    removeConversation,
    archiveConversation,
    renameGroup,
    setChatMode,
    setGroupHost,
  setGroupWorkspace,
    addGroupMembers,
    removeGroupMember,
  }
})
