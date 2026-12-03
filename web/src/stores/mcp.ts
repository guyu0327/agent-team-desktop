import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { McpServer, McpServerDraft } from '@/types'
import {
  createMcpServer,
  deleteMcpServer,
  listMcpServers,
  reconnectMcpServer,
  updateMcpServer,
} from '@/api/mcp'

export const useMcpStore = defineStore('mcp', () => {
  const servers = ref<McpServer[]>([])

  async function loadServers() {
    servers.value = await listMcpServers()
  }

  function findById(id: string): McpServer | undefined {
    return servers.value.find((s) => s.id === id)
  }

  /** 就地替换列表项（保存/重连后连接状态随之刷新），找不到则忽略 */
  function replaceOne(server: McpServer) {
    const idx = servers.value.findIndex((s) => s.id === server.id)
    if (idx !== -1) servers.value[idx] = server
  }

  async function addServer(draft: McpServerDraft): Promise<McpServer> {
    const server = await createMcpServer(draft)
    servers.value.push(server)
    return server
  }

  async function updateServerById(id: string, draft: McpServerDraft): Promise<McpServer> {
    const server = await updateMcpServer(id, draft)
    replaceOne(server)
    return server
  }

  /** 手动重连：返回最新状态（含 connected/toolCount/error） */
  async function reconnectServerById(id: string): Promise<McpServer> {
    const server = await reconnectMcpServer(id)
    replaceOne(server)
    return server
  }

  async function removeServer(id: string) {
    await deleteMcpServer(id)
    servers.value = servers.value.filter((s) => s.id !== id)
  }

  /**
   * 启停开关：env/headers 传 null 保持原值不重录（敏感项不回传原文）
   */
  async function setEnabled(id: string, enabled: boolean) {
    const s = findById(id)
    if (!s) return
    await updateServerById(id, {
      name: s.name,
      transport: s.transport,
      command: s.command,
      args: s.args,
      env: null,
      url: s.url,
      headers: null,
      usageNote: s.usageNote ?? undefined,
      enabled,
    })
  }

  return {
    servers,
    findById,
    loadServers,
    addServer,
    updateServerById,
    reconnectServerById,
    removeServer,
    setEnabled,
  }
})
