import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'

// Electron 桌面壳从 file:// 加载，history 模式不可用，自动切换 hash 模式；网页部署不受影响
const isFileProtocol = typeof location !== 'undefined' && location.protocol === 'file:'

const router = createRouter({
  history: isFileProtocol ? createWebHashHistory() : createWebHistory(),
  routes: [
    {
      path: '/',
      component: () => import('@/layouts/MainLayout.vue'),
      children: [
        { path: '', redirect: '/chat' },
        {
          path: 'chat',
          component: () => import('@/views/message/MessageView.vue'),
          children: [
            {
              path: '',
              name: 'ChatEmpty',
              component: () => import('@/views/message/ChatPlaceholder.vue'),
            },
            {
              path: ':id',
              name: 'Chat',
              component: () => import('@/views/chat/ChatView.vue'),
              props: true,
            },
          ],
        },
        {
          path: 'tasks',
          component: () => import('@/views/tasks/TasksView.vue'),
          children: [
            {
              path: '',
              name: 'TasksEmpty',
              component: () => import('@/views/tasks/TasksPlaceholder.vue'),
            },
            {
              path: ':id',
              name: 'TaskChat',
              component: () => import('@/views/tasks/TaskChatView.vue'),
              props: true,
            },
          ],
        },
        {
          path: 'history',
          component: () => import('@/views/history/HistoryView.vue'),
          children: [
            {
              path: '',
              name: 'HistoryEmpty',
              component: () => import('@/views/history/HistoryPlaceholder.vue'),
            },
            {
              path: ':id',
              name: 'HistoryDetail',
              component: () => import('@/views/history/HistoryDetailView.vue'),
              props: true,
            },
          ],
        },
        {
          path: 'mcp',
          component: () => import('@/views/contact/McpView.vue'),
          children: [
            {
              path: '',
              name: 'McpEmpty',
              component: () => import('@/views/contact/McpPlaceholder.vue'),
            },
            {
              path: 'add',
              name: 'McpAdd',
              component: () => import('@/views/contact/McpForm.vue'),
            },
            {
              path: ':id',
              name: 'McpDetail',
              component: () => import('@/views/contact/McpDetail.vue'),
              props: true,
            },
            {
              path: ':id/edit',
              name: 'McpEdit',
              component: () => import('@/views/contact/McpForm.vue'),
              props: true,
            },
          ],
        },
        {
          path: 'contact',
          component: () => import('@/views/contact/ContactView.vue'),
          children: [
            {
              path: '',
              name: 'ContactEmpty',
              component: () => import('@/views/contact/ContactPlaceholder.vue'),
            },
            {
              path: 'add',
              name: 'AgentAdd',
              component: () => import('@/views/contact/AgentForm.vue'),
            },
            {
              path: 'builtin/:roleId',
              name: 'BuiltinDetail',
              component: () => import('@/views/contact/BuiltinDetail.vue'),
              props: true,
            },
            {
              path: ':id',
              name: 'ContactDetail',
              component: () => import('@/views/contact/ContactDetail.vue'),
              props: true,
            },
            {
              path: ':id/edit',
              name: 'AgentEdit',
              component: () => import('@/views/contact/AgentForm.vue'),
              props: true,
            },
          ],
        },
        {
          path: 'skills',
          component: () => import('@/views/skills/SkillsView.vue'),
          children: [
            {
              path: '',
              name: 'SkillsEmpty',
              component: () => import('@/views/skills/SkillsPlaceholder.vue'),
            },
            {
              path: 'add',
              name: 'SkillAdd',
              component: () => import('@/views/skills/SkillForm.vue'),
            },
            {
              path: ':id',
              name: 'SkillDetail',
              component: () => import('@/views/skills/SkillDetail.vue'),
              props: true,
            },
            {
              path: ':id/edit',
              name: 'SkillEdit',
              component: () => import('@/views/skills/SkillForm.vue'),
              props: true,
            },
          ],
        },
        {
          path: 'models',
          component: () => import('@/views/contact/ModelsView.vue'),
          children: [
            {
              path: '',
              name: 'ModelEmpty',
              component: () => import('@/views/contact/ModelsPlaceholder.vue'),
            },
            {
              path: 'catalog',
              name: 'ModelCatalog',
              component: () => import('@/views/contact/ModelCatalogView.vue'),
            },
            {
              path: 'add',
              name: 'PresetAdd',
              component: () => import('@/views/contact/PresetForm.vue'),
            },
            {
              path: ':id',
              name: 'PresetDetail',
              component: () => import('@/views/contact/PresetDetail.vue'),
              props: true,
            },
            {
              path: ':id/edit',
              name: 'PresetEdit',
              component: () => import('@/views/contact/PresetForm.vue'),
              props: true,
            },
          ],
        },
      ],
    },
  ],
})

export default router
