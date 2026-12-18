<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { ProjectSkillGroup, Skill } from '@/types'
import { useSkillStore } from '@/stores/skill'
import { t } from '@/i18n'

const props = defineProps<{ group: ProjectSkillGroup }>()
const emit = defineEmits<{ close: []; confirm: [selected: string[]] }>()

const skillStore = useSkillStore()
const search = ref('')
const selected = ref<Set<string>>(new Set())

onMounted(() => {
  skillStore.loadSkills().catch(() => {})
})

/** 已存在于该工作区的候选：目录同名或 frontmatter 同名（同名技能会互相遮蔽），禁选并标注 */
function isConflict(skill: Skill): boolean {
  return props.group.skills.some((s) => s.dirName === skill.skillId || s.name === skill.name)
}

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return skillStore.skills
  return skillStore.skills.filter(
    (s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q),
  )
})

const allPicked = computed(
  () => filtered.value.some((s) => !isConflict(s)) && filtered.value.every((s) => isConflict(s) || selected.value.has(s.skillId)),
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
  const candidates = filtered.value.filter((s) => !isConflict(s))
  const allOn = candidates.length > 0 && candidates.every((s) => next.has(s.skillId))
  if (allOn) {
    for (const s of candidates) next.delete(s.skillId)
  } else {
    for (const s of candidates) next.add(s.skillId)
  }
  selected.value = next
}

function confirm() {
  if (selected.value.size === 0) return
  // 按技能列表原顺序输出已选项
  emit('confirm', skillStore.skills.filter((s) => selected.value.has(s.skillId)).map((s) => s.skillId))
}
</script>

<template>
  <div class="dialog-overlay" @click.self="emit('close')">
    <div class="dialog">
      <h3 class="title">{{ t('skills.installTitle', { name: props.group.label }) }}</h3>
      <p class="subtitle" :title="props.group.workspace">{{ props.group.workspace }}</p>

      <input
        v-model="search"
        class="input search"
        :placeholder="t('skills.searchPlaceholder')"
      />

      <div class="toolbar">
        <button type="button" class="link-btn" @click="toggleAll">
          {{ allPicked ? t('skills.installPickNone') : t('skills.installPickAll') }}
        </button>
        <span class="count">{{ t('skills.installSelected', { n: selected.size, m: skillStore.skills.length }) }}</span>
      </div>

      <div class="pick-list">
        <label
          v-for="s in filtered"
          :key="s.skillId"
          class="pick-row"
          :class="{ checked: selected.has(s.skillId), disabled: isConflict(s) }"
        >
          <input
            type="checkbox"
            :checked="selected.has(s.skillId)"
            :disabled="isConflict(s)"
            @change="toggle(s.skillId)"
          />
          <span class="mid">
            <span class="pick-name">{{ s.name }}</span>
            <span class="pick-desc">{{ s.description || s.skillId }}</span>
          </span>
          <span class="source-chip">{{ s.sourceLabel }}</span>
          <span v-if="isConflict(s)" class="added-chip">{{ t('skills.installConflict') }}</span>
        </label>
        <!-- 空态与搜索无结果分开：全局库没技能 vs 搜索不到 -->
        <p v-if="skillStore.skills.length === 0" class="empty">{{ t('skills.installEmpty') }}</p>
        <p v-else-if="filtered.length === 0" class="empty">{{ t('skills.emptySearch') }}</p>
      </div>

      <div class="actions">
        <button class="btn" @click="emit('close')">{{ t('common.cancel') }}</button>
        <button class="btn primary" :disabled="selected.size === 0" @click="confirm">
          {{ t('skills.installConfirm', { n: selected.size }) }}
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
  width: 520px;
  max-height: 72vh;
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

.subtitle {
  margin-top: 2px;
  font-size: $font-size-xs;
  color: $text-tertiary;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.search {
  margin-top: $spacing-md;
  padding: 8px $spacing-md;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-sm;
  border: none;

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

.pick-list {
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

    .pick-name {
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
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    flex: 1;

    .pick-name {
      font-size: $font-size-sm;
      color: $text-primary;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .pick-desc {
      font-size: $font-size-xs;
      color: $text-tertiary;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .source-chip {
    flex-shrink: 0;
    font-size: $font-size-xs;
    line-height: 1;
    padding: 3px 7px;
    border-radius: $radius-sm;
    color: #9aa7ff;
    background: rgba(120, 140, 255, 0.15);
  }

  .added-chip {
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
