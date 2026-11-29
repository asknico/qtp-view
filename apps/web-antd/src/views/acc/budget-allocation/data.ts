import type {
  DataStatus,
  NumLike,
  PoolStatus,
} from '#/api/acc/budget-allocation/model';

import { formatThousand } from '../_shared/format';

/**
 * 预算分配页面展示口径
 * <p>金额接口单位「元」，页面统一按「万元」展示（BigDecimal 可能是字符串，
 * 先收敛为 number 再格式化；不用浮点数承担校验）。
 */

/** BigDecimal 字符串 → number（唯一一次类型收敛） */
export function toNum(value: null | NumLike | undefined, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** 元 → 万元（展示，保留 1 位小数） */
export function wan(value: null | NumLike | undefined, digits = 1): string {
  return (toNum(value) / 10_000).toFixed(digits);
}

/** 元 → 万元，带千分位（用于汇总卡大数字） */
export function wanThousand(
  value: null | NumLike | undefined,
  digits = 1,
): string {
  return formatThousand(toNum(value) / 10_000, digits);
}

/** 元金额（配置弹窗用，保留 2 位小数） */
export function yuan(value: null | NumLike | undefined): string {
  return formatThousand(toNum(value), 2);
}

/** 百分比展示：null 显示「—」（分母为 0 或池总额为 0 时不伪造 0） */
export function percent(value: null | NumLike | undefined, digits = 1): string {
  if (value === null || value === undefined || value === '') return '—';
  return `${toNum(value).toFixed(digits)}%`;
}

/** 池状态文案 */
export const POOL_STATUS_TEXT: Record<PoolStatus, string> = {
  BOUND: '已绑定',
  EMPTY: '空配置',
  UNBOUND: '未绑定',
};

/** 数据完整性文案 */
export const DATA_STATUS_TEXT: Record<DataStatus, string> = {
  COMPLETE: '资产资料完整',
  INCOMPLETE: '资产资料不完整',
  MIXED_DATES: '快照日期不一致',
};

/** 数据完整性提示色（Tailwind class，浅色主题） */
export const DATA_STATUS_TONE: Record<DataStatus, string> = {
  COMPLETE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  INCOMPLETE: 'bg-red-50 text-red-700 border-red-200',
  MIXED_DATES: 'bg-amber-50 text-amber-700 border-amber-200',
};

/** 资产快照状态色 */
export const SNAPSHOT_TONE: Record<DataStatus, string> = {
  COMPLETE: 'text-emerald-700',
  INCOMPLETE: 'text-red-600',
  MIXED_DATES: 'text-amber-700',
};

/**
 * 全局一览表动态类别列：取所有券商类别编码并集（不能固定只有 LONG / STABLE）
 */
export function dynamicCategoryColumns(
  brokers: Array<{ categories: Array<{ poolName: string; poolType: string }> }>,
): Array<{ poolName: string; poolType: string }> {
  const map = new Map<string, string>();
  for (const broker of brokers) {
    for (const category of broker.categories ?? []) {
      if (!map.has(category.poolType)) {
        map.set(category.poolType, category.poolName);
      }
    }
  }
  return [...map.entries()].map(([poolType, poolName]) => ({
    poolType,
    poolName,
  }));
}

/** 未接入占用来源时的占位文案（不显示伪造的 0） */
export const NOT_CONNECTED_TEXT = '待接入';

/** 页面规则说明（对齐原型「规则说明」卡） */
export const RULES: Array<{ label: string; value: string }> = [
  { label: '绑定关系', value: '一个券商 ↔ 一个资金池' },
  { label: '池内类别', value: '自定义（长线池 / 稳定池…）' },
  { label: '校验规则', value: 'Σ类别额度 ≤ 池上限' },
  { label: '上限口径', value: '池总额 ≤ 券商资产 × 上限%' },
  { label: '单笔上限', value: '0 = 禁止新增买入；空 = 不限' },
  { label: '跨券商调整', value: '走银证转账真实划转' },
];
