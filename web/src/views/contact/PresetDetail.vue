<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAgentStore } from '@/stores/agent'
import { useModelPresetStore } from '@/stores/modelPreset'
import { alertAction, confirmAction } from '@/composables/confirm'
import { showToast } from '@/composables/toast'
import Avatar from '@/components/common/Avatar.vue'
import ApplyAgentsDialog from './ApplyAgentsDialog.vue'
import { isChatProtocol } from '@/utils/preset'
import { t } from '@/i18n'

const props = defineProps<{ id: string }>()

const router = useRouter()
const agentStore = useAgentStore()
const presetStore = useModelPresetStore()

const preset = computed(() => presetStore.findById(props.id))

const showApply = ref(false)

const rootRef = ref<HTMLElement | null>(null)

// 列表切换预设时组件被路由复用（仅参数变化），详情滚动位置需归零
watch(
  () => props.id,
  () => {
    rootRef.value?.scrollTo({ top: 0 })
  },
)

const PROTOCOL_LABELS = computed<Record<string, string>>(() => ({
  'openai-chat': t('models.protocolChat'),
  'anthropic-chat': t('models.protocolAnthropic'),
  'gemini-chat': t('models.protocolGemini'),
  'dashscope-image': t('models.protocolDashscope'),
  'openai-image': t('models.protocolOpenaiImage'),
  'siliconflow-image': t('models.protocolSiliconflow'),
}))

const isImage = computed(() => !!preset.value && !isChatProtocol(preset.value.protocol))

const metaRows = computed(() => {
  const p = preset.value
  if (!p) return []
  const rows: { label: string; value?: string; warn?: boolean; models?: boolean }[] = [
    { label: t('models.typeLabel'), value: PROTOCOL_LABELS.value[p.protocol] ?? p.protocol, warn: false },
    { label: t('models.apiLabel'), value: p.baseUrl, warn: false },
    { label: t('models.keyLabel'), value: p.hasKey ? t('models.keyConfigured') : t('models.keyMissing'), warn: !p.hasKey },
    // 模型列表单独渲染为可滚动列表（详情页不展示合并文本，默认徽标在列表行内）
    { label: t('presetForm.modelsLabel'), models: true },
  ]
  if (!isImage.value) {
    // 统一推理强度对所有对话协议生效：后端按模型家族换算为各家思考参数，前端只展示档位名
    const effort = p.reasoningEffort ?? ''
    const labels: Record<string, string> = {
      low: t('presetForm.reasoningLow'),
      medium: t('presetForm.reasoningMedium'),
      high: t('presetForm.reasoningHigh'),
      xhigh: t('presetForm.reasoningXhigh'),
      max: t('presetForm.reasoningMax'),
    }
    rows.push({ label: t('presetForm.reasoningLabel'), value: labels[effort] ?? t('presetForm.reasoningDefault'), warn: false })
  }
  rows.push({ label: t('models.remarkLabel'), value: p.remark || t('contact.notSet'), warn: false })
  return rows
})

/** 实际生效的默认模型：优先点选的（须在列表内），否则回落列表第一个 */
const effectiveDefault = computed(() => {
  const p = preset.value
  if (!p) return ''
  return p.defaultModel && p.models.includes(p.defaultModel) ? p.defaultModel : (p.models[0] ?? '')
})

const switchingDefault = ref(false)

/** 点选列表行即切换默认模型并立即持久化（apiKey 留空表示保持库内已存密钥） */
async function setDefault(model: string) {
  const p = preset.value
  if (!p || switchingDefault.value || model === effectiveDefault.value) return
  switchingDefault.value = true
  try {
    await presetStore.updatePresetById(p.id, {
      name: p.name,
      protocol: p.protocol,
      baseUrl: p.baseUrl,
      apiKey: '',
      models: p.models,
      defaultModel: model,
      remark: p.remark,
      reasoningEffort: p.reasoningEffort,
      modelsUrl: p.modelsUrl,
      endpointPath: p.endpointPath,
    })
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('models.defaultSwitchFail'))
  } finally {
    switchingDefault.value = false
  }
}

const usingAgents = computed(() => {
  const p = preset.value
  if (!p) return []
  return agentStore.agents.filter((a) => a.presetId === p.id || a.imagePresetId === p.id)
})

async function remove() {
  const p = preset.value
  if (!p) return
  const ok = await confirmAction({
    title: t('common.delete'),
    message: t('models.deleteMsg', { name: p.name }),
    confirmText: t('common.delete'),
    danger: true,
  })
  if (!ok) return
  try {
    await presetStore.removePreset(p.id)
    router.push('/models')
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('models.deleteFailed'))
  }
}
</script>

<template>
  <div ref="rootRef" class="preset-detail">
    <template v-if="preset">
      <div class="profile-card">
        <div class="profile-header drag-region">
          <span class="preset-icon" :class="{ image: isImage }">
            <svg v-if="!isImage" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <circle cx="9" cy="9" r="2" />
              <path d="M21 15l-5-5L5 21" />
            </svg>
          </span>
          <div class="profile-title">
            <h2 class="name">
              {{ preset.name }}
              <span class="protocol-chip" :class="{ image: isImage }">{{ isImage ? t('models.imageProto') : t('models.chatProto') }}</span>
            </h2>
            <p class="desc">{{ preset.remark || t('models.noRemark') }}</p>
          </div>
        </div>

        <div class="meta-list">
          <div v-for="row in metaRows" :key="row.label" class="meta-row">
            <span class="label">{{ row.label }}</span>
            <div v-if="row.models" class="value model-list" :class="{ busy: switchingDefault }">
              <div
                v-for="m in preset.models"
                :key="m"
                class="model-row"
                :class="{ default: m === effectiveDefault }"
                :title="m === effectiveDefault ? undefined : t('presetForm.modelSetDefaultTitle')"
                @click="setDefault(m)"
              >
                <span class="model-id" :title="m">{{ m }}</span>
                <span v-if="m === effectiveDefault" class="default-badge">{{ t('presetForm.modelDefault') }}</span>
              </div>
            </div>
            <span v-else class="value" :class="{ warn: row.warn }">{{ row.value }}</span>
          </div>

          <div class="usage">
            <template v-if="usingAgents.length > 0">
              <span class="usage-label">{{ t('models.using', { n: usingAgents.length }) }}</span>
              <router-link
                v-for="a in usingAgents"
                :key="a.id"
                :to="`/contact/${a.id}`"
                class="usage-agent"
                :title="a.name"
              >
                <Avatar :name="a.name" :avatar="a.avatar" :size="22" />
                <span class="usage-name">{{ a.name }}</span>
              </router-link>
            </template>
            <span v-else class="usage-label">{{ t('models.noUsing') }}</span>
          </div>
        </div>

        <div class="actions">
          <button class="action-btn" @click="showApply = true">{{ t('models.applyAgents') }}</button>
          <button class="action-btn" @click="router.push(`/models/${preset.id}/edit`)">{{ t('common.edit') }}</button>
          <button class="action-btn danger" @click="remove">{{ t('common.delete') }}</button>
        </div>
      </div>
    </template>
    <div v-else class="not-found">{{ t('models.notFound') }}</div>

    <ApplyAgentsDialog
      v-if="showApply && preset"
      :preset="preset"
      @close="showApply = false"
      @applied="(n: number) => { showApply = false; showToast(t('models.applyDone', { n })) }"
    />
  </div>
</template>

<style scoped lang="scss">
.preset-detail {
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

  .preset-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 56px;
    height: 56px;
    border-radius: $radius-md;
    background: $bg-input;
    color: $text-secondary;
    flex-shrink: 0;

    svg {
      width: 28px;
      height: 28px;
    }

    &.image {
      color: $primary-color;
      background: rgba(var(--c-primary-rgb), 0.12);
    }
  }

  .name {
    font-size: $font-size-xl;
    font-weight: 600;
    color: $text-primary;

    .protocol-chip {
      display: inline-block;
      margin-left: 6px;
      font-size: $font-size-xs;
      font-weight: 400;
      line-height: 1;
      padding: 3px 7px;
      border-radius: $radius-sm;
      color: $text-tertiary;
      background: $bg-input;
      vertical-align: 3px;

      &.image {
        color: $primary-color;
        background: rgba(var(--c-primary-rgb), 0.12);
      }
    }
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

    &.warn {
      color: #fa9d3b;
    }
  }

  .value.model-list {
    flex: 1;
    min-width: 0;
    max-height: 96px;
    overflow-y: auto;
    word-break: normal;

    &.busy {
      pointer-events: none;
      opacity: 0.6;
    }
  }
}

// 与编辑页 ModelListEditor 同款行样式（详情页只做默认切换，无拖拽/编辑/删除）
.model-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 6px $spacing-sm;
  border-radius: $radius-sm;
  background: $bg-input;
  cursor: pointer;
  user-select: none;

  &:hover:not(.default) {
    background: $bg-hover;
  }

  &.default {
    cursor: default;
    box-shadow: inset 0 0 0 1px rgba(var(--c-primary-rgb), 0.45);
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

.default-badge {
  flex-shrink: 0;
  font-size: $font-size-xs;
  line-height: 1;
  padding: 3px 7px;
  border-radius: $radius-sm;
  color: $primary-color;
  background: rgba(var(--c-primary-rgb), 0.12);
}

.usage {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: $spacing-sm;
  margin-top: $spacing-sm;
  padding: $spacing-sm 0;

  .usage-label {
    font-size: $font-size-xs;
    color: $text-tertiary;
  }

  .usage-agent {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px $spacing-sm 2px 2px;
    border-radius: $radius-sm;
    transition: background $transition-fast;

    &:hover {
      background: $bg-hover;

      .usage-name {
        color: $primary-color;
      }
    }

    .usage-name {
      font-size: $font-size-xs;
      color: $text-secondary;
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

.action-btn {
  padding: 8px $spacing-xl;
  border-radius: $radius-sm;
  font-size: $font-size-base;
  cursor: pointer;
  transition: background $transition-fast;
  background: $bg-input;
  color: $text-primary;

  &:hover {
    background: $bg-hover;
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
