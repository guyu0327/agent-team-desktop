<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { McpServer } from '@/types'
import { useMcpStore } from '@/stores/mcp'
import { alertAction, confirmAction } from '@/composables/confirm'
import { showToast } from '@/composables/toast'
import SearchBar from '@/components/common/SearchBar.vue'
import PanelResize from '@/components/common/PanelResize.vue'
import ContextMenu from '@/components/common/ContextMenu.vue'
import { t } from '@/i18n'

const route = useRoute()
const router = useRouter()
const mcpStore = useMcpStore()

const searchQuery = ref('')

onMounted(() => {
  mcpStore.loadServers().catch(() => {})
})

const filteredServers = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return mcpStore.servers
  // command/url 可为 null（远程服务器没有本地命令），搜索时须兜底防渲染崩溃
  return mcpStore.servers.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      (s.command ?? '').toLowerCase().includes(q) ||
      (s.url ?? '').toLowerCase().includes(q),
  )
})

const searching = computed(() => searchQuery.value.trim().length > 0)

const activeId = computed(() =>
  route.name === 'McpDetail' || route.name === 'McpEdit' ? (route.params.id as string) : null,
)

const transportShort = (s: McpServer) =>
  s.transport === 'stdio'
    ? t('mcp.transportStdio')
    : s.transport === 'sse'
      ? t('mcp.transportSse')
      : t('mcp.transportHttp')

/** 列表第二行：本地命令显示命令本体，远程显示地址 */
const targetText = (s: McpServer) =>
  s.transport === 'stdio' ? [s.command, ...s.args].filter(Boolean).join(' ') : s.url

// 右键菜单：编辑 / 启用停用 / 重新连接（仅已配置项）/ 删除
const ctx = ref<{ x: number; y: number; server: McpServer } | null>(null)

const ctxItems = computed(() => {
  const s = ctx.value?.server
  return [
    { key: 'edit', label: t('common.edit') },
    { key: 'toggle', label: s?.enabled ? t('mcp.disable') : t('mcp.enable') },
    { key: 'reconnect', label: t('mcp.reconnect') },
    { key: 'delete', label: t('common.delete'), danger: true },
  ]
})

async function onCtxSelect(key: string) {
  const server = ctx.value?.server
  if (!server) return
  if (key === 'edit') {
    router.push(`/mcp/${server.id}/edit`)
    return
  }
  if (key === 'toggle') {
    try {
      await mcpStore.setEnabled(server.id, !server.enabled)
      showToast(server.enabled ? t('mcp.disabled') : t('mcp.enabledLabel'))
    } catch (e) {
      alertAction(e instanceof Error ? e.message : t('common.saveFailed'))
    }
    return
  }
  if (key === 'reconnect') {
    try {
      const fresh = await mcpStore.reconnectServerById(server.id)
      showToast(fresh.connected ? t('mcp.reconnectOk', { n: fresh.toolCount }) : fresh.error || t('mcp.reconnectFail'))
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('mcp.reconnectFail'))
    }
    return
  }
  if (key === 'delete') {
    const ok = await confirmAction({
      title: t('mcp.deleteTitle'),
      message: t('mcp.deleteMsg', { name: server.name }),
      confirmText: t('common.delete'),
      danger: true,
    })
    if (!ok) return
    try {
      await mcpStore.removeServer(server.id)
      if (route.params.id === server.id) router.push('/mcp')
    } catch (e) {
      alertAction(e instanceof Error ? e.message : t('common.saveFailed'))
    }
  }
}
</script>

<template>
  <div class="mcp-module">
    <aside class="list-panel">
      <SearchBar v-model="searchQuery" :placeholder="t('mcp.searchPlaceholder')" />
      <div class="server-list">
        <router-link to="/mcp/add" class="add-link">
          <div class="add-row" :class="{ active: route.name === 'McpAdd' }">
            <span class="add-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span class="name">{{ t('mcp.add') }}</span>
          </div>
        </router-link>

        

        <router-link
          v-for="s in filteredServers"
          :key="s.id"
          :to="`/mcp/${s.id}`"
          class="server-link"
          @contextmenu.prevent="ctx = { x: $event.clientX, y: $event.clientY, server: s }"
        >
          <div class="server-item" :class="{ active: s.id === activeId }">
            <span class="server-icon" :class="{ off: !s.enabled }">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="7" rx="2" />
                <rect x="3" y="13" width="18" height="7" rx="2" />
                <path d="M7 7.5h.01M7 16.5h.01" />
              </svg>
            </span>
            <div class="server-info">
              <span class="name">{{ s.name }}</span>
              <span class="desc">{{ transportShort(s) }} · {{ targetText(s) || t('mcp.notSet') }}</span>
            </div>
            <span class="dot" :class="{ on: s.connected, warn: s.enabled && !s.connected && s.error }" :title="s.connected ? t('mcp.connected') : (s.error || t('mcp.disconnected'))" />
            <span v-if="!s.enabled" class="off-tag">{{ t('mcp.disabled') }}</span>
          </div>
        </router-link>

        <!-- 空态与搜索无结果分开：搜索不到只说没匹配，真空态才给接入引导 -->
        <div v-if="filteredServers.length === 0" class="empty">
          <template v-if="searching">{{ t('mcp.emptySearch') }}</template>
          <template v-else>
            <p>{{ t('mcp.empty') }}</p>
            <p class="hint">{{ t('mcp.emptyHint') }}</p>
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
</template>

<style scoped lang="scss">
.mcp-module {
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

.server-list {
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

.server-link {
  display: block;
}

.server-item {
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

    .server-icon {
      background: rgba(255, 255, 255, 0.15);
      color: $text-white;
    }

    .off-tag {
      color: $text-white;
      border-color: rgba(255, 255, 255, 0.5);
    }

    &:hover {
      background: $primary-color;
    }
  }

  .server-icon {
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

    &.off {
      opacity: 0.5;
    }
  }

  .server-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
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

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
    background: $text-tertiary;
    opacity: 0.45;

    &.on {
      background: #34d399;
      opacity: 1;
    }

    // 已启用但连接失败：橙点提示去看详情里的错误原因
    &.warn {
      background: #fa9d3b;
      opacity: 1;
    }
  }

  .off-tag {
    flex-shrink: 0;
    font-size: $font-size-xs;
    line-height: 1;
    padding: 4px 6px;
    border-radius: $radius-sm;
    background: $bg-input;
    color: $text-tertiary;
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
