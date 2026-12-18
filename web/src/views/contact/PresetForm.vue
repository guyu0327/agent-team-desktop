<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { ModelPresetDraft, ModelPresetProtocol, ModelPresetTestResult } from '@/types'
import { useModelPresetStore } from '@/stores/modelPreset'
import { testModelPreset, fetchProviderModels } from '@/api/modelPreset'
import { isChatProtocol } from '@/utils/preset'
import { BUILTIN_PROVIDERS, matchProvider } from '@/utils/providers'
import ModelListEditor from './ModelListEditor.vue'
import ModelPickDialog from './ModelPickDialog.vue'
import { t } from '@/i18n'

const props = defineProps<{ id?: string }>()

const router = useRouter()
const presetStore = useModelPresetStore()

const isEdit = computed(() => !!props.id)
const existing = computed(() => (props.id ? presetStore.findById(props.id) : undefined))

// 两个页签：第三方模型供应商（内置清单自动填充）/ 自定义模型API（手填协议与地址）
type FormTab = 'provider' | 'custom'
const tab = ref<FormTab>('provider')

const form = reactive<ModelPresetDraft & { apiKey: string }>({
  name: '',
  protocol: 'openai-chat',
  baseUrl: '',
  apiKey: '',
  models: [],
  defaultModel: '',
  remark: '',
  reasoningEffort: '',
})

// 供应商模式：选中的内置供应商 key，'' 为未选
const providerKey = ref('')
const provider = computed(() => BUILTIN_PROVIDERS.find((p) => p.key === providerKey.value) ?? null)

const PROVIDER_GROUPS = computed(() => [
  { group: t('models.groupChat'), items: BUILTIN_PROVIDERS.filter((p) => !p.image) },
  { group: t('models.groupImage'), items: BUILTIN_PROVIDERS.filter((p) => p.image) },
])

// /models/add 与 /models/:id/edit 复用同一组件实例，路由切换时需重放表单回显；
// 编辑旧预设按「地址+协议」匹配内置供应商，匹配上则进供应商页签并选中，否则落自定义页签
function syncForm() {
  const e = existing.value
  form.name = e?.name ?? ''
  form.protocol = e?.protocol ?? 'openai-chat'
  form.baseUrl = e?.baseUrl ?? ''
  form.apiKey = ''
  form.models = [...(e?.models ?? [])]
  form.defaultModel = e?.defaultModel ?? ''
  form.remark = e?.remark ?? ''
  form.reasoningEffort = e?.reasoningEffort ?? ''
  const matched = e ? matchProvider(e.baseUrl, e.protocol) : undefined
  // 新建默认供应商页签；编辑按地址匹配内置供应商，匹配上则供应商页签，否则自定义页签
  tab.value = !e || matched ? 'provider' : 'custom'
  providerKey.value = matched?.key ?? ''
  fetchError.value = ''
  testResult.value = null
  fetchSeq++
}

watch(() => props.id, syncForm, { immediate: true })

const REASONING_OPTIONS = [
  { value: '', labelKey: 'presetForm.reasoningDefault' },
  { value: 'low', labelKey: 'presetForm.reasoningLow' },
  { value: 'medium', labelKey: 'presetForm.reasoningMedium' },
  { value: 'high', labelKey: 'presetForm.reasoningHigh' },
  { value: 'xhigh', labelKey: 'presetForm.reasoningXhigh' },
  { value: 'max', labelKey: 'presetForm.reasoningMax' },
] as const

const PROTOCOL_OPTIONS = computed<{ value: ModelPresetProtocol; label: string }[]>(() => [
  { value: 'openai-chat', label: t('models.protocolChat') },
  { value: 'anthropic-chat', label: t('models.protocolAnthropic') },
  { value: 'gemini-chat', label: t('models.protocolGemini') },
  { value: 'dashscope-image', label: t('models.protocolDashscope') },
  { value: 'openai-image', label: t('models.protocolOpenaiImage') },
  { value: 'siliconflow-image', label: t('models.protocolSiliconflow') },
])

const BASE_URL_PLACEHOLDERS = computed<Record<ModelPresetProtocol, string>>(() => ({
  'openai-chat': t('presetForm.urlPhChat'),
  'anthropic-chat': t('presetForm.urlPhAnthropic'),
  'gemini-chat': t('presetForm.urlPhGemini'),
  'dashscope-image': t('presetForm.urlPhDashscope'),
  'openai-image': t('presetForm.urlPhOpenaiImage'),
  'siliconflow-image': t('presetForm.urlPhSiliconflow'),
}))

// 框架按协议在地址后拼接固定端点，输入框下方实时预览最终请求地址（仅对话类有拼接）：
// OpenAI 扩展会识别地址末尾的版本段（/v1、/v3 等），此时不重复补 /v1；
// Gemini 的端点含模型名称，取点选的默认模型随表单实时带入
// 实际生效的默认模型：优先用户点选的（须在列表内），否则回落列表第一个
const defaultModel = computed(() =>
  form.defaultModel && form.models.includes(form.defaultModel) ? form.defaultModel : (form.models[0] ?? ''),
)

const urlPreview = computed(() => {
  if (!isChatProtocol(form.protocol)) return ''
  const base = form.baseUrl.trim().replace(/\/+$/, '')
  const endpoint =
    form.protocol === 'openai-chat'
      ? /\/v\d+$/.test(base)
        ? '/chat/completions'
        : '/v1/chat/completions'
      : form.protocol === 'anthropic-chat'
        ? '/v1/messages'
        : `/v1beta/models/${defaultModel.value || t('presetForm.urlModelPh')}:generateContent`
  return base + endpoint
})

// ---- 模型列表拉取：拉取成功后弹出选择窗口，挑选多少个就追加多少个 ----
const fetching = ref(false)
const fetchError = ref('')
const showPick = ref(false)
const pickList = ref<string[]>([])
// 请求序号：路由切换/重新拉取时令在途响应作废，防止旧结果写进新表单
let fetchSeq = 0

async function fetchModels() {
  if (fetching.value || !form.baseUrl.trim()) return
  const seq = ++fetchSeq
  fetching.value = true
  fetchError.value = ''
  try {
    const res = await fetchProviderModels({
      presetId: props.id,
      protocol: form.protocol,
      baseUrl: form.baseUrl,
      apiKey: form.apiKey,
      modelsUrl: provider.value?.modelsUrl ?? '',
    })
    if (seq !== fetchSeq) return
    pickList.value = res.models
    showPick.value = true
  } catch (e) {
    if (seq !== fetchSeq) return
    fetchError.value = e instanceof Error ? e.message : t('presetForm.modelFetchFail')
  } finally {
    if (seq === fetchSeq) fetching.value = false
  }
}

/** 弹窗确认：把挑选的模型按拉取顺序追加进列表（与已有项天然不重，弹窗内已禁选重复项） */
function onPickConfirm(selected: string[]) {
  form.models = [...form.models, ...selected]
  showPick.value = false
}

// 默认模型始终归一到列表内：首次添加取第一项；点选的默认被删除/清空列表后回落第一项
watch(
  () => form.models,
  () => {
    if (!form.models.includes(form.defaultModel)) {
      form.defaultModel = form.models[0] ?? ''
    }
  },
)

// 选中供应商：地址/协议/显示名自动填充，清空旧列表；密钥已填时自动重新拉取模型列表
function onProviderChange() {
  const p = provider.value
  if (!p) return
  form.protocol = p.protocol
  form.baseUrl = p.baseUrl
  form.models = []
  form.name = t(p.labelKey)
  fetchError.value = ''
  testResult.value = null
  if (form.apiKey.trim()) {
    fetchModels()
  }
}

// 填入 API 密钥后自动获取模型列表（600ms 防抖，停顿即触发）；换密钥会重新拉取，
// 想用库内已存密钥（编辑态）走「重新获取」按钮
let keyTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => form.apiKey,
  (v) => {
    if (!v.trim()) return
    if (keyTimer) clearTimeout(keyTimer)
    keyTimer = setTimeout(fetchModels, 600)
  },
)

// 手动添加按钮：让模型列表编辑器进入行内新增态（列表末尾出现输入行）
const editorRef = ref<{ startAdd: () => void } | null>(null)

// ---- 保存 ----
const saving = ref(false)
const formError = ref('')

function validate(): string {
  if (!form.baseUrl.trim()) return t('presetForm.errBaseUrl')
  if (form.models.length === 0) return t('presetForm.errModels')
  return ''
}

/** 显示名自动推导：供应商页签取供应商名，自定义页签取地址域名 */
function derivedName(): string {
  if (tab.value === 'provider' && provider.value) return t(provider.value.labelKey)
  const b = form.baseUrl.trim()
  try {
    const u = new URL(b)
    if (u.host) return u.host
  } catch {
    // 非法地址走纯文本剥离
  }
  return b.replace(/^https?:\/\//, '').split('/')[0] || b
}

async function save() {
  const err = validate()
  if (err) {
    formError.value = err
    return
  }
  saving.value = true
  formError.value = ''
  try {
    const draft: ModelPresetDraft & { apiKey: string } = { ...form, name: derivedName() }
    if (isEdit.value && props.id) {
      await presetStore.updatePresetById(props.id, draft)
      router.push(`/models/${props.id}`)
    } else {
      const preset = await presetStore.addPreset(draft)
      router.push(`/models/${preset.id}`)
    }
  } catch (e) {
    formError.value = e instanceof Error ? e.message : t('presetForm.errSave')
  } finally {
    saving.value = false
  }
}

function cancel() {
  router.back()
}

// ---- 测试连接（对点选的默认模型） ----
const testable = computed(() => isChatProtocol(form.protocol) && form.models.length > 0)

const testing = ref(false)
const testResult = ref<ModelPresetTestResult | null>(null)

// 表单内容变化后旧测试结果即失效
watch(
  () => [form.protocol, form.baseUrl, form.apiKey, form.reasoningEffort, form.models.join('\n'), form.defaultModel],
  () => {
    testResult.value = null
  },
)

async function testConnection() {
  if (testing.value || !testable.value || !form.baseUrl.trim()) return
  testing.value = true
  testResult.value = null
  try {
    testResult.value = await testModelPreset({
      presetId: props.id,
      name: derivedName(),
      protocol: form.protocol,
      baseUrl: form.baseUrl,
      apiKey: form.apiKey,
      reasoningEffort: form.reasoningEffort,
      model: defaultModel.value,
    })
  } catch (e) {
    testResult.value = {
      ok: false,
      latencyMs: 0,
      reply: '',
      message: e instanceof Error ? e.message : t('presetForm.testFailed'),
    }
  } finally {
    testing.value = false
  }
}

function latencyText(ms: number) {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}
</script>

<template>
  <div class="preset-form">
    <div class="form-card">
      <h2 class="form-title">{{ isEdit ? t('presetForm.editTitle', { name: existing?.name ?? '' }) : t('presetForm.addTitle') }}</h2>

      <div class="tabs">
        <button type="button" class="tab" :class="{ active: tab === 'provider' }" @click="tab = 'provider'">
          {{ t('presetForm.tabProvider') }}
        </button>
        <button type="button" class="tab" :class="{ active: tab === 'custom' }" @click="tab = 'custom'">
          {{ t('presetForm.tabCustom') }}
        </button>
      </div>

      <div v-if="tab === 'provider'" class="field">
        <label class="label required">{{ t('presetForm.providerLabel') }}</label>
        <select v-model="providerKey" class="input" @change="onProviderChange">
          <option value="" disabled>{{ t('presetForm.providerPh') }}</option>
          <optgroup v-for="g in PROVIDER_GROUPS" :key="g.group" :label="g.group">
            <option v-for="p in g.items" :key="p.key" :value="p.key">{{ t(p.labelKey) }}</option>
          </optgroup>
        </select>
      </div>
      <div v-else class="field">
        <label class="label required" :title="t('models.typeHint')">{{ t('models.typeLabel') }}</label>
        <select v-model="form.protocol" class="input">
          <option v-for="opt in PROTOCOL_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
        </select>
      </div>

      <div class="field">
        <label class="label required">{{ t('models.apiLabel') }}</label>
        <input v-model="form.baseUrl" class="input" :placeholder="BASE_URL_PLACEHOLDERS[form.protocol]" />
        <p v-if="urlPreview" class="url-preview">{{ t('presetForm.urlPreview', { url: urlPreview }) }}</p>
      </div>

      <div class="field">
        <label class="label">{{ t('models.keyLabel') }}</label>
        <input
          v-model="form.apiKey"
          class="input"
          type="password"
          :placeholder="existing ? (existing.hasKey ? t('presetForm.keyPhExisting') : t('presetForm.keyPhMissing')) : t('presetForm.keyPhNew')"
          autocomplete="off"
        />
      </div>

      <div class="field">
        <div class="models-head">
          <label class="label required">{{ t('presetForm.modelsLabel') }}</label>
          <div class="head-actions">
            <button
              type="button"
              class="mini-btn"
              :disabled="fetching || !form.baseUrl.trim()"
              @click="fetchModels"
            >
              {{ fetching ? t('presetForm.modelFetching') : t('presetForm.modelFetch') }}
            </button>
            <button type="button" class="mini-btn" @click="editorRef?.startAdd()">
              {{ t('presetForm.modelManual') }}
            </button>
          </div>
        </div>
        <ModelListEditor ref="editorRef" v-model:models="form.models" :default-model="form.defaultModel" @select="form.defaultModel = $event" />
        <p v-if="fetchError" class="error">{{ fetchError }}</p>
      </div>

      <div class="field">
        <label class="label">{{ t('models.remarkLabel') }}</label>
        <input v-model="form.remark" class="input" maxlength="50" :placeholder="t('presetForm.remarkPh')" />
      </div>

      <div v-if="isChatProtocol(form.protocol)" class="field">
        <label class="label" :title="t('presetForm.reasoningHint')">{{ t('presetForm.reasoningLabel') }}</label>
        <select v-model="form.reasoningEffort" class="input">
          <option v-for="opt in REASONING_OPTIONS" :key="opt.value" :value="opt.value">{{ t(opt.labelKey) }}</option>
        </select>
      </div>

      <p v-if="formError" class="error">{{ formError }}</p>

      <ModelPickDialog
        v-if="showPick"
        :models="pickList"
        :existing="form.models"
        @close="showPick = false"
        @confirm="onPickConfirm"
      />

      <p v-if="testResult" class="test-result" :class="testResult.ok ? 'ok' : 'fail'">
        <template v-if="testResult.ok">{{ t('presetForm.testOk') }} · {{ latencyText(testResult.latencyMs) }}<template v-if="testResult.reply"> · {{ testResult.reply }}</template></template>
        <template v-else>{{ testResult.message }}</template>
      </p>

      <div class="actions">
        <button
          class="btn test-btn"
          :disabled="testing || !testable || !form.baseUrl.trim()"
          :title="testable ? undefined : t('presetForm.testDisabled')"
          @click="testConnection"
        >
          {{ testing ? t('presetForm.testing') : t('presetForm.test') }}
        </button>
        <button class="btn" @click="cancel">{{ t('common.cancel') }}</button>
        <button class="btn primary" :disabled="saving" @click="save">
          {{ saving ? t('settings.saving') : isEdit ? t('common.save') : t('message.create') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.preset-form {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  justify-content: center;
  padding: $spacing-xxl * 2 $spacing-lg;
}

.form-card {
  width: 520px;
  align-self: flex-start;
  background: $bg-panel;
  border-radius: $radius-lg;
  padding: $spacing-xxl;
  box-shadow: $shadow-md;
  display: flex;
  flex-direction: column;
  gap: $spacing-lg;
}

.form-title {
  font-size: $font-size-lg;
  font-weight: 600;
  color: $text-primary;
}

.tabs {
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: $radius-sm;
  background: $bg-input;

  .tab {
    flex: 1;
    padding: 7px 0;
    border-radius: $radius-sm;
    font-size: $font-size-sm;
    color: $text-secondary;
    cursor: pointer;
    transition: background $transition-fast, color $transition-fast;

    &:hover {
      color: $text-primary;
    }

    &.active {
      background: $bg-panel;
      color: $primary-color;
      font-weight: 600;
    }
  }
}

.field {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: $font-size-sm;
  color: $text-secondary;

  &.required::after {
    content: ' *';
    color: #fa5151;
  }
}

.input {
  width: 100%;
  padding: 9px $spacing-md;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-base;

  &::placeholder {
    color: $text-tertiary;
  }

  &:focus {
    outline: 1px solid $primary-color;
  }
}

select.input {
  cursor: pointer;

  option,
  optgroup {
    background: $bg-panel;
    color: $text-primary;
  }
}

.models-head {
  display: flex;
  align-items: center;
  justify-content: space-between;

  .head-actions {
    display: flex;
    gap: $spacing-sm;
  }

  .mini-btn {
    padding: 4px $spacing-md;
    border-radius: $radius-sm;
    background: $bg-input;
    color: $text-secondary;
    font-size: $font-size-xs;
    cursor: pointer;
    transition: background $transition-fast, color $transition-fast;

    &:hover:not(:disabled) {
      background: $bg-hover;
      color: $primary-color;
    }

    &:disabled {
      color: $text-tertiary;
      cursor: not-allowed;
    }
  }
}

.error {
  font-size: $font-size-xs;
  color: #fa5151;
}

// API 地址下方的最终请求地址预览（框架拼接固定端点，随输入实时变化）
.url-preview {
  font-size: $font-size-xs;
  color: $text-tertiary;
  word-break: break-all;
  line-height: 1.5;
}

.test-result {
  font-size: $font-size-xs;
  word-break: break-all;

  &.ok {
    color: #07c160;
  }

  &.fail {
    color: #fa5151;
  }
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-md;
  padding-top: $spacing-sm;
  border-top: 1px solid $border-color;

  .test-btn {
    margin-right: auto;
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
</style>
