<script setup lang="ts">
import { computed, ref } from 'vue'
import { t } from '@/i18n'

const props = defineProps<{ models: string[]; existing: string[] }>()
const emit = defineEmits<{ close: []; confirm: [selected: string[]] }>()

const search = ref('')
const selected = ref<Set<string>>(new Set())

const existingSet = computed(() => new Set(props.existing))

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return props.models
  return props.models.filter((m) => m.toLowerCase().includes(q))
})

// 可挑选的 = 当前过滤结果里尚未加入列表的；已在列表中的项禁选并标注
const selectable = computed(() => filtered.value.filter((m) => !existingSet.value.has(m)))

const allPicked = computed(
  () => selectable.value.length > 0 && selectable.value.every((m) => selected.value.has(m)),
)

function toggle(id: string) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

// 全选/全不选只作用于当前搜索过滤后的可选项
function toggleAll() {
  const next = new Set(selected.value)
  if (allPicked.value) {
    for (const m of selectable.value) next.delete(m)
  } else {
    for (const m of selectable.value) next.add(m)
  }
  selected.value = next
}

function confirm() {
  if (selected.value.size === 0) return
  // 按拉取列表的原顺序输出已选项，加入表单列表尾部
  emit('confirm', props.models.filter((m) => selected.value.has(m)))
}
</script>

<template>
  <div class="dialog-overlay" @click.self="emit('close')">
    <div class="dialog">
      <h3 class="title">{{ t('presetForm.pickTitle') }}</h3>

      <input
        v-model="search"
        class="input search"
        :placeholder="t('presetForm.pickSearchPh')"
      />

      <div class="toolbar">
        <button type="button" class="link-btn" @click="toggleAll">
          {{ allPicked ? t('presetForm.pickNone') : t('presetForm.pickAll') }}
        </button>
        <span class="count">{{ t('presetForm.pickSelected', { n: selected.size, m: props.models.length }) }}</span>
      </div>

      <div class="model-pick-list">
        <label
          v-for="m in filtered"
          :key="m"
          class="pick-row"
          :class="{ checked: selected.has(m), disabled: existingSet.has(m) }"
        >
          <input
            type="checkbox"
            :checked="selected.has(m)"
            :disabled="existingSet.has(m)"
            @change="toggle(m)"
          />
          <span class="mid">{{ m }}</span>
          <span v-if="existingSet.has(m)" class="added-chip">{{ t('presetForm.pickAdded') }}</span>
        </label>
        <!-- 空态与搜索无结果分开：一个模型都没有 vs 搜索不到 -->
        <p v-if="props.models.length === 0" class="empty">{{ t('models.empty') }}</p>
        <p v-else-if="filtered.length === 0" class="empty">{{ t('models.emptySearch') }}</p>
      </div>

      <div class="actions">
        <button class="btn" @click="emit('close')">{{ t('common.cancel') }}</button>
        <button class="btn primary" :disabled="selected.size === 0" @click="confirm">
          {{ t('presetForm.pickConfirm', { n: selected.size }) }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 200;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
}

.dialog {
  width: 460px;
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  background: $bg-panel;
  border-radius: $radius-lg;
  box-shadow: $shadow-md;
  padding: $spacing-xl;
}

.title {
  font-size: $font-size-lg;
  font-weight: 600;
  color: $text-primary;
}

.search {
  margin-top: $spacing-md;
  padding: 8px $spacing-md;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-sm;

  &::placeholder {
    color: $text-tertiary;
  }

  &:focus {
    outline: 1px solid $primary-color;
  }
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: $spacing-md;

  .link-btn {
    background: none;
    border: none;
    padding: 0;
    font-size: $font-size-xs;
    color: $primary-color;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }

  .count {
    font-size: $font-size-xs;
    color: $text-tertiary;
  }
}

.model-pick-list {
  flex: 1;
  min-height: 120px;
  overflow-y: auto;
  margin-top: $spacing-sm;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  padding: 4px;
}

.pick-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 6px $spacing-sm;
  border-radius: $radius-sm;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover:not(.disabled) {
    background: $bg-hover;
  }

  &.checked {
    background: $primary-light;
  }

  &.disabled {
    cursor: not-allowed;

    .mid {
      color: $text-tertiary;
    }
  }

  input {
    accent-color: $primary-color;
    cursor: pointer;
    flex-shrink: 0;

    &:disabled {
      cursor: not-allowed;
    }
  }

  .mid {
    font-size: $font-size-sm;
    color: $text-primary;
    word-break: break-all;
    min-width: 0;
  }

  .added-chip {
    margin-left: auto;
    flex-shrink: 0;
    font-size: $font-size-xs;
    line-height: 1;
    padding: 3px 7px;
    border-radius: $radius-sm;
    color: $text-tertiary;
    background: $bg-input;
  }
}

.empty {
  padding: $spacing-lg 0;
  text-align: center;
  font-size: $font-size-sm;
  color: $text-tertiary;
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-md;
  margin-top: $spacing-lg;
  padding-top: $spacing-md;
  border-top: 1px solid $border-color;
}

.btn {
  padding: 7px $spacing-xl;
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

  &:disabled {
    background: $bg-input;
    color: $text-tertiary;
    cursor: not-allowed;
  }
}
</style>
