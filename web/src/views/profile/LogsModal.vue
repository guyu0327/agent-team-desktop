<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  cleanupLogs,
  estimateCleanup,
  getLogCollectSettings,
  listLogs,
  updateLogCollectSettings,
  type AppLogItem,
  type LogCollectSettings,
} from '@/api/logs'
import { copyText } from '@/utils/clipboard'
import { alertAction, confirmAction } from '@/composables/confirm'
import { showToast } from '@/composables/toast'
import { formatTime } from '@/utils/time'
import { t } from '@/i18n'

const emit = defineEmits<{ close: [] }>()

// 遮罩关闭判定：按下与松开都发生在遮罩上才关闭，按住从卡片内拖到遮罩松手不关
const maskDown = ref(false)
const maskUp = ref(false)

const PAGE_SIZE = 50

// 类型清单从上到下按严重程度排：错误/异常 → 纠错 → 审批与提问 → 协作流程 → 功能活动 → 通道
const LOG_TYPES = computed<{ value: string; label: string }[]>(() => [
  { value: 'error', label: t('logs.typeError') },
  { value: 'api_error', label: t('logs.typeApiError') },
  { value: 'reply', label: t('logs.typeReply') },
  { value: 'op_request', label: t('logs.typeOpRequest') },
  { value: 'op_decision', label: t('logs.typeOpDecision') },
  { value: 'smart_review', label: t('logs.typeSmartReview') },
  { value: 'ask_user', label: t('logs.typeAskUser') },
  { value: 'coordination', label: t('logs.typeCoordination') },
  { value: 'discussion', label: t('logs.typeDiscussion') },
  { value: 'task', label: t('logs.typeTask') },
  { value: 'bg_task', label: t('logs.typeBgTask') },
  { value: 'compact', label: t('logs.typeCompact') },
  { value: 'image', label: t('logs.typeImage') },
  { value: 'wechat', label: t('logs.typeWechat') },
  { value: 'qq', label: t('logs.typeQq') },
])

function typeLabel(value: string): string {
  return LOG_TYPES.value.find((x) => x.value === value)?.label ?? value
}

// ---------- 采集设置与清理面板（一次只开一个） ----------
const showPanel = ref<'collect' | 'cleanup' | null>(null)

const collect = ref<LogCollectSettings | null>(null)
const collectTypes = ref<string[]>([])
const cleanupTypes = ref<string[]>([])
const cleanupRange = ref<'all' | '7' | '30'>('all')
const cleaning = ref(false)

async function togglePanel(name: 'collect' | 'cleanup') {
  showPanel.value = showPanel.value === name ? null : name
  if (showPanel.value === 'collect' && !collect.value) {
    try {
      collect.value = await getLogCollectSettings()
      collectTypes.value = [...collect.value.types]
    } catch {
      /* 读取失败按默认（全部采集）展示 */
    }
  }
}

function toggleType(list: string[], value: string) {
  const i = list.indexOf(value)
  if (i >= 0) list.splice(i, 1)
  else list.push(value)
}

async function persistCollect(enabled: boolean) {
  try {
    collect.value = await updateLogCollectSettings(enabled, [...collectTypes.value])
    showToast(t('logs.collectSaved'))
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('common.opFailed'))
  }
}

/** 采集面板「全部」＝不限定类型（默认态）；点具体类型即进入白名单模式，清空选择即回到全部 */
function setCollectAll() {
  collectTypes.value = []
  void persistCollect(collect.value?.enabled ?? true)
}

function toggleCollectType(value: string) {
  toggleType(collectTypes.value, value)
  void persistCollect(collect.value?.enabled ?? true)
}

const CLEANUP_RANGE_DAYS: Record<string, number | null> = { all: null, '7': 7, '30': 30 }

// 清理面板「全部」＝显式勾满全部类型（默认不选）；不选时清理按钮置灰，防止一键误删
const cleanupAllOn = computed(() => cleanupTypes.value.length === LOG_TYPES.value.length)

function toggleCleanupAll() {
  cleanupTypes.value = cleanupAllOn.value ? [] : LOG_TYPES.value.map((tp) => tp.value)
  void estimate()
}

function toggleCleanupType(value: string) {
  toggleType(cleanupTypes.value, value)
  void estimate()
}

const cleanupCount = ref<number | null>(null)
let estimateSeq = 0

/** 实时统计将清理多少条（与清理同口径只数不删）；未选类型时不显示 */
async function estimate() {
  if (cleanupTypes.value.length === 0) {
    cleanupCount.value = null
    return
  }
  // 迟到响应守卫：快速切换类型/范围时旧请求后到会覆盖新值（同 StorageModal 的 estimateSeq 口径）
  const seq = ++estimateSeq
  try {
    const r = await estimateCleanup([...cleanupTypes.value], CLEANUP_RANGE_DAYS[cleanupRange.value] ?? null)
    if (seq !== estimateSeq) return
    cleanupCount.value = r.count
  } catch {
    if (seq === estimateSeq) cleanupCount.value = null
  }
}

watch([cleanupTypes, cleanupRange], () => void estimate(), { deep: true })

async function runCleanup() {
  if (cleaning.value || cleanupTypes.value.length === 0) return
  const ok = await confirmAction({
    title: t('logs.cleanupConfirmTitle'),
    message: t('logs.cleanupConfirmMsg', { n: cleanupCount.value ?? 0 }),
    confirmText: t('logs.cleanupRun'),
    danger: true,
  })
  if (!ok) return
  cleaning.value = true
  try {
    const r = await cleanupLogs([...cleanupTypes.value], CLEANUP_RANGE_DAYS[cleanupRange.value] ?? null)
    showToast(t('logs.cleanupDone', { n: r.removed }))
    showPanel.value = null
    await load(true)
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('logs.cleanupFailed'))
  } finally {
    cleaning.value = false
  }
}

const RANGE_OPTIONS = computed<{ value: string; label: string; days: number | null }[]>(() => [
  { value: 'all', label: t('logs.rangeAll'), days: null },
  { value: 'today', label: t('time.today'), days: 0 },
  { value: '3d', label: t('logs.range3d'), days: 3 },
  { value: '7d', label: t('logs.range7d'), days: 7 },
  { value: 'custom', label: t('logs.rangeCustom'), days: null },
])

const typeFilter = ref('')
const rangeFilter = ref('all')
const customFrom = ref('')
const customTo = ref('')
const list = ref<AppLogItem[]>([])
const hasMore = ref(false)
const page = ref(1)
const loading = ref(false)
const error = ref('')
const expandedId = ref<string | null>(null)

const startOfToday = computed(() => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
})

function timeRange(): { from?: number; to?: number } {
  if (rangeFilter.value === 'today') return { from: startOfToday.value }
  if (rangeFilter.value === '3d') return { from: startOfToday.value - 2 * 86400_000 }
  if (rangeFilter.value === '7d') return { from: startOfToday.value - 6 * 86400_000 }
  if (rangeFilter.value === 'custom') {
    const from = customFrom.value ? new Date(customFrom.value).getTime() : undefined
    const to = customTo.value ? new Date(customTo.value).getTime() : undefined
    return { from, to }
  }
  return {}
}

async function load(reset: boolean) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const next = reset ? 1 : page.value + 1
    const res = await listLogs({ type: typeFilter.value || undefined, ...timeRange(), page: next, pageSize: PAGE_SIZE })
    list.value = reset ? res.list : [...list.value, ...res.list]
    hasMore.value = res.hasMore
    page.value = next
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('logs.loadFailed')
  } finally {
    loading.value = false
  }
}

function switchFilter() {
  void load(true)
}

function toggleExpand(id: string) {
  expandedId.value = expandedId.value === id ? null : id
}

async function copyLog(item: AppLogItem) {
  try {
    await copyText(`[${formatTime(item.createdAt)}] [${typeLabel(item.type)}] ${item.content}`)
    showToast(t('chat.copied'))
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('chat.copyFailed'))
  }
}

onMounted(() => void load(true))
</script>

<template>
  <div
    class="logs-mask"
    @pointerdown="maskDown = $event.target === $event.currentTarget"
    @pointerup="maskUp = $event.target === $event.currentTarget"
    @click.self="maskDown && maskUp && emit('close')"
  >
    <div class="logs-card">
      <div class="head">
        <div class="title-row">
          <h3 class="title">{{ t('logs.title') }}</h3>
          <div class="head-actions">
            <button class="tool-btn" :class="{ active: showPanel === 'collect' }" @click="togglePanel('collect')">
              {{ t('logs.collectTitle') }}
            </button>
            <button class="tool-btn danger" :class="{ active: showPanel === 'cleanup' }" @click="togglePanel('cleanup')">
              {{ t('logs.cleanupTitle') }}
            </button>
          </div>
        </div>
        <div class="filters">
          <select v-model="typeFilter" class="select" @change="switchFilter">
            <option value="">{{ t('logs.allTypes') }}</option>
            <option v-for="opt in LOG_TYPES" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
          </select>
          <select v-model="rangeFilter" class="select" @change="switchFilter">
            <option v-for="r in RANGE_OPTIONS" :key="r.value" :value="r.value">{{ r.label }}</option>
          </select>
          <template v-if="rangeFilter === 'custom'">
            <input v-model="customFrom" class="input time" type="datetime-local" @change="switchFilter" />
            <span class="sep">{{ t('logs.to') }}</span>
            <input v-model="customTo" class="input time" type="datetime-local" @change="switchFilter" />
          </template>
        </div>

        <div v-if="showPanel === 'collect'" class="panel">
          <div class="panel-row">
            <span class="panel-label">{{ t('logs.collectEnabled') }}</span>
            <span
              class="switch"
              :class="{ on: collect?.enabled }"
              @click="persistCollect(!collect?.enabled)"
            >
              <span class="knob"></span>
            </span>
          </div>
          <div class="chip-row" :class="{ disabled: !collect?.enabled }">
            <button
              class="chip"
              :class="{ on: collectTypes.length === 0 }"
              :disabled="!collect?.enabled"
              @click="setCollectAll"
            >
              {{ t('logs.chipAll') }}
            </button>
            <button
              v-for="tp in LOG_TYPES"
              :key="tp.value"
              class="chip"
              :class="{ on: collectTypes.includes(tp.value) }"
              :disabled="!collect?.enabled"
              @click="toggleCollectType(tp.value)"
            >
              {{ tp.label }}
            </button>
          </div>
          <p class="panel-hint">{{ t('logs.collectHint') }}</p>
        </div>

        <div v-else-if="showPanel === 'cleanup'" class="panel">
          <div class="panel-row">
            <span class="panel-label">{{ t('logs.cleanupTypes') }}</span>
            <span class="panel-count">{{ cleanupTypes.length === 0 ? t('logs.allTypes') : t('logs.selectedCount', { n: cleanupTypes.length }) }}</span>
          </div>
          <div class="chip-row">
            <button class="chip" :class="{ on: cleanupAllOn }" @click="toggleCleanupAll">
              {{ t('logs.chipAll') }}
            </button>
            <button
              v-for="tp in LOG_TYPES"
              :key="tp.value"
              class="chip"
              :class="{ on: cleanupTypes.includes(tp.value) }"
              @click="toggleCleanupType(tp.value)"
            >
              {{ tp.label }}
            </button>
          </div>
          <div class="panel-row">
            <span class="panel-label">{{ t('logs.cleanupRange') }}</span>
            <select v-model="cleanupRange" class="select">
              <option value="all">{{ t('logs.cleanupAllTime') }}</option>
              <option value="7">{{ t('logs.cleanupRange7d') }}</option>
              <option value="30">{{ t('logs.cleanupRange30d') }}</option>
            </select>
          </div>
          <div class="panel-actions">
            <span class="panel-count">
              {{ cleanupTypes.length === 0 ? t('logs.cleanupPickHint') : cleanupCount == null ? ' ' : t('logs.willClean', { n: cleanupCount }) }}
            </span>
            <button
              class="cleanup-btn"
              :disabled="cleaning || cleanupTypes.length === 0"
              :title="cleanupTypes.length === 0 ? t('logs.cleanupPickHint') : undefined"
              @click="runCleanup"
            >
              {{ cleaning ? t('logs.cleaning') : t('logs.cleanupRun') }}
            </button>
          </div>
        </div>
      </div>

      <div class="list">
        <p v-if="error" class="status err">{{ error }}</p>
        <p v-else-if="!loading && list.length === 0" class="status">{{ t('logs.empty') }}</p>
        <div v-for="item in list" :key="item.id" class="log-row" :class="[`t-${item.type}`, { open: expandedId === item.id }]" @click="toggleExpand(item.id)">
          <div class="row-main">
            <span class="log-time">{{ formatTime(item.createdAt) }}</span>
            <span class="log-type">{{ typeLabel(item.type) }}</span>
            <span class="log-content">{{ item.content }}</span>
            <button class="copy-btn" :title="t('logs.copyLog')" @click.stop="copyLog(item)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <rect x="9" y="9" width="11" height="11" rx="2" />
                <path d="M5 15V5a2 2 0 0 1 2-2h10" />
              </svg>
            </button>
          </div>
          <pre v-if="expandedId === item.id" class="detail">{{ item.content }}</pre>
        </div>
        <p v-if="loading" class="status">{{ t('history.loading') }}</p>
        <button v-else-if="hasMore" class="more-btn" @click="load(false)">{{ t('logs.loadMore') }}</button>
      </div>

      <div class="actions">
        <button class="btn" @click="emit('close')">{{ t('common.close') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.logs-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 210;
}

.logs-card {
  width: 680px;
  // 高度钉在最大值：切换筛选/翻页时弹窗不再随条数变高变矮，列表区自行伸缩滚动
  height: 78vh;
  display: flex;
  flex-direction: column;
  background: $bg-panel;
  border: 1px solid $border-color;
  border-radius: $radius-lg;
  box-shadow: $shadow-md;
  padding: $spacing-lg;
}

.head {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  margin-bottom: $spacing-md;
}

.title {
  font-size: $font-size-base;
  font-weight: 600;
  color: $text-primary;
}

.filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: $spacing-sm;
}

.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-sm;
}

.head-actions {
  display: flex;
  gap: $spacing-sm;
}

.tool-btn {
  padding: 4px 10px;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  background: transparent;
  color: $text-secondary;
  font-size: $font-size-xs;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    color: $text-primary;
  }

  &.active {
    background: $primary-color;
    border-color: $primary-color;
    color: $text-white;
  }

  &.danger.active {
    background: #fa5151;
    border-color: #fa5151;
  }
}

// 采集/清理面板：嵌在筛选行下方，一次只开一块
.panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  padding: $spacing-sm $spacing-md;
}

.panel-row {
  display: flex;
  align-items: center;
  gap: $spacing-md;
}

.panel-label {
  font-size: $font-size-sm;
  color: $text-secondary;
  flex-shrink: 0;
}

.panel-count {
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.panel-hint {
  margin: 0;
  font-size: $font-size-xs;
  color: $text-tertiary;
  line-height: 1.5;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;

  &.disabled {
    opacity: 0.45;
  }
}

.chip {
  padding: 3px 10px;
  border: 1px solid $border-color;
  border-radius: 999px;
  background: transparent;
  color: $text-secondary;
  font-size: $font-size-xs;
  cursor: pointer;
  transition: all $transition-fast;

  &:hover:not(:disabled) {
    border-color: $text-tertiary;
    color: $text-primary;
  }

  &.on {
    background: $primary-color;
    border-color: $primary-color;
    color: $text-white;
  }

  &:disabled {
    cursor: not-allowed;
  }
}

// 开关样式与授权弹层同款：开＝本会话自动放行
.switch {
  width: 34px;
  height: 20px;
  border-radius: 10px;
  background: $border-color;
  position: relative;
  cursor: pointer;
  flex-shrink: 0;
  transition: background $transition-fast;

  .knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: $bg-panel;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    transition: transform $transition-fast;
  }

  &.on {
    background: $primary-color;

    .knob {
      transform: translateX(14px);
    }
  }
}

.panel-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-md;
}

.cleanup-btn {
  padding: 5px 16px;
  border: 1px solid rgba(250, 81, 81, 0.4);
  border-radius: $radius-sm;
  background: transparent;
  color: #fa5151;
  font-size: $font-size-sm;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover:not(:disabled) {
    background: rgba(250, 81, 81, 0.1);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.select,
.input.time {
  background: $bg-input;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  color: $text-primary;
  font-size: $font-size-sm;
  padding: 5px 8px;
  outline: none;
}

.sep {
  color: $text-tertiary;
  font-size: $font-size-sm;
}

.list {
  flex: 1;
  min-height: 120px;
  overflow-y: auto;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  padding: 6px;
}

.status {
  text-align: center;
  color: $text-tertiary;
  font-size: $font-size-sm;
  padding: 24px 0;

  &.err {
    color: #ff9c9c;
  }
}

.log-row {
  border-radius: $radius-sm;
  padding: 6px 8px;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.05);
  }

  &.open {
    background: rgba(255, 255, 255, 0.06);
  }
}

.row-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.log-time {
  flex-shrink: 0;
  font-size: $font-size-xs;
  color: $text-tertiary;
  font-family: 'JetBrains Mono', Consolas, monospace;
}

.log-type {
  flex-shrink: 0;
  font-size: $font-size-xs;
  line-height: 1;
  padding: 2px 6px;
  border-radius: $radius-sm;
  background: rgba(255, 255, 255, 0.08);
  color: $text-secondary;

  .t-error &,
  .t-api_error & {
    background: rgba(250, 81, 81, 0.15);
    color: #ff9c9c;
  }

  .t-op_request &,
  .t-op_decision & {
    background: rgba(251, 188, 84, 0.15);
    color: #fbbc54;
  }

  .t-coordination &,
  .t-discussion & {
    background: rgba(52, 211, 153, 0.12);
    color: #34d399;
  }

  .t-image & {
    background: rgba(120, 140, 255, 0.15);
    color: #9aa7ff;
  }

  .t-reply & {
    background: rgba(255, 153, 0, 0.15);
    color: #ffb84d;
  }

  .t-task &,
  .t-bg_task & {
    background: rgba(26, 115, 232, 0.16);
    color: #7cabff;
  }
}

.log-content {
  flex: 1;
  min-width: 0;
  font-size: $font-size-sm;
  color: $text-primary;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.copy-btn {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: $radius-sm;
  background: transparent;
  color: $text-tertiary;
  cursor: pointer;

  svg {
    width: 14px;
    height: 14px;
  }

  &:hover {
    background: rgba(255, 255, 255, 0.1);
    color: $text-primary;
  }
}

.detail {
  margin: 6px 0 0;
  padding: 8px;
  background: rgba(0, 0, 0, 0.3);
  border-radius: $radius-sm;
  font-size: $font-size-xs;
  line-height: 1.5;
  color: $text-secondary;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 200px;
  overflow-y: auto;
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
}

.more-btn {
  display: block;
  margin: 8px auto;
  padding: 5px 16px;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  background: transparent;
  color: $text-secondary;
  font-size: $font-size-sm;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    color: $text-primary;
  }
}

.actions {
  display: flex;
  justify-content: flex-end;
  margin-top: $spacing-md;
}

.btn {
  padding: 6px 18px;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  background: transparent;
  color: $text-primary;
  font-size: $font-size-sm;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
  }
}
</style>
