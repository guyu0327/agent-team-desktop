import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Agent, AgentDraft } from '@/types'
import { createAgent, deleteAgent, listAgents, updateAgent } from '@/api/agent'
import { materializeAvatarColor } from '@/utils/avatar'

// 克隆排序提示（本地持久化）：克隆 id → 本体 id。后端列表按创建时间升序返回，
// 克隆天然落列表尾；本地记录锚点后，加载时把克隆插到本体正后方，重启不回退。
const CLONE_ORDER_KEY = 'agent-clone-order'

function loadCloneOrder(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(CLONE_ORDER_KEY) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
}

function saveCloneOrder(map: Record<string, string>) {
  localStorage.setItem(CLONE_ORDER_KEY, JSON.stringify(map))
}

/** 把克隆条目插到本体（或克隆链顶层本体）正后方，返回重排后的新列表；悬空提示剪掉 */
function applyCloneOrdering(list: Agent[]): Agent[] {
  const raw = loadCloneOrder()
  const byId = new Map(list.map((a) => [a.id, a]))
  const map: Record<string, string> = {}
  for (const [cloneId, anchorId] of Object.entries(raw)) {
    if (byId.has(cloneId) && byId.has(anchorId)) map[cloneId] = anchorId
  }
  saveCloneOrder(map)
  const anchors: Record<string, string> = {}
  for (const cloneId of Object.keys(map)) {
    // 克隆的克隆：沿锚点链上溯到非克隆顶层本体，克隆串仍按创建序紧随其后
    let cur = cloneId
    const seen = new Set<string>()
    while (map[cur] && seen.has(cur) === false) {
      seen.add(cur)
      cur = map[cur]
    }
    if (cur !== cloneId) anchors[cloneId] = cur // 成环则放弃该提示，条目留在创建序原位
  }
  const cloneIds = new Set(Object.keys(anchors))
  const pending = new Map<string, Agent[]>()
  for (const a of list) {
    if (!cloneIds.has(a.id)) continue
    const k = anchors[a.id]
    const arr = pending.get(k)
    if (arr) arr.push(a)
    else pending.set(k, [a])
  }
  const result: Agent[] = []
  for (const a of list) {
    if (cloneIds.has(a.id)) continue
    result.push(a)
    const arr = pending.get(a.id)
    if (arr) result.push(...arr)
  }
  return result
}

export const useAgentStore = defineStore('agent', () => {
  const agents = ref<Agent[]>([])

  async function loadAgents() {
    const list = await listAgents()
    // 存量一次性迁移：自动配色的老智能体按当前色物化进 avatar（色值不变，仅冻结），
    // 此后改名不再影响底色；回写失败不阻塞列表，下次加载会再补
    const migrated = list.map((a) => ({ ...a, avatar: materializeAvatarColor(a.avatar, a.name) }))
    const changed = migrated.filter((a, i) => a.avatar !== list[i].avatar)
    agents.value = applyCloneOrdering(migrated)
    await Promise.all(
      changed.map((a) => {
        const { id: _omit, ...draft } = a
        return updateAgent(a.id, draft)
      }),
    ).catch(() => {})
  }

  function getById(id: string): Agent | undefined {
    return agents.value.find((a) => a.id === id)
  }

  async function addAgent(draft: AgentDraft): Promise<Agent> {
    // 创建时落色：无自定义底色按创建时名称物化色值段，此后改名不再影响
    const agent = await createAgent({ ...draft, avatar: materializeAvatarColor(draft.avatar, draft.name) })
    agents.value.push(agent)
    return agent
  }

  /** 克隆：整包复制本体（仅名称加「-克隆」），并排序到本体正后方（本地持久化，重启不回退到列表尾） */
  async function cloneAgent(original: Agent): Promise<Agent> {
    const { id: _omit, ...draft } = original
    const clone = await addAgent({ ...draft, name: `${original.name}-克隆` })
    const map = loadCloneOrder()
    map[clone.id] = original.id
    saveCloneOrder(map)
    const list = agents.value
    const from = list.findIndex((a) => a.id === clone.id)
    if (from !== -1) {
      list.splice(from, 1)
      const at = list.findIndex((a) => a.id === original.id)
      list.splice(at + 1, 0, clone)
    }
    return clone
  }

  async function updateAgentById(id: string, draft: AgentDraft): Promise<Agent> {
    const agent = await updateAgent(id, draft)
    const idx = agents.value.findIndex((a) => a.id === id)
    if (idx !== -1) agents.value[idx] = agent
    return agent
  }

  /** 删除智能体；返回因成员不足被一并解散的群聊名，供页面 toast 提示 */
  async function removeAgent(id: string): Promise<string[]> {
    const res = await deleteAgent(id)
    agents.value = agents.value.filter((a) => a.id !== id)
    return res?.dissolved ?? []
  }

  return { agents, getById, loadAgents, addAgent, cloneAgent, updateAgentById, removeAgent }
})
