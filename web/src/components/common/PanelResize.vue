<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { PANEL_WIDTH_KEY, clampPanelWidth, applyPanelWidth, resetPanelWidth, savePanelWidth } from '@/composables/panelResize'

// 放在各页 .list-panel 与内容区之间：贴列表右边界拖拽调整宽度，双击还原默认 260px
const dragging = ref(false)

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  const handle = e.currentTarget as HTMLElement
  // 本组件是 .list-panel 的紧邻后兄弟，自身零宽不占布局；命中区在右侧内容区起始 8px 内，不压列表滚动条
  const panel = handle.previousElementSibling as HTMLElement | null
  if (!panel || !panel.classList.contains('list-panel')) return
  const startX = e.clientX
  const startW = panel.getBoundingClientRect().width
  let width = startW
  dragging.value = true
  document.documentElement.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
  const onMove = (ev: PointerEvent) => {
    width = clampPanelWidth(startW + (ev.clientX - startX))
    applyPanelWidth(width)
  }
  const onUp = () => {
    dragging.value = false
    document.documentElement.style.cursor = ''
    document.body.style.userSelect = ''
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    if (Math.round(width) !== Math.round(startW)) savePanelWidth(width)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

function onDblClick() {
  resetPanelWidth()
}

// 窗口变窄时把记忆宽度夹回可用范围，避免右侧内容被挤没
function onWindowResize() {
  if (dragging.value) return
  try {
    const saved = Number(localStorage.getItem(PANEL_WIDTH_KEY))
    if (Number.isFinite(saved) && saved > 0) applyPanelWidth(saved)
  } catch {
    /* localStorage 不可用时无需处理 */
  }
}

onMounted(() => window.addEventListener('resize', onWindowResize))
onBeforeUnmount(() => window.removeEventListener('resize', onWindowResize))
</script>

<template>
  <div
    class="panel-resize"
    :class="{ active: dragging }"
    @pointerdown="onPointerDown"
    @dblclick="onDblClick"
  >
    <span class="hit" />
  </div>
</template>

<style scoped lang="scss">
// 根元素零宽不参与 flex 占位；命中区向右探入内容区起始 8px，悬停/拖动时在边界亮起竖线
.panel-resize {
  position: relative;
  width: 0;
  flex-shrink: 0;
  align-self: stretch;
  z-index: 6;

  .hit {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 8px;
    cursor: col-resize;
    touch-action: none;
    user-select: none;

    // 平时隐形，悬停/拖动时亮起细线提示可拖（与输入区上边框拉伸同款强调色）
    &::after {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      left: 0;
      width: 1px;
      background: transparent;
      transition: background $transition-fast, width $transition-fast;
    }
  }

  &:hover .hit::after,
  &.active .hit::after {
    width: 2px;
    background: rgba(var(--c-primary-rgb), 0.65);
  }
}
</style>