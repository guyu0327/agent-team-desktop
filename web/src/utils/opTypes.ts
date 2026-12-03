/**
 * 受控操作分档（与服务端 OpApprovalService 口径一致）：
 * 高频干活类支持会话级授权——审批卡有「本会话允许」、工具授权弹层有开关；
 * 低频类（技能安装/修改/删除、定时任务创建/修改/取消、删除文件）只认「一次一确认」，
 * 卡片不给「本会话允许」、弹层不给开关——两头同一份清单，避免出现授了权却无处撤销的黑洞。
 */
const SESSION_GRANTABLE_OPS = new Set(['write', 'edit', 'shell', 'browser', 'computer'])

export function isSessionGrantableOp(opType: string): boolean {
  return SESSION_GRANTABLE_OPS.has(opType) || opType.startsWith('mcp_')
}
