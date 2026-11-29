import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeGridProps } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { getPopupContainer } from '@vben/utils';

import { getDictOptions } from '#/utils/dict';

/**
 * 银行卡管理（2.7）页面配置 —— 对齐设计稿 80_2.7银行卡管理.html
 * 模型：银行卡为个人资产档案（一人多卡 · 卡券商分离），卡⇄券商 N:N 绑定
 */

/**
 * 开户银行下拉（FORM · 2.7-A）：系统字典 ACC_BANK_CARD（银行卡）驱动。
 * 字典口径：dict_name=银行名称（如 交通银行），dict_code/dict_value=拼音缩写码（如 JTYH）。
 * bankName 字段存编码，展示用 BANK_LABEL_MAP 回译。
 */
export const BANK_DICT_TYPE = DictEnum.ACC_BANK_CARD;

export function getBankDictOptions() {
  return getDictOptions(BANK_DICT_TYPE);
}

/** 银行编码 → 名称（展示兜底映射，与字典 ACC_BANK_CARD 保持一致） */
export const BANK_LABEL_MAP = new Map<string, string>([
  ['GSYH', '工商银行'],
  ['JSYH', '建设银行'],
  ['JTYH', '交通银行'],
  ['NYH', '农业银行'],
  ['YCYH', '邮储银行'],
  ['ZGYH', '中国银行'],
  ['ZSYH', '招商银行'],
]);

export function bankLabel(bankCode?: null | string) {
  return (bankCode && BANK_LABEL_MAP.get(bankCode)) || bankCode || '';
}

/** 卡类型 */
export const CARD_TYPE_OPTIONS = [
  { label: '借记卡', value: 'DEBIT' },
  { label: '存折', value: 'PASSBOOK' },
];

/** 卡状态 */
export const CARD_STATUS_OPTIONS = [
  { label: '正常', value: 'OK' },
  { label: '待验证', value: 'PENDING' },
  { label: '停用', value: 'DISABLED' },
];

/** 卡用途（绑定券商 FORM · 2.7-B） */
export const USE_OPTIONS = [
  { label: '出入金', value: 'BOTH' },
  { label: '仅入金', value: 'IN' },
  { label: '仅出金', value: 'OUT' },
];

/** 是否设为默认卡 */
export const DEFAULT_OPTIONS = [
  { label: '是', value: 1 },
  { label: '否', value: 0 },
];

export const CARD_TYPE_MAP = new Map(
  CARD_TYPE_OPTIONS.map((o) => [o.value, o.label]),
);
export const CARD_STATUS_MAP = new Map(
  CARD_STATUS_OPTIONS.map((o) => [o.value, o.label]),
);
export const USE_MAP = new Map(USE_OPTIONS.map((o) => [o.value, o.label]));

/** 卡状态 → antd Tag color */
export const CARD_STATUS_COLOR_MAP = new Map<string, string>([
  ['DISABLED', 'default'],
  ['OK', 'success'],
  ['PENDING', 'warning'],
]);

/** 卡用途 → antd Tag color */
/** 卡用途 → 标签底/前景样式（金/红/绿底，黑或白前景） */
/** 卡用途 → 标签样式（透明底，金/红/绿前景） */
export const USE_COLOR_MAP = new Map<
  string,
  { background: string; color: string }
>([
  ['BOTH', { background: 'transparent', color: '#d4af37' }],
  ['IN', { background: 'transparent', color: '#f5222d' }],
  ['OUT', { background: 'transparent', color: '#52c41a' }],
]);

/** 银行 logo 底色（原型 2.7 口径，键为银行编码） */
export const BANK_COLOR_MAP = new Map<string, string>([
  ['GSYH', '#c7000b'],
  ['JSYH', '#0d5eaf'],
  ['JTYH', '#0271c4'],
  ['NYH', '#027a48'],
  ['YCYH', '#027a48'],
  ['ZGYH', '#a3262f'],
  ['ZSYH', '#e0353b'],
]);

export function bankColor(bankCode?: null | string) {
  return (bankCode && BANK_COLOR_MAP.get(bankCode)) || '#5a6579';
}

/**
 * 券商标识色（高区分度浅色系，配黑色底块）：同一券商全表恒定同色，便于跨行快速区分。
 * 常用券商固定映射；未收录券商按 brokerCode 哈希从调色板取色（确定性，刷新不变）。
 */
const BROKER_COLOR_PALETTE = [
  '#ff7a45', // 亮橙
  '#69b1ff', // 亮蓝
  '#95de64', // 亮绿
  '#b37feb', // 亮紫
  '#ff85c0', // 亮粉
  '#ffc53d', // 亮金
  '#5cdbd3', // 亮青
  '#ffd666', // 亮黄
  '#ffa39e', // 亮珊瑚
  '#d3f261', // 亮黄绿
] as const;

const BROKER_COLOR_MAP = new Map<string, string>([
  ['CICC', '#ffa39e'], // 中金公司
  ['DFCF', '#b37feb'], // 东方财富
  ['GFZQ', '#5cdbd3'], // 广发证券
  ['GJZQ', '#d3f261'], // 国金证券
  ['GTJA', '#95de64'], // 国泰君安
  ['HTZQ', '#ff7a45'], // 华泰证券
  ['YHZQ', '#ffd666'], // 中国银河
  ['ZSZQ', '#69b1ff'], // 招商证券
  ['ZXJT', '#ffc53d'], // 中信建投
  ['ZXZQ', '#ff85c0'], // 中信证券
]);

export function brokerColor(brokerCode?: null | string) {
  if (!brokerCode) {
    return '#9ca3af';
  }
  const fixed = BROKER_COLOR_MAP.get(brokerCode);
  if (fixed) {
    return fixed;
  }
  let hash = 0;
  for (const ch of brokerCode) {
    const code = ch.codePointAt(0) ?? 0;
    hash = Math.trunc(hash * 31 + code) % 2 ** 31;
  }
  return (
    BROKER_COLOR_PALETTE[Math.abs(hash) % BROKER_COLOR_PALETTE.length] ??
    '#9ca3af'
  );
}

export const querySchema: FormSchemaGetter = () => [
  {
    component: 'Select',
    componentProps: {
      getPopupContainer,
      allowClear: true,
      options: [],
      placeholder: '全部',
    },
    fieldName: 'brokerCode',
    // 限制筛选框最大宽度，超宽屏下不随网格拉伸（4 列网格 + 320px 上限）
    formItemClass: 'max-w-[320px]',
    label: '绑定券商',
  },
  {
    component: 'Select',
    componentProps: {
      getPopupContainer,
      allowClear: true,
      optionFilterProp: 'label',
      // 开户银行：系统字典 ACC_BANK_CARD 驱动（reactive 数组，请求返回后自动填充）
      options: getBankDictOptions(),
      placeholder: '全部',
      showSearch: true,
    },
    fieldName: 'bankName',
    formItemClass: 'max-w-[320px]',
    label: '开户银行',
  },
];

export const columns: VxeGridProps['columns'] = [
  { type: 'checkbox', width: 46 },
  {
    title: '卡号',
    field: 'bankCardNo',
    width: 150,
    className: 'font-mono text-xs tabular-nums',
  },
  {
    title: '卡别名',
    field: 'cardAlias',
    minWidth: 110,
    slots: { default: 'cardAlias' },
  },
  {
    title: '开户银行',
    field: 'bankName',
    width: 130,
    slots: { default: 'bankName' },
  },
  { title: '户主', field: 'holderName', width: 76 },
  {
    title: '卡类型',
    field: 'cardType',
    width: 80,
    align: 'center',
    slots: { default: 'cardType' },
  },
  {
    title: '状态',
    field: 'cardStatus',
    width: 84,
    align: 'center',
    slots: { default: 'cardStatus' },
  },
  {
    title: '添加时间',
    field: 'createTime',
    width: 100,
    formatter: ({ cellValue }) =>
      cellValue ? String(cellValue).slice(0, 10) : '',
  },
  {
    title: '备注',
    field: 'remark',
    minWidth: 110,
    showOverflow: true,
    formatter: ({ cellValue }) => cellValue || '—',
  },
  {
    title: '绑定券商 / 用途 / 是否默认',
    field: 'binds',
    minWidth: 290,
    // 关闭全局 ellipsis 裁剪：一张卡 N 个券商 = N 行堆叠，必须允许单元格撑开行高
    showOverflow: false,
    slots: { default: 'binds' },
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    resizable: false,
    width: 150,
  },
];
