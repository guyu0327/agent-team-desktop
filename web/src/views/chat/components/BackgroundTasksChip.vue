<script setup lang="ts">
/**
 * 后台任务胶囊（输入区左侧）：会话里有 run_in_background 任务时出现。
 * 收起态=状态点+任务数；点开弹层看任务清单（描述/状态/耗时/终止/打开输出日志）。
 * 更新三通道：挂载拉取 + bgtask_end 事件（store 统一处理）+ 挂载期间 10 秒轮询（任务启动无事件，靠它发现）。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useConversationStore } from '@/stores/conversation'
import { stopBackgroundTask } from '@/api/backgroundTask'
import { openLocalPath } from '@/api/desktop'
import { showToast } from '@/composables/toast'
import { t } from '@/i18n'
import { ensureTicker, now as nowTick } from '@/utils/countdown'
import type { BackgroundTask } from '@/types'

const props = withDefaults(defineProps<{ conversationId: string; direction?: 'up' | 'down' }>(), {
  direction: 'up',
})

const store = useConversationStore()
const open = ref(false)
const rootEl = ref<HTMLElement | null>(null)
const stopping = ref(false)

/** 弹层开闭上抛：宿主借此隐藏「滚动到底部」悬浮钮，避免压住弹层末行 */
const emit = defineEmits<{ popChange: [open: boolean] }>()
watch(open, (v) => emit('popChange', v))
// 切换会话立即拉取目标会话的任务清单：路由参数变化时宿主复用本组件实例，onMounted 的初始拉取
// 只发生一次——不 watch 的话，切到有运行中任务的会话最长要等 10 秒（下个轮询）才见胶囊；
// 弹层属于原会话的清单，切走即收起（watch(open) 随之向宿主上抛 popChange(false)）
watch(() => props.conversationId, (id) => {
  open.value = false
  void store.loadBgTasks(id)
})

const tasks = computed(() => store.bgTasksByConv[props.conversationId] ?? [])
const running = computed(() => tasks.value.filter((x) => x.status === 'running'))
/** 用户最近一次发送消息的时间：从此刻起，上一轮已结束的任务条目不再展示（进行中的不受影响） */
const roundCut = computed(() => store.roundAtByConv[props.conversationId] ?? 0)
/** 收起态显隐：有运行中的常驻；已结束的展示到「用户发下一轮」或 10 分钟（先到者），避免老会话常年挂胶囊 */
const recentEndMs = 10 * 60 * 1000
const visible = computed(() =>
  running.value.length > 0 ||
  tasks.value.some((x) => x.status !== 'running' && x.endedAt >= roundCut.value && nowTick.value - x.endedAt < recentEndMs),
)
/** 弹层清单：运行中的在前（按启动时间正序），已结束的按结束时间倒序，最多 30 条 */
const shown = computed(() => {
  const run = running.value.slice().sort((a, b) => a.startedAt - b.startedAt)
  const done = tasks.value
    .filter((x) => x.status !== 'running' && x.endedAt >= roundCut.value)
    .sort((a, b) => b.endedAt - a.endedAt)
  return [...run, ...done].slice(0, 30)
})

const dotClass = computed(() => (running.value.length > 0 ? 'running' : statusClass(shown.value[0]?.status ?? '')))
const chipTitle = computed(() =>
  t('chat.bgTaskChipTip', { running: running.value.length, total: tasks.value.length }),
)

function statusClass(status: string) {
  return status // running/succeeded/failed/stopped/interrupted 直接当类名
}
function statusLabel(status: string) {
  const keys: Record<string, string> = {
    running: 'chat.bgTaskStatusRunning',
    succeeded: 'chat.bgTaskStatusSucceeded',
    failed: 'chat.bgTaskStatusFailed',
    stopped: 'chat.bgTaskStatusStopped',
    interrupted: 'chat.bgTaskStatusInterrupted',
  }
  return keys[status] ? t(keys[status]) : status
}
/** 已运行/总耗时文案：一小时内 mm:ss，超过进位 h:mm:ss（配合全局秒级心跳自动刷新） */
function durationOf(task: BackgroundTask) {
  const ms = (task.status === 'running' ? nowTick.value : task.endedAt) - task.startedAt
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
function titleOf(task: BackgroundTask) {
  const desc = task.description?.trim()
  return desc ? `${desc}\n${task.command}` : task.command
}

async function stopOne(task: BackgroundTask) {
  if (stopping.value) return
  stopping.value = true
  try {
    await stopBackgroundTask(task.id)
    showToast(t('chat.bgTaskStopSent'))
    await store.loadBgTasks(props.conversationId)
  } catch (e) {
    showToast(e instanceof Error ? e.message : t('common.opFailed'))
  } finally {
    stopping.value = false
  }
}

async function stopAll() {
  if (stopping.value || running.value.length === 0) return
  stopping.value = true
  try {
    const results = await Promise.allSettled(running.value.map((x) => stopBackgroundTask(x.id)))
    // 全部成功才报「已发送终止信号」：存在失败（后端不可达/单条被拒）时报首个错误，
    // 不再无条件成功提示让用户误以为任务都已终止（与 stopOne 的失败反馈对齐）
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (failed.length > 0) {
      showToast(failed[0].reason instanceof Error ? failed[0].reason.message : t('common.opFailed'))
    } else {
      showToast(t('chat.bgTaskStopSent'))
    }
    await store.loadBgTasks(props.conversationId)
  } finally {
    stopping.value = false
  }
}

async function openOutput(task: BackgroundTask) {
  if (!task.outputPath) return
  const err = await openLocalPath(task.outputPath)
  if (err) showToast(err)
}

function onDocClick(ev: MouseEvent) {
  if (open.value && rootEl.value && !rootEl.value.contains(ev.target as Node)) open.value = false
}

// 挂载期间固定 10 秒轮询：任务启动没有事件（只有结束有 bgtask_end），不轮询就永远看不见新任务；
// 也兜底 SSE 断线时状态点追不上。单条列表查询开销极小
let pollTimer: number | null = null

onMounted(() => {
  ensureTicker()
  void store.loadBgTasks(props.conversationId)
  document.addEventListener('click', onDocClick)
  pollTimer = window.setInterval(() => void store.loadBgTasks(props.conversationId), 10000)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  if (pollTimer !== null) clearInterval(pollTimer)
})
</script>

<template>
  <div v-if="visible" ref="rootEl" class="bg-chip" :title="chipTitle" @click.stop="open = !open">
    <span class="dot" :class="dotClass"></span>
    <span class="count">{{ running.length > 0 ? running.length : shown.length }}</span>
    <div v-if="open" class="bg-pop" :class="{ down: props.direction === 'down' }" @click.stop>
      <div class="pop-head">
        <span class="pop-title">{{ t('chat.bgTasksTitle') }}</span>
        <button
          v-if="running.length > 0"
          class="stop-all"
          :disabled="stopping"
          @click="stopAll"
        >{{ t('chat.bgTaskStopAll') }}</button>
      </div>
      <div class="bg-list">
        <div v-for="task in shown" :key="task.id" class="bg-row">
          <span class="dot" :class="statusClass(task.status)"></span>
          <span class="row-main" :title="titleOf(task)">
            <span class="row-name">{{ task.description?.trim() || task.command }}</span>
            <span class="row-sub">
              {{ statusLabel(task.status) }} · {{ durationOf(task) }}
              <template v-if="task.status === 'failed'"> · <i class="exit-err">{{ t('chat.bgTaskExit', { code: task.exitCode }) }}</i></template>
            </span>
          </span>
          <span v-if="task.outputTruncated" class="compact-mark" :title="t('chat.bgTaskTruncatedTip')">{{ t('chat.bgTaskCompacted') }}</span>
          <button
            v-if="task.status === 'running'"
            class="row-btn stop"
            :disabled="stopping"
            :title="t('chat.bgTaskStopTip')"
            @click="stopOne(task)"
          >{{ t('chat.bgTaskStop') }}</button>
          <button
            v-if="task.outputPath"
            class="row-btn"
            :title="t('chat.bgTaskOpenTip')"
            @click="openOutput(task)"
          >{{ t('chat.bgTaskOpenOutput') }}</button>
        </div>
        <div v-if="shown.length === 0" class="empty">{{ t('chat.bgTaskEmpty') }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.bg-chip {
  position: relative;
  display: inline-flex;
  vertical-align: middle;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 999px;
  background: $bg-panel-hover;
  border: 1px solid $border-light;
  cursor: pointer;
  flex-shrink: 0;
  user-select: none;

  .count {
    font-size: $font-size-xs;
    color: $text-secondary;
    line-height: 1;
  }
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;

  &.running {
    background: #1a73e8;
    animation: bg-dot-pulse 1.2s ease-in-out infinite;
  }
  &.succeeded {
    background: #34a853;
  }
  &.failed {
    background: #fa5151;
  }
  &.stopped,
  &.interrupted {
    background: $text-tertiary;
  }
}

@keyframes bg-dot-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}

.bg-pop {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 60;
  width: 380px;
  padding: $spacing-sm $spacing-md $spacing-md;
  background: $bg-panel;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  box-shadow: $shadow-md;
  cursor: default;

  // 头部场景（任务会话顶栏）：向下展开，避免弹出屏幕外
  &.down {
    bottom: auto;
    top: calc(100% + 8px);
  }
}

.pop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: $spacing-sm;
  border-bottom: 1px solid $border-light;
}

.pop-title {
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.stop-all {
  border: none;
  background: none;
  padding: 2px 4px;
  font-size: $font-size-xs;
  color: #fa5151;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.bg-list {
  max-height: 300px;
  overflow-y: auto;
}

.bg-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: $spacing-sm $spacing-xs;
  border-radius: $radius-sm;

  &:hover {
    background: $bg-panel-hover;
  }

  + .bg-row {
    border-top: 1px solid $border-light;
  }
}

.row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.row-name {
  font-size: $font-size-xs;
  color: $text-primary;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.row-sub {
  font-size: $font-size-xs;
  color: $text-tertiary;

  .exit-err {
    font-style: normal;
    color: #fa5151;
  }
}

.compact-mark {
  flex-shrink: 0;
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.row-btn {
  flex-shrink: 0;
  border: 1px solid $border-color;
  background: none;
  padding: 2px 8px;
  border-radius: $radius-sm;
  font-size: $font-size-xs;
  color: $text-secondary;
  cursor: pointer;

  &:hover {
    background: $bg-panel-hover;
  }

  &.stop {
    color: #fa5151;
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.empty {
  padding: $spacing-md 0;
  text-align: center;
  font-size: $font-size-xs;
  color: $text-tertiary;
}
</style>
