import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// 大版本号（仓库根 package.json 的 version）：安装包 / GitHub Releases / 更新检查的统一身份，
// 构建时注入前端常量 __APP_SEMVER__（constants/app.ts 的 APP_VERSION）。
// 注意必须读根目录的 package.json——web/ 子树自己的 package.json 是陈旧的日期式版本号
const { version: APP_SEMVER } = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8')) as { version: string }

export default defineConfig({
  // 相对资源路径：Electron 桌面壳以 file:// 加载构建产物
  base: './',
  plugins: [vue()],
  define: {
    __APP_SEMVER__: JSON.stringify(APP_SEMVER),
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        ws: true,
      },
    },
    allowedHosts: ['732bec79.r25.cpolar.top'],
  },
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: `@use "@/styles/variables.scss" as *;\n`,
      },
    },
  },
})
