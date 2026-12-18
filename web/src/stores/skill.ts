import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ProjectSkillGroup, Skill, SkillDetail, SkillDraft } from '@/types'
import { createSkill, deleteSkill, getSkill, installToWorkspace, listProjectSkills, listSkills, setSkillScope, updateSkill } from '@/api/skill'

export const useSkillStore = defineStore('skill', () => {
  const skills = ref<Skill[]>([])
  const projectGroups = ref<ProjectSkillGroup[]>([])

  async function loadSkills() {
    skills.value = await listSkills()
  }

  async function loadProjectSkills() {
    projectGroups.value = await listProjectSkills()
  }

  function findById(id: string): Skill | undefined {
    return skills.value.find((s) => s.skillId === id)
  }

  async function fetchDetail(id: string): Promise<SkillDetail> {
    return getSkill(id)
  }

  async function addSkill(draft: SkillDraft): Promise<SkillDetail> {
    const detail = await createSkill(draft)
    await loadSkills()
    return detail
  }

  async function updateSkillById(id: string, draft: Omit<SkillDraft, 'skillId'>): Promise<SkillDetail> {
    const detail = await updateSkill(id, draft)
    await loadSkills()
    return detail
  }

  async function removeSkill(id: string) {
    await deleteSkill(id)
    skills.value = skills.value.filter((s) => s.skillId !== id)
    // 工作区技能不在 skills 列表里：项目分组同步刷新（技能页开着项目视图才感知得到）
    if (id.startsWith('ws.')) {
      loadProjectSkills().catch(() => {})
    }
  }

  async function changeScope(id: string, global: boolean, agents?: string[]) {
    await setSkillScope(id, global, agents)
    skills.value = skills.value.map((s) => (s.skillId === id ? { ...s, global } : s))
    // 工作区技能的启停/成员白名单转译在服务端完成：项目分组的 active 同步刷新
    if (id.startsWith('ws.')) {
      loadProjectSkills().catch(() => {})
    }
  }

  /** 从全局技能库安装选中技能到项目工作区：成功后刷新项目分组（新技能立即可见） */
  async function installIntoWorkspace(workspace: string, skillIds: string[]): Promise<string[]> {
    const installed = await installToWorkspace(workspace, skillIds)
    await loadProjectSkills()
    return installed
  }

  return {
    skills,
    projectGroups,
    findById,
    loadSkills,
    loadProjectSkills,
    fetchDetail,
    addSkill,
    updateSkillById,
    removeSkill,
    changeScope,
    installIntoWorkspace,
  }
})
