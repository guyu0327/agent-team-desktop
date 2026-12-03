<script setup lang="ts">
import { t } from '@/i18n'
import type { PlanRequest } from '@/types'
import Avatar from './Avatar.vue'
import { ensureTicker, formatRemaining, remainingSeconds } from '@/utils/countdown'

const props = defineProps<{ plan: PlanRequest }>()
const emit = defineEmits<{ (e: 'decide', requestId: string, decision: 'approve' | 'cancel'): void }>()

// 秒级心跳驱动等待倒计时（超时按取消处理）
ensureTicker()
const remaining = () => remainingSeconds(props.plan.deadline)

function decide(decision: 'approve' | 'cancel') {
  emit('decide', props.plan.requestId, decision)
}
</script>

<template>
  <div class="plan-card">
    <div class="plan-head">
      <Avatar :name="plan.agentName" :size="16" />
      <span class="plan-title">「{{ plan.agentName }}」{{ t('chat.planTitle') }}</span>
      <span
        v-if="remaining() != null"
        class="plan-countdown"
        :class="{ urgent: remaining()! <= 10 }"
        :title="t('chat.countdownTip')"
      >{{ formatRemaining(remaining()!) }}</span>
    </div>
    <pre class="plan-body">{{ plan.plan }}</pre>
    <div class="plan-actions">
      <button class="plan-btn cancel" @click="decide('cancel')">{{ t('common.cancel') }}</button>
      <button class="plan-btn approve" @click="decide('approve')">{{ t('chat.planApprove') }}</button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/variables' as *;

.plan-card {
  border: 1px solid rgba($primary-color, 0.35);
  border-radius: $radius-md;
  background: $bg-panel;
  padding: $spacing-sm $spacing-md;
}

.plan-head {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.plan-title {
  font-size: $font-size-xs;
  color: $primary-color;
  font-weight: 500;
}

.plan-countdown {
  margin-left: auto;
  font-size: $font-size-xs;
  font-variant-numeric: tabular-nums;
  color: $text-tertiary;

  &.urgent {
    color: #fa5151;
    font-weight: 600;
  }
}

.plan-body {
  margin: $spacing-sm 0;
  font-family: inherit;
  font-size: $font-size-sm;
  color: $text-primary;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 200px;
  overflow-y: auto;
}

.plan-actions {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-sm;
}

.plan-btn {
  padding: 4px $spacing-lg;
  border-radius: $radius-sm;
  font-size: $font-size-sm;
  cursor: pointer;
  border: 1px solid $border-color;
  background: $bg-input;
  color: $text-primary;
  transition: all $transition-fast;

  &:hover {
    background: $bg-hover;
  }

  &.approve {
    background: $primary-color;
    border-color: $primary-color;
    color: #fff;

    &:hover {
      background: $primary-hover;
    }
  }
}
</style>
