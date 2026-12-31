<script setup lang="ts">
import { computed, ref } from 'vue'
import { useOutsideClose } from '@/composables/outsideClose'
import { t } from '@/i18n'
import type { EffortCapability } from '@/api/modelPreset'

/**
 * 会话级模型切换（消息页输入区）：触发行显示当前生效模型，点开向上弹出
 * 预设内模型列表——点选即切换（落库、下回合生效），选中行带 ✓，预设默认行带「默认」标记；
 * 列表下方一行【推理强度：X ›】点开并排弹出第二级子菜单（档位点选，空=跟随预设），同样落库下回合生效。
 * capability 为后端能力目录查询结果（可空，查询失败/加载中=无灰显）：
 * 未识别模型与不支持推理的模型降弱色并给悬浮提示；不支持的档位同样降弱（仍可点，服务端夹紧兜底）。
 */
const props = defineProps<{
  /** 可选模型列表（智能体预设的模型列表） */
  models: string[]
  /** 当前智能体绑定的运营商名称（弹层列表顶部展示） */
  presetName?: string
  /** 预设默认模型（列表内标记「默认」；也是未点选时的生效值） */
  defaultModel: string
  /** 当前生效模型：会话点选项（在列表内）或预设默认 */
  current: string
  /** 预设档位（默认行描述里展示跟随目标） */
  presetEffort?: string
  /** 当前生效档位：会话点选项（low/medium/high）或空=跟随预设 */
  currentEffort?: string
  /** 当前生效模型的推理能力（后端目录查询，null=未知不灰显） */
  capability?: EffortCapability | null
  /** 回复进行中禁切（回合末整行保存会回写回合初快照，中途切换会被覆盖） */
  disabled?: boolean
}>()

const emit = defineEmits<{ select: [model: string]; pickEffort: [effort: string] }>()

const providerTitle = computed(() => props.presetName ?? '')

const rootEl = ref<HTMLElement | undefined>(undefined)
const open = ref(false)
// 弹层对齐方向：触发行靠窗口右缘时改为右对齐展开，避免 300px 弹层溢出窗口
const alignRight = ref(false)
// 二级子菜单：点「推理强度：X ›」并排弹出档位子菜单；side 按主弹层右缘剩余空间决定弹出方向
const effortOpen = ref(false)
const effortSide = ref<'right' | 'left'>('right')

useOutsideClose(rootEl, () => {
  open.value = false
  effortOpen.value = false
})

// 触发行文案：超长模型 ID 截中段，悬浮 title 给全名
const currentText = computed(() => (props.current.length > 28 ? props.current.slice(0, 26) + '…' : props.current))

/** 推理强度档位行：默认行描述动态展示跟随目标（预设档位），五档固定描述；
 * 能力查询命中时按模型事实降弱——未识别/不支持推理整列提示，档位不支持逐行降弱（悬浮说明、仍可点选） */
const effortRows = computed(() => {
  const presetLabel = props.presetEffort
    ? t('chat.effortDefaultPreset', { level: props.presetEffort })
    : t('chat.effortDefaultNone')
  const rows = [
    { value: '', label: t('chat.effortDefault'), desc: presetLabel },
    { value: 'low', label: t('chat.effortLow'), desc: t('chat.effortLowDesc') },
    { value: 'medium', label: t('chat.effortMedium'), desc: t('chat.effortMediumDesc') },
    { value: 'high', label: t('chat.effortHigh'), desc: t('chat.effortHighDesc') },
    { value: 'xhigh', label: t('chat.effortXhigh'), desc: t('chat.effortXhighDesc') },
    { value: 'max', label: t('chat.effortMax'), desc: t('chat.effortMaxDesc') },
  ]
  const cap = props.capability
  if (!cap) return rows.map((r) => ({ ...r, muted: false, title: r.desc }))
  const unknown = !cap.recognized
  const noReasoning = cap.recognized && !cap.reasoning
  const levels = cap.levels ?? []
  const clamps = cap.recognized && cap.reasoning && levels.length > 0
  return rows.map((r) => {
    if (unknown) return { ...r, muted: r.value !== '', title: t('chat.effortUnknownModel') }
    if (noReasoning) return { ...r, muted: r.value !== '', title: t('chat.effortNoReasoning') }
    if (clamps && r.value !== '' && !levels.includes(r.value)) {
      return { ...r, muted: true, title: t('chat.effortClampNote') }
    }
    return { ...r, muted: false, title: r.desc }
  })
})

/** 触发行悬浮提示：能力查询识别出「模型不可识别/不支持推理」时在入口先行提示 */
const effortTriggerTip = computed(() => {
  const cap = props.capability
  if (!cap) return ''
  if (!cap.recognized) return t('chat.effortUnknownModel')
  if (!cap.reasoning) return t('chat.effortNoReasoning')
  return ''
})

/** 触发行短文案：显示实际生效档位——会话点选优先，未点选显示预设档位，两处都未设才是「默认」 */
const effortShort = computed(() => {
  const effective = props.currentEffort || props.presetEffort || ''
  const m: Record<string, string> = {
    low: t('chat.effortLevelLow'),
    medium: t('chat.effortLevelMedium'),
    high: t('chat.effortLevelHigh'),
    xhigh: t('chat.effortLevelXhigh'),
    max: t('chat.effortLevelMax'),
  }
  return m[effective] ?? t('chat.effortLevelDefault')
})

function toggle() {
  if (open.value) {
    open.value = false
    return
  }
  const rect = rootEl.value?.getBoundingClientRect()
  alignRight.value = !!rect && window.innerWidth - rect.left < 340
  effortOpen.value = false
  open.value = true
}

/** 二级子菜单弹出方向：主弹层右缘放不下 258px 子菜单时改向左侧弹出 */
function toggleEffort() {
  if (effortOpen.value) {
    effortOpen.value = false
    return
  }
  const pop = rootEl.value?.querySelector('.model-pop')
  const rect = pop?.getBoundingClientRect()
  if (rect) {
    effortSide.value = window.innerWidth - rect.right >= 258 ? 'right' : 'left'
  }
  effortOpen.value = true
}

function pick(model: string) {
  if (model === props.current) {
    open.value = false
    effortOpen.value = false
    return
  }
  open.value = false
  effortOpen.value = false
  emit('select', model)
}

function pickEffort(effort: string) {
  if (effort === (props.currentEffort ?? '')) {
    open.value = false
    effortOpen.value = false
    return
  }
  open.value = false
  effortOpen.value = false
  emit('pickEffort', effort)
}
</script>

<template>
  <div ref="rootEl" class="model-switcher">
    <button
      type="button"
      class="switch-chip"
      :class="{ open }"
      :disabled="disabled"
      :title="disabled ? t('chat.modelSwitchBusy') : t('chat.modelSwitchTip')"
      @click="toggle"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7z" />
        <path d="M9.6 12l1.8 1.8 3.4-3.6" />
      </svg>
      <span class="chip-text">{{ currentText }}</span>
      <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>

    <div v-if="open" class="model-pop" :class="{ right: alignRight }">
      <div class="pop-list">
        <div v-if="providerTitle" class="pop-provider">{{ providerTitle }}</div>
        <button
          v-for="m in models"
          :key="m"
          type="button"
          class="model-row"
          :class="{ on: m === current }"
          :title="m"
          @click="pick(m)"
        >
          <span class="row-main">
            <span class="model-name">{{ m }}</span>
            <span v-if="m === defaultModel" class="default-tag">{{ t('presetForm.modelDefault') }}</span>
          </span>
          <svg v-if="m === current" class="check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </button>

        <div class="pop-divider"></div>
        <button type="button" class="model-row effort-trigger" :title="effortTriggerTip" @click="toggleEffort">
          <span class="row-main">
            <span class="model-name">{{ t('chat.effortSection') }}：{{ effortShort }}</span>
          </span>
          <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </div>

      <!-- 第二级子菜单：并排弹出（主弹层贴右缘时改向左侧），点外部随主弹层一并关闭 -->
      <div v-if="effortOpen" class="effort-pop" :class="effortSide">
        <button
          v-for="e in effortRows"
          :key="e.value"
          type="button"
          class="model-row effort-row"
          :class="{ on: e.value === (currentEffort ?? ''), muted: e.muted }"
          :title="e.title"
          @click="pickEffort(e.value)"
        >
          <span class="row-main">
            <span class="effort-name">{{ e.label }}</span>
            <span class="effort-desc">{{ e.desc }}</span>
          </span>
          <svg v-if="e.value === (currentEffort ?? '')" class="check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.model-switcher {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  min-width: 0;
}

// 触发行：小盾形图标 + 当前模型 ID + 展开箭头；disabled 时整体降透明度
.switch-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 220px;
  padding: 2px 7px;
  border: none;
  border-radius: 999px;
  background: none;
  color: $text-tertiary;
  font-size: $font-size-xs;
  line-height: 1.5;
  cursor: pointer;
  transition: color $transition-fast, background $transition-fast;

  svg {
    width: 13px;
    height: 13px;
    flex-shrink: 0;
  }

  .chev {
    width: 11px;
    height: 11px;
    transition: transform $transition-fast;
  }

  &:hover:not(:disabled) {
    color: $text-secondary;
    background: $bg-input;
  }

  &.open {
    color: $primary-color;
    background: $bg-input;

    .chev {
      transform: rotate(180deg);
    }
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .chip-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

// 模型列表：输入区向上弹出（同上下文明细面板的方向与浮层规格）；贴右缘时改右对齐。
// 滚动收在 .pop-list 内层，外层 overflow 保持可见——二级子菜单要伸出主弹层之外
.model-pop {
  position: absolute;
  left: 0;
  bottom: calc(100% + 8px);
  z-index: 90;
  width: 300px;
  padding: 5px;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  background: $bg-panel;
  box-shadow: $shadow-md;
  cursor: default;

  &.right {
    left: auto;
    right: 0;
  }
}

.pop-list {
  max-height: 340px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pop-provider {
  padding: 4px 8px 2px;
  font-size: $font-size-xs;
  color: $text-tertiary;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

// 模型列表与推理强度入口的分隔
.pop-divider {
  height: 1px;
  margin: 4px 6px;
  background: $border-color;
}

.effort-trigger {
  .chev {
    flex-shrink: 0;
    width: 12px;
    height: 12px;
    color: $text-tertiary;
  }
}

// 二级子菜单：与主弹层并排弹出、底边对齐触发行所在的主弹层底部；方向由弹出时实测空间决定
.effort-pop {
  position: absolute;
  bottom: 0;
  z-index: 95;
  width: 250px;
  max-height: 260px;
  overflow-y: auto;
  padding: 5px;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  background: $bg-panel;
  box-shadow: $shadow-md;
  display: flex;
  flex-direction: column;
  gap: 2px;

  &.right {
    left: calc(100% + 8px);
  }

  &.left {
    right: calc(100% + 8px);
    left: auto;
  }
}

.model-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  width: 100%;
  padding: 6px $spacing-sm;
  border: none;
  border-radius: $radius-sm;
  background: none;
  text-align: left;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover {
    background: $bg-hover;
  }

  &.on {
    background: $primary-light;
  }

  .row-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: $spacing-sm;
  }

  .model-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: $font-size-sm;
    color: $text-primary;
  }

  .default-tag {
    flex-shrink: 0;
    font-size: $font-size-xs;
    line-height: 1;
    padding: 3px 7px;
    border-radius: $radius-sm;
    color: $text-tertiary;
    background: $bg-input;
  }

  .check {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    color: $primary-color;
  }
}

// 推理强度行：档位名 + 一句描述（两行并排，主名优先、描述弱化截断）；muted=能力目录判定的不支持档位/不支持推理
.effort-row {
  .effort-name {
    flex-shrink: 0;
    font-size: $font-size-sm;
    color: $text-primary;
  }

  .effort-desc {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: $font-size-xs;
    color: $text-tertiary;
  }

  &.muted {
    .effort-name {
      color: $text-tertiary;
    }
  }
}
</style>
