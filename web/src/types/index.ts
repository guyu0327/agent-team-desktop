export interface User {
  id: string
  name: string
  avatar: string
  signature?: string
}

/** 模型名/API 地址/Key 保存在关联的模型预设中，智能体只存 presetId */
export interface Agent {
  id: string
  name: string
  avatar: string
  groupName: string
  description: string
  presetId: string
  /** 智能体级选中的具体模型（属于 presetId 的模型列表）；空 = 跟随预设默认模型 */
  modelName?: string
  /** 可选绑定的图像预设（文生图类），绑定的智能体才有 generate_image 生图工具 */
  imagePresetId: string
  systemPrompt: string
  temperature: number
  /** 单条回复字数范围（提示词软引导，非硬截断）：min 0=不限下限；max≤0=不限；默认 0–120 */
  replyMinChars: number
  replyMaxChars: number
  /** 启用的技能 ID 列表（技能目录名），聊天中智能体按需加载 */
  skillIds: string[]
}

export type AgentDraft = Omit<Agent, 'id'>

/** 智能体删除前影响面：仍在场的单聊/群聊数量 + 删除后将因成员不足解散的群聊名单 */
export interface AgentUsage {
  singles: number
  groups: number
  /** 删除后成员将不足 2 人、随之解散的群聊名（含聊天记录一并删除） */
  dissolves: string[]
}

/** 智能体长期记忆条目（聊天中智能体自行记录，详情页可管理） */
export interface AgentMemory {
  id: string
  content: string
  createdAt: number
  /** 置顶记忆每轮全量注入 */
  pinned: boolean
  /** 重要度 1-5（默认 3） */
  importance: number
  lastUsedAt: number | null
  hitCount: number
  expiresAt: number | null
  sourceConversationId: string | null
  updatedAt: number | null
}

/** 技能列表项 */
export interface Skill {
  skillId: string
  name: string
  description: string
  updatedAt: number | null
  /** 绑定了该技能的智能体数量 */
  agentCount: number
  /** 全局技能：所有智能体可用（含未单独勾选的） */
  global: boolean
  /** 所在扫描根标识：agents=~/.agents/skills，claude/cursor/gemini=厂商目录，legacy=旧目录 */
  source: string
  /** 来源展示名（.agents / .claude / .cursor / .gemini / .dsh / 旧目录） */
  sourceLabel: string
  /** 同名技能已被更高优先级根遮蔽（不参与挂载，仅展示提醒） */
  shadowed: boolean
}

export interface SkillDetail {
  skillId: string
  name: string
  description: string
  /** SKILL.md 正文（不含 frontmatter） */
  content: string
  updatedAt: number | null
  /** 全局技能：所有智能体可用（含未单独勾选的）；工作区技能转译为「启用状态」 */
  global: boolean
  /** 技能目录绝对路径（打开资源管理器用） */
  dir: string
  /** 辅助文件相对路径清单（不含 SKILL.md/scope.json） */
  resources: string[]
  /** 所在扫描根标识与展示名 */
  source: string
  sourceLabel: string
  /** 工作区技能专用：绑定该工作区的群聊成员并集（含主持人），可配置谁能用；用户级为 null */
  members: AgentRef[] | null
  /** 工作区技能专用：成员白名单（scope.json agents 数组），空 = 全体成员可用；用户级为 null */
  scopeAgents: string[] | null
}

/** 智能体轻引用（id + 展示名）：工作区技能成员范围配置用 */
export interface AgentRef {
  id: string
  name: string
}

export interface SkillDraft {
  skillId: string
  name: string
  description: string
  content: string
}

/** 项目技能：项目工作区 .agents/skills 下的一个技能（skillId 为工作区编码 ID） */
export interface ProjectSkill {
  skillId: string
  /** 技能目录名 */
  dirName: string
  name: string
  description: string
  updatedAt: number | null
}

/** 项目技能分组：每个绑定会话工作区的目录一组 */
export interface ProjectSkillGroup {
  /** 工作区绝对路径 */
  workspace: string
  /** 目录名（尾段） */
  label: string
  /** 绑定该工作区的群聊名称 */
  conversations: string[]
  /** 这些群聊的成员智能体并集（含主持人）：成员范围配置的候选集 */
  members: AgentRef[]
  skills: ProjectSkill[]
}

export interface Conversation {
  id: string
  type: 'single' | 'group'
  /** 会话类别：chat=普通聊天（消息页）| task=定时任务线程/群（任务页） */
  category?: 'chat' | 'task'
  agentId?: string | null
  name: string
  memberIds: string[]
  /** 群聊聊天模式：passive（@谁谁回）| free（成员接龙自由讨论） */
  chatMode?: 'passive' | 'free'
  /** 任务计划确认：开启时编排协作（create_team/delegate）前需提交计划经用户批准 */
  planConfirm?: boolean
  /** 会话分叉来源：非空表示本会话是从该会话复制出的分支 */
  forkedFrom?: string | null
  /** 分叉层级标号：分叉1、分叉1-1…（徽标与名称后缀用） */
  forkLabel?: string | null
  /** 分叉来源会话名（「分叉自 ×××」展示用，仅分叉会话返回） */
  forkSourceName?: string | null
  /** 群聊编排者（会话角色，非智能体全局身份）：被动模式由他协调；空=未设置，全员依次回复 */
  hostAgentId?: string | null
  /** 群聊工作区：本群专属的文件读写根目录（绝对路径）；null=用全局主工作区 */
  workspace?: string | null
  pinned?: boolean
  lastMessage: string
  lastMessageTime: number | null
  unreadCount: number
  /** 历史会话归档时间：非空表示已归档（仅历史会话接口返回） */
  archivedTime?: number | null
  /** 来源通道：wechat=iLink 微信会话、qq=QQ 官方机器人会话（桌面端只读） */
  channel?: string | null
  /** 微信好友短标识：会话按好友建，列表里显示为「微信」 */
  wechatPeer?: string | null
  /** QQ 对端短标识：私聊=用户 openid 尾 8 位，群聊=群 openid 尾 8 位，显示为「QQ · 尾8」 */
  qqPeer?: string | null
  /** QQ 会话类型：c2c=私聊 | group=群聊（决定列表名前缀「QQ」/「QQ群」） */
  qqKind?: 'c2c' | 'group' | null
  /** 会话级模型切换（单聊）：点选的预设内模型 ID；空/未设置按预设默认模型处理 */
  modelName?: string | null
  /** 会话级推理强度（单聊）：点选的档位 low/medium/high；空/未设置按预设档位处理（后端按协议换算思考参数） */
  reasoningEffort?: string | null
}

/** 消息/授权共用的附件信息：path 为服务器上的真实绝对路径；image 类型可直接展示并交给视觉模型 */
export interface Attachment {
  path: string
  type: 'file' | 'dir' | 'image'
  name: string
}

/** 单次联网活动：搜索（关键词+来源站点）或网页抓取（URL+页面标题） */
export interface WebActivityItem {
  tool: 'web_search' | 'fetch_webpage'
  query?: string
  sites?: string[]
  url?: string
  title?: string
  ok?: boolean
  error?: string
}

/** 单次浏览器操作记录：打开/点击/输入等（end 阶段带结果与自动截图路径） */
export interface BrowseActivityItem {
  tool: string
  url?: string
  ref?: string
  title?: string
  ok?: boolean
  error?: string
  /** 自动截图的本地文件路径（fsContentUrl 可展示） */
  screenshot?: string | null
  direction?: string
}

/** 通用工具调用记录：文件/命令/图片/技能/定时任务等（仅 end 阶段落库） */
export interface ToolActivityItem {
  tool: string
  ok?: boolean
  state?: string
  /** 目标详情：文件/目录为绝对路径，命令/提示词/名称为原文摘要 */
  target?: string
  /** 可打开的本地路径（文件/目录类工具才有）：点击用系统默认方式打开 */
  openPath?: string
  /** read_file 条目专属：读取行区间（1 起始闭区间，如 "12-34"），前端展示在文件名行尾 */
  lineRange?: string
  /** 失败原因文本（框架返回的错误详情，如 Tool not found / 路径越界），成功时无 */
  errorText?: string
  /** 审批官条目（tool=smart_review）专属：裁决理由（放行原因 / 拒绝原因 / 转交用户的说明） */
  reasonText?: string
  /** 审批官条目（tool=smart_review）专属：裁决耗时（如「2.4 秒」） */
  costText?: string
  /** 文件编辑条目（write_file/edit_file）专属：服务端算好的 diff 文本（行首 +/-/空格 标记），点开折叠条展示 */
  diff?: string
  /** 运行命令条目（tool=execute）专属：完整命令文本（折叠条下方代码块展示） */
  command?: string
  /** 运行命令条目（tool=execute）专属：命令原始输出（已裁掉退出码标记行，超长截断） */
  output?: string
  /** 运行命令条目（tool=execute）专属：退出码（框架从输出标记解析，可能无） */
  exitCode?: number
}

export interface Message {
  id: string
  conversationId: string
  senderType: 'user' | 'agent' | 'system'
  senderId: string
  /** 外部通道发送者昵称（QQ 为平台随事件下发的 author.username），本地消息为 null */
  senderName?: string | null
  /** 外部通道发送者群角色（QQ 为 author.member_role：owner/admin），普通成员为空 */
  senderRole?: 'owner' | 'admin' | string | null
  content: string
  attachments?: Attachment[]
  timestamp: number
  type: 'text' | 'error' | 'system'
  /** 定时任务回合标注：本条消息由哪个定时任务触发产生 */
  taskId?: string | null
  taskName?: string | null
  /** 本条回复前的联网活动（搜索/抓取记录），渲染为气泡下折叠条 */
  webActivity?: WebActivityItem[] | null
  /** 本条回复中的浏览器操作记录（含自动截图），渲染为气泡下折叠条 */
  browseActivity?: BrowseActivityItem[] | null
  /** 本条回复中的通用工具调用记录（文件/命令/技能等），渲染为气泡下折叠条 */
  toolActivity?: ToolActivityItem[] | null
  /** 本条回复的思考过程全文（推理模型），渲染为气泡下折叠条；不进对话上下文 */
  thinking?: string | null
  /** 被引用消息快照：发送时解析好发送者显示名（用户为「我」），气泡内渲染引用块 */
  quote?: MessageQuote | null
}

/** 被引用消息快照：发送时前端解析好发送者显示名，后端原样落库，之后改名/删除不影响历史展示 */
export interface MessageQuote {
  senderType: 'user' | 'agent'
  senderName?: string | null
  content: string
}

/** 排队待发送的消息（智能体回合进行中默认排队，回合结束后自动发送） */
export interface QueuedMessageInput {
  /** 用户输入原文：重新编辑时回填输入框 */
  raw: string
  /** 展开自定义命令后的实际发送内容 */
  content: string
  attachments: Attachment[]
  quote?: MessageQuote | null
}

export interface QueuedMessage extends QueuedMessageInput {
  id: string
}

/** 任务计划确认卡：编排者 submit_plan 提交，用户批准/取消后协作才推进 */
export interface PlanRequest {
  requestId: string
  conversationId: string
  agentId: string
  agentName: string
  /** 计划正文：谁负责什么、什么顺序、产出什么 */
  plan: string
  /** 服务端等待上限秒数（超时按取消处理）；倒计时渲染用 */
  waitSeconds?: number
  /** 前端本地填充：卡片截止时刻，非服务端字段 */
  deadline?: number
}

/** 一轮回复的统计：done 事件实时携带，落库后历史详情按 lastMessageId 挂回对应轮次 */
export interface RoundStats {  /** 本轮最后落库的消息 id（历史详情锚点；done 实时事件里无此字段） */
  lastMessageId?: string
  toolCalls: number
  deniedOps: number
  durationMs: number
  /** 参与回复的智能体名（多应答者群聊），服务端已用「、」连接 */
  responders: string
  endReason: 'done' | 'stopped' | 'error'
}

/** 会话任务清单条目（update_todo 工具写入；done 用于进度展示，owner 可空） */
export interface TodoItem {
  id: string
  text: string
  status: 'pending' | 'in_progress' | 'done' | string
  ownerAgentId?: string | null
  ownerName?: string | null
}

/** 自定义斜杠命令（全局 ~/.agents/commands 与项目 .agents/commands，同名项目覆盖全局） */
export interface CustomCommand {
  name: string
  description: string
  argumentHint: string
  content: string
  source: 'global' | 'project' | string
  path: string
}

/** 回合状态（最新回合）：应用退出/重启导致未正常收尾时 interrupted=true，前端据此提供「继续」入口 */
export interface TurnJournalItem {
  tool: string
  target?: string | null
  execState: 'started' | 'completed' | 'failed' | 'denied' | 'interrupted' | string
  approvalState: 'none' | 'pending' | 'approved' | 'denied' | 'timeout' | 'auto' | string
  resultText?: string
}

export interface TurnStateTodo {
  id: string
  text: string
  status: string
  ownerName?: string
}

/** 中断回合可沿用的已批准计划（后端 /turn-state 返回；关联项目群已删除或计划已作废时不返回） */
export interface ResumablePlan {
  id: string
  plan: string
  status: string
  planCompleted: boolean
  groupId?: string | null
  todos?: TurnStateTodo[]
}

export interface TurnState {
  interrupted: boolean
  turnId?: string
  status?: string
  triggerSource?: string
  startedAt?: number
  endedAt?: number
  errorText?: string
  journal?: TurnJournalItem[]
  resumablePlan?: ResumablePlan
}

/** 定时任务：到点向绑定会话发合成用户消息触发智能体回复 */
export interface ScheduledTask {
  id: string
  conversationId: string
  agentId: string
  name: string
  content: string
  kind: 'once' | 'daily' | 'weekly' | 'interval'
  runAt: number | null
  timeOfDay: string | null
  daysOfWeek: string | null
  intervalMinutes: number | null
  nextRunAt: number | null
  lastRunAt: number | null
  status: 'active' | 'paused' | 'done'
  /** normal=普通任务（智能体独立执行）| collab=协作任务（编排者拉成员建群） */
  mode?: 'normal' | 'collab'
  /** 错过的单次任务启动时是否补发 */
  catchUp?: boolean
  /** 后台触发回合是否自动放行写改文件（默认开） */
  autoWrite?: boolean
  /** 后台触发回合是否自动放行执行终端命令（默认关） */
  autoShell?: boolean
  /** 后台触发回合是否自动放行打开网页（默认关） */
  autoBrowser?: boolean
  createdAt: number
}

/** 任务会话 + 其下全部任务（任务页左列表项） */
export interface TaskGroup {
  conversation: Conversation
  tasks: ScheduledTask[]
}

/** 定时任务创建/更新入参 */
export interface TaskDraft {
  agentId?: string
  memberIds?: string[]
  name: string
  content: string
  kind: 'once' | 'daily' | 'weekly' | 'interval'
  runAt?: number | null
  timeOfDay?: string | null
  daysOfWeek?: string | null
  intervalMinutes?: number | null
  status?: 'active' | 'paused'
  mode?: 'normal' | 'collab'
  catchUp?: boolean
  autoWrite?: boolean
  autoShell?: boolean
  autoBrowser?: boolean
}

/** 会话已授权的文件/目录 */
export interface FileGrant {
  path: string
  type: 'file' | 'dir' | 'image'
  name: string
  grantedAt: number
}

/** 会话已授予的工具授权（审批卡片「本会话允许」落库的类型级授权） */
export interface OpGrant {
  /** 已知类型见下方各弹卡映射；MCP 按服务器细分，为动态 mcp_<serverId> */
  opType: string
  grantedAt: number
}

/** 预设协议类型：openai-chat、anthropic-chat、gemini-chat 对话 / dashscope-image、openai-image、siliconflow-image 文生图 */
export type ModelPresetProtocol =
  | 'openai-chat'
  | 'anthropic-chat'
  | 'gemini-chat'
  | 'dashscope-image'
  | 'openai-image'
  | 'siliconflow-image'

/** 模型预设：apiKey 永不返回，仅回传 hasKey 状态；一条预设 = 一个供应商连接 + 有序模型列表 */
export interface ModelPreset {
  id: string
  /** 预设显示名（供应商名），不参与调用 */
  name: string
  protocol: ModelPresetProtocol
  baseUrl: string
  hasKey: boolean
  /** 有序模型 ID 列表（顺序为用户拖拽的自由排列，与默认无关） */
  models: string[]
  /** 默认调用模型（用户点选指定） */
  defaultModel: string
  remark: string
  /** 推理强度：空串不发送该参数，部分服务商需显式 low/medium/high 开启思考 */
  reasoningEffort: string
  /** 模型列表地址覆盖（可选），空则按协议自动推导 */
  modelsUrl: string
  /** 对话接口路径覆盖（可选，OpenAI 兼容高级项）：相对路径或完整 http(s) 地址 */
  endpointPath: string
}

/** 编辑时 apiKey 留空表示保持不变；name 为显示名（供应商页签自动取供应商名，自定义页签必填），可空仅兼容旧数据 */
export interface ModelPresetDraft {
  name: string
  protocol: ModelPresetProtocol
  baseUrl: string
  apiKey?: string
  models: string[]
  defaultModel: string
  remark: string
  reasoningEffort: string
  modelsUrl: string
  endpointPath: string
}

/** MCP 服务器接入配置；env/headers 为敏感项，仅回传是否已配置 */
export interface McpServer {
  id: string
  name: string
  transport: 'stdio' | 'sse' | 'streamable_http'
  command: string
  args: string[]
  url: string
  hasEnv: boolean
  hasHeaders: boolean
  /** 使用说明：挂载该服务器工具的回合注入系统提示（适用边界/用法指引），可为空 */
  usageNote: string | null
  enabled: boolean
  /** 连接实时状态：connected/toolCount/error 与配置无关，重连后变化 */
  connected: boolean
  toolCount: number
  /** 工具清单（连接时缓存：名称+服务器自述），未连接为空 */
  tools: { name: string; description: string }[]
  error: string | null
}

/** env/headers 传 null 表示保持不变（编辑时），传空对象表示清除 */
export interface McpServerDraft {
  name: string
  transport: McpServer['transport']
  command: string
  args: string[]
  env?: Record<string, string> | null
  url: string
  headers?: Record<string, string> | null
  /** 使用说明：挂载该服务器工具的回合注入系统提示，可空 */
  usageNote?: string
  enabled: boolean
}

/** 测试连接结果：ok=false 时 message 为简要失败原因 */
export interface ModelPresetTestResult {
  ok: boolean
  latencyMs: number
  reply: string
  message: string
}

/** 一句话自动生成的智能体基础配置（预设与技能不参与生成） */
export interface AgentAutoFillDraft {
  name: string
  avatar: string
  groupName: string
  description: string
  systemPrompt: string
  temperature: number
}

/** 智能体文件沙箱设置：主工作区 + 白名单目录，均为当前生效的绝对路径 */
export interface WorkspaceSettings {
  root: string
  extraDirs: string[]
}

/** 受控操作审批请求：智能体调用 write_file / edit_file / execute / browser_open 时弹出卡片等待用户决定 */
export interface OpRequest {
  requestId: string
  conversationId: string
  /** 已知类型：write/edit/shell/browser/computer、skill 与 task 系列、file_delete；MCP 为动态 mcp_&lt;serverId&gt; */
  opType: string
  agentId: string
  agentName: string
  /** 操作目标：文件路径（shell 命令为 null） */
  target: string | null
  /** 操作详情：写入内容 / 修改前后对照 / 命令文本 */
  detail: string | null
  /** 申请理由：AI 随调用附带的一句话目的（为什么做/预期效果），为空不显示 */
  reason: string | null
  /** 服务端等待上限秒数（超时按拒绝处理）；倒计时渲染用 */
  waitSeconds?: number
  /** 前端本地填充：卡片截止时刻（本地收到事件时 + waitSeconds），非服务端字段 */
  deadline?: number
}

/** 智能体提问：一次一个问题，逐个弹卡；选项 ≤3 个，「其他」自由输入由前端自动附加 */
export interface AskRequest {
  requestId: string
  conversationId: string
  agentId: string
  agentName: string
  question: string
  options: string[]
  /** 服务端等待上限秒数（超时按未回答处理）；倒计时渲染用 */
  waitSeconds?: number
  /** 前端本地填充：卡片截止时刻，非服务端字段 */
  deadline?: number
}

/** 实时语音识别服务：讯飞流式听写的鉴权三参（PUT 请求体，密钥留空 = 保持不变） */
export interface AsrStreamSettings {
  appId: string
  apiKey: string
  apiSecret: string
}

/** 实时语音识别配置状态（GET/PUT 响应，永不返回密钥明文） */
export interface AsrStreamStatus {
  appId: string
  hasKey: boolean
  hasSecret: boolean
  configured: boolean
}

/** 联网搜索（AnySearch）配置（PUT 请求体，Key 留空 = 保持不变） */
export interface AnySearchSettings {
  apiKey: string
}

/** 联网搜索配置状态（GET/PUT/DELETE 响应，永不返回密钥明文）；未配 Key 时搜索走匿名免费档 */
export interface AnySearchStatus {
  hasKey: boolean
}

/** 系统内置智能体（工具审批器/回复审查器/会话压缩器/群聊编排器）：字段固定不可改，仅模型可指定 */
export interface BuiltinAgent {
  roleId: string
  /** 名称/描述按界面语言取：zh 用 name/description，en 用 nameEn/descriptionEn */
  name: string
  nameEn: string
  description: string
  descriptionEn: string
  /** 角色设定（与实际运行提示词同源，只读展示；群聊编排器末尾附动态名单说明） */
  prompt: string
  /** 头像标记（builtin = 统一齿轮+对话气泡图形） */
  avatar: string
  temperature: number
  /** 当前指定的运营商（预设）；空 = 未指定（自动，跟随会话模型） */
  pinnedPresetId: string
  /** 当前指定的具体模型；空 = 跟随该预设的默认模型 */
  pinnedModelName?: string
  /** 该预设可选的模型列表（详情页树形选择用） */
  pinnedModels?: string[]
  presetName: string
  /** 仅工具审批器携带：新会话默认开启智能审批的全局开关；其余角色为 null */
  defaultReviewEnabled?: boolean | null
}

/** 后台任务（run_in_background 启动的脱管进程；输入区任务胶囊展示，完成自动唤醒智能体汇报） */
export interface BackgroundTask {
  id: string
  conversationId: string
  agentId: string
  command: string
  /** 模型起的任务意图描述；空则回退展示命令摘要 */
  description: string
  pid: number
  /** running / succeeded / failed / stopped / interrupted（进程退出后补记终态） */
  status: string
  exitCode: number
  startedAt: number
  endedAt: number
  /** 完整输出日志文件路径（系统默认方式打开看全量） */
  outputPath: string
  outputBytes: number
  /** 日志超限被压缩（头尾保留）时为 true */
  outputTruncated: boolean
  /** none / sent / merged：结束通知是否已触发智能体唤醒回合 */
  wakeStatus: string
}
