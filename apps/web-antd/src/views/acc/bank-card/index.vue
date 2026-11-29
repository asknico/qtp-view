<script setup lang="ts">
import type { VbenFormProps } from '@vben/common-ui';

import type { VxeGridProps } from '#/adapter/vxe-table';
import type {
  BankCard,
  BankCardBind,
  BankCardSummary,
} from '#/api/acc/bank-card/model';

import { computed, onMounted, ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';

import { Popconfirm, Space, Tag, Tooltip } from 'antdv-next';

import { useVbenVxeGrid, vxeCheckboxChecked } from '#/adapter/vxe-table';
import {
  bankCardBrokerOptions,
  bankCardChangeStatus,
  bankCardList,
  bankCardRemove,
  bankCardSetDefault,
  bankCardSummary,
  bankCardUnbind,
} from '#/api/acc/bank-card';

import bankCardBindModal from './bank-card-bind-modal.vue';
import bankCardModal from './bank-card-modal.vue';
import {
  bankColor,
  bankLabel,
  brokerColor,
  CARD_STATUS_COLOR_MAP,
  CARD_STATUS_MAP,
  CARD_TYPE_MAP,
  columns,
  querySchema,
  USE_COLOR_MAP,
  USE_MAP,
} from './data';

const formOptions: VbenFormProps = {
  // 筛选仅保留可检索出数据的项：绑定券商 / 开户银行（不折叠）
  collapsed: false,
  commonConfig: {
    labelWidth: 80,
    componentProps: {
      allowClear: true,
    },
  },
  schema: querySchema(),
  showCollapseButton: false,
  // 2 个筛选项占前 2 列（4 列网格收窄输入框，对齐券商管理 / 资金流水口径），
  // 重置/搜索按钮落在同行第 3 列，保持一行
  wrapperClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4',
};

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    highlight: true,
    reserve: true,
  },
  columns,
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        return await bankCardList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...formValues,
        });
      },
    },
  },
  rowClassName: ({ row }) =>
    row.cardStatus === 'DISABLED' ? 'bank-card-row-disabled' : '',
  rowConfig: {
    keyField: 'id',
  },
  id: 'acc-bank-card-index',
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  formOptions,
  gridOptions,
});

const [BankCardModal, cardModalApi] = useVbenModal({
  connectedComponent: bankCardModal,
});

const [BankCardBindModal, bindModalApi] = useVbenModal({
  connectedComponent: bankCardBindModal,
});

/** 顶部四张统计卡数据 */
const summary = ref<BankCardSummary>();

/** 银行分布副标题：招商 1 · 工商 1 …（bankName 为字典编码，回译后去「银行」后缀） */
const bankSplitText = computed(() => {
  const split = summary.value?.bankSplit;
  if (!split) {
    return '';
  }
  return (
    Object.entries(split)
      .map(
        ([bank, count]) =>
          `${bankLabel(bank).replace('银行', '') || bank} ${count}`,
      )
      .join(' · ') || '暂无银行卡'
  );
});

async function loadSummary() {
  summary.value = await bankCardSummary();
}

function reload() {
  tableApi.query();
  loadSummary();
}

onMounted(async () => {
  loadSummary();
  // 查询表单「绑定券商」下拉：全部券商字典（id 为空时 bound 一律 false）
  const brokers = await bankCardBrokerOptions();
  tableApi.formApi.updateSchema([
    {
      componentProps: {
        optionFilterProp: 'label',
        options: brokers.map((b) => ({
          label: b.brokerName,
          value: b.brokerCode,
        })),
        showSearch: true,
      },
      fieldName: 'brokerCode',
    },
  ]);
});

async function handleAdd() {
  cardModalApi.setData({});
  cardModalApi.open();
}

async function handleEdit(row: BankCard) {
  cardModalApi.setData({ id: row.id });
  cardModalApi.open();
}

function handleBind(row: BankCard) {
  bindModalApi.setData({ card: row });
  bindModalApi.open();
}

/** 解绑（默认卡自动移交该券商下一张绑定卡） */
async function handleUnbind(bind: BankCardBind) {
  await bankCardUnbind(bind.bindId);
  reload();
}

/** 设置券商默认卡（替换原默认） */
async function handleSetDefault(bind: BankCardBind) {
  await bankCardSetDefault(bind.bindId);
  reload();
}

/** 停用 / 启用（停用后绑定退出出入金通道，默认卡自动移交） */
async function handleChangeStatus(row: BankCard) {
  await bankCardChangeStatus({
    id: row.id,
    cardStatus: row.cardStatus === 'DISABLED' ? 'OK' : 'DISABLED',
  });
  reload();
}

function handleMultiRemove() {
  const rows = tableApi.grid.getCheckboxRecords() as BankCard[];
  const ids = rows.map((row) => row.id);
  // 设计稿 80_2.7：确认弹窗列出所选卡别名
  window.modal.confirm({
    title: '删除银行卡',
    okType: 'danger',
    content: `确认删除选中的 ${ids.length} 张银行卡？${rows.map((row) => row.cardAlias).join('、')}。删除后绑定关系一并解除；默认卡缺失的券商自动移交下一张绑定卡。`,
    onOk: async () => {
      await bankCardRemove(ids);
      reload();
    },
  });
}
</script>

<template>
  <Page :auto-content-height="true" content-class="flex flex-col">
    <!-- 页头：主标题 + 副标题（对齐账户与资金模块统一口径；新增在表格工具栏） -->
    <div class="mb-3 flex items-start justify-between gap-4">
      <div>
        <h1 class="qtp-page-title">银行卡管理</h1>
        <p class="qtp-page-desc">
          银行卡为个人资产档案（一人多卡 ·
          卡券商分离）：一张卡可绑定多个券商并指定用途（出入金 / 仅入金 /
          仅出金）；每家券商有且仅有一张默认卡（入金优先通道），出入金与出金计划均使用该券商的绑定卡。悬停绑定行可查看绑定日期。资金池为券商级一对一，在「预算分配」中配置。
        </p>
      </div>
      <!-- 设计稿 80_2.7：页头右侧「＋ 新增银行卡」 -->
      <a-button
        type="primary"
        v-access:code="['acc:bankCard:add']"
        @click="handleAdd"
      >
        ＋ 新增银行卡
      </a-button>
    </div>

    <!-- 顶部四张统计卡：银行卡总数 / 绑定关系 / 卡状态 / 开户银行分布 -->
    <div class="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
      <div
        class="rounded-[var(--radius)] border border-border bg-card p-3 shadow-sm"
      >
        <div class="flex items-center gap-1.5">
          <span class="stat-icon stat-icon--blue">
            <svg
              fill="none"
              height="14"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              viewBox="0 0 24 24"
              width="14"
            >
              <rect height="14" rx="3" width="19" x="2.5" y="5" />
              <path d="M2.5 10h19" />
            </svg>
          </span>
          <span class="text-xs text-muted-foreground">银行卡总数</span>
        </div>
        <div class="mt-1 text-xl font-semibold">
          {{ summary?.cardTotal ?? '-'
          }}<span class="ml-1 text-xs font-normal text-muted-foreground">张</span>
        </div>
        <div class="mt-0.5 truncate text-xs text-muted-foreground">
          覆盖 {{ summary?.brokerBoundCount ?? 0 }} 家券商 ·
          {{ (summary?.brokerTotal ?? 0) - (summary?.brokerBoundCount ?? 0) }}
          家未绑卡
        </div>
      </div>
      <div
        class="rounded-[var(--radius)] border border-border bg-card p-3 shadow-sm"
      >
        <div class="flex items-center gap-1.5">
          <span class="stat-icon stat-icon--teal">
            <svg
              fill="none"
              height="14"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              viewBox="0 0 24 24"
              width="14"
            >
              <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5" />
              <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19" />
            </svg>
          </span>
          <span class="text-xs text-muted-foreground">绑定关系</span>
        </div>
        <div class="mt-1 text-xl font-semibold tabular-nums">
          {{ summary?.bindTotal ?? '-'
          }}<span class="ml-1 text-xs font-normal text-muted-foreground">条</span>
        </div>
        <div class="mt-0.5 text-xs text-muted-foreground">
          默认卡 {{ summary?.defaultCount ?? 0 }} · 每家券商有且仅有一张
        </div>
      </div>
      <div
        class="rounded-[var(--radius)] border border-border bg-card p-3 shadow-sm"
      >
        <div class="flex items-center gap-1.5">
          <span class="stat-icon stat-icon--violet">
            <svg
              fill="none"
              height="14"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              viewBox="0 0 24 24"
              width="14"
            >
              <path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </span>
          <span class="text-xs text-muted-foreground">卡状态</span>
        </div>
        <div class="mt-1 text-xl font-semibold">
          {{ summary?.okCount ?? '-'
          }}<span class="ml-1 text-xs font-normal text-muted-foreground">正常</span>
        </div>
        <div class="mt-0.5 text-xs text-muted-foreground">
          待验证 {{ summary?.pendingCount ?? 0 }} · 停用
          {{ summary?.disabledCount ?? 0 }}
        </div>
      </div>
      <div
        class="rounded-[var(--radius)] border border-border bg-card p-3 shadow-sm"
      >
        <div class="flex items-center gap-1.5">
          <span class="stat-icon stat-icon--amber">
            <svg
              fill="none"
              height="14"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              viewBox="0 0 24 24"
              width="14"
            >
              <path d="M3 21h18" />
              <path d="M6 10v11M10 10v11M14 10v11M18 10v11" />
              <path d="M3 10 12 3l9 7" />
            </svg>
          </span>
          <span class="text-xs text-muted-foreground">开户银行分布</span>
        </div>
        <div class="mt-1 text-xl font-semibold">
          {{ summary?.bankCount ?? '-'
          }}<span class="ml-1 text-xs font-normal text-muted-foreground">家</span>
        </div>
        <div class="mt-0.5 truncate text-xs text-muted-foreground">
          {{ bankSplitText }}
        </div>
      </div>
    </div>

    <!-- 表格卡片 + 口径提示：flex 布局保证口径提示固定在卡片底部可见（对齐设计稿） -->
    <div class="flex min-h-0 flex-1 flex-col">
      <BasicTable class="h-auto min-h-0 flex-1">
        <template #table-title>
          <!-- 设计稿 80_2.7：标题 + 「X 张卡 · Y 条绑定 · Z 家券商」统计副标 -->
          <span class="font-semibold">银行卡列表</span>
          <span class="ml-2 text-xs text-muted-foreground">
            {{ summary?.cardTotal ?? 0 }} 张卡 ·
            {{ summary?.bindTotal ?? 0 }} 条绑定 ·
            {{ summary?.brokerBoundCount ?? 0 }} 家券商
          </span>
        </template>
        <template #toolbar-tools>
          <Space>
            <a-button
              :disabled="!vxeCheckboxChecked(tableApi)"
              danger
              type="primary"
              v-access:code="['acc:bankCard:remove']"
              @click="handleMultiRemove"
            >
              {{ $t('pages.common.delete') }}
            </a-button>
          </Space>
        </template>
        <template #cardAlias="{ row }">
          <span class="font-medium">{{ row.cardAlias }}</span>
        </template>
        <template #bankName="{ row }">
          <div class="flex items-center gap-1.5">
            <span
              class="flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-semibold text-white"
              :style="{ backgroundColor: bankColor(row.bankName) }"
            >
              {{ bankLabel(row.bankName)?.charAt(0) || '其' }}
            </span>
            <span>{{ bankLabel(row.bankName) }}</span>
          </div>
        </template>
        <template #cardType="{ row }">
          <Tag>{{ CARD_TYPE_MAP.get(row.cardType) ?? row.cardType }}</Tag>
        </template>
        <template #cardStatus="{ row }">
          <Tag :color="CARD_STATUS_COLOR_MAP.get(row.cardStatus)">
            {{ CARD_STATUS_MAP.get(row.cardStatus) ?? row.cardStatus }}
          </Tag>
        </template>
        <!-- 绑定券商 / 用途 / 是否默认：堆叠子行（一张卡 N 个券商 = N 行），悬停查看绑定日期；行内解绑 / 设默认 / ＋绑定券商 -->
        <template #binds="{ row }">
          <div class="flex flex-col justify-center gap-1 py-0.5">
            <template v-if="row.binds?.length">
              <div
                v-for="bind in row.binds"
                :key="bind.bindId"
                class="flex min-h-7 items-center gap-1.5 whitespace-nowrap"
              >
                <Tooltip
                  :title="`绑定日期 ${bind.bindDate ?? '-'} · ${row.cardAlias} ⇄ ${bind.brokerName}`"
                >
                  <span
                    class="cursor-default rounded px-1 py-0.5 -mx-1 transition-colors hover:bg-blue-50 dark:hover:bg-blue-950"
                  >
                    <span
                      :style="{ background: brokerColor(bind.brokerCode) }"
                      class="inline-flex shrink-0 items-center rounded px-1.5 py-0.5"
                    >
                      <b class="font-medium whitespace-nowrap text-white">{{
                        bind.brokerName
                      }}</b>
                    </span>
                    <span class="mx-1 text-gray-400">·</span>
                    <Tag
                      class="mr-0! border-none!"
                      :style="USE_COLOR_MAP.get(bind.useType)"
                    >
                      {{ USE_MAP.get(bind.useType) ?? bind.useType }}
                    </Tag>
                    <span
                      :class="
                        bind.isDefault === 1
                          ? 'font-medium text-red-500'
                          : 'text-gray-400'
                      "
                    >
                      （{{ bind.isDefault === 1 ? '是默认' : '非默认' }}）
                    </span>
                  </span>
                </Tooltip>
                <Popconfirm
                  placement="left"
                  :title="`确认解绑「${bind.brokerName} ⇄ ${row.cardAlias}」？解绑后该券商出入金需重新绑卡${bind.isDefault === 1 ? '；默认卡将移交该券商下一张绑定卡' : ''}`"
                  @confirm="handleUnbind(bind)"
                >
                  <action-button
                    danger
                    v-access:code="['acc:bankCard:unbind']"
                    @click.stop=""
                  >
                    解绑
                  </action-button>
                </Popconfirm>
                <action-button
                  v-if="bind.isDefault !== 1"
                  v-access:code="['acc:bankCard:default']"
                  @click="handleSetDefault(bind)"
                >
                  设置默认
                </action-button>
              </div>
            </template>
            <div v-else class="flex items-center gap-1.5 whitespace-nowrap">
              <span class="text-gray-400">未绑定券商 · 出入金需先绑定</span>
              <action-button
                v-if="row.cardStatus !== 'DISABLED'"
                type="link"
                class="px-0!"
                v-access:code="['acc:bankCard:bind']"
                @click="handleBind(row)"
              >
                ＋ 绑定券商
              </action-button>
            </div>
            <div
              v-if="row.binds?.length && row.cardStatus !== 'DISABLED'"
              class="flex min-h-7 items-center whitespace-nowrap"
            >
              <action-button
                type="link"
                class="px-0!"
                v-access:code="['acc:bankCard:bind']"
                @click="handleBind(row)"
              >
                ＋ 绑定券商
              </action-button>
            </div>
          </div>
        </template>
        <template #action="{ row }">
          <Space>
            <action-button
              v-access:code="['acc:bankCard:edit']"
              @click="handleEdit(row)"
            >
              编辑
            </action-button>
            <Popconfirm
              placement="left"
              :title="
                row.cardStatus === 'DISABLED'
                  ? `确认启用「${row.cardAlias}」？启用后其绑定重新进入出入金通道`
                  : `确认停用「${row.cardAlias}」？停用后该卡全部绑定退出出入金通道，默认卡自动移交`
              "
              @confirm="handleChangeStatus(row)"
            >
              <action-button
                :danger="row.cardStatus !== 'DISABLED'"
                v-access:code="['acc:bankCard:status']"
                @click.stop=""
              >
                {{ row.cardStatus === 'DISABLED' ? '启用' : '停用' }}
              </action-button>
            </Popconfirm>
          </Space>
        </template>
      </BasicTable>
      <!-- 设计稿 80_2.7：口径提示（表格底部固定说明行） -->
      <div
        class="mt-1 shrink-0 rounded-[var(--radius)] border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
      >
        口径提示 · 银行卡为个人资产档案，一张卡可绑定多个券商 ·
        出入金（银证转账）与出金计划按「绑定券商」取卡 ·
        默认卡为券商级入金优先通道（每券商唯一）·
        资金池为券商级一对一，池内类别在预算分配中配置
      </div>
    </div>
    <BankCardModal @reload="reload" />
    <BankCardBindModal @reload="reload" />
  </Page>
</template>

<style scoped>
/* 停用卡整行置灰（对齐设计稿 tr.dim 口径） */
:deep(.bank-card-row-disabled td) {
  opacity: 0.55;
}

/* 统计卡图标：24px 圆角淡色底 + 彩色线性图标（对齐券商账户 KPI 卡口径） */
.stat-icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 7px;
}

.stat-icon--blue {
  color: hsl(215deg 85% 48%);
  background: hsl(215deg 90% 52% / 11%);
}

.stat-icon--teal {
  color: hsl(172deg 66% 32%);
  background: hsl(172deg 72% 40% / 13%);
}

.stat-icon--violet {
  color: hsl(258deg 68% 56%);
  background: hsl(258deg 85% 60% / 12%);
}

.stat-icon--amber {
  color: hsl(32deg 90% 40%);
  background: hsl(38deg 95% 50% / 15%);
}
</style>
