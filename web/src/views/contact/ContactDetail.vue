<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAgentStore } from '@/stores/agent'
import { useConversationStore } from '@/stores/conversation'
import { useModelPresetStore } from '@/stores/modelPreset'
import { useSkillStore } from '@/stores/skill'
import { useOutsideClose } from '@/composables/outsideClose'
import { confirmDeleteAgent, notifyDissolved } from '@/composables/agentDelete'
import { showToast } from '@/composables/toast'
import Avatar from '@/components/common/Avatar.vue'
import AgentMemoryModal from './AgentMemoryModal.vue'
import { t } from '@/i18n'

const props = defineProps<{ id: string }>()

const router = useRouter()
const agentStore = useAgentStore()
const conversationStore = useConversationStore()
const presetStore = useModelPresetStore()
const skillStore = useSkillStore()

const agent = computed(() => agentStore.getById(props.id))

const rootRef = ref<HTMLElement | null>(null)
const promptRef = ref<HTMLElement | null>(null)
const moreOpen = ref(false)
const moreRef = ref<HTMLElement | undefined>(undefined)
const showMemory = ref(false)

useOutsideClose(moreRef, () => (moreOpen.value = false))

// 列表切换智能体时组件被路由复用（仅参数变化），详情与角色设定内部滚动位置需归零
watch(
  () => props.id,
  () => {
    rootRef.value?.scrollTo({ top: 0 })
    promptRef.value?.scrollTo({ top: 0 })
  },
)

// 技能详情卡可直接查看/跳转：技能列表按需拉一次（已加载则跳过）
onMounted(() => {
  if (skillStore.skills.length === 0) skillStore.loadSkills().catch(() => {})
})

const agentSkills = computed(() =>
  (agent.value?.skillIds ?? [])
    .map((id) => skillStore.findById(id))
    .filter((s): s is NonNullable<typeof s> => !!s),
)

/** 详情卡元信息：模型预设（有绑定时可点跳预设详情页）+ 温度；
 *  API 地址/Key 属预设的敏感配置，这里不再展示，要看去模型页 */
const metaRows = computed(() => {
  if (!agent.value) return []
  const preset = agent.value.presetId ? presetStore.findById(agent.value.presetId) : undefined
  const modelEffective = agent.value.modelName && preset?.models.includes(agent.value.modelName)
    ? agent.value.modelName
    : (preset ? (preset.defaultModel && preset.models.includes(preset.defaultModel) ? preset.defaultModel : (preset.models[0] ?? '')) : '')
  return [
    { label: t('contact.presetLabel'), value: preset ? (modelEffective ? `${preset.name} - ${modelEffective}` : preset.name) : t('contact.noPresetChat'), to: preset ? `/models/${preset.id}` : '' },
    { label: t('contact.tempLabel'), value: String(agent.value.temperature), to: '' },
  ]
})

async function startChat() {
  if (!agent.value) return
  try {
    const conversationId = await conversationStore.openConversationWith(agent.value.id)
    router.push(`/chat/${conversationId}`)
  } catch (e) {
    showToast(e instanceof Error && e.message ? e.message : t('common.opFailed'))
  }
}

async function remove() {
  if (!agent.value) return
  if (!(await confirmDeleteAgent(agent.value))) return
  try {
    const dissolved = await agentStore.removeAgent(agent.value.id)
    await conversationStore.handleAgentRemoved()
    router.push('/contact')
    // 因成员不足被连带解散的群，单独提示让用户知道哪些群消失了
    notifyDissolved(dissolved)
  } catch (e) {
    showToast(e instanceof Error && e.message ? e.message : t('common.opFailed'))
  }
}
</script>

<template>
  <div ref="rootRef" class="contact-detail">
    <template v-if="agent">
      <div class="profile-card">
        <div class="profile-header drag-region">
          <Avatar :name="agent.name" :avatar="agent.avatar" :size="64" />
          <div class="profile-title">
            <h2 class="name">{{ agent.name }}</h2>
            <p class="desc">{{ agent.description || t('contact.noDesc') }}</p>
          </div>
        </div>

        <div class="meta-list">
          <div v-for="row in metaRows" :key="row.label" class="meta-row">
            <span class="label">{{ row.label }}</span>
            <!-- 模型预设可点：跳到该预设的详情页（未绑定时显示灰色占位不可点） -->
            <span v-if="row.to" class="value clickable" @click="router.push(row.to)">{{ row.value }}</span>
            <span v-else class="value" :class="{ muted: row.label === t('contact.presetLabel') }">{{ row.value }}</span>
          </div>
          <div class="meta-row column">
            <span class="label">{{ t('contact.promptLabel') }}</span>
            <p ref="promptRef" class="prompt">{{ agent.systemPrompt || t('contact.noPrompt') }}</p>
          </div>
          <div class="meta-row column">
            <span class="label">{{ t('contact.skillsLabel') }}</span>
            <div v-if="agentSkills.length" class="skill-links">
              <router-link v-for="s in agentSkills" :key="s.skillId" :to="`/skills/${s.skillId}`" class="skill-link-chip">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
                <span class="chip-text">{{ s.name }}</span>
                <span v-if="s.global" class="chip-global">{{ t('skills.globalChip') }}</span>
              </router-link>
            </div>
            <span v-else class="value muted">{{ t('contact.noSkills') }}</span>
          </div>
        </div>

        <div class="actions">
          <button class="action-btn primary" @click="startChat">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            {{ t('contact.startChat') }}
          </button>
          <button class="action-btn" @click="router.push(`/contact/${agent.id}/edit`)">{{ t('common.edit') }}</button>
          <button class="action-btn danger" @click="remove">{{ t('common.delete') }}</button>
          <div ref="moreRef" class="more-wrap">
            <button class="action-btn" :class="{ active: moreOpen }" @click="moreOpen = !moreOpen">
              {{ t('contact.more') }}
              <svg class="caret" :class="{ up: moreOpen }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
            <div v-if="moreOpen" class="more-menu">
              <button class="menu-item" @click="moreOpen = false; router.push({ path: '/history', query: { agentId: agent.id } })">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 12a9 9 0 1 0 3-6.7L3.5 7.5" />
                  <path d="M3 3v5h5" />
                  <path d="M12 7v5l3.5 2" />
                </svg>
                {{ t('contact.history') }}
              </button>
              <button class="menu-item" @click="moreOpen = false; showMemory = true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <ellipse cx="12" cy="5" rx="9" ry="3" />
                  <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                  <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
                </svg>
                {{ t('contact.memoryData') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </template>
    <div v-else class="not-found">{{ t('contact.notFound') }}</div>
  </div>
  <AgentMemoryModal
    v-if="showMemory && agent"
    :agent-id="agent.id"
    :agent-name="agent.name"
    @close="showMemory = false"
  />
</template>

<style scoped lang="scss">
.contact-detail {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  justify-content: center;
  padding: $spacing-xxl * 2 $spacing-lg;
}

.profile-card {
  width: 520px;
  align-self: flex-start;
  background: $bg-panel;
  border-radius: $radius-lg;
  padding: $spacing-xxl;
  box-shadow: $shadow-md;
}

.profile-header {
  display: flex;
  align-items: center;
  gap: $spacing-lg;
  padding-bottom: $spacing-lg;
  border-bottom: 1px solid $border-color;

  .name {
    font-size: $font-size-xl;
    font-weight: 600;
    color: $text-primary;
  }

  .desc {
    margin-top: $spacing-xs;
    font-size: $font-size-sm;
    color: $text-tertiary;
  }
}

.meta-list {
  padding: $spacing-md 0 $spacing-lg;
}

.meta-row {
  display: flex;
  padding: $spacing-sm 0;
  font-size: $font-size-base;

  .label {
    width: 120px;
    flex-shrink: 0;
    color: $text-tertiary;
  }

  .value {
    color: $text-primary;
    word-break: break-all;

    &.muted {
      color: $text-tertiary;
    }

    /* 模型预设可点跳预设详情页：不加配色高亮，仅保留手型光标示意可点 */
    &.clickable {
      cursor: pointer;
    }
  }

  &.column {
    flex-direction: column;
    gap: $spacing-sm;

    .prompt {
      font-size: $font-size-sm;
      color: $text-primary;
      line-height: 1.6;
      white-space: pre-wrap;
      background: $bg-base;
      border-radius: $radius-sm;
      padding: $spacing-md;
      // 角色设定可能很长：限高内部滚动，避免撑开整张详情卡
      max-height: 220px;
      overflow-y: auto;
    }

    .skill-links {
      display: flex;
      flex-wrap: wrap;
      gap: $spacing-sm;
    }

    .skill-link-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px $spacing-sm;
      border-radius: $radius-sm;
      border: 1px solid $border-color;
      background: $bg-input;
      transition: background $transition-fast, border-color $transition-fast;

      svg {
        width: 13px;
        height: 13px;
        color: $primary-color;
        flex-shrink: 0;
      }

      .chip-text {
        font-size: $font-size-xs;
        color: $text-primary;
      }

      .chip-global {
        font-size: $font-size-xs;
        line-height: 1;
        padding: 2px 5px;
        border-radius: $radius-sm;
        color: #34d399;
        border: 1px solid rgba(52, 211, 153, 0.35);
        background: rgba(52, 211, 153, 0.1);
      }

      &:hover {
        background: $bg-hover;
        border-color: rgba(var(--c-primary-rgb), 0.45);

        .chip-text {
          color: $primary-color;
        }
      }
    }
  }
}

.actions {
  border-top: 1px solid $border-color;
  padding-top: $spacing-lg;
  display: flex;
  justify-content: center;
  gap: $spacing-md;
}

.more-wrap {
  position: relative;
}

.more-menu {
  position: absolute;
  bottom: calc(100% + 6px);
  right: 0;
  min-width: 140px;
  background: $bg-panel;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  box-shadow: $shadow-md;
  padding: 4px;
  z-index: 20;
  display: flex;
  flex-direction: column;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 8px $spacing-md;
  border: none;
  background: none;
  border-radius: $radius-sm;
  font-size: $font-size-sm;
  color: $text-primary;
  cursor: pointer;
  text-align: left;
  white-space: nowrap;

  svg {
    width: 15px;
    height: 15px;
    color: $text-tertiary;
    flex-shrink: 0;
  }

  &:hover {
    background: $bg-hover;

    svg {
      color: $primary-color;
    }
  }
}

.action-btn .caret {
  width: 14px;
  height: 14px;
  margin-left: -2px;
  transition: transform $transition-fast;

  &.up {
    transform: rotate(180deg);
  }
}

.action-btn {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 8px $spacing-xl;
  border-radius: $radius-sm;
  font-size: $font-size-base;
  cursor: pointer;
  transition: background $transition-fast;
  background: $bg-input;
  color: $text-primary;

  svg {
    width: 18px;
    height: 18px;
  }

  &:hover,
  &.active {
    background: $bg-hover;
  }

  &.primary {
    background: $primary-color;
    color: $text-white;

    &:hover {
      background: $primary-hover;
    }
  }

  &.danger {
    background: transparent;
    color: #fa5151;
    border: 1px solid rgba(250, 81, 81, 0.4);

    &:hover {
      background: rgba(250, 81, 81, 0.1);
    }
  }
}

.not-found {
  margin: auto;
  color: $text-tertiary;
  font-size: $font-size-sm;
}
</style>
