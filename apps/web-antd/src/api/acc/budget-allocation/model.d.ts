/**
 * 预算分配（2.4）接口类型契约
 * <p>对应 qtp-acc AccBudgetAllocationController（/acc/budgetAllocation/*）
 * 设计文档：D:/Work/02_Docs/qtp/dev_docs/2.4预算分配/2.4预算分配.md
 * <p>注意：金额接口单位统一为「元」，BigDecimal 可能序列化为字符串；
 * 百分比为 0~100 的百分数值；ID/日期按字符串传输。
 */

/** 后端 BigDecimal / 整数可能序列化为字符串 */
export type NumLike = number | string;

/** 资金池状态 */
export type PoolStatus = 'BOUND' | 'EMPTY' | 'UNBOUND';

/** 资产数据完整性 */
export type DataStatus = 'COMPLETE' | 'INCOMPLETE' | 'MIXED_DATES';

/** 扩展能力开关（false = 待接入，页面不得展示伪造数据） */
export interface BudgetCapabilities {
  industryBudget: boolean;
  positionUsage: boolean;
  withdrawalPlan: boolean;
}

/** 券商切换选项 */
export interface BudgetBrokerOption {
  accountCount: number;
  brokerCode: string;
  brokerName: string;
  brokerStatus: string;
  poolStatus: PoolStatus;
}

/** 全局汇总 · 券商一览行 */
export interface BudgetSummaryBroker {
  accountCount: number;
  allocatedAmount: NumLike;
  allocationPct: null | NumLike;
  bankBindingCount: number;
  bankSummary: string;
  brokerCode: string;
  brokerName: string;
  brokerStatus: string;
  categories: BudgetSummaryCategory[];
  dataStatus: DataStatus;
  missingAccountCodes: string[];
  overAllocatedAmount: NumLike;
  poolCapPct: null | NumLike;
  poolLimitAmount: NumLike;
  poolStatus: PoolStatus;
  snapshotDateRange: null | string;
  totalAssets: NumLike;
  unallocatedAmount: NumLike;
}

/** 全局汇总 · 动态类别列 */
export interface BudgetSummaryCategory {
  amount: NumLike;
  poolName: string;
  poolType: string;
  sharePct: null | NumLike;
}

/** 全局只读汇总 */
export interface BudgetSummary {
  accountCount: number;
  allocatedAmount: NumLike;
  allocationPct: null | NumLike;
  asOfDate: string;
  bankBindingCount: number;
  brokerCount: number;
  brokers: BudgetSummaryBroker[];
  capabilities: BudgetCapabilities;
  currency: string;
  dataStatus: DataStatus;
  missingAccountCodes: string[];
  overAllocatedAmount: NumLike;
  totalAssets: NumLike;
  unallocatedAmount: NumLike;
  unsupportedCurrencies: string[];
  warnings: string[];
}

/** 单券商详情 · 账户资产 */
export interface BudgetDetailAccount {
  accountCode: string;
  accountName: string;
  accountStatus: string;
  accountType: string;
  cashAvailable: null | NumLike;
  currency: string;
  snapshotDate: null | string;
  totalAsset: null | NumLike;
}

/** 单券商详情 · 绑定银行卡（只读，主数据无余额字段） */
export interface BudgetDetailBank {
  accountCode: null | string;
  accountStatus: string;
  /** 银行卡别名（面板主标题） */
  cardAlias: string;
  bankCardNo: string;
  bankName: string;
  bindingScope: string;
  id: number;
  isPrimary: number;
}

/** 单券商详情 · 池内类别 */
export interface BudgetDetailCategory {
  amount: NumLike;
  budgetRemainingAmount: null | NumLike;
  capPct: null | NumLike;
  orderReservedAmount: null | NumLike;
  poolName: string;
  poolType: string;
  positionUsedAmount: null | NumLike;
  remark: null | string;
  sharePct: null | NumLike;
  singleLimit: null | NumLike;
  usageStatus: string;
}

/** 单券商详情 */
export interface BudgetDetail {
  accountCount: number;
  accounts: BudgetDetailAccount[];
  allocatedAmount: NumLike;
  allocationPct: null | NumLike;
  asOfDate: string;
  bankBindingCount: number;
  banks: BudgetDetailBank[];
  brokerCode: string;
  brokerName: string;
  brokerStatus: string;
  capabilities: BudgetCapabilities;
  categories: BudgetDetailCategory[];
  configToken: string;
  currency: string;
  dataStatus: DataStatus;
  missingAccountCodes: string[];
  overAllocatedAmount: NumLike;
  poolCapPct: null | NumLike;
  poolLimitAmount: NumLike;
  poolStatus: PoolStatus;
  totalAssets: NumLike;
  unallocatedAmount: NumLike;
  unsupportedCurrencies: string[];
  warnings: string[];
}

/** 默认模板类别（建议金额为 0，由用户填写） */
export interface BudgetTemplateCategory {
  amount: NumLike;
  capPct: null | NumLike;
  poolName: string;
  poolType: string;
  remark: string;
  singleLimit: null | NumLike;
}

/** 默认模板 */
export interface BudgetTemplate {
  categories: BudgetTemplateCategory[];
  poolCapPct: null | NumLike;
  templateCode: string;
  templateVersion: string;
}

/** 预校验错误项 */
export interface BudgetPreviewError {
  errorCode: string;
  field: string;
  message: string;
  poolType: null | string;
}

/** 预校验结果 */
export interface BudgetPreview {
  calculated: {
    allocatedAmount: NumLike;
    allocationPct: null | NumLike;
    categoryShares: Array<{ poolType: string; sharePct: null | NumLike }>;
    overAllocatedAmount: NumLike;
    poolLimitAmount: NumLike;
    unallocatedAmount: NumLike;
  };
  errors: BudgetPreviewError[];
  valid: boolean;
  warnings: string[];
}

/** 月度入金计划汇总 · 账户行 */
export interface BudgetDepositPlanItem {
  accountCode: string;
  accountName: string;
  actualInAmount: NumLike;
  completed: boolean;
  overAmount: NumLike;
  planStatus: string;
  plannedAmount: NumLike;
}

/** 月度入金计划汇总 */
export interface BudgetDepositPlanSummary {
  actualInAmount: NumLike;
  brokerCode: string;
  completedPlanCount: number;
  matchedPlanInAmount: NumLike;
  month: string;
  planCount: number;
  plannedAmount: NumLike;
  plans: BudgetDepositPlanItem[];
  remainingAmount: NumLike;
}

/** 保存/预校验 · 类别项 */
export interface BudgetSaveCategory {
  amount: number;
  capPct?: null | number;
  poolName: string;
  poolType: string;
  remark?: string;
  singleLimit?: null | number;
}

/** 保存/预校验入参（金额单位元；预览与保存共用同一结构） */
export interface BudgetSavePayload {
  brokerCode: string;
  categories: BudgetSaveCategory[];
  configToken?: string;
  poolCapPct?: null | number;
  remark?: string;
  removedPoolTypes: string[];
}
