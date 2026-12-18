<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useUserStore } from '@/stores/user'
import { useConversationStore } from '@/stores/conversation'
import Avatar from '@/components/common/Avatar.vue'
import ConfirmHost from '@/components/common/ConfirmHost.vue'
import ToastHost from '@/components/common/ToastHost.vue'
import ProfilePopover from '@/views/profile/ProfilePopover.vue'
import SettingsModal from '@/views/profile/SettingsModal.vue'
import WechatPopover from '@/views/profile/WechatPopover.vue'
import QqPopover from '@/views/profile/QqPopover.vue'
import { showSettings } from '@/composables/settingsModal'
import { hasUpdatePending } from '@/composables/updates'
import { requestClose } from '@/composables/closeConfirm'
import { isTourDone, startTour } from '@/composables/tutorial'
import { desktop } from '@/api/desktop'
import { getWechatStatus } from '@/api/wechat'
import { getQqStatus } from '@/api/qq'
import { APP_NAME, APP_VERSION } from '@/constants/app'
import { t } from '@/i18n'
import appIcon from '@/assets/app-icon.png'

const userStore = useUserStore()
const conversationStore = useConversationStore()
const showProfile = ref(false)
const showWechat = ref(false)
const showQq = ref(false)
const wechatConnected = ref(false)
const qqConnected = ref(false)
let wechatTimer: ReturnType<typeof setInterval> | null = null

async function refreshWechat() {
  try {
    wechatConnected.value = (await getWechatStatus()).connected
  } catch {
    /* 状态读取失败保持原色 */
  }
  try {
    qqConnected.value = (await getQqStatus()).connected
  } catch {
    /* 状态读取失败保持原色 */
  }
  // 微信/QQ/任务触发的回合没有本地发送方，列表不会随回合结束刷新；
  // 常驻轮询让外部通道新消息（含新绑定会话）及时出现在消息列表并亮未读
  conversationStore.loadConversations().catch(() => {})
  // 任务会话不在消息列表（category=task）：轮询同样拉一份，任务跑完的未读结果点亮定时任务角标
  conversationStore.loadTaskConversations().catch(() => {})
}

onMounted(() => {
  refreshWechat()
  wechatTimer = setInterval(refreshWechat, 15000)
  // 首次使用自动弹新手引导：稍等首帧布局稳定再聚光
  if (!isTourDone()) setTimeout(() => startTour(), 600)
  // Windows 自绘三钮：订阅最大化状态推送，据此切换最大化/还原图标（启动恒为非最大化）
  if (isWindows && desktop?.onMaximizedChange) {
    unbindMaximized = desktop.onMaximizedChange((v) => (isMaximized.value = v))
  }
})

onUnmounted(() => {
  if (wechatTimer) {
    clearInterval(wechatTimer)
    wechatTimer = null
  }
  if (unbindMaximized) {
    unbindMaximized()
    unbindMaximized = null
  }
})
// macOS 桌面壳：标题栏已隐藏，原生红绿灯悬浮在侧边栏左上角，侧边栏顶部需让出一条拖拽区
const isMacDesktop = desktop?.platform === 'darwin'
// Windows 下原生标题栏被隐藏（main.js titleBarStyle: 'hidden'），由这里自绘弱化标题条与窗口控制三钮
const isWindows = navigator.userAgent.includes('Windows')
// Windows 三钮的最大化/还原图标切换：跟随主进程 maximize/unmaximize 推送
const isMaximized = ref(false)
let unbindMaximized: (() => void) | null = null
</script>

<template>
  <div class="main-layout" :class="{ 'win-titlebar': isWindows }">
    <div v-if="isWindows" class="titlebar">
      <img class="titlebar-icon" :src="appIcon" alt="智群 AgentTeam" />
      <span class="titlebar-text">{{ APP_NAME }} v{{ APP_VERSION }}</span>
      <!-- Windows 自绘窗口控制三钮：替代原生 titleBarOverlay，跟随主题且截屏可见 -->
      <div class="titlebar-controls">
        <button class="tb-btn" :title="t('common.minimize')" @click="desktop?.windowMinimize()">
          <svg viewBox="0 0 10 10"><path d="M0.5 5h9" /></svg>
        </button>
        <button
          class="tb-btn"
          :title="isMaximized ? t('common.restore') : t('common.maximize')"
          @click="desktop?.windowToggleMaximize()"
        >
          <svg v-if="!isMaximized" viewBox="0 0 10 10"><rect x="0.5" y="0.5" width="9" height="9" /></svg>
          <svg v-else viewBox="0 0 10 10">
            <path d="M3.5 3V0.5h6v7H8" />
            <rect x="0.5" y="3.5" width="6" height="6" />
          </svg>
        </button>
        <button class="tb-btn close" :title="t('common.close')" @click="requestClose()">
          <svg viewBox="0 0 10 10"><path d="M0.5 0.5l9 9M9.5 0.5l-9 9" /></svg>
        </button>
      </div>
    </div>

    <aside class="sidebar">
      <!-- macOS 无标题栏：自绘红绿灯（整组 52px 居中于侧边栏，不越界），按钮间空白为窗口拖拽区 -->
      <div v-if="isMacDesktop" class="titlebar-lights">
        <button class="light close" :title="t('common.close')" @click="requestClose()">
          <svg viewBox="0 0 12 12" class="glyph"><path d="M3.3 3.3l5.4 5.4M8.7 3.3L3.3 8.7" /></svg>
        </button>
        <button class="light minimize" :title="t('common.minimize')" @click="desktop?.windowMinimize()">
          <svg viewBox="0 0 12 12" class="glyph"><path d="M2.8 6h6.4" /></svg>
        </button>
        <button class="light zoom" :title="t('common.zoom')" @click="desktop?.windowToggleMaximize()">
          <svg viewBox="0 0 12 12" class="glyph"><path d="M3.5 8.5V6.1M3.5 8.5h2.4M8.5 3.5v2.4M8.5 3.5H6.1" /></svg>
        </button>
      </div>
      <button class="avatar-link" :title="t('nav.me')" @click="showProfile = true">
        <Avatar :name="userStore.user?.name ?? t('profile.me')" :avatar="userStore.user?.avatar" :size="36" />
      </button>

      <nav class="nav">
        <router-link to="/chat" class="nav-item" active-class="active" :title="t('nav.messages')" data-tour="nav-chat">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path
              d="M12 3C6.48 3 2 6.94 2 11.75c0 2.66 1.4 5.04 3.62 6.65-.12.83-.5 2.1-1.12 3.1 0 0 2.3-.2 4.12-1.4.74.16 1.52.25 2.33.25h.05c5.52 0 10-3.94 10-8.75S17.52 3 12 3z"
            />
          </svg>
          <span v-if="conversationStore.totalUnread > 0" class="nav-badge">
            {{ conversationStore.totalUnread > 99 ? '99+' : conversationStore.totalUnread }}
          </span>
        </router-link>
        <router-link to="/tasks" class="nav-item" active-class="active" :title="t('nav.tasks')" data-tour="nav-tasks">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3.5 2" />
          </svg>
          <span v-if="conversationStore.totalTaskUnread > 0" class="nav-badge">
            {{ conversationStore.totalTaskUnread > 99 ? '99+' : conversationStore.totalTaskUnread }}
          </span>
        </router-link>
        <router-link to="/contact" class="nav-item" active-class="active" :title="t('nav.contacts')" data-tour="nav-contact">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path
              d="M16 11c1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 3-1.34 3-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5C15 14.17 10.33 13 8 13zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"
            />
          </svg>
        </router-link>
        <router-link to="/models" class="nav-item" active-class="active" :title="t('nav.models')" data-tour="nav-models">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="5" y="5" width="14" height="14" rx="2" />
            <rect x="10" y="10" width="4" height="4" />
            <path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />
          </svg>
        </router-link>
        <router-link to="/skills" class="nav-item" active-class="active" :title="t('nav.skills')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          </svg>
        </router-link>
        <router-link to="/mcp" class="nav-item" active-class="active" :title="t('nav.mcp')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="7" rx="2" />
            <rect x="3" y="13" width="18" height="7" rx="2" />
            <path d="M7 7.5h.01M7 16.5h.01" />
          </svg>
        </router-link>
        <router-link to="/history" class="nav-item" active-class="active" :title="t('nav.history')" data-tour="nav-history">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 12a9 9 0 1 0 3-6.7L3.5 7.5" />
            <path d="M3 3v5h5" />
            <path d="M12 7v5l3.5 2" />
          </svg>
        </router-link>
      </nav>

      <div class="sidebar-bottom">
        <button class="nav-item" :title="t('nav.wechat')" @click="showWechat = true">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path
              d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982z"
            />
          </svg>
          <span class="wechat-dot" :class="{ on: wechatConnected }"></span>
        </button>
        <button class="nav-item" :title="t('nav.qq')" @click="showQq = true">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path
              d="M21.395 15.035a40 40 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a39 39 0 0 0-.802 2.264c-1.021 3.283-.69 4.643-.438 4.673.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.771-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.384 2.393-3.302 2.393-4.771 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.39-.438-4.673"
            />
          </svg>
          <span class="wechat-dot" :class="{ on: qqConnected }"></span>
        </button>
        <button class="nav-item" :title="t('nav.settings')" data-tour="nav-settings" @click="showSettings = true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path
              d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            />
          </svg>
          <span v-if="hasUpdatePending" class="update-dot" />
        </button>
      </div>
    </aside>

    <main class="module">
      <router-view />
    </main>

    <ConfirmHost />
    <ToastHost />
    <ProfilePopover v-if="showProfile" @close="showProfile = false" />
    <SettingsModal v-if="showSettings" @close="showSettings = false" />
    <WechatPopover v-if="showWechat" @close="showWechat = false; refreshWechat()" />
    <QqPopover v-if="showQq" @close="showQq = false; refreshWechat()" />
  </div>
</template>

<style scoped lang="scss">
.main-layout {
  display: flex;
  height: 100%;
  width: 100%;

  &.win-titlebar {
    padding-top: 32px;
  }
}

// 自绘标题条：整条可拖拽移动窗口，双击最大化；右端为自绘窗口控制三钮（替代原生 titleBarOverlay）
.titlebar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 32px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 10px;
  background: $bg-sidebar;
  -webkit-app-region: drag;
  z-index: 50;

  .titlebar-icon {
    width: 16px;
    height: 16px;
  }

  .titlebar-text {
    font-size: $font-size-sm;
    color: var(--c-titlebar-text);
    user-select: none;
  }

  // 窗口控制三钮：46×32 标准 Windows 命中区，悬停微亮，关闭钮悬停 Windows 红
  .titlebar-controls {
    margin-left: auto;
    display: flex;
    align-self: stretch;
    -webkit-app-region: no-drag;

    .tb-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 46px;
      padding: 0;
      border: none;
      background: transparent;
      color: var(--c-titlebar-glyph);
      cursor: default;

      svg {
        width: 11px;
        height: 11px;
        overflow: visible;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.2;
      }

      &:hover {
        background: var(--c-titlebar-btn-hover);
        color: var(--c-text-primary);
      }
    }

    .close:hover {
      background: #e81123;
      color: #fff;
    }
  }
}

.sidebar {
  width: $sidebar-width;
  background: $bg-sidebar;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: $spacing-lg 0 $spacing-md;
  flex-shrink: 0;

  .titlebar-lights {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    width: 100%;
    /* 整组 46px（12px 圆点 × 3 + 5px 间距 × 2）居中于 60px 侧边栏，两侧各留 7px；
       负 margin 抵消侧边栏部分顶部内边距，圆心落在距顶 18px（原生红绿灯高度） */
    margin-top: -8px;
    padding: 4px 0 8px;
    margin-bottom: 6px;
    flex-shrink: 0;
    -webkit-app-region: drag;
  }

  .light {
    /* svg 是 inline 内容、按基线对齐会偏下，用 flex 精确居中 */
    display: flex;
    align-items: center;
    justify-content: center;
    width: 12px;
    height: 12px;
    padding: 0;
    border: none;
    border-radius: 50%;
    cursor: pointer;
    -webkit-app-region: no-drag;

    .glyph {
      width: 100%;
      height: 100%;
      opacity: 0;
      transition: opacity $transition-fast;
      stroke: rgba(0, 0, 0, 0.55);
      stroke-width: 1.2;
      stroke-linecap: round;
      fill: none;
    }

    &:hover .glyph {
      opacity: 1;
    }

    &.close {
      background: #ff5f57;
    }

    &.minimize {
      background: #febc2e;
    }

    &.zoom {
      background: #28c840;
    }
  }

  .avatar-link {
    padding: 0;
    border: none;
    background: none;
    border-radius: $radius-sm;
    outline: 2px solid transparent;
    outline-offset: 1px;
    cursor: pointer;
    transition: outline-color $transition-fast;

    &:hover {
      outline-color: $primary-light;
    }
  }

  .nav {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: $spacing-lg;
    margin-top: $spacing-xxl;
  }

  .sidebar-bottom {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-lg;
  }

  .wechat-dot {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: $border-color;

    &.on {
      background: #34d399;
    }
  }

  // 更新提醒红点：有待处理的新版本时亮在设置入口右上角
  .update-dot {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #fa5151;
  }
}

.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: $radius-md;
  color: #8a8a8a;
  cursor: pointer;
  transition: color $transition-fast, background $transition-fast;

  .nav-badge {
    position: absolute;
    top: -4px;
    right: -8px;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 8px;
    background: #fa5151;
    color: $text-white;
    font-size: 10px;
    line-height: 16px;
    text-align: center;
  }

  svg {
    width: 24px;
    height: 24px;
  }

  &:hover {
    color: #c8c8c8;
  }

  &.active {
    color: $primary-color;
  }
}

.module {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
</style>
