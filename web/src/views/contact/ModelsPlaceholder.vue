<script setup lang="ts">
import { t } from '@/i18n'
</script>

<template>
  <div class="models-placeholder">
    <!-- 与侧边栏「模型预设」入口同款的芯片造型（此前误用 MCP 的服务器图标，两个空态撞形） -->
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="5" y="5" width="14" height="14" rx="2" />
      <rect x="10" y="10" width="4" height="4" />
      <path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />
    </svg>
    <p>{{ t('models.placeholder') }}</p>
  </div>
</template>

<style scoped lang="scss">
.models-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $spacing-md;
  color: $text-tertiary;

  svg {
    width: 64px;
    height: 64px;
    opacity: 0.4;
  }

  p {
    font-size: $font-size-sm;
  }
}
</style>
