export const APP_NAME = '智群 AgentTeam'

/**
 * 大版本号：package.json 的 version（semver），安装包 / GitHub Releases / 更新检查的统一身份，
 * 构建时由 vite define 注入（vite.config.ts），与更新弹窗里的 currentVersion 同源
 */
export const APP_VERSION = __APP_SEMVER__

export const GITHUB_REPO_URL = 'https://github.com/guyu0327/agent-team-desktop'

/** 操作手册站：仓库 docs/ 目录发布的 GitHub Pages（仓库 Settings 里开启 Pages 后生效） */
export const MANUAL_URL = 'https://guyu0327.github.io/agent-team-desktop/'
