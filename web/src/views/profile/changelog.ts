import { locale } from '@/i18n'
import { ENTRIES_ZH } from './changelog.zh'
import { ENTRIES_EN } from './changelog.en'

export interface ChangelogItem {
  /** 中文条目（主题：详情） */
  zh: string
  /** English entry (Topic: detail) */
  en: string
}

export interface ChangelogEntry {
  /** yyyy-MM-dd，即该版本号 */
  date: string
  items: ChangelogItem[]
}

export function changelogText(item: ChangelogItem): string {
  return locale.value === 'en' ? item.en : item.zh
}

/**
 * 双语按日期与索引对齐合并；英文侧缺日期或缺条目（两侧未同步）时回退中文，
 * 保证渲染永不越界。新增条目：在 changelog.zh.ts 与 changelog.en.ts 顶部各加一条。
 */
export const CHANGELOG: ChangelogEntry[] = ENTRIES_ZH.map((z, zi) => {
  const e = ENTRIES_EN[zi]
  const en = e && e.date === z.date ? e.items : []
  return {
    date: z.date,
    items: z.items.map((zh, i) => ({ zh, en: en[i] ?? zh })),
  }
})
