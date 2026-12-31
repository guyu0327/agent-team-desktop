<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useModelPresetStore } from '@/stores/modelPreset'
import { useBuiltinAgentStore } from '@/stores/builtinAgent'
import { saveBuiltinDefaultReview } from '@/api/builtinAgent'
import { showToast } from '@/composables/toast'
import Avatar from '@/components/common/Avatar.vue'
import TreeModelSelect from '@/components/common/TreeModelSelect.vue'
import { isChatProtocol } from '@/utils/preset'
import { t } from '@/i18n'

const props = defineProps<{ roleId: string }>()

const presetStore = useModelPresetStore()
const builtinStore = useBuiltinAgentStore()

const item = computed(() => builtinStore.findById(props.roleId))
const displayName = computed(() => (item.value ? builtinStore.displayName(item.value) : ''))
const displayDesc = computed(() => (item.value ? builtinStore.displayDescription(item.value) : ''))

const rootRef = ref<HTMLElement | null>(null)
// 列表切换角色时组件被路由复用（仅参数变化），详情滚动位置归零 + 草稿重置
watch(
  () => props.roleId,
  () => {
    rootRef.value?.scrollTo({ top: 0 })
    loadDraft()
  },
)

// —— 模型选择：空 = 自动（跟随会话模型），其余为对话模型（运营商 + 具体模型） ——
const draftPresetId = ref('')
const draftModelName = ref('')
const saving = ref(false)

function loadDraft() {
  const pinned = item.value?.pinnedPresetId ?? ''
  // 指定的模型可能已被删除：下拉没有该选项会显示空白且保存钮灰死，归一为「自动」（后端本就回落自动逻辑）
  draftPresetId.value = pinned && presetStore.findById(pinned) ? pinned : ''
  draftModelName.value = item.value?.pinnedModelName ?? ''
}

watch(item, loadDraft, { immediate: true })

const chatPresets = computed(() => presetStore.presets.filter((p) => isChatProtocol(p.protocol)))

const dirty = computed(() =>
  draftPresetId.value !== (item.value?.pinnedPresetId ?? '')
  || draftModelName.value !== (item.value?.pinnedModelName ?? ''))

async function save() {
  if (!item.value || !dirty.value || saving.value) return
  saving.value = true
  try {
    await builtinStore.savePreset(item.value.roleId, draftPresetId.value, draftModelName.value)
    showToast(t('builtin.saved'))
  } catch (e) {
    showToast(e instanceof Error ? e.message : t('common.opFailed'))
  } finally {
    saving.value = false
  }
}

// —— 新会话默认开启智能审批（全局开关，仅工具审批器卡片显示；切换即存，不影响已有会话） ——
const defaultReviewOn = ref(false)
const reviewBusy = ref(false)

watch(item, (v) => {
  defaultReviewOn.value = v?.defaultReviewEnabled === true
}, { immediate: true })

async function toggleDefaultReview() {
  if (reviewBusy.value || !item.value) return
  reviewBusy.value = true
  const next = !defaultReviewOn.value
  try {
    await saveBuiltinDefaultReview(item.value.roleId, next)
    defaultReviewOn.value = next
    // store 内对象必须同步：否则保存模型（savePreset 替换对象）或重进页面时，
    // watch 会拿旧 defaultReviewEnabled 把开关回写回拨动前的状态
    builtinStore.syncDefaultReview(item.value.roleId, next)
    showToast(t('builtin.saved'))
  } catch (e) {
    showToast(e instanceof Error ? e.message : t('common.opFailed'))
  } finally {
    reviewBusy.value = false
  }
}
</script>

<template>
  <div ref="rootRef" class="builtin-detail">
    <div v-if="item" class="form-card">
      <div class="head">
        <Avatar :name="displayName" :avatar="item.avatar" :size="56" />
        <div class="head-info">
          <div class="title-row">
            <h2 class="form-title">{{ displayName }}</h2>
            <span class="badge">{{ t('builtin.badge') }}</span>
          </div>
          <p class="desc">{{ displayDesc }}</p>
        </div>
      </div>

      <div class="section">
        <div class="section-title">{{ t('builtin.modelLabel') }}</div>
        <div class="model-row">
          <!-- 说明放悬浮 title：输入控件下方不跟说明段落（界面规范） -->
          <TreeModelSelect
            :presets="chatPresets"
            :preset-id="draftPresetId"
            :model-name="draftModelName"
            allow-empty
            :empty-label="t('builtin.autoModel')"
            :title="t('builtin.modelHint')"
            @update:preset-id="draftPresetId = $event"
            @update:model-name="draftModelName = $event"
          />
          <button type="button" class="btn primary" :disabled="!dirty || saving" @click="save">
            {{ saving ? t('common.saving') : t('builtin.save') }}
          </button>
        </div>
      </div>

      <div v-if="item.defaultReviewEnabled != null" class="section">
        <div class="default-review-row" :title="t('builtin.defaultReviewHint')">
          <div class="default-review-info">
            <span class="row-label">{{ t('builtin.defaultReviewLabel') }}</span>
          </div>
          <span
            class="switch"
            :class="{ on: defaultReviewOn, busy: reviewBusy }"
            @click="toggleDefaultReview"
          >
            <span class="knob"></span>
          </span>
        </div>
      </div>

      <div class="section">
        <div class="section-title">{{ t('builtin.promptLabel') }}</div>
        <pre class="prompt-block">{{ item.prompt }}</pre>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.builtin-detail {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: $spacing-xl $spacing-lg;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.form-card {
  width: 640px;
  max-width: 100%;
  background: $bg-panel;
  border-radius: $radius-lg;
  padding: $spacing-xxl;
  box-shadow: $shadow-md;
}

/* 单卡片内的功能分区：小节标题加分隔线，整体感与可分辨性兼顾 */
.section {
  margin-top: $spacing-lg;
  padding-top: $spacing-lg;
  border-top: 1px solid $border-color;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.section-title {
  font-size: $font-size-base;
  font-weight: 600;
  color: $text-primary;
}

.head {
  display: flex;
  gap: $spacing-md;
  align-items: center;

  .head-info {
    min-width: 0;
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
  }

  .form-title {
    margin: 0;
    font-size: $font-size-lg;
    font-weight: 600;
    color: $text-primary;
  }

  .badge {
    flex-shrink: 0;
    font-size: $font-size-xs;
    color: $primary-color;
    background: $primary-light;
    border-radius: 999px;
    padding: 2px 10px;
  }

  .desc {
    margin: $spacing-xs 0 0;
    font-size: $font-size-sm;
    color: $text-secondary;
    line-height: 1.6;
  }
}

.model-row {
  display: flex;
  gap: $spacing-sm;

  select.input {
    flex: 1;
    min-width: 0;
    cursor: pointer;
  }

  .btn {
    flex-shrink: 0;
    padding: 8px $spacing-xl;
    white-space: nowrap;
  }
}

.hint {
  margin: 0;
  font-size: $font-size-xs;
  color: $text-tertiary;
  line-height: 1.6;
}

.input {
  width: 100%;
  padding: 9px $spacing-md;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-base;

  &:focus {
    outline: 1px solid $primary-color;
  }

  option {
    background: $bg-panel;
    color: $text-primary;
  }
}

.btn {
  padding: 8px $spacing-xxl;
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

.default-review-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-md;

  .default-review-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .row-label {
    /* 开关行标签即该小节的标题（无独立 section-title），与「模型/角色设定」标题同级样式 */
    font-size: $font-size-base;
    font-weight: 600;
    color: $text-primary;
  }

  .switch {
    width: 34px;
    height: 20px;
    border-radius: 10px;
    background: $border-color;
    position: relative;
    cursor: pointer;
    flex-shrink: 0;
    transition: background $transition-fast;

    .knob {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: $bg-panel;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
      transition: transform $transition-fast;
    }

    &.on {
      background: #34a853;

      .knob {
        transform: translateX(14px);
      }
    }

    &.busy {
      opacity: 0.6;
      pointer-events: none;
    }
  }
}

.prompt-block {
  margin: 0;
  padding: $spacing-md;
  background: $bg-input;
  border-radius: $radius-sm;
  font-size: $font-size-xs;
  color: $text-secondary;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
