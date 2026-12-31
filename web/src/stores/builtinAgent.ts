import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { BuiltinAgent } from '@/types'
import { listBuiltinAgents, saveBuiltinAgentPreset } from '@/api/builtinAgent'
import { locale } from '@/i18n'
import { useModelPresetStore } from './modelPreset'

export const useBuiltinAgentStore = defineStore('builtinAgent', () => {
  const agents = ref<BuiltinAgent[]>([])
  let loaded = false

  async function load(force = false) {
    if (loaded && !force) return
    agents.value = await listBuiltinAgents()
    loaded = true
  }

  function findById(roleId: string): BuiltinAgent | undefined {
    return agents.value.find((a) => a.roleId === roleId)
  }

  /** 按界面语言取展示名/描述 */
  function displayName(a: BuiltinAgent): string {
    return locale.value === 'en' ? a.nameEn : a.name
  }

  function displayDescription(a: BuiltinAgent): string {
    return locale.value === 'en' ? a.descriptionEn : a.description
  }

  /** 保存后本地同步更新（模型名取自预设 store），免重拉 */
  async function savePreset(roleId: string, presetId: string, modelName = '') {
    await saveBuiltinAgentPreset(roleId, presetId, modelName)
    const idx = agents.value.findIndex((a) => a.roleId === roleId)
    if (idx === -1) return
    const preset = presetId ? useModelPresetStore().findById(presetId) : undefined
    const name = preset?.name ?? ''
    const models = preset?.models ?? []
    agents.value[idx] = {
      ...agents.value[idx],
      pinnedPresetId: presetId,
      pinnedModelName: modelName && models.includes(modelName) ? modelName : '',
      pinnedModels: models,
      presetName: name,
    }
  }

  /** 本地同步智能审批默认开关（toggle 即存后调用）：store 内对象与后端保持一致，
   *  否则保存模型/重进页面对象替换时 watch 会拿旧值覆盖开关状态 */
  function syncDefaultReview(roleId: string, enabled: boolean) {
    const idx = agents.value.findIndex((a) => a.roleId === roleId)
    if (idx === -1) return
    agents.value[idx] = { ...agents.value[idx], defaultReviewEnabled: enabled }
  }

  return { agents, load, findById, displayName, displayDescription, savePreset, syncDefaultReview }
})
