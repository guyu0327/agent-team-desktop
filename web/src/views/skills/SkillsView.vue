<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { ProjectSkillGroup } from '@/types'
import { useSkillStore } from '@/stores/skill'
import { alertAction, confirmAction } from '@/composables/confirm'
import { showToast } from '@/composables/toast'
import SearchBar from '@/components/common/SearchBar.vue'
import PanelResize from '@/components/common/PanelResize.vue'
import ContextMenu from '@/components/common/ContextMenu.vue'
import InstallSkillsDialog from './InstallSkillsDialog.vue'
import { t } from '@/i18n'

const route = useRoute()
const router = useRouter()
const skillStore = useSkillStore()

const searchQuery = ref('')

/** 视图切换：全局技能（按扫描根位置分组）/ 项目技能（按项目工作区分组），记忆上次选择 */
const scopeView = ref<'global' | 'project'>(
  localStorage.getItem('skills.scopeView') === 'project' ? 'project' : 'global',
)

function setScopeView(v: 'global' | 'project') {
  scopeView.value = v
  localStorage.setItem('skills.scopeView', v)
  if (v === 'project') skillStore.loadProjectSkills().catch(() => {})
}

onMounted(() => {
  skillStore.loadSkills().catch(() => {})
  if (scopeView.value === 'project') skillStore.loadProjectSkills().catch(() => {})
})

/** 项目分组的「从全局库安装」入口：记录目标分组，弹窗多选后批量复制 */
const installGroup = ref<ProjectSkillGroup | null>(null)
const installBusy = ref(false)

function openInstall(group: ProjectSkillGroup) {
  installGroup.value = group
}

async function onInstallConfirm(skillIds: string[]) {
  const group = installGroup.value
  if (!group || skillIds.length === 0 || installBusy.value) return
  installBusy.value = true
  try {
    await skillStore.installIntoWorkspace(group.workspace, skillIds)
    installGroup.value = null
    showToast(t('skills.installDone', { n: skillIds.length }))
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('skills.installFailed'))
  } finally {
    installBusy.value = false
  }
}

const filteredSkills = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return skillStore.skills
  return skillStore.skills.filter(
    (s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q),
  )
})

const searching = computed(() => searchQuery.value.trim().length > 0)

/** 项目技能按工作区分组：搜索时过滤技能并隐藏无匹配的组 */
const projectGroups = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return skillStore.projectGroups
    .map((g) => ({
      ...g,
      skills: q
        ? g.skills.filter(
            (s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q),
          )
        : g.skills,
    }))
    .filter((g) => !q || g.skills.length > 0)
})

const activeId = computed(() =>
  route.name === 'SkillDetail' || route.name === 'SkillEdit' ? (route.params.id as string) : null,
)

const ctx = ref<{ x: number; y: number; skillId: string; name: string } | null>(null)

const ctxItems = computed(() => [
  { key: 'edit', label: t('common.edit') },
  { key: 'delete', label: t('common.delete'), danger: true },
])

function openCtx(e: MouseEvent, skillId: string, name: string) {
  ctx.value = { x: e.clientX, y: e.clientY, skillId, name }
}

async function onCtxSelect(key: string) {
  const item = ctx.value
  if (!item) return
  if (key === 'edit') {
    router.push(`/skills/${item.skillId}/edit`)
    return
  }
  if (key === 'delete') {
    const ok = await confirmAction({
      title: t('common.delete'),
      message: t('skills.deleteMsg', { name: item.name }),
      confirmText: t('common.delete'),
      danger: true,
    })
    if (!ok) return
    try {
      await skillStore.removeSkill(item.skillId)
      if (route.params.id === item.skillId) router.push('/skills')
    } catch (e) {
      alertAction(e instanceof Error ? e.message : t('skills.deleteFailed'))
    }
  }
}
</script>

<template>
  <div class="skills-module">
    <aside class="list-panel">
      <SearchBar v-model="searchQuery" :placeholder="t('skills.searchPlaceholder')" />
      <div class="scope-switch" role="tablist">
        <button
          type="button"
          class="scope-btn"
          :class="{ on: scopeView === 'global' }"
          @click="setScopeView('global')"
        >
          {{ t('skills.scopeGlobal') }}
        </button>
        <button
          type="button"
          class="scope-btn"
          :class="{ on: scopeView === 'project' }"
          @click="setScopeView('project')"
        >
          {{ t('skills.scopeProject') }}
        </button>
      </div>
      <div class="skill-list">
        <router-link v-if="scopeView === 'global'" to="/skills/add" class="add-link">
          <div class="add-row" :class="{ active: route.name === 'SkillAdd' }">
            <span class="add-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span class="name">{{ t('skills.add') }}</span>
          </div>
        </router-link>

        <!-- 全局技能：保持原平铺列表（按名称排序，来源徽标标注所在位置） -->
        <template v-if="scopeView === 'global'">
          <router-link
            v-for="skill in filteredSkills"
            :key="skill.skillId"
            :to="`/skills/${skill.skillId}`"
            class="skill-link"
            @contextmenu.prevent="openCtx($event, skill.skillId, skill.name)"
          >
            <div class="skill-item" :class="{ active: skill.skillId === activeId }">
              <span class="skill-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
              </span>
              <div class="skill-info">
                <span class="name">{{ skill.name }}</span>
                <span class="desc">{{ skill.description || skill.skillId }}</span>
              </div>
              <span v-if="skill.shadowed" class="bind-count shadowed">{{ t('skills.shadowedChip') }}</span>
              <span v-else-if="skill.source !== 'agents'" class="bind-count source">{{ skill.sourceLabel }}</span>
              <span v-if="skill.global" class="bind-count global">{{ t('skills.globalChip') }}</span>
              <span v-else-if="!skill.shadowed && skill.agentCount > 0" class="bind-count">{{ skill.agentCount }}</span>
            </div>
          </router-link>
          <!-- 空态与搜索无结果分开：搜索不到只说没匹配，真空态才给创建引导 -->
          <div v-if="filteredSkills.length === 0" class="empty">
            <template v-if="searching">{{ t('skills.emptySearch') }}</template>
            <template v-else>
              <p>{{ t('skills.empty') }}</p>
              <p class="hint">{{ t('skills.emptyHint') }}</p>
            </template>
          </div>
        </template>

        <!-- 项目技能：按项目工作区分组 -->
        <template v-else>
          <template v-for="group in projectGroups" :key="group.workspace">
            <div class="group-head project" :title="group.workspace">
              <span class="group-label">{{ group.label }}</span>
              <span class="group-count" :title="t('skills.convCount', { n: group.conversations.length })">
                {{ group.skills.length }}
              </span>
              <span class="head-spacer" />
              <button
                type="button"
                class="group-install"
                :title="t('skills.installFromLibrary')"
                :disabled="installBusy"
                @click.stop.prevent="openInstall(group)"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
            <div class="group-sub" :title="group.workspace">{{ group.workspace }}</div>
            <router-link
              v-for="skill in group.skills"
              :key="skill.skillId"
              :to="`/skills/${skill.skillId}`"
              class="skill-link"
              @contextmenu.prevent="openCtx($event, skill.skillId, skill.name)"
            >
              <div class="skill-item" :class="{ active: skill.skillId === activeId }">
                <span class="skill-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                  </svg>
                </span>
                <div class="skill-info">
                  <span class="name">{{ skill.name }}</span>
                  <span class="desc">{{ skill.description || skill.dirName }}</span>
                </div>
              </div>
            </router-link>
            <div v-if="group.skills.length === 0" class="group-empty">{{ t('skills.groupEmpty') }}</div>
          </template>
          <!-- 项目视图同理：搜索无匹配时列表会被滤空，此时显示搜索文案而非工作区空态 -->
          <div v-if="projectGroups.length === 0" class="empty">
            <template v-if="searching">{{ t('skills.emptySearch') }}</template>
            <template v-else>
              <p>{{ t('skills.projectEmpty') }}</p>
              <p class="hint">{{ t('skills.projectEmptyHint') }}</p>
            </template>
          </div>
        </template>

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

    <InstallSkillsDialog
      v-if="installGroup"
      :group="installGroup"
      @close="installGroup = null"
      @confirm="onInstallConfirm"
    />
  </div>
</template>

<style scoped lang="scss">
.skills-module {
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

.scope-switch {
  display: flex;
  gap: 4px;
  margin: $spacing-sm $spacing-md;
  padding: 3px;
  background: $bg-input;
  border-radius: $radius-md;
}

.scope-btn {
  flex: 1;
  border: none;
  background: transparent;
  color: $text-secondary;
  font-size: $font-size-xs;
  padding: 5px 0;
  border-radius: $radius-sm;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast;

  &.on {
    background: $primary-color;
    color: $text-white;
  }
}

.skill-list {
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

// 分组标题：来源位置 / 项目目录名
.group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: $spacing-sm $spacing-md 4px;

  .group-label {
    font-size: $font-size-xs;
    color: $text-tertiary;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    flex-shrink: 1;
  }

  .group-count {
    flex-shrink: 0;
    font-size: $font-size-xs;
    color: $text-tertiary;
    background: $bg-input;
    border-radius: $radius-sm;
    padding: 2px 7px;
    margin-left: $spacing-sm;
  }

  // 占位撑开：统计数贴组名右侧，安装按钮独占行尾
  .head-spacer {
    flex: 1;
  }

  .group-install {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    border: none;
    border-radius: $radius-sm;
    background: $bg-input;
    color: $text-secondary;
    cursor: pointer;
    transition: background $transition-fast, color $transition-fast;

    svg {
      width: 12px;
      height: 12px;
    }

    &:hover:not(:disabled) {
      background: $primary-light;
      color: $primary-color;
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }

  &.project .group-label {
    color: $text-secondary;
  }
}

// 项目分组的完整路径副行：目录名可能重复，靠路径区分
.group-sub {
  padding: 0 $spacing-md 4px;
  font-size: $font-size-xs;
  color: $text-tertiary;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-empty {
  margin: 0 $spacing-md $spacing-sm;
  padding: $spacing-md;
  border: 1px dashed $border-color;
  border-radius: $radius-sm;
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.skill-link {
  display: block;
}

.skill-item {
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

    .skill-icon {
      background: rgba(255, 255, 255, 0.15);
      color: $text-white;
    }

    .bind-count {
      background: rgba(255, 255, 255, 0.25);
      color: $text-white;
    }

    &:hover {
      background: $primary-color;
    }
  }

  .skill-icon {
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
  }

  .skill-info {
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

  .bind-count {
    flex-shrink: 0;
    min-width: 20px;
    text-align: center;
    font-size: $font-size-xs;
    line-height: 1;
    padding: 4px 6px;
    border-radius: $radius-sm;
    background: $bg-input;
    color: $text-tertiary;

    &.global {
      background: rgba(52, 211, 153, 0.12);
      color: #34d399;
      border: 1px solid rgba(52, 211, 153, 0.35);
    }

    // 来源徽标：非 .agents 根（.claude/.cursor/.gemini 等目录）的技能
    &.source {
      background: rgba(120, 140, 255, 0.15);
      color: #9aa7ff;
    }

    // 同名技能被更高优先级根遮蔽 / 工作区技能停用：当前不生效
    &.shadowed {
      background: rgba(250, 157, 59, 0.15);
      color: #fa9d3b;
    }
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
