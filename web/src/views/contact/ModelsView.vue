<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { ModelPreset } from '@/types'
import { useModelPresetStore } from '@/stores/modelPreset'
import { isChatProtocol } from '@/utils/preset'
import { alertAction, confirmAction } from '@/composables/confirm'
import SearchBar from '@/components/common/SearchBar.vue'
import PanelResize from '@/components/common/PanelResize.vue'
import ContextMenu from '@/components/common/ContextMenu.vue'
import ApplyAgentsDialog from './ApplyAgentsDialog.vue'
import { showToast } from '@/composables/toast'
import { t } from '@/i18n'

const route = useRoute()
const router = useRouter()
const presetStore = useModelPresetStore()

const searchQuery = ref('')

const COLLAPSE_KEY = 'models-collapsed-groups'

function loadCollapsed(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSE_KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

const collapsed = ref<Set<string>>(loadCollapsed())

function toggleGroup(name: string) {
  const next = new Set(collapsed.value)
  if (next.has(name)) {
    next.delete(name)
  } else {
    next.add(name)
  }
  collapsed.value = next
  localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...next]))
}

const filteredPresets = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return presetStore.presets
  return presetStore.presets.filter((p) => {
    const remark = (p.remark ?? '').toLowerCase()
    return p.name.toLowerCase().includes(q) || p.baseUrl.toLowerCase().includes(q) || remark.includes(q)
  })
})

interface PresetGroup {
  name: string
  presets: ModelPreset[]
}

const groups = computed<PresetGroup[]>(() => {
  const chat = filteredPresets.value.filter((p) => isChatProtocol(p.protocol))
  const image = filteredPresets.value.filter((p) => !isChatProtocol(p.protocol))
  const result: PresetGroup[] = []
  if (chat.length > 0) result.push({ name: t('models.groupChat'), presets: chat })
  if (image.length > 0) result.push({ name: t('models.groupImage'), presets: image })
  return result
})

const searching = computed(() => searchQuery.value.trim().length > 0)

const activeId = computed(() =>
  route.name === 'PresetDetail' || route.name === 'PresetEdit' ? (route.params.id as string) : null,
)

// 预设右键菜单
const ctx = ref<{ x: number; y: number; preset: ModelPreset } | null>(null)

// 批量应用到智能体
const applyTarget = ref<ModelPreset | null>(null)

const ctxItems = computed(() => [
  { key: 'apply', label: t('models.applyAgents') },
  { key: 'edit', label: t('common.edit') },
  { key: 'delete', label: t('common.delete'), danger: true },
])

async function onCtxSelect(key: string) {
  const preset = ctx.value?.preset
  if (!preset) return
  if (key === 'edit') {
    router.push(`/models/${preset.id}/edit`)
    return
  }
  if (key === 'apply') {
    applyTarget.value = preset
    return
  }
  if (key === 'delete') {
    const ok = await confirmAction({
      title: t('common.delete'),
      message: t('models.deleteMsg', { name: preset.name }),
      confirmText: t('common.delete'),
      danger: true,
    })
    if (!ok) return
    try {
      await presetStore.removePreset(preset.id)
      if (route.params.id === preset.id) router.push('/models')
    } catch (e) {
      alertAction(e instanceof Error ? e.message : t('models.deleteFailed'))
    }
  }
}
</script>

<template>
  <div class="models-module">
    <aside class="list-panel">
      <SearchBar v-model="searchQuery" :placeholder="t('models.searchPlaceholder')" />
      <div class="preset-list">
        <router-link to="/models/add" class="add-link">
          <div class="add-row" :class="{ active: route.name === 'PresetAdd' }">
            <span class="add-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span class="name">{{ t('models.add') }}</span>
          </div>
        </router-link>

        <div v-for="group in groups" :key="group.name" class="group">
          <button
            type="button"
            class="group-header"
            :title="searching ? t('contact.noCollapseWhileSearch') : undefined"
            @click="!searching && toggleGroup(group.name)"
          >
            <svg class="chevron" :class="{ expanded: searching || !collapsed.has(group.name) }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 6l6 6-6 6" />
            </svg>
            <span class="group-name">{{ group.name }}</span>
            <span class="group-count">{{ group.presets.length }}</span>
          </button>

          <template v-if="searching || !collapsed.has(group.name)">
            <router-link
              v-for="preset in group.presets"
              :key="preset.id"
              :to="`/models/${preset.id}`"
              class="preset-link"
              @contextmenu.prevent="ctx = { x: $event.clientX, y: $event.clientY, preset }"
            >
              <div class="preset-item" :class="{ active: preset.id === activeId }">
                <span class="preset-icon" :class="{ image: !isChatProtocol(preset.protocol) }">
                  <svg v-if="isChatProtocol(preset.protocol)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="3" />
                    <circle cx="9" cy="9" r="2" />
                    <path d="M21 15l-5-5L5 21" />
                  </svg>
                </span>
                <div class="preset-info">
                  <span class="name">{{ preset.name }}</span>
                  <span class="desc">{{ preset.remark || preset.baseUrl }}</span>
                </div>
              </div>
            </router-link>
          </template>
        </div>

        <!-- 空态与搜索无结果分开：搜索不到只说没匹配，真空态才给创建引导 -->
        <div v-if="groups.length === 0" class="empty">
          <template v-if="searching">{{ t('models.emptySearch') }}</template>
          <template v-else>
            <p>{{ t('models.empty') }}</p>
            <p class="hint">{{ t('models.emptyHint') }}</p>
          </template>
        </div>
        <ContextMenu
          v-if="ctx"
          :x="ctx.x"
          :y="ctx.y"
          :items="ctxItems"
          @select="onCtxSelect"
          @close="ctx = null"
        />
      </div>
      <div class="console-entry">
        <button
          type="button"
          class="console-btn"
          :class="{ active: route.name === 'ModelCatalog' }"
          @click="router.push('/models/catalog')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3.5 17.5v-11l7 8 7-8v11" />
            <rect x="19" y="14.5" width="3" height="3" rx="0.5" fill="currentColor" stroke="none" />
          </svg>
          {{ t('catalog.section') }}
        </button>
      </div>
    </aside>
    <PanelResize />
    <section class="content-area">
      <router-view />
    </section>

    <ApplyAgentsDialog
      v-if="applyTarget"
      :preset="applyTarget"
      @close="applyTarget = null"
      @applied="(n: number) => { applyTarget = null; showToast(t('models.applyDone', { n })) }"
    />
  </div>
</template>

<style scoped lang="scss">
.models-module {
  display: flex;
  height: 100%;
  width: 100%;
}

.list-panel {
  width: $panel-width;
  flex-shrink: 0;
  background: $bg-panel;
  border-right: 1px solid $border-color;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.preset-list {
  flex: 1;
  overflow-y: auto;
  padding-bottom: $spacing-sm;
}

.add-link {
  display: block;
  border-bottom: 1px solid $border-light;
  margin-bottom: $spacing-sm;
}

.add-row {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: $spacing-md;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover {
    background: $bg-panel-hover;
  }

  &.active {
    background: $bg-panel-hover;
  }

  .add-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: $radius-sm;
    background: $primary-light;
    color: $primary-color;

    svg {
      width: 20px;
      height: 20px;
    }
  }

  .name {
    font-size: $font-size-base;
    color: $text-primary;
  }
}

.group-header {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  width: 100%;
  padding: $spacing-sm $spacing-md;
  background: transparent;
  cursor: pointer;
  user-select: none;
  transition: background $transition-fast;

  &:hover {
    background: $bg-panel-hover;
  }

  .chevron {
    width: 14px;
    height: 14px;
    color: $text-tertiary;
    transition: transform $transition-fast;
    flex-shrink: 0;

    &.expanded {
      transform: rotate(90deg);
    }
  }

  .group-name {
    font-size: $font-size-xs;
    color: $text-tertiary;
  }

  .group-count {
    font-size: $font-size-xs;
    color: $text-tertiary;
    margin-left: auto;
  }
}

.preset-link {
  display: block;
}

.preset-item {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: $spacing-sm $spacing-md;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover {
    background: $bg-panel-hover;
  }

  &.active {
    background: $primary-color;

    .name,
    .desc {
      color: $text-white;
    }

    .preset-icon {
      background: rgba(255, 255, 255, 0.15);
      color: $text-white;
    }

    &:hover {
      background: $primary-color;
    }
  }

  .preset-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: $radius-sm;
    background: $bg-input;
    color: $text-secondary;
    flex-shrink: 0;

    svg {
      width: 18px;
      height: 18px;
    }

    &.image {
      color: $primary-color;
      background: rgba(var(--c-primary-rgb), 0.12);
    }
  }

  .preset-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .name {
    font-size: $font-size-base;
    color: $text-primary;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .desc {
    font-size: $font-size-xs;
    color: $text-tertiary;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.empty {
  padding: $spacing-xxl $spacing-lg;
  text-align: center;
  color: $text-tertiary;
  font-size: $font-size-sm;

  p {
    margin: 0;
  }

  .hint {
    margin-top: $spacing-sm;
    font-size: $font-size-xs;
    opacity: 0.7;
  }
}

.console-entry {
  flex-shrink: 0;
  border-top: 1px solid $border-color;
  padding: $spacing-sm;
}

.console-btn {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  width: 100%;
  padding: 8px $spacing-md;
  border-radius: $radius-sm;
  font-size: $font-size-sm;
  color: $text-secondary;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast;

  svg {
    width: 16px;
    height: 16px;
  }

  &:hover {
    background: $bg-panel-hover;
    color: $primary-color;
  }

  &.active {
    background: $bg-panel-hover;
    color: $primary-color;
  }
}

.content-area {
  flex: 1;
  min-width: 0;
  background: $bg-content;
  display: flex;
  flex-direction: column;
}
</style>
