<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TodoItem } from '@/types'
import { t } from '@/i18n'

const props = defineProps<{ todos: TodoItem[] }>()
const emit = defineEmits<{ clear: [] }>()

const doneCount = computed(() => props.todos.filter((x) => x.status === 'done').length)
const allDone = computed(() => props.todos.length > 0 && doneCount.value === props.todos.length)
const progressPct = computed(() =>
  props.todos.length ? Math.round((doneCount.value / props.todos.length) * 100) : 0,
)
// 默认折叠：只显示标题行（进度/完成数常显），用户点开自行查看，不挡消息区
const open = ref(false)
// 展开状态下全部完成时自动折叠；新任务到达不自动展开（仍由用户控制）
watch(allDone, (v) => {
  if (v) open.value = false
})

function statusTitle(status: string) {
  if (status === 'done') return t('todo.statusDone')
  if (status === 'in_progress') return t('todo.statusInProgress')
  return t('todo.statusPending')
}
</script>

<template>
  <div v-if="todos.length" class="todo-bar">
    <div class="todo-head">
      <button
        type="button"
        class="todo-toggle"
        :title="open ? t('todo.collapse') : t('todo.expand')"
        @click="open = !open"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
        </svg>
        <span class="todo-title">{{ t('todo.title') }}</span>
        <span class="todo-count">{{ doneCount }}/{{ todos.length }}</span>
        <span class="todo-progress"><i :style="{ width: progressPct + '%' }" /></span>
        <svg class="todo-caret" :class="{ open }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <button type="button" class="todo-clear" :title="t('todo.clear')" @click="emit('clear')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
        </svg>
      </button>
    </div>
    <div v-if="open" class="todo-items">
      <div v-for="item in todos" :key="item.id" class="todo-row" :class="item.status">
        <span class="todo-icon" :title="statusTitle(item.status)">
          <svg v-if="item.status === 'done'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="8" />
            <path d="M8.5 12.2l2.4 2.4 4.6-5" />
          </svg>
          <svg v-else-if="item.status === 'in_progress'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="8" />
            <circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" />
          </svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="8" />
          </svg>
        </span>
        <span class="todo-text">{{ item.text }}</span>
        <span v-if="item.ownerName" class="todo-owner" :title="item.ownerName">{{ item.ownerName }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.todo-bar {
  flex-shrink: 0;
  padding: 6px $spacing-lg;
  background: $bg-panel;
  border-top: 1px solid $border-color;
}

.todo-head {
  width: 100%;
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 2px 0;

  .todo-toggle {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: 0;
    background: transparent;
    color: $text-secondary;
    font-size: $font-size-sm;
    cursor: pointer;

    > svg:first-child {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      color: $primary-color;
    }

    .todo-title {
      color: $text-primary;
      font-weight: 500;
    }

    .todo-count {
      font-size: $font-size-xs;
      color: $text-tertiary;
    }

    .todo-progress {
      width: 72px;
      height: 4px;
      border-radius: 2px;
      background: $bg-input;
      overflow: hidden;

      i {
        display: block;
        height: 100%;
        border-radius: 2px;
        background: $primary-color;
        transition: width $transition-fast;
      }
    }

    .todo-caret {
      width: 14px;
      height: 14px;
      margin-left: auto;
      color: $text-tertiary;
      transition: transform $transition-fast;

      &.open {
        transform: rotate(180deg);
      }
    }
  }

  .todo-clear {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    border-radius: $radius-sm;
    color: $text-tertiary;
    transition: color $transition-fast, background $transition-fast;

    svg {
      width: 14px;
      height: 14px;
    }

    &:hover {
      color: #fa5151;
      background: $bg-hover;
    }
  }
}

.todo-items {
  margin-top: 4px;
  max-height: 150px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.todo-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 5px $spacing-sm;
  border-radius: $radius-sm;
  background: $bg-input;
  font-size: $font-size-sm;
  color: $text-primary;

  .todo-icon {
    display: flex;
    align-items: center;
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    color: $text-tertiary;

    svg {
      width: 16px;
      height: 16px;
    }
  }

  .todo-text {
    flex: 1;
    min-width: 0;
    word-break: break-word;
  }

  .todo-owner {
    flex-shrink: 0;
    max-width: 120px;
    font-size: $font-size-xs;
    padding: 2px 6px;
    border-radius: $radius-sm;
    background: $bg-panel;
    color: $text-secondary;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &.in_progress .todo-icon {
    color: $primary-color;
  }

  &.done {
    .todo-icon {
      color: #07c160;
    }

    .todo-text {
      color: $text-tertiary;
      text-decoration: line-through;
    }
  }
}
</style>