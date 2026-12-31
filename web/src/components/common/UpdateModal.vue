<script setup lang="ts">
import { computed } from 'vue'
import { desktop } from '@/api/desktop'
import { showUpdateModal, updateState, dismissUpdateModal, updatePhase, updateStarting, updateStartFailed, beginUpdateDownload, finishUpdateDownloadStart, failUpdateDownloadStart } from '@/composables/updates'
import { t } from '@/i18n'
import { renderMarkdown } from '@/utils/markdown'

// 全局更新弹窗：启动自动检查或设置页红标签打开。正文为本次发布更新内容（与 GitHub Release 正文同源）。
// 「前往下载页」不关窗（手动下载兜底路径随时可用）；「立即更新」应用内下载，完成后询问是否关闭并安装
const notesHtml = computed(() => {
  const n = updateState.value?.notes
  return n ? renderMarkdown(n) : ''
})

const percent = computed(() => updateState.value?.percent ?? 0)

function fmtSpeed(n?: number): string {
  if (!n || n <= 0) return ''
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB/s` : `${Math.round(n / 1024)} KB/s`
}

function openPage() {
  desktop?.openUpdatePage?.()
}

function updateNow() {
  if (!beginUpdateDownload()) return
  Promise.resolve(desktop?.downloadUpdate?.())
    .then((result) => {
      if (result && !result.ok) failUpdateDownloadStart()
      else finishUpdateDownloadStart()
    })
    .catch(() => failUpdateDownloadStart())
}

function cancelDownload() {
  desktop?.cancelUpdate?.()
}

function quitInstall() {
  desktop?.installUpdate?.()
}
</script>

<template>
  <div v-if="showUpdateModal" class="upd-mask" @click.self="dismissUpdateModal">
    <div class="upd-card">
      <button class="upd-close" :title="t('common.close')" @click="dismissUpdateModal">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </button>
      <h3 class="upd-title">{{ t('updates.title', { v: updateState?.latestVersion ?? '' }) }}</h3>

      <div v-if="notesHtml" class="upd-notes" v-html="notesHtml" />
      <p v-else class="upd-notes-empty">{{ t('updates.notesEmpty') }}</p>

      <template v-if="updatePhase === 'downloading'">
        <div class="upd-progress">
          <div class="upd-progress-bar" :style="{ width: `${percent}%` }" />
        </div>
        <div class="upd-download-row">
          <p class="upd-hint" :title="fmtSpeed(updateState?.speed)">
            {{ t('settings.downloading', { p: percent }) }}
          </p>
          <button class="upd-btn upd-cancel-btn" @click="cancelDownload">{{ t('updates.cancelDownload') }}</button>
        </div>
      </template>
      <p v-else-if="updatePhase === 'error'" class="upd-err" :title="updateState?.error">
        {{ t('updates.downloadFailed') }}
      </p>

      <div v-if="updatePhase === 'downloaded'" class="upd-actions">
        <span class="upd-question">{{ t('updates.readyQuestion') }}</span>
        <button class="upd-btn" @click="dismissUpdateModal">{{ t('updates.later') }}</button>
        <button class="upd-btn primary" @click="quitInstall">{{ t('updates.installQuit') }}</button>
      </div>
      <div v-else-if="updatePhase === 'available' || updatePhase === 'error'" class="upd-actions">
        <button class="upd-btn" @click="openPage">{{ t('settings.gotoDownloadPage') }}</button>
        <button class="upd-btn primary" :disabled="updateStarting" @click="updateNow">
          {{ updateStarting ? t('updates.startingDownload') : t('updates.updateNow') }}
        </button>
      </div>
      <p v-if="updateStartFailed" class="upd-err">{{ t('updates.startFailed') }}</p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.upd-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 420;
}

.upd-card {
  position: relative;
  width: 480px;
  max-width: calc(100vw - 48px);
  max-height: 70vh;
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: $bg-panel;
  border: 1px solid $border-color;
  border-radius: $radius-lg;
  box-shadow: $shadow-md;
  padding: $spacing-xl;
}

.upd-close {
  position: absolute;
  top: $spacing-md;
  right: $spacing-md;
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: $radius-sm;
  color: $text-tertiary;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast;

  svg {
    width: 16px;
    height: 16px;
  }

  &:hover {
    background: $bg-hover;
    color: $text-primary;
  }
}

.upd-title {
  font-size: $font-size-base;
  font-weight: 600;
  color: $text-primary;
  margin-bottom: $spacing-md;
  padding-right: $spacing-xl;
}

.upd-notes {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
  font-size: $font-size-sm;
  color: $text-secondary;
  line-height: 1.7;
  padding-right: $spacing-xs;

  :deep(h1),
  :deep(h2),
  :deep(h3),
  :deep(h4) {
    font-size: $font-size-sm;
    font-weight: 600;
    color: $text-primary;
    margin: $spacing-sm 0 $spacing-xs;

    &:first-child {
      margin-top: 0;
    }
  }

  :deep(ul) {
    padding-left: 18px;
    margin: $spacing-xs 0;
    list-style: disc; // 全局 reset 去掉了列表符号，这里恢复
  }

  :deep(li) {
    margin: 4px 0;
    min-width: 0;
  }

  :deep(p) {
    margin: $spacing-xs 0;
    min-width: 0;
  }

  :deep(code) {
    font-size: $font-size-xs;
    background: $bg-input;
    border-radius: $radius-sm;
    padding: 1px 5px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  :deep(pre) {
    margin: $spacing-xs 0;
    padding: $spacing-sm;
    max-width: 100%;
    overflow-x: hidden;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: $bg-input;
    border-radius: $radius-sm;
  }

  :deep(a) {
    overflow-wrap: anywhere;
  }
}

.upd-notes-empty {
  font-size: $font-size-sm;
  color: $text-tertiary;
}

.upd-progress {
  height: 4px;
  border-radius: 2px;
  background: $bg-hover;
  overflow: hidden;
  margin-top: $spacing-md;
}

.upd-progress-bar {
  height: 100%;
  border-radius: 2px;
  background: $primary-color;
  transition: width 0.3s ease;
}

.upd-download-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  margin-top: $spacing-xs;
}

.upd-hint {
  flex: 1;
  min-width: 0;
  font-size: $font-size-sm;
  color: $text-tertiary;
  margin: 0;
}

.upd-err {
  font-size: $font-size-sm;
  color: #fa5151;
  margin-top: $spacing-md;
}

.upd-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: $spacing-sm;
  margin-top: $spacing-lg;
}

.upd-question {
  flex: 1;
  font-size: $font-size-sm;
  color: $text-primary;
  text-align: left;
}

.upd-btn {
  padding: 7px $spacing-lg;
  border-radius: $radius-sm;
  font-size: $font-size-sm;
  color: $text-secondary;
  background: $bg-input;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast;

  &:hover {
    color: $text-primary;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  &.primary {
    color: $text-white;
    background: $primary-color;

    &:hover {
      background: $primary-hover;
    }
  }

  &.upd-cancel-btn {
    flex-shrink: 0;
    padding-top: 4px;
    padding-bottom: 4px;
  }
}
</style>
