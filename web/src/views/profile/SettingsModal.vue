<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getWorkspaceSettings, updateWorkspaceSettings, getWorkspaceMigrateProgress, type WorkspaceMigrateProgress } from '@/api/settings'
import { getCoordinationLimits, updateCoordinationLimits } from '@/api/settings'
import { getContextCompression, updateContextCompression } from '@/api/settings'
import { getBrowserSettings, updateBrowserSettings } from '@/api/settings'
import { getOutboundProxy, updateOutboundProxy, type OutboundProxy } from '@/api/settings'
import { getAsrStreamSettings, updateAsrStreamSettings } from '@/api/asr'
import { clearAnySearchSettings, getAnySearchSettings, updateAnySearchSettings } from '@/api/anysearch'
import type { AnySearchStatus, AsrStreamStatus } from '@/types'
import { desktop, openLocalPath } from '@/api/desktop'
import { hasUpdatePending, openUpdateModal } from '@/composables/updates'
import { confirmAction } from '@/composables/confirm'
import { settingsSection } from '@/composables/settingsModal'
import { closePref, loadClosePref, setClosePref } from '@/composables/closeConfirm'
import { showToast } from '@/composables/toast'
import {
  applyLang,
  applyTheme,
  currentLang,
  currentTheme,
  type AppLang,
  type ThemeMode,
} from '@/composables/appearance'
import { t } from '@/i18n'
import { APP_VERSION, GITHUB_REPO_URL, MANUAL_URL } from '@/constants/app'
import { startTour } from '@/composables/tutorial'
import { useMusicDance } from '@/composables/musicDance'
import ChangelogModal from './ChangelogModal.vue'
import LogsModal from './LogsModal.vue'
import StorageModal from './StorageModal.vue'

const emit = defineEmits<{ close: [] }>()


// 遮罩关闭判定：按下与松开都发生在遮罩上才关闭，按住从卡片内拖到遮罩松手不关
const maskDown = ref(false)
const maskUp = ref(false)

const root = ref('')
const extraDirs = ref<string[]>([])
const saving = ref(false)
const resetting = ref(false)
const feedback = ref<{ ok: boolean; text: string } | null>(null)

// 工作区迁移：后台线程执行，这里轮询进度；期间全屏锁定防止用户乱动
const migrating = ref(false)
const migrateInfo = ref<WorkspaceMigrateProgress | null>(null)

const migratePct = computed(() => {
  const p = migrateInfo.value
  if (!p || p.totalBytes <= 0) return 0
  return Math.min(100, Math.round((p.copiedBytes / p.totalBytes) * 100))
})

function fmtMb(n: number): string {
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

// 最近一次生效的值：保存/加载后更新，用于判定「已修改」才显示保存重置按钮
const savedRoot = ref('')
const savedDirs = ref<string[]>([])

const sandboxDirty = computed(() => {
  if (root.value.trim() !== savedRoot.value.trim()) return true
  const a = extraDirs.value
  const b = savedDirs.value
  return a.length !== b.length || a.some((d, i) => d !== b[i])
})

const streamAppId = ref('')
const streamApiKey = ref('')
const streamApiSecret = ref('')
const streamStatus = ref<AsrStreamStatus | null>(null)
const streamSaving = ref(false)
const streamFeedback = ref<{ ok: boolean; text: string } | null>(null)

const savedStreamAppId = ref('')

const asrDirty = computed(
  () =>
    streamAppId.value.trim() !== savedStreamAppId.value ||
    streamApiKey.value !== '' ||
    streamApiSecret.value !== '',
)

const webApiKey = ref('')
const webStatus = ref<AnySearchStatus | null>(null)
const webSaving = ref(false)
const webFeedback = ref<{ ok: boolean; text: string } | null>(null)

const webDirty = computed(() => webApiKey.value !== '')

/** 网络代理：模式切换立即生效；手动模式填地址后点保存应用 */
const proxyMode = ref<OutboundProxy['mode']>('system')
const proxyAddr = ref('')
const proxySaving = ref(false)
const proxyFeedback = ref<{ ok: boolean; text: string } | null>(null)

async function applyProxyMode() {
  // 切到手动配置只展开输入区，不立即保存（等地址填好再应用）
  if (proxyMode.value === 'manual') return
  await saveProxy()
}

function setProxyMode(m: OutboundProxy['mode']) {
  proxyMode.value = m
  applyProxyMode()
}

async function saveProxy() {
  if (proxySaving.value) return
  proxySaving.value = true
  proxyFeedback.value = null
  try {
    const p = await updateOutboundProxy(proxyMode.value, proxyAddr.value.trim())
    proxyAddr.value = p.address
  } catch (e) {
    proxyFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.saveFailed') }
  } finally {
    proxySaving.value = false
  }
}

const backupBusy = ref(false)
const restoreBusy = ref(false)
const backupFeedback = ref<{ ok: boolean; text: string } | null>(null)

const overallMin = ref(60)
const memberMin = ref(5)
const idleMin = ref(5)
const savedOverall = ref(60)
const savedMember = ref(5)
const savedIdle = ref(5)
const limitsSaving = ref(false)
const limitsFeedback = ref<{ ok: boolean; text: string } | null>(null)

const limitsDirty = computed(() => overallMin.value !== savedOverall.value || memberMin.value !== savedMember.value || idleMin.value !== savedIdle.value)

function resetLimits() {
  overallMin.value = savedOverall.value
  memberMin.value = savedMember.value
  idleMin.value = savedIdle.value
}

async function saveLimits() {
  const overall = Math.floor(Number(overallMin.value))
  const member = Math.floor(Number(memberMin.value))
  const idle = Math.floor(Number(idleMin.value))
  if (!Number.isFinite(overall) || overall < 1 || overall > 1440 || !Number.isFinite(member) || member < 1 || member > 120
      || !Number.isFinite(idle) || idle < 1 || idle > 60) {
    limitsFeedback.value = { ok: false, text: t('settings.limitsInvalid') }
    return
  }
  if (limitsSaving.value) return
  limitsSaving.value = true
  limitsFeedback.value = null
  try {
    const s = await updateCoordinationLimits(overall, member, idle)
    overallMin.value = s.overallMinutes
    memberMin.value = s.memberMinutes
    idleMin.value = s.idleMinutes
    savedOverall.value = s.overallMinutes
    savedMember.value = s.memberMinutes
    savedIdle.value = s.idleMinutes
    limitsFeedback.value = { ok: true, text: t('settings.limitsSaved') }
  } catch (e) {
    limitsFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.saveFailed') }
  } finally {
    limitsSaving.value = false
  }
}

const launchAtLogin = ref(false)
const launchBusy = ref(false)

/** 预算以 K tokens 为单位（后端存 token 数，UI 层 ×1000 换算），范围 50-1000；压缩强制常开、无开关。
 *  生效预算常驻按 min(此值, 会话当前模型的官方上下文窗口) 取小，模型未收录回落此值 */
const compressionBudget = ref(100)
const savedCompressionBudget = ref(100)
const compressionSaving = ref(false)
const compressionFeedback = ref<{ ok: boolean; text: string } | null>(null)

const compressionDirty = computed(() =>
  compressionBudget.value !== savedCompressionBudget.value)

function resetCompression() {
  compressionBudget.value = savedCompressionBudget.value
}

async function saveCompression() {
  const budgetK = Math.floor(Number(compressionBudget.value))
  if (!Number.isFinite(budgetK) || budgetK < 50 || budgetK > 1000) {
    compressionFeedback.value = { ok: false, text: t('settings.compressionInvalid') }
    return
  }
  if (compressionSaving.value) return
  compressionSaving.value = true
  compressionFeedback.value = null
  try {
    const s = await updateContextCompression(true, budgetK * 1000)
    // 输入框按 K 显示,后端存字符数——回显须除回 1000,否则保存后数字凭空乘一千
    const savedK = Math.round(s.budgetChars / 1000)
    compressionBudget.value = savedK
    savedCompressionBudget.value = savedK
    compressionFeedback.value = { ok: true, text: t('settings.compressionSaved') }
  } catch (e) {
    compressionFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.saveFailed') }
  } finally {
    compressionSaving.value = false
  }
}

const browserHeadless = ref(false)
const savedBrowserHeadless = ref(false)
const browserPersistLogin = ref(false)
const savedBrowserPersistLogin = ref(false)
const browserWhitelist = ref<string[]>([])
const savedBrowserWhitelist = ref<string[]>([])
const browserNewDomain = ref('')
const browserSaving = ref(false)
const browserFeedback = ref<{ ok: boolean; text: string } | null>(null)

const browserDirty = computed(
  () =>
    browserHeadless.value !== savedBrowserHeadless.value ||
    browserPersistLogin.value !== savedBrowserPersistLogin.value ||
    JSON.stringify(browserWhitelist.value) !== JSON.stringify(savedBrowserWhitelist.value),
)

function resetBrowser() {
  browserHeadless.value = savedBrowserHeadless.value
  browserPersistLogin.value = savedBrowserPersistLogin.value
  browserWhitelist.value = [...savedBrowserWhitelist.value]
}

/** 输入可能是裸域名也可能带协议，统一规整成主机名（后端保存时也会再兜底一次） */
function addBrowserDomain() {
  const raw = browserNewDomain.value.trim().toLowerCase()
  if (!raw) return
  let host = raw
  try {
    host = new URL(raw.includes('://') ? raw : `https://${raw}`).hostname
  } catch {
    /* 按裸域名原样交给后端规整 */
  }
  if (host && !browserWhitelist.value.includes(host)) {
    browserWhitelist.value = [...browserWhitelist.value, host].sort()
  }
  browserNewDomain.value = ''
}

function removeBrowserDomain(host: string) {
  browserWhitelist.value = browserWhitelist.value.filter((d) => d !== host)
}

/** 域名白名单行内编辑态：增删改只进待保存列表，随组内「保存」统一提交 */
const editingDomain = ref('')
const editingValue = ref('')

function startEditDomain(host: string) {
  editingDomain.value = host
  editingValue.value = host
}

function cancelEditDomain() {
  editingDomain.value = ''
  editingValue.value = ''
}

/** 行内编辑提交：规整成主机名、去重后替换原域名 */
function commitEditDomain() {
  const old = editingDomain.value
  if (!old) return
  let host = editingValue.value.trim().toLowerCase()
  if (host) {
    try {
      host = new URL(host.includes('://') ? host : `https://${host}`).hostname
    } catch {
      /* 按裸域名原样交给后端规整 */
    }
  }
  cancelEditDomain()
  if (!host || host === old) return
  const set = new Set(browserWhitelist.value)
  set.delete(old)
  set.add(host)
  browserWhitelist.value = [...set].sort()
}

async function saveBrowser() {
  if (browserSaving.value) return
  browserSaving.value = true
  browserFeedback.value = null
  try {
    const s = await updateBrowserSettings(browserHeadless.value, browserPersistLogin.value, browserWhitelist.value)
    browserHeadless.value = s.headless
    savedBrowserHeadless.value = s.headless
    browserPersistLogin.value = s.persistLogin
    savedBrowserPersistLogin.value = s.persistLogin
    browserWhitelist.value = [...s.whitelist]
    savedBrowserWhitelist.value = [...s.whitelist]
    browserFeedback.value = { ok: true, text: t('settings.browserSaved') }
  } catch (e) {
    browserFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.saveFailed') }
  } finally {
    browserSaving.value = false
  }
}

const theme = ref<ThemeMode>(currentTheme())
const lang = ref<AppLang>(currentLang())

// 关闭窗口行为：与关闭确认框共用同一偏好（'ask' 即每次询问）
loadClosePref()

function selectTheme(mode: ThemeMode) {
  theme.value = mode
  applyTheme(mode)
}

function selectLang(l: AppLang) {
  lang.value = l
  applyLang(l)
}

const showChangelog = ref(false)
const showLogs = ref(false)
const showStorage = ref(false)

// 应用更新（仅桌面模式）：检查发现新版时，侧边栏设置入口与关于导航项亮红点提醒；
// 「关于」版本号右侧显示红标签，点击打开全局更新弹窗（状态在主进程与弹窗 composable，重开不丢）

// 左侧导航式布局（参照微信设置）：一次只显示一页
const activePage = ref('general')
const setPage = (k: string) => {
  activePage.value = k
}

// 外部深链的分区 key（如聊天页上下文指示 'compression'）映射到所在页
const PAGE_OF_SECTION: Record<string, string> = {
  general: 'general',
  system: 'general',
  sandbox: 'files',
  web: 'network',
  proxy: 'network',
  browser: 'network',
  asr: 'voice',
  limits: 'collab',
  compression: 'collab',
  data: 'files',
  about: 'about',
}

function openExternal(url: string) {
  window.open(url, '_blank', 'noopener')
}

async function exportBackup() {
  if (backupBusy.value) return
  backupBusy.value = true
  backupFeedback.value = null
  try {
    const r = await desktop.exportBackup()
    if (r.ok) backupFeedback.value = { ok: true, text: t('settings.backedUp', { dir: r.dir ?? '' }) }
    else if (!r.canceled) backupFeedback.value = { ok: false, text: r.error || t('settings.backupFailed') }
  } catch (e) {
    backupFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.backupFailed') }
  } finally {
    backupBusy.value = false
  }
}

/** 恢复成功时应用会整体重启，无需展示反馈 */
async function importBackup() {
  if (restoreBusy.value) return
  restoreBusy.value = true
  backupFeedback.value = null
  try {
    const r = await desktop.importBackup()
    if (r.ok) return
    if (!r.canceled) backupFeedback.value = { ok: false, text: r.error || t('settings.restoreFailed') }
  } catch (e) {
    backupFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.restoreFailed') }
  } finally {
    restoreBusy.value = false
  }
}

onMounted(async () => {
  // 外部（如聊天页上下文指示）带分区跳转进来：直接切到所在页，随后清掉一次性标记
  const target = settingsSection.value
  settingsSection.value = ''
  if (target) {
    activePage.value = PAGE_OF_SECTION[target] ?? activePage.value
  }
  // 目录状态加载失败静默（模型页展示为占位，不影响其余设置）
  try {
    const s = await getWorkspaceSettings()
    root.value = s.root
    extraDirs.value = [...s.extraDirs]
    savedRoot.value = s.root
    savedDirs.value = [...s.extraDirs]
  } catch (e) {
    feedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.loadFailed') }
  }
  try {
    const s = await getAsrStreamSettings()
    streamStatus.value = s
    streamAppId.value = s.appId
    savedStreamAppId.value = s.appId
  } catch (e) {
    streamFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.asrLoadFailed') }
  }
  try {
    webStatus.value = await getAnySearchSettings()
  } catch (e) {
    webFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.webSearchLoadFailed') }
  }
  try {
    const p = await getOutboundProxy()
    proxyMode.value = p.mode
    proxyAddr.value = p.address
  } catch {
    /* 网络代理读取失败不阻塞其他设置 */
  }
  try {
    const l = await getCoordinationLimits()
    overallMin.value = l.overallMinutes
    memberMin.value = l.memberMinutes
    idleMin.value = l.idleMinutes
    savedOverall.value = l.overallMinutes
    savedMember.value = l.memberMinutes
    savedIdle.value = l.idleMinutes
  } catch (e) {
    limitsFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.loadFailed') }
  }
  try {
    const c = await getContextCompression()
    compressionBudget.value = Math.round(c.budgetChars / 1000)
    savedCompressionBudget.value = Math.round(c.budgetChars / 1000)
  } catch (e) {
    compressionFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.loadFailed') }
  }
  try {
    const b = await getBrowserSettings()
    browserHeadless.value = b.headless
    savedBrowserHeadless.value = b.headless
    browserPersistLogin.value = b.persistLogin
    savedBrowserPersistLogin.value = b.persistLogin
    browserWhitelist.value = [...(b.whitelist ?? [])]
    savedBrowserWhitelist.value = [...(b.whitelist ?? [])]
  } catch (e) {
    browserFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.loadFailed') }
  }
  if (desktop.getLoginItem) {
    try {
      launchAtLogin.value = await desktop.getLoginItem()
    } catch {
      /* 读取失败保持默认不勾选 */
    }
  }
})

async function save() {
  if (saving.value || migrating.value) return
  saving.value = true
  feedback.value = null
  try {
    const nextRoot = root.value.trim()
    // 主目录变更时让用户决定：把旧工作区内容迁到新目录，还是只切换目录（旧文件留在原地）
    let migrate = false
    if (nextRoot !== savedRoot.value.trim()) {
      migrate = await confirmAction({
        title: t('settings.migrateTitle'),
        message: t('settings.migrateMsg'),
        confirmText: t('settings.migrateYes'),
        cancelText: t('settings.migrateNo'),
      })
    }
    const s = await updateWorkspaceSettings(nextRoot, extraDirs.value, migrate)
    if (migrate) {
      // 迁移在服务端后台执行：轮询进度并锁定界面，完成后重新拉取生效值（root 已被迁移线程切换）
      migrating.value = true
      await pollMigrate()
      const fresh = await getWorkspaceSettings()
      root.value = fresh.root
      extraDirs.value = [...fresh.extraDirs]
      savedRoot.value = fresh.root
      savedDirs.value = [...fresh.extraDirs]
      feedback.value = { ok: true, text: t('settings.savedMigrated') }
    } else {
      root.value = s.root
      extraDirs.value = [...s.extraDirs]
      savedRoot.value = s.root
      savedDirs.value = [...s.extraDirs]
      feedback.value = { ok: true, text: t('settings.saved') }
    }
  } catch (e) {
    feedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.saveFailed') }
    try {
      const fresh = await getWorkspaceSettings()
      root.value = fresh.root
      extraDirs.value = [...fresh.extraDirs]
      savedRoot.value = fresh.root
      savedDirs.value = [...fresh.extraDirs]
    } catch {
      /* 拉取失败保留现值 */
    }
  } finally {
    saving.value = false
    migrating.value = false
    migrateInfo.value = null
  }
}

/** 轮询迁移进度直到完成或失败；偶发的轮询失败连续多次才放弃（避免一次抖动误报错） */
async function pollMigrate() {
  let misses = 0
  for (;;) {
    await new Promise((r) => setTimeout(r, 400))
    let p: WorkspaceMigrateProgress
    try {
      p = await getWorkspaceMigrateProgress()
      misses = 0
    } catch {
      if (++misses > 10) throw new Error(t('settings.migrateFailed'))
      continue
    }
    migrateInfo.value = p
    if (p.failed) throw new Error(`${t('settings.migrateFailed')}${p.error ? '：' + p.error : ''}`)
    if (!p.running) return
  }
}

/** 放弃未保存的修改，恢复为当前生效的设置 */
async function reset() {
  if (resetting.value) return
  const ok = await confirmAction({
    title: t('settings.resetTitle'),
    message: t('settings.resetMsg'),
    confirmText: t('settings.reset'),
    danger: true,
  })
  if (!ok) return
  resetting.value = true
  feedback.value = null
  try {
    const s = await getWorkspaceSettings()
    root.value = s.root
    extraDirs.value = [...s.extraDirs]
    savedRoot.value = s.root
    savedDirs.value = [...s.extraDirs]
  } catch (e) {
    feedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.resetFailed') }
  } finally {
    resetting.value = false
  }
}

/** 浏览按钮：调用系统资源管理器选择目录 */
async function browseRoot() {
  const dir = await desktop.pickDirectory({
    title: t('settings.pickRootTitle'),
    defaultPath: root.value.trim() || undefined,
  })
  if (dir) root.value = dir
}

async function addExtraDir() {
  const dir = await desktop.pickDirectory({ title: t('settings.pickWhitelistTitle') })
  if (!dir) return
  if (!extraDirs.value.includes(dir)) extraDirs.value.push(dir)
}

function removeExtraDir(dir: string) {
  extraDirs.value = extraDirs.value.filter((d) => d !== dir)
}

async function openDir(path: string) {
  const err = await openLocalPath(path)
  if (err) showToast(err)
}

async function saveAsrStream() {
  if (streamSaving.value) return
  streamSaving.value = true
  streamFeedback.value = null
  try {
    const s = await updateAsrStreamSettings({
      appId: streamAppId.value.trim(),
      apiKey: streamApiKey.value.trim(),
      apiSecret: streamApiSecret.value.trim(),
    })
    streamStatus.value = s
    streamAppId.value = s.appId
    savedStreamAppId.value = s.appId
    streamApiKey.value = ''
    streamApiSecret.value = ''
    streamFeedback.value = {
      ok: true,
      text: s.configured ? t('settings.asrSaved') : t('settings.asrCleared'),
    }
  } catch (e) {
    streamFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.saveFailed') }
  } finally {
    streamSaving.value = false
  }
}

/** 放弃未保存的实时识别修改，恢复为当前生效的配置（密钥本来就不回显，直接清空即可） */
function resetAsrStream() {
  streamAppId.value = savedStreamAppId.value
  streamApiKey.value = ''
  streamApiSecret.value = ''
}

async function saveWebSearch() {
  if (webSaving.value) return
  webSaving.value = true
  webFeedback.value = null
  try {
    const s = await updateAnySearchSettings({ apiKey: webApiKey.value.trim() })
    webStatus.value = s
    webApiKey.value = ''
    webFeedback.value = { ok: true, text: t('settings.webSearchSaved') }
  } catch (e) {
    webFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.saveFailed') }
  } finally {
    webSaving.value = false
  }
}

function resetWebSearch() {
  webApiKey.value = ''
}

/** 跳转第三方平台获取密钥（系统浏览器打开） */
function openGetUrl(u: string) {
  window.open(u, '_blank', 'noopener')
}

/** 清除 Key 恢复匿名免费档（Key 不回显，「留空保存」只表示不变，清除需显式确认） */
async function clearWebSearch() {
  if (webSaving.value) return
  const ok = await confirmAction({
    title: t('settings.webSearchClearTitle'),
    message: t('settings.webSearchClearMsg'),
    confirmText: t('settings.webSearchClear'),
    danger: true,
  })
  if (!ok) return
  webSaving.value = true
  webFeedback.value = null
  try {
    const s = await clearAnySearchSettings()
    webStatus.value = s
    webApiKey.value = ''
    webFeedback.value = { ok: true, text: t('settings.webSearchCleared') }
  } catch (e) {
    webFeedback.value = { ok: false, text: e instanceof Error ? e.message : t('settings.saveFailed') }
  } finally {
    webSaving.value = false
  }
}

/** 开机自启：点按即生效，以主进程回读的实际状态为准 */
async function toggleLaunchAtLogin() {
  if (launchBusy.value || !desktop.getLoginItem || !desktop.setLoginItem) return
  launchBusy.value = true
  try {
    launchAtLogin.value = await desktop.setLoginItem(!launchAtLogin.value)
  } catch {
    showToast(t('settings.launchFailed'))
  } finally {
    launchBusy.value = false
  }
}
/** 音乐律动：点按即生效；采集失败轻提示（开关状态重启自动恢复） */
const { active: danceActive, start: danceStart, stop: danceStop } = useMusicDance()
const danceToggling = ref(false)
async function toggleDance() {
  if (danceToggling.value) return
  danceToggling.value = true
  try {
    if (danceActive.value) danceStop()
    else await danceStart()
  } catch (e) {
    console.warn('[musicDance] 采集系统声音失败', e)
    showToast(t('chat.musicDanceFailed'))
  } finally {
    danceToggling.value = false
  }
}

/** 重看新手引导：先关设置弹窗，等遮罩卸载后再聚光 */
function replayTour() {
  emit('close')
  setTimeout(() => startTour(), 80)
}

</script>

<template>
  <div
    class="modal-overlay"
    @pointerdown="maskDown = $event.target === $event.currentTarget"
    @pointerup="maskUp = $event.target === $event.currentTarget"
    @click.self="maskDown && maskUp && !migrating && emit('close')"
  >
    <!-- 工作区迁移中：全屏锁定，显示实时进度，迁移结束前不可关闭/操作 -->
    <div v-if="migrating" class="migrate-overlay">
      <div class="migrate-card">
        <h3 class="migrate-title">{{ t('settings.migrateRunning') }}</h3>
        <div class="migrate-bar">
          <span class="migrate-fill" :style="{ width: `${migratePct}%` }" />
        </div>
        <p v-if="migrateInfo && migrateInfo.totalBytes > 0" class="migrate-text">
          {{ t('settings.migrateProgress', { done: fmtMb(migrateInfo.copiedBytes), total: fmtMb(migrateInfo.totalBytes), pct: migratePct }) }}
        </p>
        <p v-else class="migrate-text">{{ t('settings.migrateSizing') }}</p>
        <p class="migrate-hint">{{ t('settings.migrateHint') }}</p>
      </div>
    </div>
    <div class="settings-card">
      <aside class="settings-nav">
        <button class="nav-item" :class="{ on: activePage === 'general' }" @click="setPage('general')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" /></svg>
          <span>{{ t('settings.system') }}</span>
        </button>
        <button class="nav-item" :class="{ on: activePage === 'files' }" @click="setPage('files')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
          <span>{{ t('settings.sandbox') }}</span>
        </button>
        <button class="nav-item" :class="{ on: activePage === 'network' }" @click="setPage('network')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></svg>
          <span>{{ t('settings.navNetwork') }}</span>
        </button>
        <button class="nav-item" :class="{ on: activePage === 'voice' }" @click="setPage('voice')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4" /></svg>
          <span>{{ t('settings.asr') }}</span>
        </button>
        <button class="nav-item" :class="{ on: activePage === 'collab' }" @click="setPage('collab')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
          <span>{{ t('settings.navCollab') }}</span>
        </button>
        <button class="nav-item" :class="{ on: activePage === 'about' }" @click="setPage('about')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
          <span>{{ t('settings.about') }}</span>
          <span v-if="hasUpdatePending" class="nav-update-dot" />
        </button>
      </aside>
      <div class="settings-content">
        <button class="close-btn" :title="t('common.close')" @click="emit('close')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
        </button>

      <div v-show="activePage === 'general'" class="page">
          <button v-if="desktop?.getLoginItem" class="setting-row" :disabled="launchBusy" @click="toggleLaunchAtLogin">
            <span class="row-info">
              <span class="row-name" :title="t('settings.launchDesc')">{{ t('settings.launchAtLogin') }}</span>
            </span>
            <span class="switch" :class="{ on: launchAtLogin }"><span class="knob"></span></span>
          </button>

          <div class="setting-row">
            <span class="row-info">
              <span class="row-name" :title="t('settings.themeDesc')">{{ t('settings.theme') }}</span>
            </span>
            <div class="seg">
              <button class="seg-btn" :class="{ on: theme === 'system' }" @click="selectTheme('system')">{{ t('settings.themeSystem') }}</button>
              <button class="seg-btn" :class="{ on: theme === 'dark' }" @click="selectTheme('dark')">{{ t('settings.dark') }}</button>
              <button class="seg-btn" :class="{ on: theme === 'light' }" @click="selectTheme('light')">{{ t('settings.light') }}</button>
            </div>
          </div>

          <div class="setting-row">
            <span class="row-info">
              <span class="row-name">{{ t('settings.lang') }}</span>
            </span>
            <div class="seg">
              <button class="seg-btn" :class="{ on: lang === 'zh' }" @click="selectLang('zh')">中文</button>
              <button class="seg-btn" :class="{ on: lang === 'en' }" @click="selectLang('en')">English</button>
            </div>
          </div>

          <div class="setting-row">
            <span class="row-info">
              <span class="row-name" :title="t('settings.closeActionDesc')">{{ t('settings.closeAction') }}</span>
            </span>
            <div class="seg">
              <button class="seg-btn" :class="{ on: closePref === 'ask' }" @click="setClosePref('ask')">{{ t('settings.closeAsk') }}</button>
              <button class="seg-btn" :class="{ on: closePref === 'minimize' }" @click="setClosePref('minimize')">{{ t('settings.closeMinimize') }}</button>
              <button class="seg-btn" :class="{ on: closePref === 'quit' }" @click="setClosePref('quit')">{{ t('settings.closeQuit') }}</button>
            </div>
          </div>

          <button class="setting-row" :disabled="danceToggling" @click="toggleDance">
            <span class="row-info">
              <span class="row-name" :title="t('settings.musicDanceDesc')">{{ t('settings.musicDance') }}</span>
            </span>
            <span class="switch" :class="{ on: danceActive }"><span class="knob"></span></span>
          </button>

          <div class="setting-row">
            <span class="row-info">
              <span class="row-name">{{ t('settings.onboardingName') }}</span>
            </span>
            <div class="seg">
              <button class="seg-btn" @click="replayTour">{{ t('settings.replayTour') }}</button>
            </div>
          </div>
      </div>

      <div v-show="activePage === 'files'" class="page">

          <div class="field">
            <label class="label">{{ t('settings.rootLabel') }}</label>
            <div class="dir-row">
              <svg class="dir-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
              <span class="dir-path" :title="root">{{ root || t('settings.rootPlaceholder') }}</span>
              <button class="row-btn" :disabled="!root.trim()" @click="openDir(root.trim())">{{ t('common.open') }}</button>
              <button class="row-btn" @click="browseRoot">{{ t('settings.modify') }}</button>
              <button class="row-btn" @click="showStorage = true">{{ t('settings.manage') }}</button>
            </div>
          </div>

          <div class="field">
            <label class="label">{{ t('settings.whitelist') }}</label>
            <div class="dir-list">
              <div v-for="d in extraDirs" :key="d" class="dir-row">
                <svg class="dir-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                </svg>
                <span class="dir-path" :title="d">{{ d }}</span>
                <button class="row-btn" @click="openDir(d)">{{ t('common.open') }}</button>
                <button class="row-btn danger" @click="removeExtraDir(d)">{{ t('common.remove') }}</button>
              </div>
              <div v-if="extraDirs.length === 0" class="dir-empty">{{ t('settings.whitelistEmpty') }}</div>
            </div>
            <button class="browse-btn add-dir" @click="addExtraDir">{{ t('settings.addWhitelist') }}</button>
          </div>

          <p v-if="feedback" class="feedback" :class="feedback.ok ? 'ok' : 'err'">{{ feedback.text }}</p>

          <div v-if="sandboxDirty" class="actions">
            <button class="reset-btn" :disabled="resetting || saving" @click="reset">{{ t('settings.reset') }}</button>
            <button class="save-btn" :disabled="saving" @click="save">{{ saving ? t('settings.saving') : t('common.save') }}</button>
          </div>

        <h3 class="group-title">{{ t('settings.data') }}</h3>

        <p v-if="backupFeedback" class="feedback" :class="backupFeedback.ok ? 'ok' : 'err'">{{ backupFeedback.text }}</p>

        <div class="actions actions-start">
          <button class="reset-btn" :disabled="backupBusy || restoreBusy" @click="exportBackup">{{ backupBusy ? t('settings.exporting') : t('settings.export') }}</button>
          <button class="reset-btn" :disabled="backupBusy || restoreBusy" @click="importBackup">{{ restoreBusy ? t('settings.importing') : t('settings.import') }}</button>
          <button class="reset-btn" @click="desktop.openDataDir()">{{ t('settings.openDataDir') }}</button>
          <button class="reset-btn" @click="showLogs = true">{{ t('settings.viewLogs') }}</button>
        </div>
      </div>

      <div v-show="activePage === 'voice'" class="page">

          <div class="field">
            <label class="label">{{ t('settings.asrAppId') }}<a class="get-link" @click.stop="openGetUrl('https://console.xfyun.cn/services/iat')">{{ t('settings.getKey') }}<svg class="link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><path d="M15 3h6v6M10 14L21 3" /></svg></a></label>
            <input v-model="streamAppId" class="input" type="text" spellcheck="false" :placeholder="t('settings.asrAppIdPlaceholder')" />
          </div>

          <div class="field">
            <label class="label">{{ t('settings.asrSecret') }}</label>
            <input
              v-model="streamApiSecret"
              class="input"
              type="password"
              spellcheck="false"
              :placeholder="streamStatus?.hasSecret ? t('settings.asrKeySaved') : t('settings.asrSecretPlaceholder')"
            />
          </div>

          <div class="field">
            <label class="label">{{ t('settings.asrKey') }}</label>
            <input
              v-model="streamApiKey"
              class="input"
              type="password"
              spellcheck="false"
              :placeholder="streamStatus?.hasKey ? t('settings.asrKeySaved') : t('settings.asrKeyPlaceholder')"
            />
          </div>

          <p v-if="streamFeedback" class="feedback" :class="streamFeedback.ok ? 'ok' : 'err'">{{ streamFeedback.text }}</p>

          <div v-if="asrDirty" class="actions">
            <button class="reset-btn" @click="resetAsrStream">{{ t('settings.reset') }}</button>
            <button class="save-btn" :disabled="streamSaving" @click="saveAsrStream">{{ streamSaving ? t('settings.saving') : t('common.save') }}</button>
          </div>
      </div>

      <div v-show="activePage === 'network'" class="page">
        <div class="setting-row proxy-head">
          <span class="row-info">
            <span class="row-name">{{ t('settings.proxySection') }}</span>
          </span>
          <div class="seg">
            <button class="seg-btn" :class="{ on: proxyMode === 'direct' }" @click="setProxyMode('direct')">{{ t('settings.proxyModeDirect') }}</button>
            <button class="seg-btn" :class="{ on: proxyMode === 'system' }" @click="setProxyMode('system')">{{ t('settings.proxyModeSystem') }}</button>
            <button class="seg-btn" :class="{ on: proxyMode === 'manual' }" @click="setProxyMode('manual')">{{ t('settings.proxyModeManual') }}</button>
          </div>
        </div>
        <div v-if="proxyMode === 'manual'" class="proxy-manual">
          <input
            v-model="proxyAddr"
            class="input"
            type="text"
            spellcheck="false"
            :placeholder="t('settings.proxyAddressPlaceholder')"
            @keydown.enter.prevent="saveProxy"
          />
          <button class="reset-btn" :disabled="proxySaving || !proxyAddr.trim()" @click="saveProxy">{{ proxySaving ? t('settings.saving') : t('common.save') }}</button>
        </div>
        <p v-if="proxyFeedback" class="feedback" :class="proxyFeedback.ok ? 'ok' : 'err'">{{ proxyFeedback.text }}</p>

        <h3 class="group-title">{{ t('settings.webSearch') }}</h3>

          <div class="field">
            <label class="label">{{ t('settings.webSearchKey') }}<a class="get-link" @click.stop="openGetUrl('https://www.anysearch.com/console/api-keys')">{{ t('settings.getKey') }}<svg class="link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><path d="M15 3h6v6M10 14L21 3" /></svg></a></label>
            <div class="key-row">
              <input
                v-model="webApiKey"
                class="input"
                type="password"
                spellcheck="false"
                :placeholder="webStatus?.hasKey ? t('settings.webSearchKeySaved') : t('settings.webSearchKeyPlaceholder')"
              />
              <button v-if="webStatus?.hasKey" class="reset-btn danger" :disabled="webSaving" @click="clearWebSearch">{{ t('settings.webSearchClear') }}</button>
            </div>
          </div>

          <p v-if="webFeedback" class="feedback" :class="webFeedback.ok ? 'ok' : 'err'">{{ webFeedback.text }}</p>

          <div v-if="webDirty" class="actions">
            <button class="reset-btn" @click="resetWebSearch">{{ t('settings.reset') }}</button>
            <button class="save-btn" :disabled="webSaving" @click="saveWebSearch">{{ webSaving ? t('settings.saving') : t('common.save') }}</button>
          </div>

        <h3 class="group-title">{{ t('settings.browser') }}</h3>
          <button class="setting-row" @click="browserHeadless = !browserHeadless">
            <span class="row-info">
              <span class="row-name" :title="t('settings.browserHeadlessDesc')">{{ t('settings.browserHeadless') }}</span>
            </span>
            <span class="switch" :class="{ on: browserHeadless }"><span class="knob"></span></span>
          </button>

          <button class="setting-row" @click="browserPersistLogin = !browserPersistLogin">
            <span class="row-info">
              <span class="row-name" :title="t('settings.browserPersistLoginDesc')">{{ t('settings.browserPersistLogin') }}</span>
            </span>
            <span class="switch" :class="{ on: browserPersistLogin }"><span class="knob"></span></span>
          </button>

          <div class="wl-inline">
            <div class="wl-pop-head">
              <span>{{ t('settings.browserWhitelist') }}</span>
              <span class="wl-pop-count">{{ browserWhitelist.length }}</span>
            </div>
            <div class="wl-pop-add">
              <input
                v-model="browserNewDomain"
                class="input"
                :placeholder="t('settings.browserWhitelistPlaceholder')"
                @keydown.enter.prevent="addBrowserDomain"
              />
              <button class="reset-btn" :disabled="!browserNewDomain.trim() || browserSaving" @click="addBrowserDomain">{{ t('settings.browserWhitelistAdd') }}</button>
            </div>
            <div class="wl-pop-list">
              <div v-if="browserWhitelist.length === 0" class="wl-pop-empty">{{ t('settings.browserWhitelistEmpty') }}</div>
              <div v-for="d in browserWhitelist" :key="d" class="wl-pop-row">
                <template v-if="editingDomain === d">
                  <input
                    v-model="editingValue"
                    class="input"
                    @keydown.enter.prevent="commitEditDomain"
                    @keydown.esc.prevent="cancelEditDomain"
                  />
                  <button class="wl-icon-btn ok" :disabled="browserSaving" :title="t('common.save')" @click="commitEditDomain">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                  </button>
                  <button class="wl-icon-btn" :title="t('common.cancel')" @click="cancelEditDomain">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
                  </button>
                </template>
                <template v-else>
                  <span class="wl-pop-domain">{{ d }}</span>
                  <button class="wl-icon-btn" :title="t('common.edit')" @click="startEditDomain(d)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>
                  </button>
                  <button class="wl-icon-btn danger" :disabled="browserSaving" :title="t('settings.delete')" @click="removeBrowserDomain(d)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14z" /></svg>
                  </button>
                </template>
              </div>
            </div>
          </div>

          <p v-if="browserFeedback" class="feedback" :class="browserFeedback.ok ? 'ok' : 'err'">{{ browserFeedback.text }}</p>

          <div v-if="browserDirty" class="actions">
            <button class="reset-btn" :disabled="browserSaving" @click="resetBrowser">{{ t('settings.reset') }}</button>
            <button class="save-btn" :disabled="browserSaving" @click="saveBrowser">{{ browserSaving ? t('settings.saving') : t('common.save') }}</button>
          </div>
      </div>

      <div v-show="activePage === 'collab'" class="page">
        <h3 class="group-title">{{ t('settings.limits') }}</h3>

          <div class="field">
            <label class="label">{{ t('settings.limitsOverall') }}</label>
            <input v-model.number="overallMin" class="input" type="number" min="1" max="1440" :placeholder="t('settings.limitsOverallPlaceholder')" />
          </div>

          <div class="field">
            <label class="label">{{ t('settings.limitsMember') }}</label>
            <input v-model.number="memberMin" class="input" type="number" min="1" max="120" :placeholder="t('settings.limitsMemberPlaceholder')" />
          </div>

          <div class="field">
            <label class="label">{{ t('settings.limitsIdle') }}</label>
            <input v-model.number="idleMin" class="input" type="number" min="1" max="60" :placeholder="t('settings.limitsIdlePlaceholder')" />
          </div>

          <p v-if="limitsFeedback" class="feedback" :class="limitsFeedback.ok ? 'ok' : 'err'">{{ limitsFeedback.text }}</p>

          <div v-if="limitsDirty" class="actions">
            <button class="reset-btn" :disabled="limitsSaving" @click="resetLimits">{{ t('settings.reset') }}</button>
            <button class="save-btn" :disabled="limitsSaving" @click="saveLimits">{{ limitsSaving ? t('settings.saving') : t('common.save') }}</button>
          </div>

        <h3 class="group-title">{{ t('settings.compression') }}</h3>
          <p class="compression-always">{{ t('settings.compressionAlwaysOn') }}</p>

          <div class="field">
            <label class="label" :title="t('settings.compressionBudgetDesc')">{{ t('settings.compressionBudget') }}</label>
            <input
              v-model.number="compressionBudget"
              class="input"
              type="number"
              min="50"
              max="1000"
              :placeholder="t('settings.compressionBudgetPlaceholder')"
            />
          </div>

          <p v-if="compressionFeedback" class="feedback" :class="compressionFeedback.ok ? 'ok' : 'err'">{{ compressionFeedback.text }}</p>

          <div v-if="compressionDirty" class="actions">
            <button class="reset-btn" :disabled="compressionSaving" @click="resetCompression">{{ t('settings.reset') }}</button>
            <button class="save-btn" :disabled="compressionSaving" @click="saveCompression">{{ compressionSaving ? t('settings.saving') : t('common.save') }}</button>
          </div>
      </div>

      <div v-show="activePage === 'about'" class="page">
        <h3 class="group-title">{{ t('settings.about') }}</h3>

        <div class="about-row">
          <span class="about-label">{{ t('settings.version') }}</span>
          <button class="version-btn" :title="t('settings.changelog')" @click="showChangelog = true">
            v{{ APP_VERSION }}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
          <button v-if="hasUpdatePending" class="update-new-tag" @click="openUpdateModal">
            {{ t('updates.versionTag') }}
          </button>
        </div>

        <div class="about-row">
          <span class="about-label">{{ t('settings.source') }}</span>
          <button class="link-btn" :title="t('settings.sourceTip')" @click="openExternal(GITHUB_REPO_URL)">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
            </svg>
            guyu0327/agent-team-desktop
          </button>
        </div>

        <div class="about-row">
          <span class="about-label">{{ t('settings.manual') }}</span>
          <button class="link-btn" :title="t('settings.manualTip')" @click="openExternal(MANUAL_URL)">
            <svg class="manual-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            {{ t('settings.manualLink') }}
          </button>
        </div>
      </div>
      </div>
    </div>

    <ChangelogModal v-if="showChangelog" @close="showChangelog = false" />
    <LogsModal v-if="showLogs" @close="showLogs = false" />
    <StorageModal v-if="showStorage" @close="showStorage = false" />
  </div>
</template>

<style scoped lang="scss">
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

// 工作区迁移进度浮层：全屏锁定，压过包括文件管理在内的所有弹窗
.migrate-overlay {
  position: fixed;
  inset: 0;
  z-index: 200;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
}

.migrate-card {
  width: 360px;
  background: $bg-panel;
  border-radius: $radius-lg;
  box-shadow: $shadow-md;
  padding: $spacing-xl;
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.migrate-title {
  font-size: $font-size-lg;
  font-weight: 600;
  color: $text-primary;
}

.migrate-bar {
  height: 6px;
  border-radius: 999px;
  background: $bg-input;
  overflow: hidden;

  .migrate-fill {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: $primary-color;
    transition: width 0.3s ease;
  }
}

.migrate-text {
  font-size: $font-size-sm;
  color: $text-secondary;
}

.migrate-hint {
  font-size: $font-size-xs;
  color: $text-tertiary;
  line-height: 1.5;
}

// 左侧导航 + 右侧内容页（参照微信设置形式）
.settings-card {
  width: 760px;
  height: min(620px, 86vh);
  display: flex;
  background: $bg-panel;
  border-radius: $radius-lg;
  box-shadow: $shadow-md;
  overflow: hidden;
}

.settings-nav {
  width: 176px;
  flex-shrink: 0;
  padding: $spacing-lg $spacing-sm;
  display: flex;
  flex-direction: column;
  gap: 2px;
  border-right: 1px solid $border-light;
  overflow-y: auto;

  .nav-item {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: 9px $spacing-md;
    border-radius: $radius-sm;
    font-size: $font-size-sm;
    color: $text-secondary;
    text-align: left;
    transition: background $transition-fast, color $transition-fast;

    svg {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }

    &:hover {
      background: $bg-panel-hover;
      color: $text-primary;
    }

    &.on {
      background: rgba(var(--c-primary-rgb), 0.14);
      color: $primary-color;
      font-weight: 500;
    }

    .nav-update-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #fa5151;
      flex-shrink: 0;
      margin-left: auto;
    }
  }
}

.settings-content {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  // 顶部留出右上角关闭按钮的净空（按钮高 28px + top 12px），避免首行内容与按钮重叠
  padding: 48px $spacing-xl $spacing-xl;
  position: relative;

  .close-btn {
    position: absolute;
    top: 10px;
    right: $spacing-md;
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: $radius-sm;
    color: $text-tertiary;
    transition: background $transition-fast, color $transition-fast;

    svg {
      width: 16px;
      height: 16px;
    }

    &:hover {
      background: $bg-panel-hover;
      color: $text-primary;
    }
  }

  .page {
    padding: 2px 2px $spacing-lg;
  }

  // 同页多分组：组标题间加分割线（联网与浏览器、协作与上下文、数据与工作区等页内分组）
  .page .group-title:not(:first-child) {
    margin-top: $spacing-lg;
    padding-top: $spacing-lg;
    border-top: 1px solid $border-light;
  }

  .group-title {
    font-size: $font-size-base;
    font-weight: 600;
    color: $text-primary;
    margin-bottom: $spacing-md;
  }
}

.setting-row {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  width: 100%;
  padding: $spacing-sm;
  border-radius: $radius-sm;

  &.clickable {
    cursor: pointer;
    user-select: none;
  }

  // 页首行（如「网络代理」）：左缘与组标题对齐，无内缩进与悬停底色
  &.proxy-head {
    padding-left: 0;

    &:hover {
      background: none;
    }
  }
  text-align: left;

  &:hover:not(:disabled) {
    background: $bg-panel-hover;
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .row-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .row-name {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: $font-size-base;
    color: $text-primary;
  }

  .row-sub {
    font-size: $font-size-xs;
    color: $text-tertiary;
    word-break: break-all;
  }
}

.seg {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: $radius-sm;
  background: $bg-input;
  flex-shrink: 0;

  .seg-btn {
    padding: 4px $spacing-lg;
    border-radius: 2px;
    font-size: $font-size-sm;
    color: $text-secondary;
    cursor: pointer;
    white-space: nowrap;
    transition: background $transition-fast, color $transition-fast;

    &:hover {
      color: $text-primary;
    }

    &.on {
      background: $bg-panel;
      color: $text-primary;
      box-shadow: $shadow-sm;
    }
  }
}

.switch {
  width: 40px;
  height: 22px;
  border-radius: 11px;
  background: $border-color;
  position: relative;
  transition: background $transition-fast;
  flex-shrink: 0;

  &.on {
    background: $primary-color;
  }

  .knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
    transition: transform $transition-fast;
  }

  &.on .knob {
    transform: translateX(18px);
  }
}

// 压缩强制常开的说明行（开关已移除）
.compression-always {
  margin: 0 0 $spacing-md;
  font-size: $font-size-xs;
  line-height: 1.5;
  color: $text-tertiary;
}

.key-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;

  .input {
    flex: 1;
    min-width: 0;
  }
}

.wl-inline {
  margin-bottom: $spacing-md;
  padding: $spacing-sm;
  border: 1px solid $border-light;
  border-radius: $radius-md;

  .wl-pop-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: $font-size-base;
    font-weight: 600;
    color: $text-primary;
    margin-bottom: $spacing-md;

    .wl-pop-count {
      font-size: $font-size-xs;
      font-weight: 400;
      color: $text-tertiary;
    }
  }

  .wl-pop-add {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    margin-bottom: $spacing-md;

    .input {
      flex: 1;
      min-width: 0;
    }
  }

  .wl-pop-list {
    max-height: 240px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;

    .wl-pop-empty {
      padding: $spacing-md 0;
      text-align: center;
      font-size: $font-size-sm;
      color: $text-tertiary;
    }

    .wl-pop-row {
      display: flex;
      align-items: center;
      gap: $spacing-xs;

      .wl-pop-domain {
        flex: 1;
        min-width: 0;
        padding: 2px $spacing-xs;
        font-size: $font-size-sm;
        color: $text-primary;
        font-family: 'JetBrains Mono', Consolas, Menlo, monospace;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .wl-icon-btn {
        width: 24px;
        height: 24px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: $radius-sm;
        color: $text-tertiary;
        transition: background $transition-fast, color $transition-fast;

        svg {
          width: 14px;
          height: 14px;
        }

        &:hover:not(:disabled) {
          background: $bg-panel-hover;
          color: $text-primary;
        }

        &.ok:hover:not(:disabled) {
          color: $primary-color;
        }

        &.danger:hover:not(:disabled) {
          color: #e5484d;
        }
      }

      .input {
        flex: 1;
        min-width: 0;
      }
    }
  }
}

.field {
  margin-bottom: $spacing-md;

  .label {
    display: block;
    font-size: $font-size-sm;
    color: $text-secondary;
    margin-bottom: $spacing-xs;
  }

  .get-link {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: $spacing-sm;
    font-size: $font-size-xs;
    color: $primary-color;
    cursor: pointer;
    vertical-align: baseline;

    &:hover {
      text-decoration: underline;
    }

    .link-icon {
      width: 12px;
      height: 12px;
    }
  }
}

.proxy-manual {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  // 与上方「网络代理」分段行、下方反馈区各留呼吸空隙
  margin: $spacing-md 0;

  .input {
    flex: 1;
    min-width: 0;
  }
}

.browse-btn {
  padding: 8px $spacing-lg;
  border-radius: $radius-sm;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-sm;
  cursor: pointer;
  white-space: nowrap;
  transition: background $transition-fast;

  &:hover:not(:disabled) {
    background: $bg-hover;
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }

  &.add-dir {
    margin-top: $spacing-sm;
  }
}

.input {
  width: 100%;
  padding: 9px $spacing-md;
  border-radius: $radius-sm;
  border: 1px solid $border-color;
  background: $bg-input;
  color: $text-primary;
  font-size: $font-size-base;
  outline: none;
  transition: border-color $transition-fast;

  &:focus {
    border-color: $primary-color;
  }
}

.dir-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: $spacing-sm;
}

.dir-row {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: 6px $spacing-md;
  border-radius: $radius-sm;
  background: $bg-input;
  border: 1px solid $border-color;

  .dir-icon {
    width: 15px;
    height: 15px;
    color: #fbbc54;
    flex-shrink: 0;
  }

  .dir-path {
    flex: 1;
    min-width: 0;
    font-size: $font-size-sm;
    color: $text-primary;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.row-btn {
  padding: 3px $spacing-md;
  border-radius: $radius-sm;
  font-size: $font-size-xs;
  background: transparent;
  color: $text-secondary;
  cursor: pointer;
  flex-shrink: 0;
  transition: background $transition-fast, color $transition-fast;

  &:hover {
    background: $bg-hover;
    color: $text-primary;
  }

  &.danger:hover {
    background: rgba(250, 81, 81, 0.12);
    color: #fa5151;
  }
}

.dir-empty {
  padding: $spacing-sm 0;
  font-size: $font-size-xs;
  color: $text-tertiary;
}

.feedback {
  font-size: $font-size-sm;
  margin-bottom: $spacing-sm;

  &.ok {
    color: #34d399;
  }

  &.err {
    color: #fa5151;
  }
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: $spacing-md;

  &.actions-start {
    justify-content: flex-start;
  }
}

.reset-btn {
  padding: 8px $spacing-xl;
  border-radius: $radius-sm;
  font-size: $font-size-base;
  background: $bg-input;
  color: $text-primary;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast;

  &:hover:not(:disabled) {
    background: $bg-hover;
  }

  &.danger:hover:not(:disabled) {
    background: rgba(250, 81, 81, 0.12);
    color: #fa5151;
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
}

.save-btn {
  padding: 8px $spacing-xl;
  border-radius: $radius-sm;
  font-size: $font-size-base;
  background: $primary-color;
  color: $text-white;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover {
    background: $primary-hover;
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
}

.about-row {
  display: flex;
  align-items: center;
  padding: $spacing-sm 0;

  .about-label {
    width: 120px;
    flex-shrink: 0;
    font-size: $font-size-sm;
    color: $text-tertiary;
  }
}

// 版本号右侧红标签：有待处理的新版本时显示，点击打开全局更新弹窗
// 比相邻版本号小一号、收紧内边距，只做轻量提示不抢版本号的视觉主角
.update-new-tag {
  margin-left: $spacing-sm;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: $font-size-xs;
  line-height: 1.5;
  color: #fff;
  background: #fa5151;
  cursor: pointer;
  transition: background $transition-fast;

  &:hover {
    background: #e04545;
  }
}

.version-btn {
  display: flex;
  align-items: center;
  gap: 2px;
  // 与下方 link-btn 同内边距：全局按钮重置未清 UA 默认 padding（1px 6px），
  // 不显式对齐会导致版本号比下两行的图标列左偏 6px、行高也更矮
  padding: 4px $spacing-md;
  font-size: $font-size-sm;
  font-weight: 600;
  color: $primary-color;
  cursor: pointer;
  transition: opacity $transition-fast, background $transition-fast;

  svg {
    width: 14px;
    height: 14px;
  }

  &:hover {
    background: $bg-hover;
    opacity: 0.8;
    text-decoration: underline;
  }
}

.link-btn {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 4px $spacing-md;
  border-radius: $radius-sm;
  font-size: $font-size-sm;
  color: $text-secondary;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast;

  svg {
    width: 18px;
    height: 18px;
  }

  &:hover {
    background: $bg-hover;
    color: $text-primary;

    .manual-icon {
      color: $primary-color;
    }
  }

  .manual-icon {
    color: $text-tertiary;
    transition: color $transition-fast;
  }
}
</style>
