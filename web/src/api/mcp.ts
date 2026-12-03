import { request } from './http'
import type { McpServer, McpServerDraft } from '@/types'

export async function listMcpServers(): Promise<McpServer[]> {
  return request('/mcp/servers')
}

export async function createMcpServer(draft: McpServerDraft): Promise<McpServer> {
  return request('/mcp/servers', { method: 'POST', body: draft })
}

export async function updateMcpServer(id: string, draft: McpServerDraft): Promise<McpServer> {
  return request(`/mcp/servers/${id}`, { method: 'PUT', body: draft })
}

export async function deleteMcpServer(id: string): Promise<void> {
  return request(`/mcp/servers/${id}`, { method: 'DELETE' })
}

export async function reconnectMcpServer(id: string): Promise<McpServer> {
  return request(`/mcp/servers/${id}/reconnect`, { method: 'POST' })
}
