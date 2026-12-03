<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { McpServerDraft, McpServer } from '@/types'
import { useMcpStore } from '@/stores/mcp'
import McpImportDialog from './McpImportDialog.vue'
import { t } from '@/i18n'

const props = defineProps<{ id?: string }>()

const router = useRouter()
const mcpStore = useMcpStore()

const isEdit = computed(() => !!props.id)
const existing = computed(() => (props.id ? mcpStore.findById(props.id) : undefined))

const form = reactive({
  name: '',
  transport: 'stdio' as McpServer['transport'],
  command: '',
  argsText: '',
  envText: '',
  url: '',
  headersText: '',
  usageNote: '',
  enabled: true,
})

// /mcp/add 与 /mcp/:id/edit 复用同一组件实例，路由切换时需重放表单回显；
// env/headers 敏感项不回显原文，留空＝保持不变（占位符提示是否已配置）
function syncForm() {
  const e = existing.value
  form.name = e?.name ?? ''
  form.transport = e?.transport ?? 'stdio'
  form.command = e?.command ?? ''
  form.argsText = e ? e.args.join('\n') : ''
  form.envText = ''
  form.url = e?.url ?? ''
  form.headersText = ''
  form.usageNote = e?.usageNote ?? ''
  form.enabled = e?.enabled ?? true
  formError.value = ''
}

watch(
  () => props.id,
  () => {
    // 刷新后直进编辑页时列表尚空：先拉一次再回显，避免表单空白
    if (!mcpStore.servers.length) {
      mcpStore
        .loadServers()
        .catch(() => {})
        .finally(syncForm)
    } else {
      syncForm()
    }
  },
  { immediate: true },
)

const saving = ref(false)
const formError = ref('')

/** 多行文本转键值对：每行 KEY=VALUE，忽略空行与 # 注释行 */
function parseKeyValue(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const raw = line.trim()
    if (!raw || raw.startsWith('#')) continue
    const eq = raw.indexOf('=')
    if (eq <= 0) {
      throw new Error(t('mcp.kvLineInvalid', { line: raw }))
    }
    out[raw.slice(0, eq).trim()] = raw.slice(eq + 1).trim()
  }
  return out
}

function validate(): string {
  if (!form.name.trim()) return t('mcp.nameRequired')
  if (form.transport === 'stdio' && !form.command.trim()) return t('mcp.commandRequired')
  if (form.transport !== 'stdio' && !form.url.trim().startsWith('http')) return t('mcp.urlInvalid')
  return ''
}

async function save() {
  if (saving.value) return
  const err = validate()
  if (err) {
    formError.value = err
    return
  }
  let env: Record<string, string> | null = null
  let headers: Record<string, string> | null = null
  try {
    if (form.transport === 'stdio') {
      if (form.envText.trim()) env = parseKeyValue(form.envText)
    } else if (form.headersText.trim()) {
      headers = parseKeyValue(form.headersText)
    }
  } catch (e) {
    formError.value = e instanceof Error ? e.message : t('common.saveFailed')
    return
  }
  const draft: McpServerDraft = {
    name: form.name.trim(),
    transport: form.transport,
    command: form.command.trim(),
    args: form.argsText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#')),
    env,
    url: form.url.trim(),
    headers,
    usageNote: form.usageNote.trim(),
    enabled: form.enabled,
  }
  saving.value = true
  formError.value = ''
  try {
    if (isEdit.value && props.id) {
      const updated = await mcpStore.updateServerById(props.id, draft)
      router.push(`/mcp/${updated.id}`)
    } else {
      const created = await mcpStore.addServer(draft)
      router.push(`/mcp/${created.id}`)
    }
  } catch (e) {
    formError.value = e instanceof Error ? e.message : t('common.saveFailed')
  } finally {
    saving.value = false
  }
}

function cancel() {
  router.back()
}

// 从 JSON 导入（接入窗口右上角入口）：导入完成后跳到第一台新服务器的详情
const showImport = ref(false)

function onImported(firstId: string | null) {
  showImport.value = false
  if (firstId) router.push(`/mcp/${firstId}`)
}
</script>

<template>
  <div class="mcp-form">
    <div class="form-card">
      <div class="form-title-row">
        <h2 class="form-title">{{ isEdit ? t('mcp.editTitle', { name: existing?.name ?? '' }) : t('mcp.addTitle') }}</h2>
        <button v-if="!isEdit" type="button" class="import-open-btn" @click="showImport = true">
          {{ t('mcp.importTitle') }}
        </button>
      </div>

      <div class="field">
        <label class="label required">{{ t('mcp.nameLabel') }}</label>
        <input v-model="form.name" class="input" maxlength="40" :placeholder="t('mcp.namePh')" spellcheck="false" />
      </div>

      <div class="field">
        <label class="label required" :title="t('mcp.transportHint')">{{ t('mcp.transportLabel') }}</label>
        <select v-model="form.transport" class="input">
          <option value="stdio">{{ t('mcp.transportStdio') }}</option>
          <option value="sse">{{ t('mcp.transportSse') }}</option>
          <option value="streamable_http">{{ t('mcp.transportHttp') }}</option>
        </select>
        <p class="hint">{{ t('mcp.transportHint') }}</p>
      </div>

      <template v-if="form.transport === 'stdio'">
        <div class="field">
          <label class="label required">{{ t('mcp.commandLabel') }}</label>
          <input v-model="form.command" class="input" :placeholder="t('mcp.commandPh')" spellcheck="false" />
        </div>
        <div class="field">
          <label class="label">{{ t('mcp.argsLabel') }}</label>
          <textarea v-model="form.argsText" class="input area" rows="3" :placeholder="t('mcp.argsPh')" spellcheck="false" />
        </div>
        <div class="field">
          <label class="label">{{ t('mcp.envLabel') }}</label>
          <textarea
            v-model="form.envText"
            class="input area"
            rows="3"
            :placeholder="existing ? (existing.hasEnv ? t('mcp.secretKeep') : t('mcp.envPh')) : t('mcp.envPh')"
            spellcheck="false"
          />
          <p v-if="existing && existing.hasEnv && form.envText.trim()" class="hint">{{ t('mcp.secretOverwrite') }}</p>
        </div>
      </template>

      <template v-else>
        <div class="field">
          <label class="label required">{{ t('mcp.urlLabel') }}</label>
          <input v-model="form.url" class="input" :placeholder="t('mcp.urlPh')" spellcheck="false" />
        </div>
        <div class="field">
          <label class="label">{{ t('mcp.headersLabel') }}</label>
          <textarea
            v-model="form.headersText"
            class="input area"
            rows="3"
            :placeholder="existing ? (existing.hasHeaders ? t('mcp.secretKeep') : t('mcp.headersPh')) : t('mcp.headersPh')"
            spellcheck="false"
          />
          <p v-if="existing && existing.hasHeaders && form.headersText.trim()" class="hint">{{ t('mcp.secretOverwrite') }}</p>
        </div>
      </template>

      <div class="field">
        <label class="label">{{ t('mcp.usageNoteLabel') }}</label>
        <textarea v-model="form.usageNote" class="input area" rows="3" :placeholder="t('mcp.usageNotePh')" />
        <p class="hint">{{ t('mcp.usageNoteHint') }}</p>
      </div>

      <div class="field check-field">
        <label class="label check">
          <input v-model="form.enabled" type="checkbox" />
          <span>{{ t('mcp.enabledLabel') }}</span>
        </label>
        <p class="hint">{{ t('mcp.enabledHint') }}</p>
      </div>

      <p v-if="formError" class="error">{{ formError }}</p>

      <div class="actions">
        <button class="btn" @click="cancel">{{ t('common.cancel') }}</button>
        <button class="btn primary" :disabled="saving" @click="save">
          {{ saving ? t('common.saving') : isEdit ? t('common.save') : t('common.create') }}
        </button>
      </div>
    </div>

    <McpImportDialog v-if="showImport" @close="showImport = false" @imported="onImported" />
  </div>
</template>

<style scoped lang="scss">
.mcp-form {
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

.form-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-md;
}

.form-title {
  font-size: $font-size-lg;
  font-weight: 600;
  color: $text-primary;
}

.import-open-btn {
  padding: 5px 12px;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  background: transparent;
  color: $text-secondary;
  font-size: $font-size-xs;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast;

  &:hover {
    background: $bg-hover;
    color: $primary-color;
  }
}

.field {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.check-field {
  .hint {
    margin-top: 0;
  }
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

  &.check {
    cursor: pointer;
    color: $text-primary;
    font-size: $font-size-base;

    input {
      cursor: pointer;
    }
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

  &.area {
    resize: vertical;
    font-family: var(--font-mono, monospace);
    font-size: $font-size-sm;
    line-height: 1.6;
  }
}

select.input {
  cursor: pointer;

  option {
    background: $bg-panel;
    color: $text-primary;
  }
}

.hint {
  font-size: $font-size-xs;
  color: $text-tertiary;
  line-height: 1.5;
}

.error {
  font-size: $font-size-xs;
  color: #fa5151;
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-md;
  padding-top: $spacing-sm;
  border-top: 1px solid $border-color;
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
