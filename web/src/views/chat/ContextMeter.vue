<script setup lang="ts">
import { computed, ref } from 'vue'
import { useOutsideClose } from '@/composables/outsideClose'
import { t } from '@/i18n'

/**
 * 上下文用量指示：小圆片显示占预算百分比，点击弹出明细面板
 * （进度条 + 系统提示词/工具定义/对话消息三段分项）；面板里点预算值跳设置。
 */
const props = withDefaults(
  defineProps<{
    data:
      | { chars: number; budget: number; sys?: number; tools?: number; msgs?: number; real?: boolean }
      | undefined
    /** 弹窗展开方向：up=向上（输入区底部），down=向下（页头） */
    direction?: 'up' | 'down'
  }>(),
  { direction: 'up' },
)

const emit = defineEmits<{ openSettings: [] }>()

const rootEl = ref<HTMLElement | undefined>(undefined)
const open = ref(false)

useOutsideClose(rootEl, () => {
  open.value = false
})

const percent = computed(() =>
  props.data && props.data.budget > 0 ? Math.round((props.data.chars * 100) / props.data.budget) : 0,
)
const warn = computed(() => !!props.data && props.data.chars > props.data.budget * 0.9)
/** real=true 总量为 provider 实测 token：数字去掉 ~ 前缀显示精确值，悬浮提示注明口径 */
const measured = computed(() => !!props.data?.real)

function fmtK(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n)
}

const rows = computed(() => [
  { key: 'sys', label: t('chat.ctxRowSys'), value: props.data?.sys ?? 0 },
  { key: 'tools', label: t('chat.ctxRowTools'), value: props.data?.tools ?? 0 },
  { key: 'msgs', label: t('chat.ctxRowMsgs'), value: props.data?.msgs ?? 0 },
])

/** 分段条：每段宽度=该分项占预算的比例（段色与下方图例一致；段间 2px 表面缝） */
function segWidth(value: number): number {
  if (!props.data || props.data.budget <= 0 || value <= 0) return 0
  return Math.min((value * 100) / props.data.budget, 100)
}

/** 分段悬浮提示里「占总用量」的百分比 */
function segShare(value: number): number {
  const chars = props.data?.chars ?? 0
  return chars > 0 ? Math.round((value * 100) / chars) : 0
}

// 环形进度：周长按半径 7 计算，偏移量随百分比收缩
const RING_R = 7
const RING_C = 2 * Math.PI * RING_R
const ringOffset = computed(() => {
  const p = Math.min(Math.max(percent.value, 0), 100)
  return RING_C * (1 - p / 100)
})
</script>

<template>
  <div ref="rootEl" class="ctx-meter">
    <button
      type="button"
      class="ctx-chip"
      :class="{ warn, open }"
      :title="measured ? t('chat.ctxMeterTipMeasured') : t('chat.ctxMeterTip')"
      v-if="data"
      @click="open = !open"
    >
      <svg class="ctx-ring" viewBox="0 0 20 20">
        <circle class="ctx-ring-track" cx="10" cy="10" :r="RING_R" />
        <circle
          class="ctx-ring-fill"
          :class="{ warn }"
          cx="10"
          cy="10"
          :r="RING_R"
          :stroke-dasharray="RING_C"
          :stroke-dashoffset="ringOffset"
        />
      </svg>
      <span class="ctx-chip-text">{{ percent }}%</span>
    </button>

    <div v-if="open && data" class="ctx-pop" :class="[direction]">
      <div class="pop-head">
        <span class="pop-used">{{ t('chat.ctxPopUsed', { n: percent }) }}</span>
        <span class="pop-max">
          {{ measured ? '' : '~' }}{{ fmtK(data.chars) }} /
          <span
            class="pop-budget"
            role="button"
            :title="t('chat.ctxMaxTip')"
            @click="emit('openSettings')"
          >{{ fmtK(data.budget) }}</span>
        </span>
      </div>
      <div class="pop-bar">
        <div
          v-for="row in rows"
          v-show="row.value > 0"
          :key="row.key"
          class="pop-seg"
          :class="row.key"
          :style="{ width: segWidth(row.value) + '%' }"
          :title="`${row.label} ${measured ? '' : '~'}${fmtK(row.value)} · ${segShare(row.value)}%`"
        />
      </div>
      <div class="pop-rows">
        <div v-for="row in rows" :key="row.key" class="pop-row">
          <span class="pop-dot" :class="row.key" />
          <span class="pop-label">{{ row.label }}</span>
          <span class="pop-value">{{ measured ? '' : '~' }}{{ fmtK(row.value) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.ctx-meter {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
}

// 圆片：环形进度 + 百分比文字；超 90% 环与文字变警示色
.ctx-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 6px 2px 2px;
  border: none;
  border-radius: 999px;
  background: none;
  color: $text-tertiary;
  font-size: $font-size-xs;
  line-height: 1.2;
  cursor: pointer;
  transition: color $transition-fast, background $transition-fast;

  &:hover {
    color: $text-secondary;
    background: $bg-input;
  }

  &.open {
    color: $primary-color;
  }

  &.warn,
  &.warn:hover {
    color: #fa8a51;
  }

  .ctx-ring {
    width: 16px;
    height: 16px;
    transform: rotate(-90deg);

    .ctx-ring-track {
      fill: none;
      stroke: $border-color;
      stroke-width: 2.6;
    }

    .ctx-ring-fill {
      fill: none;
      stroke: $primary-color;
      stroke-width: 2.6;
      stroke-linecap: round;
      transition: stroke-dashoffset $transition-fast;

      &.warn {
        stroke: #fa8a51;
      }
    }
  }
}

// 明细面板：圆片上方（输入区）或下方（页头）弹出
.ctx-pop {
  position: absolute;
  left: 0;
  z-index: 90;
  width: 250px;
  padding: $spacing-md;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  background: $bg-panel;
  box-shadow: $shadow-md;
  cursor: default;

  &.up {
    bottom: calc(100% + 8px);
  }

  &.down {
    top: calc(100% + 8px);
  }
}

.pop-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: $spacing-sm;
  margin-bottom: $spacing-sm;
}

.pop-used {
  font-size: $font-size-xs;
  font-weight: 600;
  color: $text-primary;
  white-space: nowrap;
}

.pop-max {
  font-size: $font-size-xs;
  color: $text-tertiary;
  white-space: nowrap;

  .pop-budget {
    color: $primary-color;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }
}

// 用量条：按三段分项着色的分段比例条（宽=各分项占预算比例，段间 2px 表面缝分隔），
// 轨道余量即剩余预算；段色跟随分项实体不随警戒变脸——超预算提示由头部文字与圆片承担。
// 三色经校验：深色面板上色觉障碍可分（ΔE 21.2）、正常视觉高分离（ΔE 25.1）、对比度均 ≥3:1
.pop-bar {
  display: flex;
  gap: 2px;
  height: 4px;
  border-radius: 2px;
  background: $bg-input;
  overflow: hidden;
  margin-bottom: $spacing-md;

  .pop-seg {
    height: 100%;
    transition: width $transition-fast;

    &.sys {
      background: #c3924e;
    }

    &.tools {
      background: #6f8dff;
    }

    &.msgs {
      background: #24b582;
    }
  }
}

.pop-rows {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.pop-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  font-size: $font-size-xs;
  color: $text-secondary;

  .pop-dot {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    flex-shrink: 0;

    &.sys {
      background: #c3924e;
    }

    &.tools {
      background: #6f8dff;
    }

    &.msgs {
      background: #24b582;
    }
  }

  .pop-label {
    flex: 1;
    min-width: 0;
  }

  .pop-value {
    color: $text-tertiary;
    font-family: var(--font-mono, monospace);
  }
}
</style>
