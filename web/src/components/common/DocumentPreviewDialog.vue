<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { DocumentInspect } from '@/api/document'
import { inspectDocument } from '@/api/document'
import { fsContentUrl } from '@/utils/image'
import { documentTypeLabel } from '@/utils/documents'
import { t } from '@/i18n'

const props = defineProps<{ path: string; name?: string }>()
const emit = defineEmits<{ close: [] }>()

const loading = ref(true)
const error = ref('')
const info = ref<DocumentInspect | null>(null)

async function load() {
  loading.value = true
  error.value = ''
  try {
    info.value = await inspectDocument(props.path)
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('doc.failed')
  } finally {
    loading.value = false
  }
}

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
}
onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  void load()
})
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div class="doc-overlay" @click.self="emit('close')">
      <div class="doc-card" role="dialog">
        <div class="doc-head">
          <div class="doc-title">
            <span class="doc-ext">{{ documentTypeLabel(path) }}</span>
            <span class="doc-name" :title="path">{{ info?.name || name || path }}</span>
          </div>
          <div v-if="info" class="doc-meta">
            <span>{{ info.format.toUpperCase() }}</span>
            <span v-if="info.pages > 0">{{ t('doc.pages', { n: info.pages }) }}</span>
            <span>{{ humanSize(info.size) }}</span>
            <span v-if="!info.scanned">{{ t('doc.chars', { n: info.charCount }) }}</span>
            <span v-if="info.scanned" class="scan-tag">{{ t('doc.scanned') }}</span>
          </div>
        </div>

        <div class="doc-body">
          <p v-if="loading" class="hint">{{ t('doc.loading') }}</p>
          <p v-else-if="error" class="hint err">{{ error }}</p>
          <template v-else-if="info">
            <template v-if="info.scanned">
              <p class="hint">{{ t('doc.scannedHint', { n: info.pages }) }}</p>
              <div v-if="info.imagePaths.length" class="scan-pages">
                <img v-for="(p, i) in info.imagePaths" :key="p" :src="fsContentUrl(p)" :alt="t('doc.pageAlt', { n: i + 1 })" />
              </div>
            </template>
            <template v-else>
              <div v-if="info.outline.length" class="outline-block">
                <div class="sub-title">{{ t('doc.outline') }}</div>
                <ul class="outline-list">
                  <li v-for="(o, i) in info.outline" :key="i">{{ o }}</li>
                </ul>
              </div>
              <div class="sub-title">{{ t('doc.contentPreview') }}</div>
              <pre v-if="info.preview" class="preview-text">{{ info.preview }}</pre>
              <p v-else class="hint">{{ t('doc.noPreview') }}</p>
            </template>
          </template>
        </div>

        <div class="doc-actions">
          <button class="doc-close-btn" @click="emit('close')">{{ t('common.close') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.doc-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 320;
}

.doc-card {
  width: 680px;
  max-width: calc(100vw - 48px);
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  background: $bg-panel;
  border: 1px solid $border-color;
  border-radius: $radius-lg;
  box-shadow: $shadow-md;
  padding: $spacing-lg;
}

.doc-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: $spacing-sm;
  border-bottom: 1px solid $border-color;
}

.doc-title {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  min-width: 0;

  .doc-ext {
    flex-shrink: 0;
    font-size: $font-size-xs;
    line-height: 1;
    padding: 3px 6px;
    border-radius: $radius-sm;
    color: $primary-color;
    background: rgba(var(--c-primary-rgb), 0.12);
  }

  .doc-name {
    font-size: $font-size-base;
    font-weight: 600;
    color: $text-primary;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.doc-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: $spacing-sm;
  font-size: $font-size-xs;
  color: $text-tertiary;

  .scan-tag {
    padding: 2px 6px;
    border-radius: $radius-sm;
    color: #fa9d3b;
    background: rgba(250, 157, 59, 0.14);
  }
}

.doc-body {
  flex: 1;
  min-height: 120px;
  overflow-y: auto;
  padding: $spacing-md 0;
}

.hint {
  font-size: $font-size-sm;
  color: $text-secondary;
  line-height: 1.6;

  &.err {
    color: #fa5151;
  }
}

.sub-title {
  margin: $spacing-sm 0 4px;
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.outline-list {
  margin: 0;
  padding-left: 18px;
  font-size: $font-size-sm;
  color: $text-secondary;
  line-height: 1.7;
}

.preview-text {
  margin: 0;
  padding: $spacing-sm $spacing-md;
  border-radius: $radius-sm;
  background: $bg-input;
  border: 1px solid $border-color;
  font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
  font-size: $font-size-xs;
  line-height: 1.6;
  color: $text-primary;
  white-space: pre-wrap;
  word-break: break-word;
}

.scan-pages {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;

  img {
    width: 100%;
    border-radius: $radius-sm;
    border: 1px solid $border-color;
    background: #fff;
  }
}

.doc-actions {
  display: flex;
  justify-content: flex-end;
  padding-top: $spacing-sm;
  border-top: 1px solid $border-color;
}

.doc-close-btn {
  padding: 7px $spacing-xxl;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-sm;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover {
    background: $bg-hover;
  }
}
</style>
