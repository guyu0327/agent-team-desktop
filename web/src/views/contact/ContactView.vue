<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SearchBar from '@/components/common/SearchBar.vue'
import PanelResize from '@/components/common/PanelResize.vue'
import Avatar from '@/components/common/Avatar.vue'
import ContextMenu from '@/components/common/ContextMenu.vue'
import AgentMemoryModal from './AgentMemoryModal.vue'
import type { Agent } from '@/types'
import { useAgentStore } from '@/stores/agent'
import { useConversationStore } from '@/stores/conversation'
import { useModelPresetStore } from '@/stores/modelPreset'
import { useBuiltinAgentStore } from '@/stores/builtinAgent'
import { showToast } from '@/composables/toast'
import { confirmDeleteAgent, notifyDissolved } from '@/composables/agentDelete'
import { t } from '@/i18n'

const route = useRoute()
const router = useRouter()
const agentStore = useAgentStore()
const conversationStore = useConversationStore()
const presetStore = useModelPresetStore()
const builtinStore = useBuiltinAgentStore()

const searchQuery = ref('')

// —— 系统内置智能体固定分组：分组展示固定在最底部，字段锁定仅模型可改（详情页 BuiltinDetail） ——
const BUILTIN_GROUP_KEY = '__builtin__'

onMounted(() => {
  builtinStore.load().catch(() => {})
  // 从消息页点头像等入口跳入时主动定位一次：此时 activeId 的值在 watch 注册前已就位，
  // 之后不再变化（watch 不会触发）；若智能体列表尚未加载，agents.length 变化的 watch 会补定位
  if (activeId.value) void locate(activeId.value)
})

/** 内置角色映射成列表行：id 带 builtin: 前缀与真实智能体区分，路由跳详情页 */
const builtinRows = computed(() =>
  builtinStore.agents.map((b) => ({
    id: `builtin:${b.roleId}`,
    roleId: b.roleId,
    name: builtinStore.displayName(b),
    avatar: b.avatar,
    description: builtinStore.displayDescription(b),
    presetName: b.pinnedModelName ? `${b.presetName} - ${b.pinnedModelName}` : b.presetName,
    builtin: true,
  })),
)

const COLLAPSE_KEY = 'contact-collapsed-groups'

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

/** 智能体的“运营商 - 模型”展示文案 */
function agentModelText(a: { presetId?: string; modelName?: string }): string {
  const preset = a.presetId ? presetStore.findById(a.presetId) : undefined
  if (!preset) return ''
  const model = a.modelName && preset.models.includes(a.modelName) ? a.modelName : ''
  return model ? `${preset.name} - ${model}` : preset.name
}

const filteredAgents = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return agentStore.agents
  return agentStore.agents.filter((a) => {
    return (
      a.name.toLowerCase().includes(q) ||
      a.description.toLowerCase().includes(q) ||
      agentModelText(a).toLowerCase().includes(q)
    )
  })
})

const filteredBuiltins = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return builtinRows.value
  return builtinRows.value.filter((b) => {
    return (
      b.name.toLowerCase().includes(q) ||
      b.description.toLowerCase().includes(q) ||
      b.presetName.toLowerCase().includes(q)
    )
  })
})

interface AgentGroup {
  /** 折叠状态存储键：普通分组为分组名，内置分组为固定键（展示名随语言变化） */
  key: string
  name: string
  agents: Agent[]
  builtin?: boolean
}

const groups = computed<AgentGroup[]>(() => {
  const named = new Map<string, Agent[]>()
  const ungrouped: Agent[] = []
  for (const a of filteredAgents.value) {
    if (a.groupName) {
      const list = named.get(a.groupName)
      if (list) list.push(a)
      else named.set(a.groupName, [a])
    } else {
      ungrouped.push(a)
    }
  }
  const result: AgentGroup[] = [...named.entries()].map(([name, agents]) => ({ key: name, name, agents }))
  if (ungrouped.length > 0) result.push({ key: t('contact.ungrouped'), name: t('contact.ungrouped'), agents: ungrouped })
  // 系统内置固定分组：始终最底部
  if (filteredBuiltins.value.length > 0) {
    result.push({
      key: BUILTIN_GROUP_KEY,
      name: t('contact.builtinGroup'),
      agents: filteredBuiltins.value as unknown as Agent[],
      builtin: true,
    })
  }
  return result
})

const searching = computed(() => searchQuery.value.trim().length > 0)

const activeId = computed(() => {
  if (route.name === 'BuiltinDetail') return `builtin:${route.params.roleId as string}`
  return route.name === 'ContactDetail' || route.name === 'AgentEdit' ? (route.params.id as string) : null
})

/** 列表行跳转目标：内置角色进内置详情页，普通智能体走原详情 */
function linkOf(group: AgentGroup, agent: Agent): string {
  if (group.builtin) return `/contact/builtin/${(agent as unknown as { roleId: string }).roleId}`
  return `/contact/${agent.id}`
}

/** 条目的路由定位 id：普通智能体为 id，内置角色为 builtin:roleId（与 activeId 同构） */
function routeIdOf(group: AgentGroup, agent: Agent): string {
  return group.builtin ? `builtin:${(agent as unknown as { roleId: string }).roleId}` : agent.id
}

const listEl = ref<HTMLElement | null>(null)
const flashId = ref<string | null>(null)

/** 详情路由变化时左树定位：展开智能体所在分组（含持久化）、滚动到可视区并短暂高亮；搜索过滤态跳过 */
async function locate(routeId: string) {
  if (searching.value) return
  const group = groups.value.find((g) => g.agents.some((a) => routeIdOf(g, a) === routeId))
  if (!group) return
  if (collapsed.value.has(group.key)) {
    collapsed.value.delete(group.key)
    localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...collapsed.value]))
  }
  await nextTick()
  listEl.value?.querySelector(`[data-agent-id="${routeId}"]`)?.scrollIntoView({ block: 'center' })
  flashId.value = routeId
  window.setTimeout(() => {
    if (flashId.value === routeId) flashId.value = null
  }, 1600)
}

// 定位时机收敛：仅智能体列表「首次从空加载完成」时定位一次（覆盖外部跳入与页面刷新两个场景）；
// 页内点击切换详情不再滚动打扰（用户点的条目本来就在视口内）
watch(() => agentStore.agents.length, (len, oldLen) => {
  if (len > 0 && !oldLen && activeId.value) void locate(activeId.value)
})

/** 右键菜单仅普通智能体：内置角色字段锁定，无需编辑/删除入口 */
function onAgentCtx(e: MouseEvent, group: AgentGroup, agent: Agent) {
  if (group.builtin) return
  ctx.value = { x: e.clientX, y: e.clientY, agent }
}

// 智能体右键菜单
const ctx = ref<{ x: number; y: number; agent: Agent } | null>(null)

/** 记忆数据弹窗目标：右键菜单直达，不必先开详情卡再点「更多」 */
const memoryTarget = ref<Agent | null>(null)

const ctxItems = computed(() => [
  { key: 'chat', label: t('contact.chat') },
  { key: 'edit', label: t('common.edit') },
  { key: 'clone', label: t('contact.clone') },
  { key: 'history', label: t('contact.history') },
  { key: 'memory', label: t('contact.memoryData') },
  { key: 'delete', label: t('common.delete'), danger: true },
])

async function onCtxSelect(key: string) {
  const agent = ctx.value?.agent
  if (!agent) return
  if (key === 'chat') {
    try {
      const conversationId = await conversationStore.openConversationWith(agent.id)
      router.push(`/chat/${conversationId}`)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('message.openFailed'))
    }
    return
  }
  if (key === 'history') {
    router.push({ path: '/history', query: { agentId: agent.id } })
    return
  }
  if (key === 'memory') {
    memoryTarget.value = agent
    return
  }
  if (key === 'edit') {
    router.push(`/contact/${agent.id}/edit`)
    return
  }
  if (key === 'clone') {
    // 克隆：除 id 外整包复制（头像/分组/模型与图像预设/提示词/温度/字数范围/技能绑定），
    // 仅名称加「-克隆」后缀；store 内落库并排序到本体正后方（本地持久化）
    try {
      const clone = await agentStore.cloneAgent(agent)
      showToast(t('contact.cloneDone', { name: clone.name }))
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('common.opFailed'))
    }
    return
  }
  if (key === 'delete') {
    if (!(await confirmDeleteAgent(agent))) return
    try {
      const dissolved = await agentStore.removeAgent(agent.id)
      await conversationStore.handleAgentRemoved()
      if (route.params.id === agent.id) router.push('/contact')
      // 因成员不足被连带解散的群，单独提示让用户知道哪些群消失了
      notifyDissolved(dissolved)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('contact.deleteFailed'))
    }
  }
}
</script>

<template>
  <div class="contact-module">
    <aside class="list-panel">
      <SearchBar v-model="searchQuery" :placeholder="t('contact.searchPlaceholder')" />
      <div ref="listEl" class="agent-list">
        <router-link :to="`/contact/add`" class="add-link">
          <div class="add-row" :class="{ active: route.name === 'AgentAdd' }">
            <span class="add-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span class="name">{{ t('contact.add') }}</span>
          </div>
        </router-link>

        <div v-for="group in groups" :key="group.key" class="group">
          <button
            type="button"
            class="group-header"
            :title="searching ? t('contact.noCollapseWhileSearch') : undefined"
            @click="!searching && toggleGroup(group.key)"
          >
            <svg class="chevron" :class="{ expanded: searching || !collapsed.has(group.key) }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 6l6 6-6 6" />
            </svg>
            <span class="group-name">{{ group.name }}</span>
            <span class="group-count">{{ group.agents.length }}</span>
          </button>

          <template v-if="searching || !collapsed.has(group.key)">
            <router-link
              v-for="agent in group.agents"
              :key="agent.id"
              :to="linkOf(group, agent)"
              class="agent-link"
              :class="{ flash: flashId === routeIdOf(group, agent) }"
              :data-agent-id="routeIdOf(group, agent)"
              @contextmenu.prevent="onAgentCtx($event, group, agent)"
            >
              <div class="agent-item" :class="{ active: agent.id === activeId }">
                <Avatar :name="agent.name" :avatar="agent.avatar" :size="36" />
                <div class="agent-info">
                  <span class="name">{{ agent.name }}</span>
                  <span class="desc">{{ agent.description || agentModelText(agent) || t('common.noPreset') }}</span>
                </div>
              </div>
            </router-link>
          </template>
        </div>

        <!-- 空态与搜索无结果分开：搜索不到只说没匹配，真空态才给创建引导 -->
        <div v-if="groups.length === 0" class="empty">
          <template v-if="searching">{{ t('contact.emptySearch') }}</template>
          <template v-else>
            <p>{{ t('contact.empty') }}</p>
            <p class="hint">{{ t('contact.emptyHint') }}</p>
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
    </aside>
    <PanelResize />
    <section class="content-area">
      <router-view />
    </section>
  </div>
  <AgentMemoryModal
    v-if="memoryTarget"
    :agent-id="memoryTarget.id"
    :agent-name="memoryTarget.name"
    @close="memoryTarget = null"
  />
</template>

<style scoped lang="scss">
.contact-module {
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

.agent-list {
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

.agent-link {
  display: block;

  // 路由定位高亮：从聊天页点头像跳入时短暂点亮目标条目
  &.flash {
    animation: locate-flash 1.6s ease;
  }
}

@keyframes locate-flash {
  0%,
  40% {
    background: rgba(var(--c-primary-rgb), 0.18);
  }
  100% {
    background: transparent;
  }
}

.agent-item {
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

    &:hover {
      background: $primary-color;
    }
  }

  .agent-info {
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

.content-area {
  flex: 1;
  min-width: 0;
  background: $bg-content;
  display: flex;
  flex-direction: column;
}
</style>
