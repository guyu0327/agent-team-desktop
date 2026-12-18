<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getModelCatalogStatus, getModelCatalogEntries, refreshModelCatalog, resetModelCatalog, type ModelCatalogStatus, type ModelCatalogEntry } from '@/api/modelCatalog'
import { confirmAction } from '@/composables/confirm'
import { t } from '@/i18n'

/**
 * 模型规格库页（models.dev 快照）：状态行 + 全字段表格 + 手动刷新/重置。
 * 承接原设置页卡片与模型页弹层，作为模型模块右侧页面打开。
 */
const status = ref<ModelCatalogStatus | null>(null)
const busy = ref(false)
const feedback = ref<{ ok: boolean; text: string } | null>(null)
const entries = ref<ModelCatalogEntry[]>([])
const filter = ref('')

const statusText = computed(() => {
  const s = status.value
  if (!s) return '—'
  const src = s.overrideActive ? t('catalog.statusUpdated') : t('catalog.statusBuiltin')
  return `${t('catalog.count', { n: s.count })} · ${s.generated} · ${src}`
})

/** 默认按发布时间倒序（无日期垫底），同日期按 id 升序 */
const filteredEntries = computed(() => {
  const q = filter.value.trim().toLowerCase()
  const list = q ? entries.value.filter((e) => e.id.includes(q)) : entries.value
  return [...list].sort((a, b) => {
    const da = a.releaseDate ?? ''
    const db = b.releaseDate ?? ''
    if (da !== db) return db.localeCompare(da)
    return a.id.localeCompare(b.id)
  })
})

/** 计数胶囊（档位/模态）点开的浮层：展示具体项 */
const cellPop = ref<{ id: string; items: string[]; x: number; y: number } | null>(null)

function openCellPop(id: string, items: string[], ev: MouseEvent) {
  const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect()
  cellPop.value = { id, items, x: rect.left, y: rect.bottom + 4 }
}

/** token 数展示：整百万取 M，整千/整 1024 取 K，其余按千取整 */
function fmtTokens(n: number | null): string {
  if (n == null) return '—'
  if (n % 1_000_000 === 0) return `${n / 1_000_000}M`
  if (n >= 1_000_000) {
    const v = n / 1_000_000
    return `${+v.toFixed(1)}M`
  }
  if (n % 1000 === 0) return `${n / 1000}K`
  if (n % 1024 === 0) return `${n / 1024}K`
  return `${Math.round(n / 1000)}K`
}

const MOD_LABEL_KEYS: Record<string, string> = { text: 'catalog.modText', image: 'catalog.modImage', audio: 'catalog.modAudio', video: 'catalog.modVideo' }

function modLabel(s: string): string {
  const key = MOD_LABEL_KEYS[s]
  return key ? t(key) : s.toUpperCase()
}

/** 输入模态全量（文本在首，官方输入必含文本），供胶囊计数与浮层展示 */
function modItems(e: ModelCatalogEntry): string[] {
  const extras = (e.inputMods ?? []).map(modLabel)
  return [t('catalog.modText'), ...extras]
}

/** 价格展示：每百万 tokens 美元，双方皆缺省为 — */
function fmtPrice(v: number | null): string {
  if (v == null) return '—'
  if (v === 0) return '$0'
  return '$' + +v.toFixed(v >= 0.01 ? 2 : 4)
}

function priceText(e: ModelCatalogEntry): string {
  if (e.priceIn == null && e.priceOut == null) return '—'
  return `${fmtPrice(e.priceIn)} / ${fmtPrice(e.priceOut)}`
}

/** 布尔标注格：true=✓，false=✗，未标注=— */
function boolMark(v: boolean | null, miss = '—'): string {
  if (v == null) return miss
  return v ? '✓' : '✗'
}

// 原模型控制台入口收编为页面底部可折叠区：desc 不内联展示，走 title 悬浮
const CONSOLES = computed<{ name: string; desc: string; url: string }[]>(() => [
  { name: 'DeepSeek', desc: 'deepseek-chat / deepseek-reasoner', url: 'https://platform.deepseek.com/' },
  { name: t('console.bailian'), desc: t('console.bailianDesc'), url: 'https://bailian.console.aliyun.com/' },
  { name: t('console.siliconflow'), desc: t('console.siliconflowDesc'), url: 'https://cloud.siliconflow.cn/' },
  { name: t('console.zhipu'), desc: t('console.zhipuDesc'), url: 'https://open.bigmodel.cn/' },
  { name: t('console.moonshot'), desc: t('console.moonshotDesc'), url: 'https://platform.moonshot.cn/' },
  { name: t('console.volcengine'), desc: t('console.volcengineDesc'), url: 'https://console.volcengine.com/ark' },
  { name: t('console.xfyun'), desc: t('console.xfyunDesc'), url: 'https://console.xfyun.cn/' },
  { name: 'OpenAI', desc: 'gpt', url: 'https://platform.openai.com/' },
  { name: 'Anthropic', desc: 'claude', url: 'https://console.anthropic.com/' },
  { name: 'Google AI Studio', desc: 'gemini', url: 'https://aistudio.google.com/' },
])

const showConsoles = ref(false)

function openConsole(c: { url: string }) {
  window.open(c.url, '_blank', 'noopener')
}

async function reloadEntries() {
  try {
    entries.value = await getModelCatalogEntries()
  } catch {
    // 列表加载失败静默：状态行有独立兜底，不叠加错误提示
  }
}

function openSite() {
  window.open('https://models.dev', '_blank', 'noopener')
}

async function refresh() {
  if (busy.value) return
  busy.value = true
  feedback.value = null
  try {
    status.value = await refreshModelCatalog()
    feedback.value = {
      ok: true,
      text: t('catalog.refreshed', { n: status.value.count, date: status.value.generated }),
    }
    reloadEntries()
  } catch (e) {
    feedback.value = { ok: false, text: t('catalog.fail', { msg: e instanceof Error ? e.message : String(e) }) }
  } finally {
    busy.value = false
  }
}

async function reset() {
  if (busy.value) return
  const ok = await confirmAction({
    title: t('catalog.reset'),
    message: t('catalog.confirmReset'),
    confirmText: t('catalog.reset'),
    danger: true,
  })
  if (!ok) return
  busy.value = true
  feedback.value = null
  try {
    status.value = await resetModelCatalog()
    feedback.value = { ok: true, text: t('catalog.resetDone') }
    reloadEntries()
  } catch (e) {
    feedback.value = { ok: false, text: e instanceof Error ? e.message : t('catalog.fail', { msg: String(e) }) }
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  getModelCatalogStatus().then((s) => (status.value = s)).catch(() => {})
  reloadEntries()
})
</script>

<template>
  <div class="catalog-page">
    <div class="cat-body">
      <div class="cat-row">
        <span class="cat-row-info">
          <span class="cat-name" :title="t('catalog.tip')">
            <span>{{ t('catalog.section') }}</span>
            <span class="cat-site">（<button type="button" class="cat-link" @click="openSite">models.dev</button>）</span>
          </span>
          <span class="cat-sub">{{ statusText }}</span>
        </span>
        <div class="cat-actions">
          <button class="cat-btn danger" v-if="status?.overrideActive" :disabled="busy" @click="reset">{{ t('catalog.reset') }}</button>
          <button class="cat-btn" :disabled="busy" @click="refresh">{{ busy ? t('settings.saving') : t('catalog.refresh') }}</button>
        </div>
      </div>
      <p v-if="feedback" class="cat-feedback" :class="feedback.ok ? 'ok' : 'err'">{{ feedback.text }}</p>
      <input v-model="filter" class="cat-filter" type="text" :placeholder="t('catalog.filter')" />
      <div class="cat-table-wrap">
        <table class="cat-table">
          <thead>
            <tr>
              <th class="col-id">{{ t('catalog.colId') }}</th>
              <th>{{ t('catalog.colEfforts') }}</th>
              <th>{{ t('catalog.colContext') }}</th>
              <th>{{ t('catalog.colOutput') }}</th>
              <th>{{ t('catalog.colInput') }}</th>
              <th>{{ t('catalog.colTools') }}</th>
              <th>{{ t('catalog.colTemp') }}</th>
              <th>{{ t('catalog.colBudget') }}</th>
              <th :title="t('catalog.priceTip')">{{ t('catalog.colPrice') }}</th>
              <th>{{ t('catalog.colReleased') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="e in filteredEntries" :key="e.id">
              <td class="col-id mono">{{ e.id }}</td>
              <td>
                <button v-if="e.efforts.length" type="button" class="count-toggle" @click="openCellPop(e.id, e.efforts, $event)">
                  {{ t('catalog.effortCount', { n: e.efforts.length }) }}
                </button>
                <span v-else-if="e.reasoning" class="muted">—</span>
                <span v-else class="chip dim">{{ t('catalog.nonReasoning') }}</span>
              </td>
              <td class="mono num">{{ fmtTokens(e.context) }}</td>
              <td class="mono num">{{ fmtTokens(e.output) }}</td>
              <td>
                <button v-if="e.inputMods && e.inputMods.length" type="button" class="count-toggle" @click="openCellPop(e.id, modItems(e), $event)">
                  {{ t('catalog.modCount', { n: modItems(e).length }) }}
                </button>
                <span v-else class="muted">{{ t('catalog.modText') }}</span>
              </td>
              <td class="mark" :class="{ ok: e.toolCall === true, bad: e.toolCall === false }">{{ boolMark(e.toolCall) }}</td>
              <td class="mark" :class="{ bad: e.temperature === false, ok: e.temperature === true }">{{ boolMark(e.temperature) }}</td>
              <td class="mono num">{{ e.budget && e.budget.length === 2 ? `${e.budget[0]} – ${e.budget[1]}` : '—' }}</td>
              <td class="mono num">{{ priceText(e) }}</td>
              <td class="mono num">{{ e.releaseDate || '—' }}</td>
            </tr>
            <tr v-if="!filteredEntries.length">
              <td colspan="10" class="cat-empty">{{ t('catalog.emptyFilter') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="cellPop" class="efforts-mask" @click="cellPop = null"></div>
      <div v-if="cellPop" class="efforts-pop" :style="{ left: cellPop.x + 'px', top: cellPop.y + 'px' }">
        <div class="ep-id">{{ cellPop.id }}</div>
        <div class="ep-chips">
          <span v-for="l in cellPop.items" :key="l" class="chip">{{ l }}</span>
        </div>
      </div>
      <div class="console-sec">
        <button
          type="button"
          class="sec-toggle"
          :title="t('console.subtitle')"
          @click="showConsoles = !showConsoles"
        >
          <svg class="chevron" :class="{ open: showConsoles }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 18l6-6-6-6" />
          </svg>
          {{ t('console.section') }}
        </button>
        <div v-if="showConsoles" class="console-grid">
          <button v-for="c in CONSOLES" :key="c.url" type="button" class="console-item" :title="c.desc" @click="openConsole(c)">
            <span class="name">{{ c.name }}</span>
            <svg class="link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <path d="M15 3h6v6M10 14L21 3" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.catalog-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: $spacing-xxl $spacing-xl;
  overflow: hidden;
}

.cat-body {
  flex: 1;
  min-height: 0;
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
}

.cat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-md;
}

.cat-row-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.cat-name {
  font-size: $font-size-lg;
  font-weight: 600;
  color: $text-primary;
}

.cat-site {
  font-weight: 400;
  color: $text-tertiary;
}

.cat-link {
  padding: 0;
  border: none;
  background: none;
  font-size: inherit;
  color: $primary-color;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.cat-sub {
  font-size: $font-size-xs;
  color: $text-tertiary;
  word-break: break-all;
}

.cat-actions {
  display: flex;
  gap: $spacing-xs;
  flex-shrink: 0;
}

.cat-btn {
  padding: 6px 12px;
  border-radius: $radius-sm;
  border: 1px solid $border-color;
  background: $bg-input;
  color: $text-secondary;
  font-size: $font-size-sm;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast, border-color $transition-fast;
  white-space: nowrap;

  &:hover:not(:disabled) {
    background: $bg-hover;
    color: $text-primary;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  &.danger {
    color: #f87171;

    &:hover:not(:disabled) {
      border-color: #f87171;
      background: rgba(248, 113, 113, 0.08);
      color: #f87171;
    }
  }
}

.cat-feedback {
  font-size: $font-size-sm;
  margin-top: $spacing-sm;

  &.ok {
    color: #34d399;
  }

  &.err {
    color: #f87171;
  }
}

.cat-filter {
  margin-top: $spacing-md;
  width: 100%;
  padding: 9px $spacing-md;
  border-radius: $radius-sm;
  border: 1px solid $border-color;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-base;
  outline: none;
  transition: border-color $transition-fast;

  &:focus {
    border-color: $primary-color;
  }
}

.cat-table-wrap {
  flex: 1;
  min-height: 0;
  margin-top: $spacing-sm;
  overflow: auto;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
}

.cat-table {
  width: 100%;
  border-collapse: collapse;
  font-size: $font-size-sm;

  th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: $bg-panel;
    padding: 8px 10px;
    text-align: left;
    font-weight: 600;
    color: $text-tertiary;
    white-space: nowrap;
    border-bottom: 1px solid $border-color;
  }

  td {
    padding: 7px 10px;
    border-bottom: 1px solid rgba(128, 128, 128, 0.15);
    white-space: nowrap;
  }

  tbody tr {
    &:hover {
      background: $bg-hover;
    }

    &:last-child td {
      border-bottom: none;
    }
  }
}

.col-id {
  min-width: 200px;

  &.mono {
    word-break: break-all;
    white-space: normal;
    color: $text-primary;
  }
}

.mono {
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
}

.num {
  color: $text-secondary;
}

.count-toggle {
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid $border-color;
  background: $bg-input;
  color: $text-secondary;
  font-size: $font-size-xs;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast, border-color $transition-fast;

  &:hover {
    background: $bg-hover;
    color: $primary-color;
    border-color: $primary-color;
  }
}

.efforts-mask {
  position: fixed;
  inset: 0;
  z-index: 100;
}

.efforts-pop {
  position: fixed;
  z-index: 101;
  max-width: 320px;
  padding: $spacing-sm $spacing-md;
  background: $bg-panel;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  box-shadow: $shadow-md;

  .ep-id {
    font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
    font-size: $font-size-xs;
    color: $text-tertiary;
    margin-bottom: 6px;
  }

  .ep-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
}

.chip {
  display: inline-block;
  padding: 1px 8px;
  margin-right: 4px;
  border-radius: 999px;
  background: $bg-hover;
  color: $text-secondary;
  font-size: $font-size-xs;

  &.dim {
    color: $text-tertiary;
  }
}

.muted {
  color: $text-tertiary;
}

.mark {
  font-weight: 600;

  &.ok {
    color: #34d399;
  }

  &.bad {
    color: #f87171;
  }
}

.cat-empty {
  padding: 16px;
  text-align: center;
  color: $text-tertiary;
  font-size: $font-size-sm;
}

.console-sec {
  flex-shrink: 0;
  margin-top: $spacing-md;
  border-top: 1px solid $border-color;
  padding-top: $spacing-sm;
}

.sec-toggle {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 4px 0;
  border: none;
  background: none;
  font-size: $font-size-sm;
  color: $text-secondary;
  cursor: pointer;
  transition: color $transition-fast;

  &:hover {
    color: $primary-color;
  }

  .chevron {
    width: 14px;
    height: 14px;
    transition: transform $transition-fast;

    &.open {
      transform: rotate(90deg);
    }
  }
}

.console-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: $spacing-xs $spacing-md;
  margin-top: $spacing-sm;
}

.console-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-sm;
  padding: 7px 10px;
  border-radius: $radius-sm;
  border: 1px solid $border-color;
  background: $bg-input;
  font-size: $font-size-sm;
  color: $text-secondary;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast, border-color $transition-fast;

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .link-icon {
    width: 13px;
    height: 13px;
    flex-shrink: 0;
    color: $text-tertiary;
  }

  &:hover {
    background: $bg-hover;
    color: $primary-color;

    .link-icon {
      color: $primary-color;
    }
  }
}
</style>
