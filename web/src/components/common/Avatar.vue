<script setup lang="ts">
import { computed } from 'vue'
import { hashColor, parseAvatar } from '@/utils/avatar'

const props = defineProps<{
  name: string
  avatar?: string
  size?: number
  /** 底色哈希键：缺省按 name。显示名会变的场景（归档会话标题、群名）由调用方传稳定身份键 */
  colorKey?: string
}>()

const spec = computed(() => parseAvatar(props.avatar))
const isImage = computed(() => spec.value?.kind === 'image')
const imgSrc = computed(() => (spec.value?.kind === 'image' ? spec.value.src : ''))
const isBuiltin = computed(() => spec.value?.kind === 'builtin')
const textSpec = computed(() => (spec.value?.kind === 'text' ? spec.value : null))

// 旧表情等未识别头像值（建群选的表情、一句话生成的 emoji 等）：按表情渲染，底色与其他头像一致
const emoji = computed(() => (!spec.value && props.avatar ? props.avatar : ''))

// 展示文字：自定义文字优先，否则名称首字（内置头像不渲染文字）
const text = computed(() => (isBuiltin.value || emoji.value ? '' : textSpec.value?.text || props.name.charAt(0)))
// 内置头像固定品牌底色，不按名字哈希；无自定义色时按 colorKey（身份键）哈希，不随显示名漂移
const bg = computed(() =>
  isBuiltin.value ? 'var(--c-bg-panel)' : textSpec.value?.color || hashColor(props.colorKey ?? props.name),
)

// 文字越长字号越小，配合 break-all 自动换行
const fontSize = computed(() => {
  const n = [...text.value].length
  const box = props.size ?? 36
  const factor = n <= 1 ? 0.42 : n === 2 ? 0.3 : n <= 4 ? 0.22 : 0.16
  return box * factor
})

// 表情按旧版口径取 0.55 倍框高
const emojiSize = computed(() => (props.size ?? 36) * 0.55 + 'px')
</script>

<template>
  <div
    class="avatar"
    :class="{ builtin: isBuiltin }"
    :style="{
      width: (size ?? 36) + 'px',
      height: (size ?? 36) + 'px',
      fontSize: (emoji ? emojiSize : fontSize) + 'px',
      background: isImage ? 'transparent' : bg,
    }"
  >
    <img v-if="isImage" :src="imgSrc" :alt="name" />
    <svg v-else-if="isBuiltin" class="builtin-glyph" viewBox="0 0 24 24" fill="none">
      <!-- 齿轮居中为主形（Feather settings 线稿） -->
      <g stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        <circle cx="12" cy="12" r="3" />
      </g>
      <!-- 对话气泡徽标压住右下角约四分之一；底色描边把交叠处剪开，轮廓互不粘连 -->
      <path
        d="M16.2 14.2h4.6c.88 0 1.6.72 1.6 1.6v4.1c0 .88-.72 1.6-1.6 1.6h-1.4l-1.9 1.9v-1.9h-1.3c-.88 0-1.6-.72-1.6-1.6v-4.1c0-.88.72-1.6 1.6-1.6z"
        fill="currentColor"
        stroke="var(--c-bg-panel)"
        stroke-width="1.4"
        stroke-linejoin="round"
      />
    </svg>
    <span v-else-if="emoji" class="emoji">{{ emoji }}</span>
    <span v-else class="text">{{ text }}</span>
  </div>
</template>

<style scoped lang="scss">
.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: $radius-sm;
  color: $text-white;
  font-weight: 600;
  flex-shrink: 0;
  overflow: hidden;
  user-select: none;

  .text {
    line-height: 1.15;
    word-break: break-all;
    text-align: center;
    max-height: 100%;
    padding: 0 2px;
    overflow: hidden;
  }

  .builtin-glyph {
    width: 62%;
    height: 62%;
    color: var(--c-primary);
  }

  /* 内置头像实底+品色描边：绿色选中行（同品牌色）上依然轮廓清晰 */
  &.builtin {
    border: 1px solid rgba(var(--c-primary-rgb), 0.45);
    color: var(--c-primary);
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}
</style>
