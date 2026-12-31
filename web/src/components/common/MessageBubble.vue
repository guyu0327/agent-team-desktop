<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import type { BrowseActivityItem, Message, ToolActivityItem, WebActivityItem } from '@/types'
import Avatar from '@/components/common/Avatar.vue'
import DocumentPreviewDialog from '@/components/common/DocumentPreviewDialog.vue'
import { renderMarkdown } from '@/utils/markdown'
import { fsContentUrl } from '@/utils/image'
import { documentTypeLabel, isDocumentPath } from '@/utils/documents'
import { openLocalPath } from '@/api/desktop'
import { showToast } from '@/composables/toast'
import { t } from '@/i18n'

const props = defineProps<{
  message: Message
  self?: boolean
  senderName: string
  senderAvatar?: string
  /** 发送者标识徽标，如编排者的「编排者」 */
  badge?: string
  typing?: boolean
  /** 进行中的思考过程流文本（thinking_delta，正文首增量到达即清空），气泡内限高滚动展示 */
  thinking?: string
  /** 是否在气泡上方显示发送者名称（群聊场景） */
  showName?: boolean
  /** 头像可右键弹 @ 菜单（群聊中的他人头像） */
  mentionable?: boolean
  /** 头像可左键跳转智能体详情页（发送者是智能体） */
  avatarNavigable?: boolean
}>()

const emit = defineEmits<{
  /** 左键点击头像：跳转该智能体详情页 */
  avatarOpen: []
  /** 右键点击头像：弹出菜单 */
  avatarMenu: [e: MouseEvent]
  /** 右键点击气泡本体（不含周围空白/头像/昵称区） */
  bubbleMenu: [e: MouseEvent]
}>()

/** 只有智能体消息走 Markdown 渲染；自己消息和错误提示保持纯文本 */
const rendered = computed(() => renderMarkdown(props.message.content))

/** 引用块的发送者名：用户消息显示「我」，智能体用发送时快照的名字 */
const quoteName = computed(() => {
  const q = props.message.quote
  if (!q) return ''
  return q.senderType === 'user' ? t('chat.replySelf') : q.senderName || t('chat.quoteMember')
})

/** 应用内图片查看器：点气泡附件图/浏览记录截图时全屏查看，不再跳系统浏览器；滚轮缩放、按住拖动、双击回原大 */
const viewerSrc = ref<string | null>(null)
const viewerEl = ref<HTMLElement | null>(null)
const zoom = ref(1)
const tx = ref(0)
const ty = ref(0)
const dragging = ref(false)

let dragStartX = 0
let dragStartY = 0
let baseTx = 0
let baseTy = 0

const ZOOM_MAX = 8

function viewImage(path: string) {
  viewerSrc.value = fsContentUrl(path)
  zoom.value = 1
  tx.value = 0
  ty.value = 0
}

function closeViewer() {
  viewerSrc.value = null
}

watch(viewerSrc, (src) => {
  if (src) window.addEventListener('keydown', onViewerKey)
  else window.removeEventListener('keydown', onViewerKey)
})

function onViewerKey(e: KeyboardEvent) {
  if (e.key === 'Escape') closeViewer()
}

onUnmounted(() => window.removeEventListener('keydown', onViewerKey))

/** 滚轮缩放（1~8 倍），锚定光标下的点不漂移 */
function onWheel(e: WheelEvent) {
  const next = Math.min(ZOOM_MAX, Math.max(1, zoom.value * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
  const rect = viewerEl.value?.getBoundingClientRect()
  if (rect && next !== zoom.value) {
    const vx = e.clientX - (rect.left + rect.width / 2)
    const vy = e.clientY - (rect.top + rect.height / 2)
    tx.value = vx - (next / zoom.value) * (vx - tx.value)
    ty.value = vy - (next / zoom.value) * (vy - ty.value)
  }
  zoom.value = next
  if (next <= 1) {
    tx.value = 0
    ty.value = 0
  }
}

function onDragStart(e: PointerEvent) {
  if (e.button !== 0 || zoom.value <= 1) return
  const img = e.currentTarget as HTMLElement
  img.setPointerCapture(e.pointerId)
  dragging.value = true
  dragStartX = e.clientX
  dragStartY = e.clientY
  baseTx = tx.value
  baseTy = ty.value
}

function onDragMove(e: PointerEvent) {
  if (!dragging.value) return
  tx.value = baseTx + (e.clientX - dragStartX)
  ty.value = baseTy + (e.clientY - dragStartY)
}

function onDragEnd(e: PointerEvent) {
  if (!dragging.value) return
  dragging.value = false
  const img = e.currentTarget as HTMLElement
  if (img.hasPointerCapture(e.pointerId)) img.releasePointerCapture(e.pointerId)
}

/** 双击：适应窗口 ↔ 原始尺寸 */
function onImgDblClick(e: MouseEvent) {
  const img = e.currentTarget as HTMLImageElement
  if (zoom.value > 1) {
    zoom.value = 1
    tx.value = 0
    ty.value = 0
    return
  }
  const fitWidth = img.getBoundingClientRect().width / zoom.value
  if (img.naturalWidth > 0 && fitWidth > 0) {
    const target = Math.min(ZOOM_MAX, img.naturalWidth / fitWidth)
    if (target > 1) {
      zoom.value = target
      tx.value = 0
      ty.value = 0
    }
  }
}

function onOverlayClick(e: MouseEvent) {
  if (e.target === e.currentTarget) closeViewer()
}

const docPreview = ref<{ path: string; name?: string } | null>(null)

async function openAttachment(path: string, name?: string) {
  // 支持的文档类型走应用内预览（元数据/大纲/内容/扫描页图像），其余文件仍用系统默认程序打开
  if (isDocumentPath(path)) {
    docPreview.value = { path, name }
    return
  }
  const err = await openLocalPath(path)
  if (err) showToast(err)
}

const waOpen = ref(false)
const tlOpen = ref(false)
const baOpen = ref(false)
const taOpen = ref(false)
const webItems = computed<WebActivityItem[]>(() => props.message.webActivity ?? [])
const browseItems = computed<BrowseActivityItem[]>(() => props.message.browseActivity ?? [])
const toolItems = computed<ToolActivityItem[]>(() => props.message.toolActivity ?? [])

// —— 文件编辑 diff 卡片：write_file/edit_file 条目按需展开（服务端已算好 diff 文本） ——

/** 已展开 diff 的条目下标集合（整体替换触发响应式） */
const diffOpen = ref<Set<number>>(new Set())

function toggleDiff(idx: number) {
  const next = new Set(diffOpen.value)
  if (next.has(idx)) next.delete(idx)
  else next.add(idx)
  diffOpen.value = next
}

// —— 运行命令卡片：命令与输出块按需展开（默认收起，多条命令堆叠时不占屏） ——

/** 已展开命令块的条目下标集合（整体替换触发响应式，与 diffOpen 同款） */
const cmdOpen = ref<Set<number>>(new Set())

function toggleCmd(idx: number) {
  const next = new Set(cmdOpen.value)
  if (next.has(idx)) next.delete(idx)
  else next.add(idx)
  cmdOpen.value = next
}

/** ± 行数统计（diff 摘要徽标用） */
function diffStat(diff: string): { add: number; del: number } {
  let add = 0
  let del = 0
  for (const line of diff.split('\n')) {
    if (line.startsWith('+')) add++
    else if (line.startsWith('-')) del++
  }
  return { add, del }
}

/** diff 文本按行分类着色：+ 新增 / - 删除 / …… 分块间隔 / 其余上下文 */
function diffLines(diff: string): { cls: string; text: string }[] {
  return diff
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => ({
      cls: line.startsWith('+')
        ? 'add'
        : line.startsWith('-')
          ? 'del'
          : line.trimEnd().endsWith('……')
            ? 'gap'
            : 'ctx',
      text: line,
    }))
}

/** 思考过程框贴底滚动：增量到达即跟到最新一行 */
const thinkingEl = ref<HTMLElement | null>(null)
watch(
  () => props.thinking,
  () => {
    nextTick(() => {
      const el = thinkingEl.value
      if (el) el.scrollTop = el.scrollHeight
    })
  },
)

const webSummary = computed(() => {
  const search = webItems.value.filter((i) => i.tool === 'web_search').length
  const fetch = webItems.value.filter((i) => i.tool === 'fetch_webpage').length
  const parts: string[] = []
  if (search) parts.push(t('chat.webSearchCount', { n: search }))
  if (fetch) parts.push(t('chat.webFetchCount', { n: fetch }))
  if (!parts.length) return t('chat.webActivity')
  return `${t('chat.webActivity')} · ${parts.join(t('chat.webActivityJoin'))}`
})

function webHost(url?: string) {
  if (!url) return ''
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** 展开态单条记录的描述：搜索=关键词+来源站点，抓取=URL+页面标题 */
function webItemText(item: WebActivityItem) {
  if (item.tool === 'web_search') {
    const base = `${t('chat.webActivitySearch')}${item.query ?? ''}`
    return item.sites?.length ? `${base} · ${item.sites.join(' / ')}` : base
  }
  return `${webHost(item.url)}${item.title ? ` — ${item.title}` : ''}`
}

function webItemFail(item: WebActivityItem) {
  return item.ok === false ? item.error || t('chat.webActivityFail') : ''
}

const browseSummary = computed(() =>
  `${t('chat.browserActivity')} · ${t('chat.browserOpCount', { n: browseItems.value.length })}`)

const BROWSE_TOOL_KEYS: Record<string, string> = {
  browser_open: 'chat.browserToolOpen',
  browser_click: 'chat.browserToolClick',
  browser_type: 'chat.browserToolType',
  browser_select: 'chat.browserToolSelect',
  browser_scroll: 'chat.browserToolScroll',
  browser_screenshot: 'chat.browserToolShot',
  browser_snapshot: 'chat.browserToolSnapshot',
  browser_back: 'chat.browserToolBack',
  browser_close: 'chat.browserToolClose',
  browser_current: 'chat.browserToolCurrent',
  browser_refresh: 'chat.browserToolRefresh',
  browser_tabs: 'chat.browserToolTabs',
  browser_select_tab: 'chat.browserToolSelectTab',
}

function browseToolLabel(tool: string) {
  const key = BROWSE_TOOL_KEYS[tool]
  return key ? t(key) : tool
}

/** 展开态单条浏览记录的描述：打开=网址+标题，点击/输入/选择=元素编号，滚动=方向 */
function browseItemText(item: BrowseActivityItem) {
  switch (item.tool) {
    case 'browser_open':
    case 'browser_current': {
      const host = webHost(item.url)
      return item.title ? `${host} — ${item.title}` : host
    }
    case 'browser_scroll':
      return item.direction === 'up' ? t('chat.scrollUp') : t('chat.scrollDown')
    case 'browser_click':
    case 'browser_type':
    case 'browser_select':
    case 'browser_snapshot':
      return item.ref ?? ''
    default:
      return ''
  }
}

function openShot(item: BrowseActivityItem) {
  if (item.screenshot) viewImage(item.screenshot)
}

const toolSummary = computed(() =>
  `${t('chat.toolActivity')} · ${t('chat.toolCallCount', { n: toolItems.value.length })}`)

const TOOL_LABEL_KEYS: Record<string, string> = {
  read_file: 'chat.toolReadFile',
  write_file: 'chat.toolWriteFile',
  edit_file: 'chat.toolEditFile',
  list_files: 'chat.toolListFiles',
  grep_files: 'chat.toolGrepFiles',
  glob_files: 'chat.toolGlobFiles',
  execute: 'chat.toolExecute',
  run_in_background: 'chat.toolRunBg',
  read_background: 'chat.toolReadBg',
  stop_background: 'chat.toolStopBg',
  list_background: 'chat.toolListBg',
  view_image: 'chat.toolViewImage',
  generate_image: 'chat.toolGenerateImage',
  schedule_task: 'chat.toolScheduleTask',
  list_scheduled_tasks: 'chat.toolListTasks',
  update_scheduled_task: 'chat.toolUpdateTask',
  cancel_scheduled_task: 'chat.toolCancelTask',
  list_skills: 'chat.toolListSkills',
  install_skill: 'chat.toolInstallSkill',
  delegate: 'chat.toolDelegate',
  create_team: 'chat.toolCreateTeam',
  add_member: 'chat.toolAddMember',
  list_team: 'chat.toolListTeam',
  finish: 'chat.toolFinish',
  recordToMemory: 'chat.toolRecordMemory',
  retrieveFromMemory: 'chat.toolRetrieveMemory',
  computer_screenshot: 'chat.computerToolShot',
  computer_click: 'chat.computerToolClick',
  computer_key: 'chat.computerToolKey',
  computer_type: 'chat.computerToolType',
  ask_user: 'chat.toolAskUser',
  smart_review: 'chat.toolSmartReview',
}

function toolLabel(tool: string) {
  const key = TOOL_LABEL_KEYS[tool]
  return key ? t(key) : tool
}

/** 折叠条文件条目只显示文件名+后缀（兼容 Windows/POSIX 分隔符与结尾斜杠）；完整地址放 title 悬浮显示 */
function fileBaseName(target?: string) {
  if (!target) return ''
  const clean = target.replace(/[\\/]+$/, '')
  const idx = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'))
  return idx >= 0 ? clean.slice(idx + 1) : clean
}

/** 审批官条目的结论徽标：放行（绿）/ 拒绝（红）/ 转交用户（橙） */
function reviewVerdict(item: ToolActivityItem) {
  if (item.ok === true) return { label: t('chat.reviewVerdictAllow'), cls: 'allow' }
  if (item.ok === false) return { label: t('chat.reviewVerdictDeny'), cls: 'deny' }
  return { label: t('chat.reviewVerdictUser'), cls: 'user' }
}

async function openToolPath(path: string) {
  const err = await openLocalPath(path)
  if (err) showToast(err)
}

// 模板是双根（气泡 + Teleport 图片查看器），Vue 对多根组件禁用透传——改为手动继承，
// 否则父级的 data-nav-id（提问导航条的定位锚点）会静默丢失
defineOptions({ inheritAttrs: false })

</script>

<template>
  <div class="message-bubble" :class="{ self }" v-bind="$attrs">
    <Avatar
      :name="senderName"
      :avatar="senderAvatar"
      :size="36"
      :class="{ clickable: mentionable || avatarNavigable }"
      @click.stop="avatarNavigable && emit('avatarOpen')"
      @contextmenu.stop.prevent="mentionable && emit('avatarMenu', $event)"
    />
    <div class="bubble-col">
      <div class="bubble-info">
        <span v-if="showName && senderName" class="sender-name">{{ senderName }}</span>
        <span v-if="badge" class="badge">{{ badge }}</span>
      </div>
      <div v-if="message.thinking" class="thinking-log">
        <button class="tl-toggle" type="button" @click="tlOpen = !tlOpen">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M9 18h6M10 21h4M12 3a6 6 0 0 1 3.7 10.7c-.7.5-.7 1.4-.7 2.3h-6c0-.9 0-1.8-.7-2.3A6 6 0 0 1 12 3z" />
          </svg>
          <span class="tl-label">{{ t('chat.thinkingProcess') }}</span>
          <svg class="tl-caret" :class="{ open: tlOpen }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <pre v-if="tlOpen" class="tl-text">{{ message.thinking }}</pre>
      </div>
      <div
        class="bubble"
        :class="{ error: message.type === 'error' }"
        @contextmenu.prevent="emit('bubbleMenu', $event)"
      >
        <!-- 引用块：被引用消息的快照（发送者+原文），随消息落库，重开会话/历史会话均回显 -->
        <div v-if="message.quote" class="quote-block">
          <span class="qb-name">{{ quoteName }}</span>
          <span class="qb-text">{{ message.quote.content }}</span>
        </div>
        <div v-if="message.attachments?.length" class="attachments">
          <template v-for="att in message.attachments" :key="att.path">
            <img
              v-if="att.type === 'image'"
              class="attachment-image"
              :src="fsContentUrl(att.path)"
              :title="att.path"
              alt=""
              @click="viewImage(att.path)"
            />
            <span v-else class="attachment clickable" :class="{ doc: isDocumentPath(att.path) }" :title="`${att.path}${t('common.openClick')}`" @click="openAttachment(att.path, att.name)">
              <svg v-if="att.type === 'dir'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
              <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zm0 0v5h5" />
              </svg>
              <span v-if="isDocumentPath(att.path)" class="att-type">{{ documentTypeLabel(att.path) }}</span>
              <span class="att-name">{{ att.name }}</span>
            </span>
          </template>
        </div>
        <div v-if="thinking" ref="thinkingEl" class="thinking-stream">{{ thinking }}</div>
        <!-- 点动画只在「还没有任何文本」的对方气泡出现：正文或思考流文本任一到达即隐藏，思考文字本身就是进行中的信号；
             自己的消息排除——纯图片消息无正文，等待回复期间会被「最后一条 + typing」误挂上点动画 -->
        <div v-if="typing && !self && !message.content && !thinking" class="typing">
          <span></span><span></span><span></span>
        </div>
        <span v-else-if="self || message.type === 'error'" class="plain">{{ message.content }}</span>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-else class="md" v-html="rendered"></div>
      </div>
      <div v-if="webItems.length" class="web-activity">
        <button class="wa-toggle" type="button" @click="waOpen = !waOpen">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c2.5 2.6 3.9 5.7 3.9 9s-1.4 6.4-3.9 9c-2.5-2.6-3.9-5.7-3.9-9S9.5 5.6 12 3z" />
          </svg>
          <span class="wa-summary">{{ webSummary }}</span>
          <svg class="wa-caret" :class="{ open: waOpen }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <ul v-if="waOpen" class="wa-list">
          <li v-for="(item, idx) in webItems" :key="idx" :class="{ fail: item.ok === false }">
            <span class="wa-kind">{{ item.tool === 'web_search' ? t('chat.webActivitySearch') : t('chat.webActivityFetch') }}</span>
            <span class="wa-text">
              <a v-if="item.tool === 'fetch_webpage' && item.url" :href="item.url" target="_blank" rel="noopener">{{ webItemText(item) }}</a>
              <template v-else>{{ webItemText(item) }}</template>
            </span>
            <span v-if="webItemFail(item)" class="wa-err">{{ webItemFail(item) }}</span>
          </li>
        </ul>
      </div>
      <div v-if="browseItems.length" class="web-activity">
        <button class="wa-toggle" type="button" @click="baOpen = !baOpen">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <rect x="3" y="4" width="18" height="14" rx="2" />
            <path d="M3 8h18M8 21h8" />
          </svg>
          <span class="wa-summary">{{ browseSummary }}</span>
          <svg class="wa-caret" :class="{ open: baOpen }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <ul v-if="baOpen" class="wa-list">
          <li v-for="(item, idx) in browseItems" :key="idx" :class="{ fail: item.ok === false }">
            <span class="wa-kind">{{ browseToolLabel(item.tool) }}</span>
            <span class="wa-text">{{ browseItemText(item) }}</span>
            <img
              v-if="item.screenshot"
              class="ba-shot"
              :src="fsContentUrl(item.screenshot)"
              :title="t('chat.viewShot')"
              alt=""
              @click="openShot(item)"
            />
            <span v-if="item.ok === false" class="wa-err">{{ item.error || t('chat.webActivityFail') }}</span>
          </li>
        </ul>
      </div>
      <div v-if="toolItems.length" class="web-activity">
        <button class="wa-toggle" type="button" @click="taOpen = !taOpen">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L15 12l-3-3 2.7-2.7z" />
          </svg>
          <span class="wa-summary">{{ toolSummary }}</span>
          <svg class="wa-caret" :class="{ open: taOpen }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <ul v-if="taOpen" class="wa-list">
          <li v-for="(item, idx) in toolItems" :key="idx" :class="{ fail: item.ok === false, 'review-item': item.tool === 'smart_review', open: cmdOpen.has(idx) || diffOpen.has(idx) }">
            <template v-if="item.tool === 'smart_review'">
              <!-- 审批官条目两行：第一行 标签+操作目标，第二行 标签+结论徽标+理由+耗时 -->
              <div class="review-line">
                <span class="wa-kind">{{ toolLabel(item.tool) }}</span>
                <span class="wa-text" :title="item.target">{{ item.target }}</span>
              </div>
              <div class="review-line">
                <span class="wa-kind">{{ toolLabel(item.tool) }}</span>
                <span class="wa-verdict" :class="reviewVerdict(item).cls">{{ reviewVerdict(item).label }}</span>
                <span v-if="item.reasonText" class="wa-reason">{{ item.reasonText }}</span>
                <span v-if="item.costText" class="wa-cost">{{ item.costText }}</span>
              </div>
            </template>
            <template v-else-if="item.tool === 'execute'">
              <!-- 运行命令卡片：行头 标签+意图(或命令摘要)+退出码，整行可点击展开/收起下方命令与输出块（默认收起） -->
              <button class="wa-cmd-row" type="button" @click="toggleCmd(idx)">
                <span class="wa-kind">{{ toolLabel(item.tool) }}</span>
                <span v-if="item.target" class="wa-text" :title="item.command || item.target">{{ item.target }}</span>
                <span
                  v-if="item.exitCode != null"
                  class="wa-exit"
                  :class="{ bad: item.exitCode !== 0 }"
                >[{{ t('chat.toolExit', { code: item.exitCode }) }}]</span>
                <span v-if="item.ok === false" class="wa-err" :title="item.errorText || undefined">{{ item.errorText || t('chat.toolCallFail') }}</span>
                <svg class="cmd-caret" :class="{ open: cmdOpen.has(idx) }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              <pre v-if="item.command && cmdOpen.has(idx)" class="cmd-box"><code>{{ item.command + '\n' }}</code></pre>
              <pre v-if="item.output && cmdOpen.has(idx)" class="cmd-out"><code>{{ item.output + '\n' }}</code></pre>
            </template>
            <template v-else>
              <!-- 文件编辑条目（有 diff）：与运行命令行头同款——整行可点击展开/收起着色 diff 块，
                   ±行数徽标与箭头贴行尾；打开文件的链接 stop 防误触发行折叠 -->
              <div
                v-if="item.diff"
                class="wa-cmd-row"
                role="button"
                tabindex="0"
                @click="toggleDiff(idx)"
                @keydown.enter.prevent="toggleDiff(idx)"
              >
                <span class="wa-kind">{{ toolLabel(item.tool) }}</span>
                <a
                  v-if="item.openPath"
                  class="wa-text link"
                  :title="`${item.target}（${t('chat.toolOpenHint')}）`"
                  @click.stop.prevent="openToolPath(item.openPath)"
                >{{ fileBaseName(item.target) }}</a>
                <span v-else-if="item.target" class="wa-text" :title="item.target">{{ item.target }}</span>
                <span v-if="item.ok === false" class="wa-err" :title="item.errorText || undefined">{{ item.errorText || t('chat.toolCallFail') }}</span>
                <span v-if="diffStat(item.diff).add || diffStat(item.diff).del" class="diff-stat" :title="t('chat.toolDiff')"><i v-if="diffStat(item.diff).add" class="add">+{{ diffStat(item.diff).add }}</i><i v-if="diffStat(item.diff).del" class="del">−{{ diffStat(item.diff).del }}</i></span>
                <svg class="cmd-caret" :class="{ open: diffOpen.has(idx) }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </div>
              <!-- 其余无 diff 工具：标签+目标（可点开）+失败原因，纯展示行 -->
              <template v-else>
                <span class="wa-kind">{{ toolLabel(item.tool) }}</span>
                <a
                  v-if="item.openPath"
                  class="wa-text link"
                  :title="`${item.target}（${t('chat.toolOpenHint')}）`"
                  @click.prevent="openToolPath(item.openPath)"
                >{{ fileBaseName(item.target) }}</a>
                <span v-else-if="item.target" class="wa-text" :title="item.target">{{ item.target }}</span>
                <span
                  v-if="item.tool === 'read_file' && item.lineRange && item.ok !== false"
                  class="wa-lines"
                >{{ item.lineRange }}</span>
                <span v-if="item.ok === false" class="wa-err" :title="item.errorText || undefined">{{ item.errorText || t('chat.toolCallFail') }}</span>
              </template>
              <pre v-if="item.diff && diffOpen.has(idx)" class="diff-box"><code v-for="(l, li) in diffLines(item.diff)" :key="li" :class="l.cls">{{ l.text + '\n' }}</code></pre>
            </template>
          </li>
        </ul>
      </div>
    </div>
  </div>

  <DocumentPreviewDialog
    v-if="docPreview"
    :path="docPreview.path"
    :name="docPreview.name"
    @close="docPreview = null"
  />

  <Teleport to="body">
    <div v-if="viewerSrc" ref="viewerEl" class="img-viewer" @click="onOverlayClick" @wheel.prevent="onWheel">
      <img
        :src="viewerSrc"
        alt=""
        :class="{ grabbing: dragging, grabbable: zoom > 1 && !dragging }"
        :style="{ transform: `translate(${tx}px, ${ty}px) scale(${zoom})` }"
        draggable="false"
        @pointerdown="onDragStart"
        @pointermove="onDragMove"
        @pointerup="onDragEnd"
        @pointercancel="onDragEnd"
        @dblclick.prevent="onImgDblClick"
      />
      <button class="viewer-close" :title="t('common.close')" @click.stop="closeViewer">×</button>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.message-bubble {
  display: flex;
  align-items: flex-start;
  gap: $spacing-md;
  max-width: 70%;

  &.self {
    flex-direction: row-reverse;
    align-self: flex-end;

    .bubble {
      align-self: flex-end;
      background: $bg-bubble-self;
      color: $text-white;
      border-radius: $radius-md 2px $radius-md $radius-md;
    }
  }

  .clickable {
    cursor: pointer;
  }
}

.bubble-col {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;

  .badge {
    align-self: flex-start;
    width: fit-content;
    font-size: $font-size-xs;
    line-height: 1;
    padding: 3px 7px;
    border-radius: $radius-sm;
    color: #34d399;
    border: 1px solid rgba(52, 211, 153, 0.4);
    background: rgba(52, 211, 153, 0.08);
  }
}

.self .bubble-col .badge {
  align-self: flex-end;
}

.thinking-log {
  .tl-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    border: 1px solid $chip-border;
    border-radius: $radius-sm;
    background: $chip-bg;
    color: $text-tertiary;
    font-size: $font-size-xs;
    line-height: 1.2;
    cursor: pointer;
    transition: background $transition-fast, color $transition-fast;

    &:hover {
      background: $chip-bg-hover;
      color: $text-secondary;
    }

    svg {
      width: 12px;
      height: 12px;
      flex-shrink: 0;
    }

    .tl-label {
      white-space: nowrap;
    }

    .tl-caret {
      transition: transform $transition-fast;

      &.open {
        transform: rotate(180deg);
      }
    }
  }

  .tl-text {
    margin: 4px 0 0;
    padding: 6px 10px;
    max-height: 220px;
    overflow-y: auto;
    max-width: 100%;
    border: 1px solid $chip-border;
    border-radius: $radius-sm;
    background: $chip-bg;
    font-family: inherit;
    font-size: $font-size-xs;
    line-height: 1.6;
    color: $text-secondary;
    white-space: pre-wrap;
    word-break: break-word;
  }
}

.web-activity {
  .wa-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    border: 1px solid $chip-border;
    border-radius: $radius-sm;
    background: $chip-bg;
    color: $text-tertiary;
    font-size: $font-size-xs;
    line-height: 1.2;
    cursor: pointer;
    transition: background $transition-fast, color $transition-fast;

    &:hover {
      background: $chip-bg-hover;
      color: $text-secondary;
    }

    svg {
      width: 12px;
      height: 12px;
      flex-shrink: 0;
    }

    .wa-summary {
      white-space: nowrap;
    }

    .wa-caret {
      transition: transform $transition-fast;

      &.open {
        transform: rotate(180deg);
      }
    }

    /* 压缩状态条：非交互（无 hover 反馈、无手型），动态点表明没卡住 */
  }

  .wa-list {
    margin: 4px 0 0;
    padding: 6px 10px;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-width: 100%;
    border: 1px solid $chip-border;
    border-radius: $radius-sm;
    background: $chip-bg;

    li {
      display: flex;
      flex-wrap: wrap; /* diff 卡片独占一行（flex-basis 100%），按钮行其余内容照常横排 */
      align-items: baseline;
      gap: 6px;
      font-size: $font-size-xs;
      line-height: 1.5;
      color: $text-secondary;
      min-width: 0;

      &.fail {
        color: #ff9c9c;
      }

      /* 可折叠条目（运行命令/改动对比）展开态：行头与其内容块包进同一淡底圆角组，
         消除「行头一行字 + 内容块悬空」的分离感；负边距让组底比文字左右各宽 6px，文字位置不动 */
      &.open {
        background: $chip-bg-hover;
        border-radius: $radius-sm;
        padding: 2px 6px;
        margin: 0 -6px;
      }

      /* 审批官条目：纵向两行（目标行 / 结论行），每行内部仍横向排布 */
      &.review-item {
        flex-direction: column;
        align-items: stretch;
        gap: 2px;

        .review-line {
          display: flex;
          align-items: baseline;
          gap: 6px;
          min-width: 0;
        }
      }

      .wa-kind {
        flex-shrink: 0;
        color: $text-tertiary;
      }

      /* 直属 li 的目标文本占满标签右侧剩余宽度（flex-basis 0）：li 可换行，若按内容完整宽度
         参与换行，超长命令/URL 会把整段文本挤到标签的下一行单独成行（「后台运行」独行 bug）；
         基准归零后就地折行。嵌套在 .wa-cmd-row/.review-line 内的不受此条影响，各保原有布局 */
      > .wa-text {
        flex: 1 1 0;
      }

      .wa-text {
        min-width: 0;
        word-break: break-all;
        white-space: pre-line; /* ask_user 折叠条目标为多行问答摘要（问题→回答），按行呈现 */

        &.link {
          color: $primary-color;
          cursor: pointer;

          &:hover {
            text-decoration: underline;
          }
        }

        a {
          color: $primary-color;

          &:hover {
            text-decoration: underline;
          }
        }
      }

      .wa-err {
        min-width: 0;
        word-break: break-all;
        color: #ff9c9c;
      }

      /* 审批官条目（smart_review）：结论小字着色（不加底色块，避免在折叠条里喧宾夺主） */
      .wa-verdict {
        flex-shrink: 0;
        white-space: nowrap;

        &.allow {
          color: #7ddc9e;
        }

        &.deny {
          color: #ff9c9c;
        }

        &.user {
          color: #f2b45c;
        }
      }

      .wa-reason {
        min-width: 0;
        word-break: break-all;
        color: $text-secondary;
      }

      .wa-cost {
        flex-shrink: 0;
        color: $text-tertiary;
        white-space: nowrap;
      }

      /* 读取文件条目的行区间（如 12-34）：行尾等宽小字，与退出码/审批耗时同款 */
      .wa-lines {
        flex-shrink: 0;
        margin-left: auto;
        font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
        font-size: 11px;
        color: $text-tertiary;
        white-space: nowrap;
      }

      /* 着色 diff 块：独占折叠条一整行，深底等宽字号，行级着色（与代码块同款配色） */
      .diff-box {
        flex-basis: 100%;
        margin: 2px 0 0;
        padding: 8px 10px;
        background: rgba(0, 0, 0, 0.3);
        border-radius: $radius-sm;
        font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
        font-size: 11px;
        line-height: 1.6;
        overflow-x: auto;
        white-space: pre;
        color: rgba(230, 230, 230, 0.9);

        code {
          display: block;
          background: none;
          padding: 0;

          &.add {
            color: #98c379;
          }

          &.del {
            color: #e06c75;
          }

          &.ctx {
            color: rgba(230, 230, 230, 0.55);
          }

          &.gap {
            color: rgba(230, 230, 230, 0.3);
          }
        }
      }

      /* 运行命令卡片的退出码徽标：正常灰、非 0 红；margin-left:auto 推到行最右（徽标+箭头贴行尾） */
      .wa-exit {
        flex-shrink: 0;
        margin-left: auto;
        font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
        font-size: 11px;
        color: $text-tertiary;

        &.bad {
          color: #ff9c9c;
        }
      }

      /* 运行命令卡片的行头按钮：整行可点击展开/收起命令与输出块，箭头贴行尾（负边距保持文字与他行对齐） */
      .wa-cmd-row {
        flex-basis: 100%;
        display: flex;
        align-items: baseline;
        gap: 6px;
        min-width: 0;
        padding: 1px 4px;
        margin: 0 -4px;
        border: none;
        border-radius: $radius-sm;
        background: none;
        font: inherit;
        color: inherit;
        text-align: left;
        cursor: pointer;
        transition: background $transition-fast;

        &:hover {
          background: $bg-hover;
        }

        .cmd-caret {
          flex-shrink: 0;
          align-self: center;
          width: 12px;
          height: 12px;
          color: $text-tertiary;
          transition: transform $transition-fast;

          &.open {
            transform: rotate(180deg);
          }
        }

        /* ± 行数徽标（文件编辑条目行尾，悬浮 title 说明是改动对比）；
           margin-left:auto 把徽标+箭头推到行最右，与左侧意图文字分开 */
        .diff-stat {
          flex-shrink: 0;
          margin-left: auto;
          display: inline-flex;
          gap: 4px;
          font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
          font-size: 11px;

          i {
            font-style: normal;
          }

          .add {
            color: #7ddc9e;
          }

          .del {
            color: #ff9c9c;
          }
        }
      }

      /* 运行命令卡片的命令块：独占一行，可换行（命令常是一行超长的组合命令） */
      .cmd-box {
        flex-basis: 100%;
        margin: 2px 0 0;
        padding: 8px 10px;
        background: rgba(0, 0, 0, 0.3);
        border-radius: $radius-sm;
        font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
        font-size: 11px;
        line-height: 1.6;
        white-space: pre-wrap;
        word-break: break-all;
        color: rgba(230, 230, 230, 0.9);

        code {
          display: block;
          background: none;
          padding: 0;
        }
      }

      /* 运行命令卡片的输出块：同命令块但限高滚动（输出可达截断上限 2000 字符） */
      .cmd-out {
        flex-basis: 100%;
        margin: 4px 0 0;
        padding: 8px 10px;
        background: rgba(0, 0, 0, 0.22);
        border-radius: $radius-sm;
        font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
        font-size: 11px;
        line-height: 1.6;
        max-height: 180px;
        overflow: auto;
        white-space: pre;
        color: rgba(230, 230, 230, 0.72);

        code {
          display: block;
          background: none;
          padding: 0;
        }
      }

      .ba-shot {
        flex-shrink: 0;
        align-self: center;
        width: 64px;
        height: 36px;
        object-fit: cover;
        border-radius: 3px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        cursor: zoom-in;
        background: rgba(0, 0, 0, 0.3);

        &:hover {
          border-color: rgba(255, 255, 255, 0.3);
        }
      }
    }
  }
}

.bubble-info {
  margin-bottom: 4px;
}

.sender-name {
  align-self: flex-start;
  max-width: 100%;
  font-size: $font-size-xs;
  color: $text-tertiary;
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-right: 8px;
}

.self .sender-name {
  align-self: flex-end;
}

.bubble {
  /* 贴内容宽度而非拉伸占满列：发送者标签（长 openid 不换行）会把列撑宽，短消息不该跟着变宽 */
  align-self: flex-start;
  max-width: 100%;
  padding: 10px $spacing-md;
  background: $bg-bubble-other;
  color: $text-primary;
  border-radius: 2px $radius-md $radius-md $radius-md;
  font-size: $font-size-base;
  line-height: 1.5;
  word-break: break-word;

  &.error {
    background: rgba(250, 81, 81, 0.12);
    border: 1px solid rgba(250, 81, 81, 0.35);
    color: #ff9c9c;
  }

  /* 引用块：左主题色竖条 + 发送者名 + 原文，约 6 行封顶再多内部滚动 */
  .quote-block {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 8px;
    margin-bottom: 6px;
    border-left: 2px solid $primary-color;
    border-radius: $radius-sm;
    background: rgba(var(--c-primary-rgb), 0.08);
    font-size: $font-size-xs;

    .qb-name {
      color: $primary-color;
      font-weight: 500;
    }

    .qb-text {
      color: $text-secondary;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 96px;
      overflow-y: auto;
    }

    /* 自己的气泡是主题色实底：主题色淡底与主题色字都会被吃掉，改黑色半透明底+白字（同附件处理） */
    .self & {
      border-left-color: rgba(255, 255, 255, 0.85);
      background: rgba(0, 0, 0, 0.18);

      .qb-name {
        color: rgba(255, 255, 255, 0.95);
      }

      .qb-text {
        color: rgba(255, 255, 255, 0.85);
      }
    }
  }

  .attachment .att-type {
  flex-shrink: 0;
  font-size: $font-size-xs;
  line-height: 1;
  padding: 2px 5px;
  border-radius: $radius-sm;
  color: $primary-color;
  background: rgba(var(--c-primary-rgb), 0.12);
}

.attachments {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 6px;

    &:last-child {
      margin-bottom: 0;
    }
  }

  .attachment-image {
    display: block;
    max-width: 200px;
    max-height: 200px;
    border-radius: $radius-sm;
    border: 1px solid rgba(255, 255, 255, 0.12);
    cursor: zoom-in;
    background: rgba(0, 0, 0, 0.3);

    .self & {
      border-color: rgba(255, 255, 255, 0.25);
    }
  }

  .attachment {
    display: flex;
    align-items: center;
    gap: 5px;
    max-width: 220px;
    padding: 4px 9px;
    border-radius: $radius-sm;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid rgba(255, 255, 255, 0.12);
    cursor: default;

    &.clickable {
      cursor: pointer;
      transition: background $transition-fast, border-color $transition-fast;

      &:hover {
        background: rgba(0, 0, 0, 0.4);
        border-color: rgba(255, 255, 255, 0.25);
      }
    }

    svg {
      width: 14px;
      height: 14px;
      color: #fbbc54;
      flex-shrink: 0;
    }

    .att-name {
      font-size: $font-size-sm;
      color: $text-primary;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .plain {
    white-space: pre-wrap;
  }

  .md {
    :deep(p) {
      margin: 0.5em 0;
    }

    :deep(> p:first-child) {
      margin-top: 0;
    }

    :deep(> p:last-child) {
      margin-bottom: 0;
    }

    $headings: (h1, h2, h3, h4, h5, h6);
    @each $h in $headings {
      :deep(#{$h}) {
        margin: 0.6em 0 0.3em;
        font-size: $font-size-base;
        font-weight: 600;
        line-height: 1.4;
      }

      :deep(#{$h}:first-child) {
        margin-top: 0;
      }
    }

    :deep(h1) {
      font-size: 1.15em;
    }

    :deep(h2) {
      font-size: 1.1em;
    }

    :deep(h3) {
      font-size: 1.05em;
    }

    :deep(ul) {
      margin: 0.3em 0;
      padding-left: 1.4em;
    }

    :deep(ol) {
      margin: 0.3em 0;
      padding-left: 1.4em;
    }

    :deep(li) {
      margin: 0.15em 0;
    }

    :deep(li > p) {
      margin: 0;
    }

    :deep(code) {
      padding: 1px 5px;
      border-radius: $radius-sm;
      background: rgba(255, 255, 255, 0.1);
      font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
      font-size: 0.9em;
    }

    // 代码块外框（背景/圆角/顶栏）由全局 .code-block 统一承载（utils/markdown.ts 渲染出结构），
    // 这里只复位旧 pre 规则的边距/背景，避免代码区与顶栏之间出现缝隙
    :deep(.code-block pre) {
      margin: 0;
      background: none;
      border-radius: 0;
    }

    :deep(pre code) {
      padding: 0;
      background: none;
      font-size: 0.88em;
      line-height: 1.6;
    }

    :deep(blockquote) {
      margin: 0.4em 0;
      padding: 0.1em 0.8em;
      border-left: 3px solid rgba(255, 255, 255, 0.2);
      color: $text-secondary;
    }

    :deep(blockquote p) {
      margin: 0.2em 0;
    }

    :deep(a) {
      color: $primary-color;
      /* 链接溢出时才断行（不再逐字硬拆）：裸长链接已被 markdown.ts 压缩为
         域名/…/尾段，正常情况下不折行，异常长的在需要处断 */
      overflow-wrap: anywhere;
    }

    :deep(a:hover) {
      text-decoration: underline;
    }

    :deep(table) {
      margin: 0.5em 0;
      border-collapse: collapse;
      display: block;
      max-width: 100%;
      overflow-x: auto;
    }

    :deep(th) {
      border: 1px solid rgba(255, 255, 255, 0.15);
      padding: 4px 10px;
      text-align: left;
      background: rgba(255, 255, 255, 0.06);
    }

    :deep(td) {
      border: 1px solid rgba(255, 255, 255, 0.15);
      padding: 4px 10px;
      text-align: left;
    }

    :deep(hr) {
      margin: 0.6em 0;
      border: none;
      border-top: 1px solid rgba(255, 255, 255, 0.15);
    }

    :deep(img) {
      max-width: 100%;
      border-radius: $radius-sm;
    }
  }
}

.thinking-stream {
  max-height: 140px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: $font-size-sm;
  line-height: 1.55;
  color: $text-tertiary;
  padding: 2px 0 6px;
  margin-bottom: 4px;
  border-bottom: 1px dashed rgba(255, 255, 255, 0.14);
}

.typing {
  display: flex;
  gap: 5px;
  align-items: center;
  padding: 3px 0;

  span {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: $text-tertiary;
    animation: typing-blink 1.2s infinite ease-in-out;

    &:nth-child(2) {
      animation-delay: 0.2s;
    }

    &:nth-child(3) {
      animation-delay: 0.4s;
    }
  }
}

@keyframes typing-blink {
  0%,
  60%,
  100% {
    opacity: 0.3;
    transform: translateY(0);
  }

  30% {
    opacity: 1;
    transform: translateY(-2px);
  }
}

.img-viewer {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.78);
  overflow: hidden;

  img {
    max-width: 66vw;
    max-height: 66vh;
    user-select: none;

    &.grabbable {
      cursor: grab;
    }

    &.grabbing {
      cursor: grabbing;
    }
  }

  .viewer-close {
    position: fixed;
    top: 14px;
    right: 20px;
    border: none;
    background: rgba(0, 0, 0, 0.4);
    color: #fff;
    font-size: 22px;
    line-height: 1;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    cursor: pointer;

    &:hover {
      background: rgba(0, 0, 0, 0.65);
    }
  }
}

</style>
