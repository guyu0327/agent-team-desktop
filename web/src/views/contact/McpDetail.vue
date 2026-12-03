<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMcpStore } from '@/stores/mcp'
import { alertAction, confirmAction } from '@/composables/confirm'
import { showToast } from '@/composables/toast'
import { t } from '@/i18n'

const props = defineProps<{ id: string }>()

const router = useRouter()
const mcpStore = useMcpStore()

// 进详情页刷新一次：连接状态/工具数/失败原因是连接实时值，列表缓存可能已过期
onMounted(() => {
  mcpStore.loadServers().catch(() => {})
})

const server = computed(() => mcpStore.findById(props.id))

/** 工具数量点击弹出的清单：名称+服务器自述介绍 */
const showTools = ref(false)
const toolEntries = computed(() => (server.value?.connected ? server.value.tools : []))

const rootRef = ref<HTMLElement | null>(null)
const reconnecting = ref(false)
const toggling = ref(false)

// 列表切换服务器时组件被路由复用（仅参数变化），详情滚动位置需归零并重取连接状态
watch(
  () => props.id,
  () => {
    rootRef.value?.scrollTo({ top: 0 })
    mcpStore.loadServers().catch(() => {})
  },
)

const transportLabel = computed(() => {
  const s = server.value
  if (!s) return ''
  return s.transport === 'stdio'
    ? t('mcp.transportStdio')
    : s.transport === 'sse'
      ? t('mcp.transportSse')
      : t('mcp.transportHttp')
})

/** 第二行主标识：本地命令带参数完整展示，远程显示地址 */
const targetValue = computed(() => {
  const s = server.value
  if (!s) return ''
  return s.transport === 'stdio'
    ? [s.command, ...s.args].filter(Boolean).join(' ')
    : s.url
})

// 状态 chip：停用 > 连接失败 > 已连接 > 未连接
const statusChip = computed(() => {
  const s = server.value
  if (!s) return { key: 'mcp.disconnected', cls: '' }
  if (!s.enabled) return { key: 'mcp.disabled', cls: 'off' }
  if (s.connected) return { key: 'mcp.connected', cls: 'ok' }
  return { key: 'mcp.disconnected', cls: s.error ? 'fail' : '' }
})

const metaRows = computed(() => {
  const s = server.value
  if (!s) return []
  const rows: { label: string; value: string; warn?: boolean }[] = [
    { label: t('mcp.transportLabel'), value: transportLabel.value },
    { label: s.transport === 'stdio' ? t('mcp.commandLabel') : t('mcp.urlLabel'), value: targetValue.value },
    {
      label: t('mcp.envStateLabel'),
      value: s.transport === 'stdio' ? (s.hasEnv ? t('mcp.configured') : t('mcp.notConfigured')) : '—',
    },
    {
      label: t('mcp.headersStateLabel'),
      value: s.transport === 'stdio' ? '—' : s.hasHeaders ? t('mcp.configured') : t('mcp.notConfigured'),
    },
  ]
  if (s.usageNote) {
    rows.push({ label: t('mcp.usageNoteLabel'), value: s.usageNote })
  }
  if (s.enabled && !s.connected && s.error) {
    rows.push({ label: t('mcp.errorLabel'), value: s.error, warn: true })
  }
  return rows
})

async function toggleEnabled() {
  const s = server.value
  if (!s || toggling.value) return
  toggling.value = true
  try {
    await mcpStore.setEnabled(s.id, !s.enabled)
    showToast(s.enabled ? t('mcp.disabled') : t('mcp.enabledLabel'))
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('common.saveFailed'))
  } finally {
    toggling.value = false
  }
}

async function reconnect() {
  const s = server.value
  if (!s || reconnecting.value) return
  reconnecting.value = true
  try {
    const fresh = await mcpStore.reconnectServerById(s.id)
    showToast(fresh.connected ? t('mcp.reconnectOk', { n: fresh.toolCount }) : fresh.error || t('mcp.reconnectFail'))
  } catch (e) {
    showToast(e instanceof Error ? e.message : t('mcp.reconnectFail'))
  } finally {
    reconnecting.value = false
  }
}

async function remove() {
  const s = server.value
  if (!s) return
  const ok = await confirmAction({
    title: t('mcp.deleteTitle'),
    message: t('mcp.deleteMsg', { name: s.name }),
    confirmText: t('common.delete'),
    danger: true,
  })
  if (!ok) return
  try {
    await mcpStore.removeServer(s.id)
    router.push('/mcp')
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('common.saveFailed'))
  }
}
</script>

<template>
  <div ref="rootRef" class="mcp-detail">
    <template v-if="server">
      <div class="profile-card">
        <div class="profile-header drag-region">
          <span class="server-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="4" width="18" height="7" rx="2" />
              <rect x="3" y="13" width="18" height="7" rx="2" />
              <path d="M7 7.5h.01M7 16.5h.01" />
            </svg>
          </span>
          <div class="profile-title">
            <h2 class="name">
              {{ server.name }}
              <span class="status-chip" :class="statusChip.cls">{{ t(statusChip.key) }}</span>
            </h2>
            <p class="desc">{{ targetValue || t('mcp.notSet') }}</p>
          </div>
        </div>

        <div class="meta-list">
          <div v-for="row in metaRows" :key="row.label" class="meta-row">
            <span class="label">{{ row.label }}</span>
            <span class="value" :class="{ warn: row.warn }">{{ row.value }}</span>
          </div>

          <div class="meta-row">
            <span class="label">{{ t('mcp.toolCountLabel') }}</span>
            <span
              v-if="server.connected"
              class="value value-link"
              role="button"
              :title="t('mcp.toolListTip')"
              @click="showTools = true"
            >{{ t('mcp.toolCount', { n: server.toolCount }) }}</span>
            <span v-else class="value">—</span>
          </div>
        </div>

        <Teleport to="body">
          <div v-if="showTools" class="tools-mask" @click.self="showTools = false">
            <div class="tools-card">
              <div class="tools-head">
                <h3 class="tools-title">{{ t('mcp.toolListLabel') }} · {{ server.name }}（{{ server.toolCount }}）</h3>
                <button type="button" class="tools-close" @click="showTools = false">✕</button>
              </div>
              <div class="tools-list">
                <div v-for="tool in toolEntries" :key="tool.name" class="tool-entry">
                  <span class="tool-entry-name">{{ tool.name }}</span>
                  <p class="tool-entry-desc">{{ tool.description || t('mcp.toolNoDesc') }}</p>
                </div>
                <p v-if="toolEntries.length === 0" class="tools-empty">{{ t('mcp.toolEmpty') }}</p>
              </div>
            </div>
          </div>
        </Teleport>

        <p v-if="server.enabled && server.connected" class="enabled-hint">{{ t('mcp.enabledHint') }}</p>

        <div class="actions">
          <button class="action-btn" :disabled="toggling" @click="toggleEnabled">
            {{ server.enabled ? t('mcp.disable') : t('mcp.enable') }}
          </button>
          <button class="action-btn" :disabled="reconnecting || !server.enabled" :title="server.enabled ? undefined : t('mcp.disabledHint')" @click="reconnect">
            {{ reconnecting ? t('mcp.reconnecting') : t('mcp.reconnect') }}
          </button>
          <button class="action-btn" @click="router.push(`/mcp/${server.id}/edit`)">{{ t('common.edit') }}</button>
          <button class="action-btn danger" @click="remove">{{ t('common.delete') }}</button>
        </div>
      </div>
    </template>
    <div v-else class="not-found">{{ t('mcp.notFound') }}</div>
  </div>
</template>

<style scoped lang="scss">
.mcp-detail {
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

  .server-icon {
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
  }

  .name {
    font-size: $font-size-xl;
    font-weight: 600;
    color: $text-primary;

    .status-chip {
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

      &.ok {
        color: #07c160;
        background: rgba(7, 193, 96, 0.1);
      }

      &.fail {
        color: #fa5151;
        background: rgba(250, 81, 81, 0.1);
      }

      &.off {
        color: $text-tertiary;
        background: $bg-input;
      }
    }
  }

  .desc {
    margin-top: $spacing-xs;
    font-size: $font-size-sm;
    color: $text-tertiary;
    word-break: break-all;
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
}

// 工具数量可点击 + 工具清单弹窗（名称+服务器自述介绍）
.value-link {
  color: -color;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

// 工具数量可点击 + 工具清单弹窗（名称+服务器自述介绍），观感对齐应用既有弹窗
.value-link {
  color: $primary-color;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.tools-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 220;
}

.tools-card {
  width: 560px;
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  background: $bg-panel;
  border: 1px solid $border-color;
  border-radius: $radius-lg;
  box-shadow: $shadow-md;
  padding: $spacing-lg;
}

.tools-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-md;
  padding-bottom: $spacing-md;
  border-bottom: 1px solid $border-color;
}

.tools-title {
  margin: 0;
  font-size: $font-size-base;
  font-weight: 600;
  color: $text-primary;
}

.tools-close {
  border: none;
  background: none;
  color: $text-tertiary;
  font-size: 14px;
  cursor: pointer;
  padding: 2px 8px;
  border-radius: $radius-sm;

  &:hover {
    background: $bg-hover;
    color: $text-primary;
  }
}

.tools-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  margin-top: $spacing-md;
  padding-right: $spacing-xs;
}

.tool-entry {
  border: 1px solid $border-color;
  border-radius: $radius-sm;
  padding: $spacing-sm $spacing-md;
  background: $bg-input;

  .tool-entry-name {
    font-family: var(--font-mono, monospace);
    font-size: $font-size-sm;
    color: $text-primary;
    word-break: break-all;
  }

  .tool-entry-desc {
    margin: 4px 0 0;
    font-size: $font-size-xs;
    line-height: 1.5;
    color: $text-tertiary;
    white-space: pre-wrap;
    word-break: break-word;
  }
}

.tools-empty {
  text-align: center;
  color: $text-tertiary;
  font-size: $font-size-sm;
  padding: $spacing-lg 0;
}

.enabled-hint {
  margin: 0 0 $spacing-lg;
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.actions {
  border-top: 1px solid $border-color;
  padding-top: $spacing-lg;
  display: flex;
  justify-content: center;
  gap: $spacing-md;

  .action-btn {
    padding: 8px $spacing-xl;
    border-radius: $radius-sm;
    font-size: $font-size-base;
    cursor: pointer;
    transition: background $transition-fast;
    background: $bg-input;
    color: $text-primary;

    &:hover:not(:disabled) {
      background: $bg-hover;
    }

    &:disabled {
      color: $text-tertiary;
      cursor: not-allowed;
    }

    &.danger {
      background: transparent;
      color: #fa5151;
      border: 1px solid rgba(250, 81, 81, 0.4);

      &:hover:not(:disabled) {
        background: rgba(250, 81, 81, 0.1);
      }
    }
  }
}

.not-found {
  margin: auto;
  color: $text-tertiary;
  font-size: $font-size-sm;
}
</style>
