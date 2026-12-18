import type { ProjectSkillGroup, Skill, SkillDetail, SkillDraft } from '@/types'
import { request } from './http'

export function listSkills(): Promise<Skill[]> {
  return request('/skills')
}

/** 项目技能分组：每个绑定会话工作区的目录一组（工作区 → 群名/成员） */
export function listProjectSkills(): Promise<ProjectSkillGroup[]> {
  return request('/skills/projects')
}

export function getSkill(id: string): Promise<SkillDetail> {
  return request(`/skills/${encodeURIComponent(id)}`)
}

export function createSkill(draft: SkillDraft): Promise<SkillDetail> {
  return request('/skills', { method: 'POST', body: draft })
}

export function updateSkill(id: string, draft: Omit<SkillDraft, 'skillId'>): Promise<SkillDetail> {
  return request(`/skills/${encodeURIComponent(id)}`, { method: 'PUT', body: draft })
}

/**
 * 使用范围：用户级技能设为/取消全局（所有智能体可用）；工作区技能 agents 为成员白名单
 * （null/undefined = 全体成员可用，[] 同义，非空 = 仅列出的智能体可用）
 */
export function setSkillScope(id: string, global: boolean, agents?: string[]): Promise<void> {
  return request(`/skills/${encodeURIComponent(id)}/scope`, {
    method: 'PUT',
    body: agents === undefined ? { global } : { global, agents },
  })
}

/** 从全局技能库把选中技能复制进指定项目工作区，返回已装技能目录名 */
export function installToWorkspace(workspace: string, skillIds: string[]): Promise<string[]> {
  return request('/skills/workspace-install', { method: 'POST', body: { workspace, skillIds } })
}

export function deleteSkill(id: string): Promise<void> {
  return request(`/skills/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
