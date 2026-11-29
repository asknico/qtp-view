import type {
  BankCard,
  BankCardBindSave,
  BankCardQuery,
  BankCardSave,
  BankCardStatusSave,
  BankCardSummary,
} from './model';

import type { IDS, PageResult } from '#/api/common';

import { alovaInstance } from '#/utils/http';
enum Api {
  bind = '/acc/bankCard/bind',
  changeStatus = '/acc/bankCard/changeStatus',
  checkAliasUnique = '/acc/bankCard/checkAliasUnique',
  create = '/acc/bankCard/create',
  getBrokerOptions = '/acc/bankCard/getBrokerOptions',
  getInfo = '/acc/bankCard/getInfo',
  getSummary = '/acc/bankCard/getSummary',
  list = '/acc/bankCard/list',
  remove = '/acc/bankCard/remove',
  setDefault = '/acc/bankCard/setDefault',
  unbind = '/acc/bankCard/unbind',
  update = '/acc/bankCard/update',
}

/**
 * 银行卡管理（2.7）数据源 —— 接入后端 qtp-acc AccBankCardController
 * 模型：银行卡为个人资产档案（卡券商分离），卡⇄券商 N:N 绑定；每家券商有且仅有一张默认卡
 */

/** 银行卡分页列表（含绑定子行） */
export function bankCardList(params?: BankCardQuery) {
  return alovaInstance.get<PageResult<BankCard>>(Api.list, { params });
}

/** 顶部汇总：卡总数 / 绑定关系 / 状态分布 / 银行分布 / 券商覆盖 */
export function bankCardSummary() {
  return alovaInstance.get<BankCardSummary>(Api.getSummary);
}

/** 单卡完整资料（编辑弹窗初始化，含绑定列表） */
export function bankCardInfo(id: number | string) {
  return alovaInstance.get<BankCard>(Api.getInfo, { params: { id } });
}

export interface BankCardBrokerOption {
  bound: boolean;
  brokerCode: string;
  brokerName: string;
  brokerStatus: string;
}

/** 绑定券商选项（绑定弹窗过滤已绑定；id 为空时 bound 一律 false，供查询表单下拉） */
export function bankCardBrokerOptions(id?: number | string) {
  return alovaInstance.get<BankCardBrokerOption[]>(Api.getBrokerOptions, {
    params: id === null || id === undefined ? {} : { id },
  });
}

/** 卡别名查重（全局唯一）true=可用，false=已存在 */
export function bankCardCheckAliasUnique(alias: string, id?: number | string) {
  return alovaInstance.get<boolean>(Api.checkAliasUnique, {
    params: id === null || id === undefined ? { alias } : { alias, id },
  });
}

/** 新增银行卡主档（不绑定券商；绑定关系在列表中维护） */
export function bankCardAdd(data: BankCardSave) {
  return alovaInstance.postWithMsg<BankCard>(Api.create, data);
}

/** 编辑银行卡（卡号留空不修改） */
export function bankCardUpdate(data: BankCardSave) {
  return alovaInstance.postWithMsg<BankCard>(Api.update, data);
}

/** 状态切换（停用后绑定退出出入金通道，默认卡自动移交） */
export function bankCardChangeStatus(data: BankCardStatusSave) {
  return alovaInstance.postWithMsg<void>(Api.changeStatus, data);
}

/** 批量删除（逻辑删除；绑定关系一并解除） */
export function bankCardRemove(ids: IDS) {
  return alovaInstance.postWithMsg<void>(Api.remove, ids);
}

/** 绑定券商（设默认替换原默认；券商无默认卡时自动设默认） */
export function bankCardBind(data: BankCardBindSave) {
  return alovaInstance.postWithMsg<BankCard>(Api.bind, data);
}

/** 解绑（默认卡自动移交该券商下一张绑定卡） */
export function bankCardUnbind(bindId: number | string) {
  return alovaInstance.postWithMsg<BankCard>(Api.unbind, undefined, {
    params: { bindId },
  });
}

/** 设置券商默认卡（替换原默认，入金优先通道） */
export function bankCardSetDefault(bindId: number | string) {
  return alovaInstance.postWithMsg<BankCard>(Api.setDefault, undefined, {
    params: { bindId },
  });
}
