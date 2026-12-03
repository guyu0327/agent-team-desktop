<script lang="ts">
import type { StorageUsageItem } from '@/api/settings'

// 模块级缓存（跨弹窗开关保留）：再开弹窗先上缓存秒显，后台按类并行刷新；清理后主动失效
let usageCache: StorageUsageItem[] | null = null
</script>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  estimateStorageCleanup,
  getStorageUsageItem,
  runStorageCleanup,
  getStorageSettings,
  updateStorageSettings,
  getStorageFiles,
  cleanupStorageFiles,
  getWorkspaceSettings,
  type StorageUsage,
  type StorageAutoSettings,
  type StorageFileEntry,
} from '@/api/settings'
import { confirmAction, alertAction } from '@/composables/confirm'
import { openLocalPath, showLocalItem } from '@/api/desktop'
import { t } from '@/i18n'

const emit = defineEmits<{ close: [] }>()

// 遮罩关闭判定：按下与松开都发生在遮罩上才关闭，按住从卡片内拖到遮罩松手不关
const maskDown = ref(false)
const maskUp = ref(false)

const usage = ref<StorageUsage | null>(null)
const loading = ref(true)
const feedback = ref<{ ok: boolean; text: string } | null>(null)

/** 展开的行内清理面板（一次只开一个）；面板内「按时间 / 选文件」两种清理方式 */
const expanded = ref<string | null>(null)
const panelMode = ref<'time' | 'files'>('time')
const panelAge = ref<'all' | '7' | '30'>('all')
const panelBusy = ref(false)
const panelEstimate = ref<{ n: number; size: number } | null>(null)
const panelEstimating = ref(false)

const autoOn = ref(false)
const retentionDays = ref(30)
const autoSaving = ref(false)
const lastRun = ref<StorageAutoSettings | null>(null)

// 行序固定：弹窗秒开即见全部文案，数量/大小等数据到位后填充（转圈占位）
const ROW_ORDER = ['browser', 'computer', 'generated', 'agentFiles', 'qqFiles', 'wechatFiles', 'loginState']
/** 支持按时间批量清理的类别（过程截图/生图）；其余材料类只在面板里挑文件删 */
const TIME_KEYS = new Set(['browser', 'computer', 'generated'])
/** 单文件类别：无需挑选，确认后直接清理 */
const SINGLE_FILE_KEYS = new Set(['loginState'])

const usageMap = computed(() => {
  const m = new Map<string, StorageUsageItem>()
  usage.value?.items.forEach((i) => m.set(i.key, i))
  return m
})

const rows = computed(() => {
  const list = ROW_ORDER.map((key) => ({
    key,
    time: TIME_KEYS.has(key),
    single: SINGLE_FILE_KEYS.has(key),
    item: usageMap.value.get(key) ?? null,
  }))
  // 大的排前面；还没数据（转圈中）的按默认行序垫底
  return list.sort((a, b) => {
    const ba = a.item?.bytes ?? -1
    const bb = b.item?.bytes ?? -1
    return ba !== bb ? bb - ba : ROW_ORDER.indexOf(a.key) - ROW_ORDER.indexOf(b.key)
  })
})

/** 合计 = 各类实时数据之和（渐进加载中随到随加） */
const totalBytes = computed(() => usage.value?.items.reduce((s, i) => s + i.bytes, 0) ?? 0)

/** 各类占用占总量的比例，画横条用 */
function pct(item: StorageUsageItem): number {
  const total = totalBytes.value
  return total > 0 ? Math.max(2, Math.round((item.bytes / total) * 100)) : 0
}

function fmtBytes(n: number): string {
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${n} B`
}

/** 打开弹窗：有缓存先秒显，设置就绪后结束 loading，占用按类并行刷新（每类先扫完先上屏） */
async function load() {
  loading.value = true
  if (usageCache) {
    usage.value = {
      totalBytes: usageCache.reduce((s, i) => s + i.bytes, 0),
      items: [...usageCache],
    }
  }
  try {
    const s = await getStorageSettings()
    lastRun.value = s
    autoOn.value = s.enabled
    retentionDays.value = s.retentionDays
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('storage.loadFailed'))
  } finally {
    loading.value = false
  }
  refreshUsage()
}

let refreshSeq = 0

/** 按类别并行拉占用：每类独立请求独立上屏；成功的类实时写入模块缓存供下次秒显 */
async function refreshUsage() {
  const seq = ++refreshSeq
  const merged = new Map<string, StorageUsageItem>(
    (usage.value?.items ?? []).map((i) => [i.key, i]),
  )
  const apply = () => {
    if (seq !== refreshSeq) return
    const items = [...merged.values()]
    usageCache = items
    usage.value = { totalBytes: items.reduce((s, i) => s + i.bytes, 0), items }
  }
  await Promise.all(
    ROW_ORDER.map((key) =>
      getStorageUsageItem(key)
        .then((item) => {
          merged.set(key, item)
          apply()
        })
        .catch(() => {
          // 单类失败保留旧值（缓存或转圈），不影响其他类展示
        }),
    ),
  )
}

/** 点行/点清理按钮：截图类展开面板默认「按时间」，材料类默认「选文件」，单文件类直接确认清理 */
function onRowClick(r: { key: string; time: boolean; single: boolean; item: StorageUsageItem | null }) {
  if (r.single) {
    if (r.item) cleanLogin(r.item)
    return
  }
  togglePanel(r.key)
}

function togglePanel(key: string) {
  if (expanded.value === key) {
    expanded.value = null
    return
  }
  expanded.value = key
  panelMode.value = TIME_KEYS.has(key) ? 'time' : 'files'
  panelAge.value = 'all'
  panelEstimate.value = null
  panelEstimating.value = false
  files.value = null
  selFiles.value = new Set()
  shownCount.value = FILE_PAGE
  if (panelMode.value === 'time') refreshPanelEstimate(key)
  else ensureFiles(key)
}

/** 「打开」：目录类直接打开目录；登录态在文件管理器中定位 json 本体（混在截图目录里找不到） */
function openDir(item: StorageUsageItem) {
  const r = item.key === 'loginState' ? showLocalItem(item.path) : openLocalPath(item.path)
  r.then((err) => {
    if (err) alertAction(err)
  })
}

// —— 清理量预估：结果按「类别|天数」缓存，来回切换即时显示不重查 ——
const estimateCache = new Map<string, { n: number; size: number }>()
let estimateSeq = 0

function estimateKey(cat: string, days: number | null): string {
  return `${cat}|${days ?? 'all'}`
}

async function refreshPanelEstimate(cat: string) {
  const days = panelAge.value === 'all' ? null : Number(panelAge.value)
  const hit = estimateCache.get(estimateKey(cat, days))
  if (hit) {
    panelEstimate.value = hit
    panelEstimating.value = false
    return
  }
  panelEstimate.value = null
  panelEstimating.value = true
  const seq = ++estimateSeq
  try {
    const r = await estimateStorageCleanup([cat], days)
    if (seq !== estimateSeq) return // 迟到的旧响应丢弃
    const v = { n: r.deleted, size: r.freedBytes }
    estimateCache.set(estimateKey(cat, days), v)
    panelEstimate.value = v
  } catch {
    if (seq === estimateSeq) panelEstimate.value = null
  } finally {
    if (seq === estimateSeq) panelEstimating.value = false
  }
}

watch(panelAge, () => {
  if (expanded.value) refreshPanelEstimate(expanded.value)
})

// —— 选文件模式：明细懒加载（首次切到该页才拉），分页渲染防止大列表卡顿 ——
const FILE_PAGE = 200

const files = ref<StorageFileEntry[] | null>(null)
const filesLoading = ref(false)
const selFiles = ref<Set<string>>(new Set())
const shownCount = ref(FILE_PAGE)

async function ensureFiles(cat: string) {
  if (files.value || filesLoading.value) return
  filesLoading.value = true
  try {
    files.value = await getStorageFiles(cat)
  } catch {
    alertAction(t('storage.loadFailed'))
  } finally {
    filesLoading.value = false
  }
}

watch(panelMode, (m) => {
  if (m === 'files' && expanded.value) ensureFiles(expanded.value)
})

const shownFiles = computed(() => files.value?.slice(0, shownCount.value) ?? [])

function toggleFile(path: string) {
  const next = new Set(selFiles.value)
  if (next.has(path)) next.delete(path)
  else next.add(path)
  selFiles.value = next
}

function selectAllFiles() {
  selFiles.value = new Set((files.value ?? []).map((f) => f.path))
}

function clearSelFiles() {
  selFiles.value = new Set()
}

/** 已选文件的总大小，删除确认与面板信息行用 */
const selSize = computed(() =>
  (files.value ?? []).filter((f) => selFiles.value.has(f.path)).reduce((s, f) => s + f.bytes, 0),
)

function fmtDate(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** 清理成功后的公共收尾：缓存与文件明细作废，刷新占用 */
async function afterClean() {
  estimateCache.clear()
  usageCache = null
  files.value = null
  selFiles.value = new Set()
  await load()
}

/** 按时间清理整个类别 */
async function cleanCategory(key: string) {
  if (panelBusy.value) return
  const days = panelAge.value === 'all' ? null : Number(panelAge.value)
  const ok = await confirmAction({
    title: t('storage.confirmTitle'),
    message: days === null
      ? t('storage.confirmAll')
      : t('storage.confirmOlder', { n: days }),
    confirmText: t('storage.cleanNow'),
    danger: true,
  })
  if (!ok) return
  panelBusy.value = true
  feedback.value = null
  try {
    const r = await runStorageCleanup([key], days)
    feedback.value = {
      ok: true,
      text: r.deleted > 0
        ? t('storage.cleanDone', { n: r.deleted, size: fmtBytes(r.freedBytes) })
        : t('storage.cleanNothing'),
    }
    await afterClean()
    refreshPanelEstimate(key)
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('storage.loadFailed'))
  } finally {
    panelBusy.value = false
  }
}

/** 删除所选文件（服务端只对白名单类别目录内的文件生效） */
async function cleanSelected(key: string) {
  const paths = [...selFiles.value]
  if (paths.length === 0 || panelBusy.value) return
  const ok = await confirmAction({
    title: t('storage.confirmTitle'),
    message: t('storage.confirmFiles', { n: paths.length, size: fmtBytes(selSize.value) }),
    confirmText: t('storage.deleteSel'),
    danger: true,
  })
  if (!ok) return
  panelBusy.value = true
  feedback.value = null
  try {
    const r = await cleanupStorageFiles(paths)
    feedback.value = {
      ok: true,
      text: r.deleted > 0
        ? t('storage.cleanDone', { n: r.deleted, size: fmtBytes(r.freedBytes) })
        : t('storage.cleanNothing'),
    }
    await afterClean()
    ensureFiles(key)
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('storage.loadFailed'))
  } finally {
    panelBusy.value = false
  }
}

/** 登录态单文件直接清理：删掉 storage-state.json，已保存的网站登录全部失效 */
async function cleanLogin(item: StorageUsageItem) {
  const ok = await confirmAction({
    title: t('storage.confirmTitle'),
    message: t('storage.confirmLogin'),
    confirmText: t('storage.cleanNow'),
    danger: true,
  })
  if (!ok) return
  feedback.value = null
  try {
    const r = await cleanupStorageFiles([item.path])
    feedback.value = {
      ok: true,
      text: r.deleted > 0 ? t('storage.loginCleaned') : t('storage.cleanNothing'),
    }
    await afterClean()
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('storage.loadFailed'))
  }
}

async function saveAuto() {
  if (autoSaving.value) return
  autoSaving.value = true
  try {
    lastRun.value = await updateStorageSettings(autoOn.value, retentionDays.value)
    feedback.value = { ok: true, text: t('storage.autoSaved') }
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('storage.loadFailed'))
  } finally {
    autoSaving.value = false
  }
}

/** 最近一次自动清理的回显文案；从未跑过给提示 */
const lastRunText = computed(() => {
  const s = lastRun.value
  if (!s?.lastRunDate) return t('storage.neverRan')
  return t('storage.lastRun', { date: s.lastRunDate, n: s.lastDeleted, size: fmtBytes(s.lastFreedBytes) })
})

// 「打开工作区」按钮：拿主工作区根目录路径（拉取失败则不显示按钮）
const workspaceRoot = ref('')
getWorkspaceSettings()
  .then((s) => {
    workspaceRoot.value = s.root
  })
  .catch(() => {})

function openWorkspace() {
  openLocalPath(workspaceRoot.value).then((err) => {
    if (err) alertAction(err)
  })
}

// 弹窗秒开（文案立现），占用/设置数据挂载后异步填充
onMounted(load)
</script>

<template>
  <div
    class="modal-overlay"
    @pointerdown="maskDown = $event.target === $event.currentTarget"
    @pointerup="maskUp = $event.target === $event.currentTarget"
    @click.self="maskDown && maskUp && emit('close')"
  >
    <div class="modal-card">
      <h2 class="modal-title">{{ t('storage.title') }}</h2>

      <!-- 占用分析：行序固定秒开即见全部文案；数量/大小/占比数据到位后填充；全部可清理，行内展开清理面板 -->
      <div class="usage-list">
        <div v-for="r in rows" :key="r.key" class="usage-item">
          <div
            class="usage-row"
            role="button"
            tabindex="0"
            @click="onRowClick(r)"
            @keydown.enter.prevent="onRowClick(r)"
          >
            <span class="usage-info">
              <span class="usage-desc">
                {{ t(`storage.cat_${r.key}`) }}<template v-if="r.item"> · {{ t('storage.fileCount', { n: r.item.count }) }} · {{ fmtBytes(r.item.bytes) }}</template><span v-else class="mini-spin" />
              </span>
              <span class="bar">
                <span v-if="r.item" class="bar-fill" :style="{ width: `${pct(r.item)}%` }" />
                <span v-else class="bar-fill pending" />
              </span>
            </span>
            <button v-if="r.item" class="open-btn" :title="t('storage.open')" @click.stop="openDir(r.item)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 11V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1" />
                <path d="M10 13h11m0 0-3-3m3 3-3 3" />
              </svg>
            </button>
            <button v-if="r.item" class="row-action" @click.stop="onRowClick(r)">
              {{ t('storage.cleanNow') }}
            </button>
          </div>

          <!-- 行内清理面板：截图类按时间清或挑具体文件删；材料类只有选文件 -->
          <div v-if="expanded === r.key" class="row-panel" @click.stop>
            <div v-if="r.time" class="panel-tabs">
              <button type="button" :class="{ active: panelMode === 'time' }" @click="panelMode = 'time'">{{ t('storage.byTime') }}</button>
              <button type="button" :class="{ active: panelMode === 'files' }" @click="panelMode = 'files'">{{ t('storage.pickFiles') }}</button>
            </div>
            <template v-if="panelMode === 'time'">
              <div class="scope-row">
                <div class="seg">
                  <button type="button" :class="{ active: panelAge === 'all' }" @click="panelAge = 'all'">{{ t('storage.scopeAll') }}</button>
                  <button type="button" :class="{ active: panelAge === '7' }" @click="panelAge = '7'">{{ t('storage.older7') }}</button>
                  <button type="button" :class="{ active: panelAge === '30' }" @click="panelAge = '30'">{{ t('storage.older30') }}</button>
                </div>
                <button class="clean-btn" :disabled="!panelEstimate || panelEstimate.n === 0 || panelBusy" @click="cleanCategory(r.key)">
                  {{ panelBusy ? t('storage.cleaning') : t('storage.cleanNow') }}
                </button>
              </div>
              <p v-if="panelEstimate || panelEstimating" class="estimate" :class="{ stale: panelEstimating && panelEstimate }">
                <span v-if="panelEstimating" class="mini-spin" />
                <template v-if="panelEstimate">{{ t('storage.estimate', { n: panelEstimate.n, size: fmtBytes(panelEstimate.size) }) }}</template>
                <template v-else>{{ t('storage.estimating') }}</template>
              </p>
            </template>
            <template v-else>
              <p v-if="filesLoading" class="files-loading"><span class="mini-spin" />{{ t('storage.loading') }}</p>
              <template v-else-if="files">
                <p v-if="files.length === 0" class="files-empty">{{ t('storage.filesEmpty') }}</p>
                <template v-else>
                  <div class="file-bar">
                    <button type="button" class="link-btn" @click="selectAllFiles">{{ t('storage.selectAll') }}</button>
                    <button type="button" class="link-btn" @click="clearSelFiles">{{ t('storage.clearSel') }}</button>
                    <span class="sel-info">{{ t('storage.selInfo', { n: selFiles.size, size: fmtBytes(selSize) }) }}</span>
                  </div>
                  <div class="file-list">
                    <div
                      v-for="f in shownFiles"
                      :key="f.path"
                      class="file-row"
                      role="button"
                      tabindex="0"
                      @click="toggleFile(f.path)"
                      @keydown.enter.prevent="toggleFile(f.path)"
                    >
                      <span class="file-check" :class="{ checked: selFiles.has(f.path) }">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
                          <path d="m5 12 5 5 9-10" />
                        </svg>
                      </span>
                      <span class="file-name" :title="f.name">{{ f.name }}</span>
                      <span class="file-meta">{{ fmtDate(f.mtime) }} · {{ fmtBytes(f.bytes) }}</span>
                    </div>
                    <button v-if="files.length > shownFiles.length" type="button" class="load-more" @click="shownCount += 500">
                      {{ t('storage.loadMore') }}
                    </button>
                  </div>
                  <div class="scope-row">
                    <span class="sel-info">{{ t('storage.selInfo', { n: selFiles.size, size: fmtBytes(selSize) }) }}</span>
                    <button class="clean-btn" :disabled="selFiles.size === 0 || panelBusy" @click="cleanSelected(r.key)">
                      {{ panelBusy ? t('storage.cleaning') : t('storage.deleteSel') }}
                    </button>
                  </div>
                </template>
              </template>
            </template>
          </div>
        </div>
      </div>
      <p class="total">
        <template v-if="usage">{{ t('storage.total', { size: fmtBytes(totalBytes) }) }}</template>
        <template v-else>{{ t('storage.loading') }}</template>
      </p>

      <!-- 自动清理：默认关；开启后每日检查一次，删除超过保留天数的可清理文件 -->
      <div class="block">
        <div class="scope-row">
          <span class="block-label">{{ t('storage.autoClean') }}</span>
          <button type="button" class="switch" :class="{ on: autoOn }" @click="autoOn = !autoOn">
            <span class="knob" />
          </button>
        </div>
        <div v-if="autoOn" class="scope-row days-row">
          <span class="block-label">{{ t('storage.retention') }}</span>
          <input v-model.number="retentionDays" class="days-input" type="number" min="1" max="365" />
          <span class="unit">{{ t('storage.days') }}</span>
          <button class="save-btn" :disabled="autoSaving" @click="saveAuto">{{ t('common.save') }}</button>
        </div>
        <p class="hint">{{ t('storage.autoHint') }}</p>
        <p class="lastrun">
          <span v-if="!lastRun" class="mini-spin" />
          <template v-else>{{ lastRunText }}</template>
        </p>
      </div>

      <p v-if="feedback" class="feedback" :class="{ ok: feedback.ok }">{{ feedback.text }}</p>

      <div class="actions">
        <button v-if="workspaceRoot" class="btn" @click="openWorkspace">{{ t('storage.openWorkspace') }}</button>
        <button class="btn primary" @click="emit('close')">{{ t('common.ok') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 110;
}

.modal-card {
  width: 460px;
  max-height: 80vh;
  overflow-y: auto;
  background: $bg-panel;
  border-radius: $radius-lg;
  box-shadow: $shadow-md;
  padding: $spacing-xl;
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.modal-title {
  font-size: $font-size-lg;
  font-weight: 600;
  color: $text-primary;
}

// 轻量转圈：数量/大小未到位或预估重算时的行内占位
.mini-spin {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-left: 4px;
  border: 1.5px solid $text-tertiary;
  border-top-color: transparent;
  border-radius: 50%;
  vertical-align: -1px;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes bar-pulse {
  0%,
  100% {
    opacity: 0.3;
  }

  50% {
    opacity: 0.75;
  }
}

.usage-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.usage-item {
  display: flex;
  flex-direction: column;
}

.usage-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: $spacing-sm;
  border-radius: $radius-sm;
  background: transparent;
  text-align: left;
  transition: background $transition-fast;
  cursor: pointer;

  &:hover {
    background: $bg-panel-hover;
  }

  .usage-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .usage-desc {
    font-size: $font-size-xs;
    color: $text-secondary;
  }

  .bar {
    display: block;
    height: 4px;
    border-radius: 999px;
    background: $bg-input;
    overflow: hidden;

    .bar-fill {
      display: block;
      height: 100%;
      border-radius: 999px;
      background: $primary-color;
      opacity: 0.75;

      // 数据未到位：一段脉冲条占位
      &.pending {
        width: 30%;
        animation: bar-pulse 1.2s ease-in-out infinite;
      }
    }
  }

  // 「打开」所在目录的行内小按钮
  .open-btn {
    width: 26px;
    height: 26px;
    border-radius: $radius-sm;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: $text-tertiary;
    transition: all $transition-fast;

    svg {
      width: 14px;
      height: 14px;
    }

    &:hover {
      background: $bg-hover;
      color: $primary-color;
    }
  }
}

// 行内「清理」小按钮
.row-action {
  padding: 4px $spacing-md;
  border-radius: $radius-sm;
  border: 1px solid $border-color;
  background: transparent;
  color: $text-secondary;
  font-size: $font-size-xs;
  cursor: pointer;
  flex-shrink: 0;
  white-space: nowrap;
  transition: all $transition-fast;

  &:hover {
    color: $primary-color;
    border-color: $primary-color;
  }
}

// 展开的行内清理面板
.row-panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  margin: 2px 0 $spacing-xs;
  padding: $spacing-sm;
  background: $bg-panel-hover;
  border-radius: $radius-sm;
}

.panel-tabs {
  display: flex;
  gap: $spacing-xs;

  button {
    padding: 3px $spacing-lg;
    border-radius: $radius-sm;
    border: none;
    background: transparent;
    color: $text-tertiary;
    font-size: $font-size-xs;
    cursor: pointer;
    transition: all $transition-fast;

    &.active {
      background: $bg-input;
      color: $primary-color;
    }
  }
}

.file-bar {
  display: flex;
  align-items: center;
  gap: $spacing-md;
}

.link-btn {
  padding: 0;
  border: none;
  background: transparent;
  color: $primary-color;
  font-size: $font-size-xs;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.sel-info {
  font-size: $font-size-xs;
  color: $text-secondary;

  &:last-child {
    margin-left: auto;
  }
}

.file-list {
  max-height: 220px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  background: $bg-panel;
}

.file-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 4px $spacing-sm;
  font-size: $font-size-xs;
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    background: $bg-panel-hover;
  }

  .file-check {
    width: 14px;
    height: 14px;
    border-radius: 3px;
    border: 1.5px solid $text-tertiary;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: transparent;
    transition: all $transition-fast;

    svg {
      width: 9px;
      height: 9px;
    }

    &.checked {
      background: $primary-color;
      border-color: $primary-color;
      color: $text-white;
    }
  }

  .file-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: $text-secondary;
  }

  .file-meta {
    flex-shrink: 0;
    color: $text-tertiary;
  }
}

.load-more {
  padding: 6px;
  background: transparent;
  border: none;
  color: $primary-color;
  font-size: $font-size-xs;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.files-loading,
.files-empty {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-sm;
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.total {
  font-size: $font-size-xs;
  color: $text-tertiary;
  text-align: right;
}

.block {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding-top: $spacing-sm;
  border-top: 1px solid $border-color;
}

.block-label {
  font-size: $font-size-sm;
  color: $text-primary;
}

.scope-row {
  display: flex;
  align-items: center;
  gap: $spacing-md;
}

.seg {
  display: flex;
  flex: 1;
  gap: $spacing-xs;

  button {
    flex: 1;
    padding: 5px 0;
    border-radius: $radius-sm;
    border: 1px solid $border-color;
    background: $bg-input;
    color: $text-secondary;
    font-size: $font-size-xs;
    cursor: pointer;
    transition: all $transition-fast;

    &.active {
      border-color: $primary-color;
      color: $primary-color;
      background: rgba(var(--c-primary-rgb), 0.08);
    }
  }
}

.clean-btn {
  padding: 6px $spacing-lg;
  border-radius: $radius-sm;
  background: $primary-color;
  color: $text-white;
  font-size: $font-size-sm;
  cursor: pointer;
  flex-shrink: 0;
  transition: background $transition-fast;

  &:hover:not(:disabled) {
    background: $primary-hover;
  }

  &:disabled {
    background: $bg-input;
    color: $text-tertiary;
    cursor: not-allowed;
  }
}

// 按所选范围动态估算出的可清理量；重算中旧值灰显+转圈
.estimate {
  font-size: $font-size-xs;
  color: $primary-color;
  display: flex;
  align-items: center;
  gap: 4px;

  &.stale {
    opacity: 0.55;
  }

  .mini-spin {
    margin-left: 0;
    border-color: $primary-color;
    border-top-color: transparent;
  }
}

.hint {
  font-size: $font-size-xs;
  color: $text-tertiary;
  line-height: 1.5;
}

.lastrun {
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.switch {
  flex-shrink: 0;
  width: 34px;
  height: 20px;
  border-radius: 999px;
  background: $border-color;
  position: relative;
  transition: background $transition-fast;

  .knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: $text-white;
    transition: left $transition-fast;
  }

  &.on {
    background: $primary-color;

    .knob {
      left: 16px;
    }
  }
}

.days-row {
  padding-left: $spacing-sm;
}

.days-input {
  width: 70px;
  padding: 4px $spacing-sm;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-sm;

  &:focus {
    outline: 1px solid $primary-color;
  }
}

.unit {
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.save-btn {
  margin-left: auto;
  padding: 5px $spacing-lg;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-sm;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover:not(:disabled) {
    background: $bg-hover;
  }

  &:disabled {
    color: $text-tertiary;
    cursor: not-allowed;
  }
}

.feedback {
  font-size: $font-size-sm;
  color: $text-secondary;

  &.ok {
    color: $primary-color;
  }
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-md;
  padding-top: $spacing-sm;
  border-top: 1px solid $border-color;
}

.btn {
  padding: 8px $spacing-xl;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-base;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover:not(:disabled) {
    background: $bg-hover;
  }

  &.primary {
    background: $primary-color;
    color: $text-white;

    &:hover:not(:disabled) {
      background: $primary-hover;
    }
  }
}
</style>
