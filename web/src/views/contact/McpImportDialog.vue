<script setup lang="ts">
import { ref } from 'vue'
import type { McpServer, McpServerDraft } from '@/types'
import { useMcpStore } from '@/stores/mcp'
import { alertAction } from '@/composables/confirm'
import { showToast } from '@/composables/toast'
import { t } from '@/i18n'

const emit = defineEmits<{ close: []; imported: [firstId: string | null] }>()

const mcpStore = useMcpStore()

const importText = ref('')
const importParsed = ref<{ name: string; draft: McpServerDraft; checked: boolean; exists: boolean }[]>([])
const importBusy = ref(false)

/** 标准 mcpServers JSON → 服务器草稿清单；兼容带 mcpServers 包装、裸 name→config 对象两种形态 */
function parseImportText() {
  let obj: unknown
  try {
    obj = JSON.parse(importText.value)
  } catch {
    showToast(t('mcp.importInvalidJson'))
    return
  }
  let map: Record<string, unknown> | null = null
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    const o = obj as Record<string, unknown>
    const inner = o.mcpServers ?? o.mcp_servers
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) map = inner as Record<string, unknown>
    else map = o
  }
  if (!map) {
    showToast(t('mcp.importInvalidJson'))
    return
  }
  const asStringMap = (v: unknown): Record<string, string> | undefined => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
    const m: Record<string, string> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) m[k] = String(val)
    return m
  }
  const out: { name: string; draft: McpServerDraft; checked: boolean; exists: boolean }[] = []
  for (const [name, cfg] of Object.entries(map)) {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue
    const c = cfg as Record<string, unknown>
    const type = String(c.type ?? c.transport ?? '').toLowerCase()
    const command = typeof c.command === 'string' ? c.command.trim() : ''
    const url = typeof c.url === 'string' ? c.url.trim() : ''
    let transport: McpServer['transport']
    if (command) transport = 'stdio'
    else if (url) transport = type.includes('sse') ? 'sse' : 'streamable_http'
    else continue
    out.push({
      name,
      checked: true,
      exists: mcpStore.servers.some((s) => s.name === name),
      draft: {
        name,
        transport,
        command: transport === 'stdio' ? command : '',
        args: Array.isArray(c.args) ? (c.args as unknown[]).map((x) => String(x)).filter(Boolean) : [],
        env: asStringMap(c.env),
        url: transport === 'stdio' ? '' : url,
        headers: asStringMap(c.headers),
        usageNote: typeof c.usageNote === 'string' ? c.usageNote : undefined,
        enabled: c.disabled === true ? false : true,
      },
    })
  }
  if (out.length === 0) {
    showToast(t('mcp.importNothing'))
    return
  }
  importParsed.value = out
}

function onImportFile(ev: Event) {
  const f = (ev.target as HTMLInputElement).files?.[0]
  if (!f) return
  f.text().then((text) => {
    importText.value = text
    parseImportText()
  })
}

async function doImport() {
  if (importBusy.value) return
  importBusy.value = true
  let ok = 0
  let skip = 0
  let firstId: string | null = null
  try {
    for (const item of importParsed.value) {
      if (!item.checked) continue
      if (mcpStore.servers.some((s) => s.name === item.name)) {
        skip++
        continue
      }
      const created = await mcpStore.addServer(item.draft)
      if (!firstId) firstId = created.id
      ok++
    }
    showToast(t('mcp.importDone', { n: ok, m: skip }))
    emit('imported', ok > 0 ? firstId : null)
    emit('close')
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('common.opFailed'))
  } finally {
    importBusy.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="import-mask" @click.self="emit('close')">
      <div class="import-card">
        <h3 class="import-head">{{ t('mcp.importTitle') }}</h3>
        <textarea
          v-model="importText"
          class="import-text"
          rows="8"
          :placeholder="t('mcp.importPh')"
          spellcheck="false"
        />
        <div class="import-file-row">
          <label class="import-file-btn">
            <input type="file" accept=".json,.txt,application/json" class="hidden-file" @change="onImportFile" />
            {{ t('mcp.importPickFile') }}
          </label>
          <button type="button" class="import-parse-btn" @click="parseImportText">{{ t('mcp.importParse') }}</button>
        </div>
        <div v-if="importParsed.length" class="import-preview">
          <label v-for="item in importParsed" :key="item.name" class="import-item">
            <input v-model="item.checked" type="checkbox" />
            <span class="import-name">{{ item.name }}</span>
            <span class="import-meta">{{ item.draft.transport }} · {{ item.draft.command || item.draft.url }}</span>
            <span v-if="item.exists" class="import-exists">{{ t('mcp.importExists') }}</span>
          </label>
        </div>
        <p v-if="importParsed.length" class="import-hint">{{ t('mcp.importExistsHint') }}</p>
        <div class="import-actions">
          <button type="button" class="import-cancel" @click="emit('close')">{{ t('common.cancel') }}</button>
          <button
            type="button"
            class="import-ok"
            :disabled="importBusy || importParsed.length === 0"
            @click="doImport"
          >
            {{ t('mcp.importBtn', { n: importParsed.filter((x) => x.checked).length }) }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.import-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 220;
}

.import-card {
  width: 560px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  background: $bg-panel;
  border: 1px solid $border-color;
  border-radius: $radius-lg;
  box-shadow: $shadow-md;
  padding: $spacing-lg;
}

.import-head {
  margin: 0;
  font-size: $font-size-base;
  font-weight: 600;
  color: $text-primary;
}

.import-text {
  width: 100%;
  box-sizing: border-box;
  padding: $spacing-sm;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-family: var(--font-mono, monospace);
  font-size: $font-size-xs;
  line-height: 1.5;
  resize: vertical;

  &::placeholder {
    color: $text-tertiary;
  }

  &:focus {
    outline: 1px solid $primary-color;
  }
}

.import-file-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.hidden-file {
  display: none;
}

.import-file-btn,
.import-parse-btn {
  padding: 5px 14px;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-secondary;
  font-size: $font-size-xs;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast;

  &:hover {
    background: $bg-hover;
    color: $text-primary;
  }
}

.import-parse-btn {
  margin-left: auto;
}

.import-preview {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 200px;
  overflow-y: auto;
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  padding: $spacing-xs $spacing-sm;
}

.import-item {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 4px 2px;
  font-size: $font-size-sm;
  color: $text-primary;
  cursor: pointer;

  input {
    cursor: pointer;
    flex-shrink: 0;
  }

  .import-name {
    flex-shrink: 0;
    max-width: 160px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .import-meta {
    flex: 1;
    min-width: 0;
    font-size: $font-size-xs;
    color: $text-tertiary;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .import-exists {
    flex-shrink: 0;
    font-size: $font-size-xs;
    color: #fa9d3b;
  }
}

.import-hint {
  margin: 0;
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.import-actions {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-md;
}

.import-cancel,
.import-ok {
  padding: 6px 18px;
  border-radius: $radius-sm;
  font-size: $font-size-sm;
  cursor: pointer;
}

.import-cancel {
  border: 1px solid $border-color;
  background: transparent;
  color: $text-secondary;

  &:hover {
    background: $bg-hover;
  }
}

.import-ok {
  border: none;
  background: $primary-color;
  color: $text-white;

  &:hover:not(:disabled) {
    background: $primary-hover;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
</style>
