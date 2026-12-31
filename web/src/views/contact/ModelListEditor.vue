<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { t } from '@/i18n'

const props = defineProps<{ models: string[]; defaultModel?: string }>()
const emit = defineEmits<{ (e: 'update:models', v: string[]): void; (e: 'select', v: string): void }>()

const dragIndex = ref(-1)
// 行内输入态：addMode 为列表末尾的新增行；editIndex 为被编辑的既有行下标；两者互斥，同一时刻至多一个
const addMode = ref(false)
const editIndex = ref(-1)
const draft = ref('')
const inputEl = ref<HTMLInputElement | null>(null)

const inputActive = computed(() => addMode.value || editIndex.value >= 0)

/** ✓ 可用：非空且不与列表其他项重复（编辑行自身除外） */
const draftOk = computed(() => {
  const v = draft.value.trim()
  if (!v) return false
  return !props.models.some((m, i) => (editIndex.value >= 0 && i === editIndex.value ? false : m === v))
})

function setInputEl(el: unknown) {
  inputEl.value = (el as HTMLInputElement | null) ?? null
}

function focusInput() {
  nextTick(() => {
    inputEl.value?.focus()
    // 列表过长时新增行可能在滚动区外，顺带滚入视野
    inputEl.value?.scrollIntoView({ block: 'nearest' })
  })
}

/** 手动添加：列表末尾出现输入行（外部按钮经 defineExpose 调用） */
function startAdd() {
  if (addMode.value) {
    focusInput()
    return
  }
  editIndex.value = -1
  addMode.value = true
  draft.value = ''
  focusInput()
}

function startEdit(index: number) {
  addMode.value = false
  editIndex.value = index
  draft.value = props.models[index]
  focusInput()
}

function confirmInput() {
  if (!draftOk.value) return
  const v = draft.value.trim()
  if (addMode.value) {
    emit('update:models', [...props.models, v])
  } else {
    const i = editIndex.value
    const wasDefault = props.defaultModel === props.models[i]
    emit('update:models', props.models.map((m, idx) => (idx === i ? v : m)))
    // 编辑的是默认模型本身：默认跟着新 ID 走（父组件归一 watch 先回落，此处再指回新 ID）
    if (wasDefault) emit('select', v)
  }
  cancelInput()
}

function cancelInput() {
  addMode.value = false
  editIndex.value = -1
  draft.value = ''
}

function removeAt(index: number) {
  emit('update:models', props.models.filter((_, i) => i !== index))
}

function onRowClick(m: string) {
  // 输入态下不响应点选默认，避免误触
  if (inputActive.value) return
  emit('select', m)
}

function onDragStart(index: number, e: DragEvent) {
  // 输入态下禁拖：行序变化会让 editIndex 错位
  if (inputActive.value) return
  dragIndex.value = index
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
  }
}

function onDragOver(index: number, e: DragEvent) {
  if (inputActive.value) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  const from = dragIndex.value
  if (from < 0 || from === index) return
  const next = [...props.models]
  const [moved] = next.splice(from, 1)
  next.splice(index, 0, moved)
  dragIndex.value = index
  emit('update:models', next)
}

function onDragEnd() {
  dragIndex.value = -1
}

defineExpose({ startAdd })
</script>

<template>
  <div class="model-list">
    <div class="rows">
      <template v-for="(m, i) in models" :key="m">
        <!-- 编辑态行：输入框 + 确认/取消 -->
        <div v-if="i === editIndex" class="model-row editing">
          <span class="drag-handle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01" />
            </svg>
          </span>
          <input
            :ref="setInputEl"
            v-model="draft"
            class="row-input"
            :placeholder="t('presetForm.modelAddPh')"
            @keydown.enter.prevent="confirmInput"
            @keydown.esc.prevent="cancelInput"
          />
          <button type="button" class="row-btn ok" :title="t('presetForm.modelOkTitle')" :disabled="!draftOk" @click="confirmInput">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 6L9 17l-5-5" />
            </svg>
          </button>
          <button type="button" class="row-btn" :title="t('presetForm.modelCancelTitle')" @click="cancelInput">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <!-- 常规行：拖拽排序 + 点选默认 + 编辑/删除 -->
        <div
          v-else
          class="model-row"
          :class="{ dragging: dragIndex === i, default: m === defaultModel }"
          :title="t('presetForm.modelSetDefaultTitle')"
          :draggable="!inputActive"
          @dragstart="onDragStart(i, $event)"
          @dragover="onDragOver(i, $event)"
          @dragend="onDragEnd"
          @drop.prevent
          @click="onRowClick(m)"
        >
          <span class="drag-handle" :title="t('presetForm.modelDragTitle')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01" />
            </svg>
          </span>
          <span class="model-id" :title="m">{{ m }}</span>
          <span v-if="m === defaultModel" class="default-badge">{{ t('presetForm.modelDefault') }}</span>
          <button type="button" class="row-btn" :title="t('presetForm.modelEditTitle')" @click.stop="startEdit(i)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
            </svg>
          </button>
          <button type="button" class="row-btn danger" :title="t('presetForm.modelDeleteTitle')" @click.stop="removeAt(i)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </template>

      <!-- 新增态行：列表末尾的输入框 + 确认/取消 -->
      <div v-if="addMode" class="model-row editing">
        <span class="drag-handle">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01" />
          </svg>
        </span>
        <input
          :ref="setInputEl"
          v-model="draft"
          class="row-input"
          :placeholder="t('presetForm.modelAddPh')"
          @keydown.enter.prevent="confirmInput"
          @keydown.esc.prevent="cancelInput"
        />
        <button type="button" class="row-btn ok" :title="t('presetForm.modelOkTitle')" :disabled="!draftOk" @click="confirmInput">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </button>
        <button type="button" class="row-btn" :title="t('presetForm.modelCancelTitle')" @click="cancelInput">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.model-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

// 列表过长时内部滚动（一页最多显示 5 行：每行 34px = 行内 22px 按钮 + 上下 6px 内边距），不把表单其余字段挤走
.rows {
  max-height: 170px;
  overflow-y: auto;
}

.model-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 6px $spacing-sm;
  border-radius: $radius-sm;
  background: $bg-input;
  cursor: grab;
  user-select: none;

  &:hover {
    background: $bg-hover;

    .row-btn {
      opacity: 1;
    }
  }

  &.dragging {
    opacity: 0.5;
  }

  &.default {
    box-shadow: inset 0 0 0 1px rgba(var(--c-primary-rgb), 0.45);
  }

  // 输入态行：按钮常显、不再做拖拽手势
  &.editing {
    cursor: default;
    box-shadow: inset 0 0 0 1px rgba(var(--c-primary-rgb), 0.45);

    .row-btn {
      opacity: 1;
    }
  }
}

.drag-handle {
  display: flex;
  align-items: center;
  color: $text-tertiary;
  flex-shrink: 0;

  svg {
    width: 14px;
    height: 14px;
  }
}

.model-id {
  flex: 1;
  min-width: 0;
  font-size: $font-size-sm;
  line-height: 20px;
  color: $text-primary;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.row-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  outline: none;
  color: $text-primary;
  font-size: $font-size-sm;
  line-height: 20px;

  &::placeholder {
    color: $text-tertiary;
  }
}

.default-badge {
  flex-shrink: 0;
  font-size: $font-size-xs;
  line-height: 1;
  padding: 3px 7px;
  border-radius: $radius-sm;
  color: $primary-color;
  background: rgba(var(--c-primary-rgb), 0.12);
}

.row-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border-radius: $radius-sm;
  color: $text-tertiary;
  opacity: 0;
  transition: opacity $transition-fast, color $transition-fast;

  svg {
    width: 13px;
    height: 13px;
  }

  &:hover:not(:disabled) {
    color: $primary-color;
  }

  &.danger:hover:not(:disabled) {
    color: #fa5151;
  }

  &.ok:not(:disabled) {
    color: $primary-color;
  }

  &:disabled {
    color: $text-tertiary;
    opacity: 0.5;
    cursor: not-allowed;
  }
}
</style>
