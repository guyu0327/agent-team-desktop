<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ModelPreset } from '@/types'
import { useOutsideClose } from '@/composables/outsideClose'
import { t } from '@/i18n'

/**
 * 模型树形下拉选择：单个下拉面板内以树结构展示一级（运营商/预设）与二级（模型）选项。
 * 一级点击展开/收起，二级点击完成选择并收起；回填文案为「一级 - 二级」。
 */
const props = withDefaults(
  defineProps<{
    /** 可选预设（调用方已按协议过滤） */
    presets: ModelPreset[]
    presetId: string
    modelName?: string
    /** 允许选择空（自动）：面板顶部多一个「自动」行 */
    allowEmpty?: boolean
    emptyLabel?: string
    /** 未选择时触发行占位文案 */
    placeholder?: string
    disabled?: boolean
    title?: string
  }>(),
  { modelName: '', allowEmpty: false, emptyLabel: '', placeholder: '', disabled: false, title: '' },
)

const emit = defineEmits<{
  'update:presetId': [value: string]
  'update:modelName': [value: string]
  change: [value: { presetId: string; modelName: string }]
}>()

const rootEl = ref<HTMLElement | undefined>(undefined)
const open = ref(false)
/** 展开的一级预设 ID 集合 */
const expanded = ref<Set<string>>(new Set())

function presetLabel(p: ModelPreset) {
  return p.remark ? `${p.name}（${p.remark}）` : p.name
}

function defaultModelOf(p: ModelPreset) {
  return p.defaultModel && p.models.includes(p.defaultModel) ? p.defaultModel : (p.models[0] ?? '')
}

const selectedPreset = computed(() => props.presets.find((p) => p.id === props.presetId))

/** 当前生效的二级模型：点选值在列表内用点选值，否则回落预设默认 */
const effectiveModel = computed(() => {
  const p = selectedPreset.value
  if (!p) return ''
  return props.modelName && p.models.includes(props.modelName) ? props.modelName : defaultModelOf(p)
})

const triggerText = computed(() => {
  if (!selectedPreset.value) {
    return props.allowEmpty ? (props.emptyLabel || '') : (props.placeholder || '')
  }
  const m = effectiveModel.value
  return m ? `${presetLabel(selectedPreset.value)} - ${m}` : presetLabel(selectedPreset.value)
})

const hasValue = computed(() => !!selectedPreset.value)

function toggleOpen() {
  if (props.disabled) return
  if (open.value) {
    open.value = false
    return
  }
  // 打开时自动展开当前选中的一级，便于直接看到当前模型
  expanded.value = new Set(props.presetId ? [props.presetId] : [])
  open.value = true
}

function toggleExpand(presetId: string) {
  const next = new Set(expanded.value)
  if (next.has(presetId)) next.delete(presetId)
  else next.add(presetId)
  expanded.value = next
}

function pickModel(preset: ModelPreset, model: string) {
  open.value = false
  emit('update:presetId', preset.id)
  emit('update:modelName', model)
  emit('change', { presetId: preset.id, modelName: model })
}

function pickEmpty() {
  open.value = false
  emit('update:presetId', '')
  emit('update:modelName', '')
  emit('change', { presetId: '', modelName: '' })
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) {
    e.stopPropagation()
    open.value = false
  }
}

useOutsideClose(rootEl, () => {
  open.value = false
})

// 预设被删除或列表变化时，若展开集合里有不存在的 ID 则清理
watch(
  () => props.presets,
  (list) => {
    const ids = new Set(list.map((p) => p.id))
    const next = new Set([...expanded.value].filter((id) => ids.has(id)))
    if (next.size !== expanded.value.size) expanded.value = next
  },
)
</script>

<template>
  <div ref="rootEl" class="tree-select" :class="{ open, disabled }" @keydown="onKeydown">
    <button
      type="button"
      class="input tree-trigger"
      :class="{ placeholder: !hasValue }"
      :disabled="disabled"
      :title="title || triggerText"
      @click="toggleOpen"
    >
      <span class="tree-trigger-text">{{ triggerText }}</span>
      <svg class="tree-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>

    <div v-if="open" class="tree-panel">
      <button
        v-if="allowEmpty"
        type="button"
        class="tree-row lv1 empty-row"
        :class="{ selected: !hasValue }"
        @click="pickEmpty"
      >
        <span class="tree-row-main">{{ emptyLabel }}</span>
        <svg v-if="!hasValue" class="tree-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 6L9 17l-5-5" />
        </svg>
      </button>

      <template v-for="p in presets" :key="p.id">
        <button
          type="button"
          class="tree-row lv1"
          :class="{ expanded: expanded.has(p.id) }"
          @click="toggleExpand(p.id)"
        >
          <svg class="tree-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 6l6 6-6 6" />
          </svg>
          <span class="tree-row-main">{{ presetLabel(p) }}</span>
        </button>

        <div v-if="expanded.has(p.id)" class="tree-children">
          <button
            v-for="m in p.models"
            :key="m"
            type="button"
            class="tree-row lv2"
            :class="{ selected: p.id === presetId && m === effectiveModel }"
            :title="m"
            @click="pickModel(p, m)"
          >
            <span class="tree-row-main">{{ m }}</span>
            <span v-if="m === defaultModelOf(p)" class="tree-default">{{ t('presetForm.modelDefault') }}</span>
            <svg v-if="p.id === presetId && m === effectiveModel" class="tree-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 6L9 17l-5-5" />
            </svg>
          </button>
          <div v-if="p.models.length === 0" class="tree-empty">—</div>
        </div>
      </template>

      <div v-if="presets.length === 0" class="tree-empty">{{ placeholder }}</div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.tree-select {
  position: relative;
  width: 100%;
  flex: 1 1 auto;
  min-width: 0;
}

// 与各表单 .input 同款外观（组件为 scoped，父页面 scoped 的 .input 无法穿透进来）
.tree-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-sm;
  width: 100%;
  padding: 9px $spacing-md;
  border: none;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-base;
  font-family: inherit;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
  outline: none;

  &:focus-visible {
    outline: 1px solid $primary-color;
  }

  &.placeholder .tree-trigger-text {
    color: $text-tertiary;
  }

  &:disabled {
    color: $text-tertiary;
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.tree-trigger-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-chev {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  color: $text-tertiary;
  transition: transform $transition-fast;
}

.tree-select.open .tree-chev {
  transform: rotate(180deg);
}

.tree-panel {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  z-index: 60;
  max-height: 320px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  background: $bg-panel;
  box-shadow: $shadow-md;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.tree-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 7px 8px;
  border: none;
  border-radius: $radius-sm;
  background: transparent;
  color: $text-primary;
  font-size: $font-size-sm;
  text-align: left;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover {
    background: $bg-hover;
  }

  &.selected {
    color: $primary-color;
  }
}

.tree-row-main {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-arrow {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  color: $text-tertiary;
  transition: transform $transition-fast;
}

.tree-row.lv1.expanded .tree-arrow {
  transform: rotate(90deg);
}

.tree-check {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  color: $primary-color;
}

.tree-children {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding-left: 16px;
  margin-bottom: 2px;
}

.tree-row.lv2 {
  padding: 6px 8px;
  color: $text-secondary;

  &.selected {
    color: $primary-color;
  }
}

.tree-default {
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-tertiary;
  font-size: $font-size-xs;
}

.tree-empty {
  padding: 8px;
  color: $text-tertiary;
  font-size: $font-size-xs;
  text-align: center;
}
</style>
