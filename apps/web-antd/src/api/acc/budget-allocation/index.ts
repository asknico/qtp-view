import type {
  BudgetBrokerOption,
  BudgetDepositPlanSummary,
  BudgetDetail,
  BudgetPreview,
  BudgetSavePayload,
  BudgetSummary,
  BudgetTemplate,
} from './model';

import { alovaInstance } from '#/utils/http';

/**
 * 预算分配（2.4）数据源
 * <p>统一前缀 /acc/budgetAllocation；仅 GET / POST；
 * GET 用查询参数，POST 使用 JSON；金额单位元，前端展示万元。
 */
enum Api {
  getBrokerOptions = '/acc/budgetAllocation/getBrokerOptions',
  getDefaultTemplate = '/acc/budgetAllocation/getDefaultTemplate',
  getDepositPlanSummary = '/acc/budgetAllocation/getDepositPlanSummary',
  getInfo = '/acc/budgetAllocation/getInfo',
  getSummary = '/acc/budgetAllocation/getSummary',
  preview = '/acc/budgetAllocation/preview',
  save = '/acc/budgetAllocation/save',
}

/** 券商切换选项 */
export function budgetBrokerOptions() {
  return alovaInstance.get<BudgetBrokerOption[]>(Api.getBrokerOptions);
}

/** 全局只读汇总 */
export function budgetSummary(asOfDate?: string) {
  return alovaInstance.get<BudgetSummary>(Api.getSummary, {
    params: asOfDate ? { asOfDate } : {},
  });
}

/** 单券商详情（含 configToken） */
export function budgetInfo(brokerCode: string, asOfDate?: string) {
  return alovaInstance.get<BudgetDetail>(Api.getInfo, {
    params: { brokerCode, ...(asOfDate ? { asOfDate } : {}) },
  });
}

/** 默认模板（不写库） */
export function budgetDefaultTemplate() {
  return alovaInstance.get<BudgetTemplate>(Api.getDefaultTemplate);
}

/** 配置预校验（只校验不持久化） */
export function budgetPreview(payload: BudgetSavePayload) {
  return alovaInstance.post<BudgetPreview>(Api.preview, payload);
}

/** 原子保存（返回更新后的详情与新 configToken） */
export function budgetSave(payload: BudgetSavePayload) {
  return alovaInstance.post<BudgetDetail>(Api.save, payload);
}

/** 月度入金计划汇总 */
export function budgetDepositPlanSummary(
  brokerCode: string,
  statMonth?: string,
) {
  return alovaInstance.get<BudgetDepositPlanSummary>(
    Api.getDepositPlanSummary,
    {
      params: { brokerCode, ...(statMonth ? { statMonth } : {}) },
    },
  );
}
