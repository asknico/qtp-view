import type { PageQuery } from '#/api/common';

/**
 * 银行卡管理（2.7）类型定义
 * <p>银行卡为个人资产档案（一人多卡 · 卡券商分离）：卡⇄券商 N:N 绑定；
 * 每家券商有且仅有一张默认卡（入金优先通道）
 */

/** 卡⇄券商绑定行 */
export interface BankCardBind {
  bindId: number;
  bankAccountId: number;
  brokerCode: string;
  brokerName: string;
  brokerStatus: string;
  /** BOTH 出入金 / IN 仅入金 / OUT 仅出金 */
  useType: 'BOTH' | 'IN' | 'OUT';
  /** 是否该券商默认卡（每券商唯一） */
  isDefault: 0 | 1;
  /** 绑定日期（yyyy-MM-dd） */
  bindDate: null | string;
}

/** 银行卡列表/详情行（卡号与户主脱敏展示） */
export interface BankCard {
  id: number;
  /** 卡别名（全局唯一展示名） */
  cardAlias: string;
  bankName: string;
  /** 卡号（脱敏：前 4 + **** + 后 4） */
  bankCardNo: null | string;
  /** 户主（脱敏：首字 + **） */
  holderName: null | string;
  /** DEBIT 借记卡 / PASSBOOK 存折 */
  cardType: string;
  /** OK 正常 / PENDING 待验证 / DISABLED 停用 */
  cardStatus: 'DISABLED' | 'OK' | 'PENDING';
  createTime: null | string;
  remark?: null | string;
  /** 绑定券商列表（激活绑定，默认卡优先） */
  binds: BankCardBind[];
}

/** 顶部汇总 */
export interface BankCardSummary {
  cardTotal: number;
  bindTotal: number;
  defaultCount: number;
  okCount: number;
  pendingCount: number;
  disabledCount: number;
  brokerTotal: number;
  brokerBoundCount: number;
  bankCount: number;
  /** 开户银行分布：银行名 → 卡张数 */
  bankSplit: Record<string, number>;
}

/** 列表查询参数 */
export interface BankCardQuery extends PageQuery {
  brokerCode?: string;
  bankName?: string;
  cardStatus?: string;
  useType?: string;
  keyword?: string;
}

/** 新建/编辑表单参数（FORM · 2.7-A；编辑时 cardNo 留空不修改） */
export interface BankCardSave {
  id?: number;
  cardAlias: string;
  bankName: string;
  cardNo?: string;
  holderName: string;
  cardType?: string;
  cardStatus?: string;
  remark?: string;
}

/** 状态切换参数 */
export interface BankCardStatusSave {
  id: number;
  cardStatus: 'DISABLED' | 'OK' | 'PENDING';
}

/** 绑定券商参数（FORM · 2.7-B） */
export interface BankCardBindSave {
  bankAccountId: number;
  brokerCode: string;
  useType?: 'BOTH' | 'IN' | 'OUT';
  isDefault?: 0 | 1;
}

/** 绑定券商选项（getBrokerOptions；bound=true 表示该卡已绑定此券商） */
export interface BankCardBrokerOption {
  bound: boolean;
  brokerCode: string;
  brokerName: string;
  brokerStatus: string;
}
