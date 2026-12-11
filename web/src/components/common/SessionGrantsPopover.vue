<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { FileGrant, OpGrant } from '@/types'
import { listFileGrants, revokeFile } from '@/api/fs'
import { getReviewEnabled, grantOp, listOpGrants, revokeOpGrant, setReviewEnabled } from '@/api/conversation'
import { listMcpServers } from '@/api/mcp'
import type { McpServer } from '@/types'
import { alertAction, confirmAction } from '@/composables/confirm'
import { openLocalPath } from '@/api/desktop'
import { showToast } from '@/composables/toast'
import { useOutsideClose } from '@/composables/outsideClose'
import { useConversationStore } from '@/stores/conversation'
import { t } from '@/i18n'

const props = defineProps<{ conversationId: string; mode: 'files' | 'tools' }>()
const emit = defineEmits<{ close: [] }>()

const rootEl = ref<HTMLElement>()
const grants = ref<FileGrant[]>([])
const opGrants = ref<OpGrant[]>([])
/** 已启用的 MCP 服务器：工具授权按服务器细分（mcp_<serverId>），动态并入分组 */
const mcpServers = ref<McpServer[]>([])
/** 智能审批开关：开启时未经会话授权落库的申请先由审批官裁决（独立审批模型，非某位智能体） */
const reviewOn = ref(false)

/** 支持会话授权的高频操作，按类型分组展示（开＝本会话自动放行，关＝撤销授权恢复弹卡）；
 * 低频类（技能/定时任务/删除文件）一次一确认，不进弹层——口径见 utils/opTypes.ts */
const staticOpGroups = [
  { key: 'files', types: ['write', 'edit'] },
  { key: 'terminal', types: ['shell'] },
  { key: 'web', types: ['browser'] },
  { key: 'computer', types: ['computer'] },
] as const

interface OpGroup {
  key: string
  types: string[]
}

const opGroups = computed<OpGroup[]>(() => staticOpGroups.map((g) => ({ key: g.key, types: [...g.types] })))

/** MCP 授权行单独置底渲染（服务器会越接越多，避免把其余分组往下顶） */
const mcpTypes = computed(() => mcpServers.value.filter((s) => s.enabled).map((s) => `mcp_${s.id}`))

const isOpOn = (opType: string) => opGrants.value.some((g) => g.opType === opType)

async function open(grant: FileGrant) {
  const err = await openLocalPath(grant.path)
  if (err) showToast(err)
}

function opName(opType: string): string {
  // MCP 动态类型：mcp_<serverId> → 服务器名映射展示
  if (opType.startsWith('mcp_')) {
    const s = mcpServers.value.find((x) => `mcp_${x.id}` === opType)
    return t('grants.opMcp', { name: s?.name ?? opType.slice(4) })
  }
  return t(`grants.op_${opType}`)
}

/** 开关行副标题：开＝不再询问，默认放行；关＝恢复弹卡询问 */
function opSub(opType: string): string {
  if (isOpOn(opType)) return t('grants.autoPass')
  return t('grants.opOffHint')
}

onMounted(() => {
  if (props.mode === 'files') loadGrants()
  else loadOpGrants()
})
useOutsideClose(rootEl, () => emit('close'))

async function loadGrants() {
  try {
    grants.value = await listFileGrants(props.conversationId)
  } catch {
    /* 加载失败不阻塞弹层展示 */
  }
}

async function loadOpGrants() {
  try {
    opGrants.value = await listOpGrants(props.conversationId)
  } catch {
    /* 加载失败不阻塞弹层展示 */
  }
  try {
    mcpServers.value = await listMcpServers()
  } catch {
    /* MCP 列表失败不影响既有分组 */
  }
  try {
    reviewOn.value = (await getReviewEnabled(props.conversationId)).enabled
  } catch {
    /* 读取失败按关闭展示 */
  }
}

/** 智能审批开关：与下方各组授权并存——已授权的操作直接放行不问审批官，
 * 未授权的（本来要弹卡的）由审批官自动裁决，拿不准才弹卡交用户 */
async function toggleReview() {
  try {
    reviewOn.value = (await setReviewEnabled(props.conversationId, !reviewOn.value)).enabled
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('common.opFailed'))
  }
}

/** 开关即时生效：开＝主动授权（等同审批卡「本会话允许」），关＝撤销授权恢复弹卡；
 * 键鼠操控开启前弹确认框明示三件事（抢焦点/覆盖剪贴板/截屏见隐私），其余开关直接翻转 */
// —— 任务计划确认：开关语义与其他工具行一致（开＝自动放行，关＝弹卡询问）。
// 后端字段 planConfirm 与此相反（true＝拉群协作前要弹计划卡），这里取反映射；
// 新会话默认 planConfirm=true，对应开关默认关（与其他工具一致：默认弹卡）
const conversationStore = useConversationStore()
const planAuto = computed(() => !(conversationStore.findConv(props.conversationId)?.planConfirm ?? true))

async function togglePlanConfirm() {
  try {
    // 翻转写入：planAuto 是 planConfirm 的取反映射，把 planAuto 当前值写回即完成翻转
    // （写 !planAuto 会把原值原样写回，开关永远切不动）
    await conversationStore.setPlanConfirm(props.conversationId, planAuto.value)
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('common.opFailed'))
  }
}
async function toggleOp(opType: string) {
  const on = isOpOn(opType)
  if (!on && opType === 'computer') {
    const ok = await confirmAction({
      title: t('settings.computerConfirmTitle'),
      message: t('settings.computerConfirmMsg'),
      confirmText: t('settings.computerConfirmOk'),
    })
    if (!ok) return
  }
  try {
    if (on) {
      const r = await revokeOpGrant(props.conversationId, opType)
      if (r.revoked) opGrants.value = opGrants.value.filter((g) => g.opType !== opType)
    } else {
      const r = await grantOp(props.conversationId, opType)
      if (r.granted && !isOpOn(opType)) {
        opGrants.value = [...opGrants.value, { opType, grantedAt: Date.now() }]
      }
    }
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('common.opFailed'))
  }
}

async function revoke(grant: FileGrant) {
  const ok = await confirmAction({
    title: t('grants.revokeTitle'),
    message: t('grants.revokeMsg', { name: grant.name }),
    confirmText: t('grants.revokeTitle'),
    danger: true,
  })
  if (!ok) return
  try {
    await revokeFile(props.conversationId, grant.path)
    grants.value = grants.value.filter((g) => g.path !== grant.path)
  } catch (e) {
    alertAction(e instanceof Error ? e.message : t('common.opFailed'))
  }
}
</script>

<template>
  <div ref="rootEl" class="grants-popover" @click.stop>
    <div class="popover-title">{{ mode === 'files' ? t('grants.filesTitle') : t('grants.toolsTitle') }}</div>

    <template v-if="mode === 'files'">
      <div class="grants-list">
        <div v-for="grant in grants" :key="grant.path" class="grant-row">
          <svg v-if="grant.type === 'dir'" class="icon dir" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          </svg>
          <svg v-else class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zm0 0v5h5" />
          </svg>
          <span class="grant-info" :title="grant.path">
            <span class="grant-name">{{ grant.name }}</span>
            <span class="grant-path">{{ grant.path }}</span>
          </span>
          <button class="open-btn" :title="t('grants.openTip')" @click="open(grant)">{{ t('common.open') }}</button>
          <button class="revoke" :title="t('grants.revokeTip')" @click="revoke(grant)">✕</button>
        </div>
        <div v-if="grants.length === 0" class="empty">{{ t('grants.filesEmpty') }}</div>
      </div>
    </template>

    <template v-else>
      <div class="tools-hint">{{ t('grants.toolsHint') }}</div>
      <div class="review-row">
        <svg class="icon tool" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M9 11l3 3 8-8" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span class="grant-info">
          <span class="grant-name">{{ t('grants.smartReview') }}</span>
          <span class="grant-path">{{ reviewOn ? t('grants.smartReviewOnHint') : t('grants.smartReviewOffHint') }}</span>
        </span>
        <span
          class="switch"
          :class="{ on: reviewOn }"
          :title="reviewOn ? t('grants.switchOffTip') : t('grants.switchOnTip')"
          @click="toggleReview"
        >
          <span class="knob"></span>
        </span>
      </div>
      <div class="grants-list tools">
        <template v-for="g in opGroups" :key="g.key">
          <div class="group-label">{{ t(`grants.group_${g.key}`) }}</div>
          <div v-for="op in g.types" :key="op" class="grant-row">
            <svg class="icon tool" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4L15 12l-3-3 2.7-2.7z" />
            </svg>
            <span class="grant-info">
              <span class="grant-name">{{ opName(op) }}</span>
              <span class="grant-path">{{ opSub(op) }}</span>
            </span>
            <span
              class="switch"
              :class="{ on: isOpOn(op) }"
              :title="isOpOn(op) ? t('grants.switchOffTip') : t('grants.switchOnTip')"
              @click="toggleOp(op)"
            >
              <span class="knob"></span>
            </span>
          </div>
        </template>
        <div class="group-label">{{ t('grants.group_collab') }}</div>
        <div class="grant-row">
          <svg class="icon tool" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M9 18h6M9 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span class="grant-info">
            <span class="grant-name">{{ t('chat.planConfirm') }}</span>
            <span class="grant-path">{{ planAuto ? t('grants.autoPass') : t('grants.opOffHint') }}</span>
          </span>
          <span
            class="switch"
            :class="{ on: planAuto }"
            :title="planAuto ? t('grants.switchOffTip') : t('grants.switchOnTip')"
            @click="togglePlanConfirm"
          >
            <span class="knob"></span>
          </span>
        </div>
        <template v-if="mcpTypes.length > 0">
          <div class="group-label">{{ t('grants.group_mcp') }}</div>
          <div v-for="op in mcpTypes" :key="op" class="grant-row">
            <svg class="icon tool" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4L15 12l-3-3 2.7-2.7z" />
            </svg>
            <span class="grant-info">
              <span class="grant-name">{{ opName(op) }}</span>
              <span class="grant-path">{{ opSub(op) }}</span>
            </span>
            <span
              class="switch"
              :class="{ on: isOpOn(op) }"
              :title="isOpOn(op) ? t('grants.switchOffTip') : t('grants.switchOnTip')"
              @click="toggleOp(op)"
            >
              <span class="knob"></span>
            </span>
          </div>
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.grants-popover {
  position: absolute;
  bottom: calc(100% + $spacing-sm);
  left: $spacing-lg;
  width: 360px;
  background: $bg-panel;
  border: 1px solid $border-color;
  border-radius: $radius-md;
  box-shadow: $shadow-md;
  padding: $spacing-sm $spacing-md $spacing-md;
  z-index: 60;
}

.popover-title {
  font-size: $font-size-xs;
  color: $text-tertiary;
  padding: $spacing-xs 0 $spacing-sm;
}

.tools-hint {
  font-size: $font-size-xs;
  color: $text-tertiary;
  padding-bottom: $spacing-sm;
  border-bottom: 1px solid $border-light;
}

// 智能审批开关行（工具授权弹层顶部，与下方各组授权并存）
.review-row {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: $spacing-sm $spacing-sm;
  margin-top: $spacing-xs;
  border-radius: $radius-sm;
  border-bottom: 1px solid $border-light;

  &:hover {
    background: $bg-panel-hover;
  }

  .icon.tool {
    width: 16px;
    height: 16px;
    color: #34a853;
    flex-shrink: 0;
  }

  .grant-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .grant-name {
    font-size: $font-size-sm;
    color: $text-primary;
  }

  .grant-path {
    font-size: $font-size-xs;
    color: $text-tertiary;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  // 开关样式与授权行同款：开＝审批官接管未授权申请的裁决
  .switch {
    width: 34px;
    height: 20px;
    border-radius: 10px;
    background: $border-color;
    position: relative;
    cursor: pointer;
    flex-shrink: 0;
    transition: background $transition-fast;

    .knob {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: $bg-panel;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
      transition: transform $transition-fast;
    }

    &.on {
      background: #34a853;

      .knob {
        transform: translateX(14px);
      }
    }
  }
}

.grants-list {
  max-height: 150px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;

  // 四个静态分组 + MCP 动态分组：比文件列表高些，避免内部滚动
  &.tools {
    max-height: 320px;
  }
}

.group-label {
  font-size: $font-size-xs;
  color: $text-tertiary;
  padding: $spacing-sm $spacing-sm 2px;
  border-bottom: 1px solid $border-light;

  &:not(:first-child) {
    margin-top: $spacing-xs;
  }
}

.grant-row {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: 5px $spacing-sm;
  border-radius: $radius-sm;

  &:hover {
    background: $bg-panel-hover;

    .revoke,
    .open-btn {
      opacity: 1;
    }
  }

  .icon {
    width: 16px;
    height: 16px;
    color: $text-secondary;
    flex-shrink: 0;

    &.dir {
      color: #fbbc54;
    }

    &.tool {
      color: #6c9bff;
    }
  }

  .grant-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .grant-name {
    font-size: $font-size-sm;
    color: $text-primary;
  }

  .grant-path {
    font-size: $font-size-xs;
    color: $text-tertiary;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .open-btn {
    padding: 3px $spacing-md;
    border-radius: $radius-sm;
    background: $bg-input;
    color: $text-secondary;
    font-size: $font-size-xs;
    cursor: pointer;
    flex-shrink: 0;
    opacity: 0;
    transition: all $transition-fast;

    &:hover {
      background: $bg-hover;
      color: $text-primary;
    }
  }

  .revoke {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    color: $text-tertiary;
    font-size: 12px;
    cursor: pointer;
    flex-shrink: 0;
    opacity: 0;
    transition: all $transition-fast;

    &:hover {
      background: rgba(250, 81, 81, 0.15);
      color: #fa5151;
      opacity: 1;
    }
  }

  // 授权开关：开＝本会话自动放行，关＝每次弹卡询问（点击即时生效）
  .switch {
    width: 34px;
    height: 20px;
    border-radius: 10px;
    background: $border-color;
    position: relative;
    cursor: pointer;
    flex-shrink: 0;
    transition: background $transition-fast;

    .knob {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: $bg-panel;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
      transition: transform $transition-fast;
    }

    &.on {
      background: $primary-color;

      .knob {
        transform: translateX(14px);
      }
    }
  }
}

.empty {
  padding: $spacing-sm 0;
  font-size: $font-size-xs;
  color: $text-tertiary;
}
</style>
