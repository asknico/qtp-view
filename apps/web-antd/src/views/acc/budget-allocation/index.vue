<script lang="ts" setup>
import type {
  BudgetBrokerOption,
  BudgetDepositPlanSummary,
  BudgetDetail,
  BudgetSummary,
} from '#/api/acc/budget-allocation/model';

import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { useVbenModal } from '@vben/common-ui';

import { Button, Tag } from 'antdv-next';

import {
  budgetBrokerOptions,
  budgetDepositPlanSummary,
  budgetInfo,
  budgetSummary,
} from '#/api/acc/budget-allocation';

import { bankLabel } from '../bank-card/data';
import BudgetConfigModal from './components/budget-config-modal.vue';
import {
  DATA_STATUS_TEXT,
  DATA_STATUS_TONE,
  dynamicCategoryColumns,
  NOT_CONNECTED_TEXT,
  percent,
  POOL_STATUS_TEXT,
  RULES,
  toNum,
  wan,
  wanThousand,
} from './data';

/**
 * 预算分配
 * ---------------------------------------------------------------------------
 * 布局对齐设计稿《10_2.4预算分配.html》，页面规范参考券商账户/券商管理/
 * 菜单管理/银证转账 + vben5 + 金融通用规范：
 *   页头 → 券商切换条（全局只读汇总 / 单券商）→ 数据状态条 → 卡片网格
 *   → 配置编辑器（useVbenModal，三个入口共用）
 * 数据：/acc/budgetAllocation/*；金额单位元，页面展示万元；
 *   扩展能力未接入时显示「待接入」，绝不展示伪造数字。
 * 全局视图隐藏配置按钮；快速切换券商时校验 brokerCode 防止旧请求覆盖。
 */
defineOptions({ name: 'BudgetAllocation' });

type Focus = 'categories' | 'limit' | 'pool';
type ViewMode = 'broker' | 'sum';

const view = ref<ViewMode>('sum');
const currentBroker = ref('');
const moreBroker = ref('');
const loading = ref(false);
const pageError = ref('');

const router = useRouter();

const options = ref<BudgetBrokerOption[]>([]);
const summary = ref<BudgetSummary | null>(null);
const detail = ref<BudgetDetail | null>(null);
const planSummary = ref<BudgetDepositPlanSummary | null>(null);

/** 请求序号：仅最后一次切换的结果允许写入，避免快速切换串数据 */
let brokerRequestSeq = 0;

const [ConfigModal, configModalApi] = useVbenModal({
  connectedComponent: BudgetConfigModal,
});

/** 有账户或已绑池的券商直接展示 chip；其余收进「更多券商」下拉 */
const visibleBrokers = computed(() =>
  options.value.filter((b) => b.accountCount > 0 || b.poolStatus !== 'UNBOUND'),
);
const hiddenBrokers = computed(() =>
  options.value.filter(
    (b) => b.accountCount === 0 && b.poolStatus === 'UNBOUND',
  ),
);

/** 一览表动态类别列（不能固定只有 LONG / STABLE） */
const dynamicCats = computed(() =>
  summary.value === null ? [] : dynamicCategoryColumns(summary.value.brokers),
);

/** 汇总表展示行（默认仅显示有账户/已配置的券商，避免 40+ 空券商撑爆布局） */
const summaryRows = computed(() =>
  summary.value === null
    ? []
    : summary.value.brokers.filter(
        (b) => b.accountCount > 0 || b.poolStatus !== 'UNBOUND',
      ),
);

const activeStatus = computed(() => {
  if (view.value === 'sum') return summary.value?.dataStatus ?? 'COMPLETE';
  return detail.value?.dataStatus ?? 'COMPLETE';
});
const activeWarnings = computed(() => {
  if (view.value === 'sum') return summary.value?.warnings ?? [];
  return detail.value?.warnings ?? [];
});
const activeMissing = computed(() => {
  if (view.value === 'sum') return summary.value?.missingAccountCodes ?? [];
  return detail.value?.missingAccountCodes ?? [];
});

const overLimit = computed(() =>
  view.value === 'sum'
    ? toNum(summary.value?.overAllocatedAmount) > 0
    : toNum(detail.value?.overAllocatedAmount) > 0,
);

const poolUsagePct = computed(() => {
  if (detail.value === null) return 0;
  const limit = toNum(detail.value.poolLimitAmount);
  if (limit <= 0) return 0;
  return Math.min(
    100,
    Math.round((toNum(detail.value.allocatedAmount) / limit) * 100),
  );
});

const planRows = computed(() => planSummary.value?.plans ?? []);

/** 汇总表合计（用合计金额重算，不平均各券商百分比） */
const summaryTotals = computed(() => {
  const rows = summaryRows.value;
  let assets = 0;
  let allocated = 0;
  let unallocated = 0;
  let over = 0;
  let accounts = 0;
  let banks = 0;
  for (const row of rows) {
    assets += toNum(row.totalAssets);
    allocated += toNum(row.allocatedAmount);
    unallocated += toNum(row.unallocatedAmount);
    over += toNum(row.overAllocatedAmount);
    accounts += row.accountCount;
    banks += row.bankBindingCount;
  }
  return { accounts, allocated, assets, banks, over, unallocated };
});

function categoryAmount(brokerCode: string, poolType: string): number {
  const row = summary.value?.brokers.find((b) => b.brokerCode === brokerCode);
  const cat = row?.categories.find((c) => c.poolType === poolType);
  return cat === undefined ? 0 : toNum(cat.amount);
}

/** 合计行按类别汇总（仅统计当前展示的券商行，与表格行数一致） */
function categoryTotal(poolType: string): number {
  let total = 0;
  for (const row of summaryRows.value) {
    const cat = row.categories.find((c) => c.poolType === poolType);
    if (cat !== undefined) total += toNum(cat.amount);
  }
  return total;
}

/** 加载券商选项与全局汇总 */
async function loadBase() {
  loading.value = true;
  pageError.value = '';
  try {
    const [opts, sum] = await Promise.all([
      budgetBrokerOptions(),
      budgetSummary(),
    ]);
    options.value = opts ?? [];
    summary.value = sum;
  } catch {
    pageError.value = '预算分配数据加载失败，请稍后刷新重试';
  } finally {
    loading.value = false;
  }
}

/** 切换/刷新单券商详情与月度入金计划 */
async function loadBroker(brokerCode: string) {
  if (!brokerCode) return;
  const seq = ++brokerRequestSeq;
  loading.value = true;
  pageError.value = '';
  try {
    const [info, plans] = await Promise.all([
      budgetInfo(brokerCode),
      budgetDepositPlanSummary(brokerCode),
    ]);
    // 旧请求不覆盖当前页面；同时校验返回 brokerCode
    if (seq !== brokerRequestSeq || brokerCode !== currentBroker.value) return;
    if (info.brokerCode !== brokerCode) return;
    detail.value = info;
    planSummary.value = plans;
  } catch {
    if (seq === brokerRequestSeq) {
      pageError.value = '单券商预算详情加载失败，请稍后刷新重试';
    }
  } finally {
    if (seq === brokerRequestSeq) loading.value = false;
  }
}

function switchToSum() {
  view.value = 'sum';
  currentBroker.value = '';
  moreBroker.value = '';
  brokerRequestSeq += 1;
}

function switchToBroker(brokerCode: string) {
  if (!brokerCode || brokerCode === currentBroker.value) {
    view.value = 'broker';
    return;
  }
  currentBroker.value = brokerCode;
  moreBroker.value = '';
  view.value = 'broker';
  detail.value = null;
  planSummary.value = null;
  loadBroker(brokerCode);
}

function onMoreBroker() {
  if (moreBroker.value) switchToBroker(moreBroker.value);
}

/** 保存后刷新：全局汇总 + 当前券商详情 */
async function reload() {
  try {
    summary.value = await budgetSummary();
  } catch {
    // 错误提示由 http 层统一弹出
  }
  options.value = await budgetBrokerOptions().catch(() => options.value);
  if (view.value === 'broker' && currentBroker.value) {
    await loadBroker(currentBroker.value);
  }
}

function openConfig(focus: Focus) {
  if (view.value !== 'broker' || !detail.value) return;
  configModalApi.setData({
    broker: { code: detail.value.brokerCode, name: detail.value.brokerName },
    focus,
  });
  configModalApi.open();
}

function goBankManage() {
  void router.push('/acc/broker-manage');
}

function goBankTransfer() {
  void router.push('/acc/bank-transfer');
}

function bankCardText(cardNo: string): string {
  const digits = cardNo.replaceAll(/[^0-9]/g, '');
  return digits.length <= 4 ? cardNo : `尾号 ${digits.slice(-4)}`;
}

function limitText(value: null | number | string | undefined): string {
  if (value === null || value === undefined) return '不限';
  const n = toNum(value);
  if (n === 0) return '禁止新增买入';
  return `${wan(value)} 万`;
}

onMounted(async () => {
  await loadBase();
});
</script>

<template>
  <div class="ba-page">
    <header class="ba-page__head">
      <div>
        <h1 class="qtp-page-title">预算分配</h1>
        <p class="qtp-page-desc">
          券商级一对一：一个券商绑定一个资金池（池内类别可自定义），银行卡为券商级多张；旗下交易账户共用预算规则，不共享真实资金。顶部提供全局只读汇总；调整预算只改配置，不产生资金流水、不发起转账。
        </p>
      </div>
      <div class="ba-page__acts">
        <span v-if="loading" class="ba-page__sync">加载中…</span>
        <span v-else class="ba-page__sync">
          <i></i>{{ summary?.asOfDate ?? '' }} 快照
        </span>
        <Button size="small" @click="reload">刷新</Button>
        <Button size="small" @click="goBankManage">银行卡管理</Button>
        <Button
          v-access:code="['acc:budgetAllocation:edit']"
          :disabled="view !== 'broker'"
          size="small"
          type="primary"
          @click="openConfig('pool')"
        >
          资金池配置
        </Button>
      </div>
    </header>

    <!-- 券商切换条 -->
    <div class="ba-switch">
      <span class="ba-switch__label">切换视图</span>
      <div class="ba-chips">
        <button
          :class="{ on: view === 'sum' }"
          class="ba-chip"
          type="button"
          @click="switchToSum"
        >
          全局汇总 · 只读
        </button>
        <button
          v-for="b in visibleBrokers"
          :key="b.brokerCode"
          :class="{ on: view === 'broker' && currentBroker === b.brokerCode }"
          :disabled="b.brokerStatus !== 'ACTIVE'"
          class="ba-chip"
          type="button"
          @click="switchToBroker(b.brokerCode)"
        >
          <i></i>{{ b.brokerName }}
        </button>
        <select
          v-if="hiddenBrokers.length > 0"
          v-model="moreBroker"
          class="ba-chip ba-chip--select"
          @change="onMoreBroker"
        >
          <option value="">更多券商（{{ hiddenBrokers.length }}）</option>
          <!-- 非 ACTIVE 券商：置灰禁用（不可切换），对齐券商停用口径 -->
          <option
            v-for="b in hiddenBrokers"
            :key="b.brokerCode"
            :disabled="b.brokerStatus !== 'ACTIVE'"
            :value="b.brokerCode"
          >
            {{ b.brokerName
            }}{{ b.brokerStatus === 'ACTIVE' ? '' : '（停用）' }}
          </option>
        </select>
      </div>
      <span class="ba-switch__note">
        一个券商 ↔ 一个资金池 · 银行卡券商级多张 · 旗下账户共用
      </span>
    </div>

    <!-- 数据状态条 -->
    <div
      v-if="
        activeStatus !== 'COMPLETE' || activeWarnings.length > 0 || overLimit
      "
      :class="DATA_STATUS_TONE[activeStatus]"
      class="ba-banner"
    >
      <b>{{ DATA_STATUS_TEXT[activeStatus] }}</b>
      <span v-if="activeMissing.length > 0">
        缺快照账户：{{ activeMissing.join('、') }}
      </span>
      <span v-if="overLimit" class="text-red-600">
        存在券商配置超出池上限（资产变动不自动减写类别额度）
      </span>
      <span v-for="(w, i) in activeWarnings" :key="`w-${i}`">{{ w }}</span>
    </div>
    <div v-if="pageError" class="ba-banner ba-banner--error">
      {{ pageError }}
    </div>

    <!-- ============ 视图 S：全局汇总（只读） ============ -->
    <div v-if="view === 'sum' && summary" class="ba-grid">
      <div class="ba-kpis">
        <div class="ba-kpi ba-kpi--accent">
          <span class="ba-kpi__lb">资产合计</span>
          <span class="ba-kpi__vl">{{ wanThousand(summary.totalAssets) }}<small>万</small></span>
          <span class="ba-kpi__dl">
            {{ summary.brokerCount }} 家券商 · {{ summary.accountCount }} 个账户
          </span>
        </div>
        <div class="ba-kpi">
          <span class="ba-kpi__lb">资金池已配置</span>
          <span class="ba-kpi__vl">{{ wanThousand(summary.allocatedAmount) }}<small>万</small></span>
          <span class="ba-kpi__dl">
            占资产 {{ percent(summary.allocationPct) }} · 绑定卡
            {{ summary.bankBindingCount }} 张
          </span>
        </div>
        <div class="ba-kpi">
          <span class="ba-kpi__lb">池外未配置</span>
          <span
            :class="{ 'text-red-600': toNum(summary.unallocatedAmount) < 0 }"
            class="ba-kpi__vl"
          >
            {{ wanThousand(summary.unallocatedAmount) }}<small>万</small></span>
          <span class="ba-kpi__dl">资产合计 − 已配置（保留负值暴露超额）</span>
        </div>
        <div class="ba-kpi">
          <span class="ba-kpi__lb">超上限金额</span>
          <span :class="{ 'text-red-600': overLimit }" class="ba-kpi__vl">
            {{ wanThousand(summary.overAllocatedAmount)
            }}<small>万</small></span>
          <span class="ba-kpi__dl">按各券商池上限分别计算后汇总</span>
        </div>
      </div>

      <div class="ba-grid__note">
        <Tag color="default">聚合只读</Tag>
        <span>
          以下按券商求和；资金池与银行卡均绑定在券商层，旗下交易账户共用，此处不做约束、不可编辑。
          显示 {{ summaryRows.length }} /
          {{ summary.brokerCount }} 家（有账户或已绑池）。
        </span>
      </div>

      <!-- 券商资金池卡片 -->
      <div class="ba-poolcards">
        <div v-for="b in summaryRows" :key="b.brokerCode" class="ba-poolcard">
          <div class="ba-poolcard__head">
            <b>{{ b.brokerName }} · 资金池</b>
            <Tag :color="b.poolStatus === 'UNBOUND' ? 'default' : 'blue'">
              {{ POOL_STATUS_TEXT[b.poolStatus] }}
            </Tag>
            <span class="ba-poolcard__meta">
              旗下账户 {{ b.accountCount }} 个 · 卡 {{ b.bankBindingCount }} 张
            </span>
          </div>
          <div class="ba-poolcard__val">{{ wan(b.allocatedAmount) }} 万</div>
          <div class="ba-bar">
            <i
              :class="{ 'is-over': toNum(b.overAllocatedAmount) > 0 }"
              :style="{
                width: `${Math.min(100, toNum(b.totalAssets) === 0 ? 0 : Math.round((toNum(b.allocatedAmount) / toNum(b.totalAssets)) * 100))}%`,
              }"
            ></i>
          </div>
          <div class="ba-poolcard__sub">
            <span>占券商资产 {{ percent(b.allocationPct) }}</span>
            <span>资产合计 {{ wan(b.totalAssets) }} 万</span>
          </div>
          <div class="ba-poolcard__cats">
            <span
              v-if="b.categories.length === 0"
              class="text-muted-foreground"
            >
              暂无类别配置
            </span>
            <span v-for="c in b.categories" :key="c.poolType" class="ba-cat">
              {{ c.poolName }} {{ wan(c.amount) }} 万
            </span>
            <span>池外未配置 {{ wan(b.unallocatedAmount) }} 万</span>
          </div>
          <div class="ba-poolcard__foot">
            快照 {{ b.snapshotDateRange ?? '无' }} ·
            <button
              class="ba-link"
              type="button"
              @click="switchToBroker(b.brokerCode)"
            >
              进入配置
            </button>
          </div>
        </div>
      </div>

      <!-- 各券商资金池一览（动态类别列） -->
      <div class="ba-card ba-card--12">
        <div class="ba-card__head">
          <h3>各券商资金池一览 <span>只读 · 配置请进入对应券商</span></h3>
          <Tag color="default">单位：万元</Tag>
        </div>
        <div class="ba-table-wrap">
          <table class="ba-table">
            <thead>
              <tr>
                <th>券商</th>
                <th class="c">状态</th>
                <th class="c">账户</th>
                <th class="r">资产合计</th>
                <th class="r">池上限</th>
                <th class="r">已配置</th>
                <th class="r">未配置</th>
                <th class="r">占比</th>
                <th>绑定银行卡</th>
                <th>快照日期</th>
                <th v-for="cat in dynamicCats" :key="cat.poolType" class="r">
                  {{ cat.poolName }}
                </th>
                <th class="c">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="b in summaryRows" :key="b.brokerCode">
                <td>
                  <b>{{ b.brokerName }}</b>
                </td>
                <td class="c">
                  <Tag :color="b.poolStatus === 'UNBOUND' ? 'default' : 'blue'">
                    {{ POOL_STATUS_TEXT[b.poolStatus] }}
                  </Tag>
                </td>
                <td class="c">{{ b.accountCount }}</td>
                <td class="r num">{{ wan(b.totalAssets) }}</td>
                <td class="r num">{{ wan(b.poolLimitAmount) }}</td>
                <td class="r num b">{{ wan(b.allocatedAmount) }}</td>
                <td
                  :class="{ 'text-red-600': toNum(b.unallocatedAmount) < 0 }"
                  class="r num"
                >
                  {{ wan(b.unallocatedAmount) }}
                </td>
                <td class="r num">{{ percent(b.allocationPct) }}</td>
                <td class="ba-table__ellipsis">{{ b.bankSummary }}</td>
                <td>{{ b.snapshotDateRange ?? '—' }}</td>
                <td
                  v-for="cat in dynamicCats"
                  :key="cat.poolType"
                  class="r num"
                >
                  {{ wan(categoryAmount(b.brokerCode, cat.poolType)) }}
                </td>
                <td class="c">
                  <button
                    class="ba-link"
                    type="button"
                    @click="switchToBroker(b.brokerCode)"
                  >
                    查看
                  </button>
                </td>
              </tr>
              <tr class="is-total">
                <td>全局汇总（{{ summaryRows.length }} 家）</td>
                <td class="c">—</td>
                <td class="c">{{ summaryTotals.accounts }}</td>
                <td class="r num">{{ wan(summaryTotals.assets) }}</td>
                <td class="r num">—</td>
                <td class="r num">{{ wan(summaryTotals.allocated) }}</td>
                <td class="r num">{{ wan(summaryTotals.unallocated) }}</td>
                <td class="r num">
                  {{
                    percent(
                      summaryTotals.assets === 0
                        ? null
                        : (summaryTotals.allocated / summaryTotals.assets) *
                            100,
                    )
                  }}
                </td>
                <td>{{ summaryTotals.banks }} 张</td>
                <td>{{ summary.asOfDate }}</td>
                <td
                  v-for="cat in dynamicCats"
                  :key="cat.poolType"
                  class="r num"
                >
                  {{ wan(categoryTotal(cat.poolType)) }}
                </td>
                <td class="c">—</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="ba-card__foot">
          类别列按所有券商配置动态渲染；全局占比用合计金额重算，不平均各券商百分比。
          银行卡数量为绑定记录数（脱敏卡号不足以可靠识别同一张实体卡）。
        </div>
      </div>
    </div>

    <!-- ============ 视图 A：单券商（可配置） ============ -->
    <div v-else-if="view === 'broker' && detail" class="ba-grid">
      <!-- 券商上下文条 -->
      <div class="ba-card ba-card--12">
        <div class="ba-ctx">
          <span class="ba-ctx__nm">{{ detail.brokerName }}</span>
          <Tag color="blue">券商</Tag>
          <span class="ba-ctx__sep"></span>
          <span>旗下账户 <b>{{ detail.accountCount }} 个</b></span>
          <span>资产合计 <b>{{ wan(detail.totalAssets) }} 万</b></span>
          <span>资金池 <b>{{ wan(detail.allocatedAmount) }} 万</b></span>
          <span>池外未配置 <b>{{ wan(detail.unallocatedAmount) }} 万</b></span>
          <span>绑定银行卡 <b>{{ detail.bankBindingCount }} 张</b></span>
          <div class="ba-ctx__acts">
            <Button size="small" @click="goBankManage">银行卡管理</Button>
            <Button
              v-access:code="['acc:budgetAllocation:edit']"
              size="small"
              type="primary"
              @click="openConfig('pool')"
            >
              资金池配置
            </Button>
          </div>
        </div>
      </div>

      <!-- 资金池大卡 -->
      <div class="ba-card ba-card--8">
        <div class="ba-card__head">
          <h3>
            {{ detail.brokerName }} · 资金池
            <span>一个券商绑定一个资金池 · 池内类别可自定义</span>
          </h3>
          <div class="ba-card__head-acts">
            <Tag color="default">单位：万元</Tag>
            <Button size="small" @click="openConfig('categories')">
              池内调整
            </Button>
          </div>
        </div>
        <div class="ba-card__body">
          <div class="ba-pool-summary">
            <span class="ba-pool-summary__val">{{ wan(detail.allocatedAmount) }} 万</span>
            <span class="ba-pool-summary__hint">
              池总额上限 {{ percent(detail.poolCapPct, 0) }}（{{
                wan(detail.poolLimitAmount)
              }}
              万）· 占上限 {{ poolUsagePct }}%
            </span>
            <span class="ba-pool-summary__eq">
              资产 {{ wan(detail.totalAssets) }} 万 = 资金池
              {{ wan(detail.allocatedAmount) }} 万 + 池外未配置
              {{ wan(detail.unallocatedAmount) }} 万
            </span>
          </div>
          <div class="ba-bar ba-bar--lg">
            <i
              :class="{ 'is-over': overLimit }"
              :style="{ width: `${poolUsagePct}%` }"
            ></i>
          </div>
          <div v-if="overLimit" class="ba-inline-alert">
            当前配置超出池上限
            {{ wan(detail.overAllocatedAmount) }}
            万，请调整配置；资产变动不会自动减写类别额度。
          </div>

          <div class="ba-table-wrap">
            <table class="ba-table">
              <thead>
                <tr>
                  <th>类别</th>
                  <th class="r">配置金额</th>
                  <th class="r">占池</th>
                  <th class="r">占池上限</th>
                  <th class="r">持仓占用</th>
                  <th class="r">可用现金</th>
                  <th class="r">单笔上限</th>
                  <th class="c">状态</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in detail.categories" :key="c.poolType">
                  <td>
                    <b>{{ c.poolName }}</b><span class="ba-code">{{ c.poolType }}</span>
                  </td>
                  <td class="r num b">{{ wan(c.amount) }}</td>
                  <td class="r num">{{ percent(c.sharePct) }}</td>
                  <td class="r num">{{ percent(c.capPct, 0) }}</td>
                  <td class="r muted">
                    {{
                      detail.capabilities.positionUsage
                        ? wan(c.positionUsedAmount)
                        : NOT_CONNECTED_TEXT
                    }}
                  </td>
                  <td class="r muted">
                    {{
                      detail.capabilities.positionUsage
                        ? wan(c.budgetRemainingAmount)
                        : NOT_CONNECTED_TEXT
                    }}
                  </td>
                  <td class="r num">{{ limitText(c.singleLimit) }}</td>
                  <td class="c"><Tag color="blue">正常</Tag></td>
                </tr>
                <tr v-if="detail.categories.length === 0">
                  <td colspan="8" class="ba-empty">
                    尚未配置池内类别，点击「资金池配置」或「池内调整」开始
                  </td>
                </tr>
                <tr class="is-total">
                  <td>合计</td>
                  <td class="r num">{{ wan(detail.allocatedAmount) }}</td>
                  <td class="r num">
                    {{ toNum(detail.allocatedAmount) === 0 ? '—' : '100.0%' }}
                  </td>
                  <td class="r num">—</td>
                  <td class="r muted">{{ NOT_CONNECTED_TEXT }}</td>
                  <td class="r muted">{{ NOT_CONNECTED_TEXT }}</td>
                  <td class="r">—</td>
                  <td class="c">—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div class="ba-card__foot">
          绑定关系：一个券商 ↔
          一个资金池（一对一）；池总额上限按券商资产合计占比控制； Σ类别额度 ≤
          池上限；类别改数即生效（权限码 acc:budgetAllocation:edit）。
          持仓占用/可用现金需接入类别持仓与委托预占后方可展示，当前不返回伪造数字。
        </div>
      </div>

      <!-- 绑定银行卡 -->
      <div class="ba-card ba-card--4">
        <div class="ba-card__head">
          <h3>绑定银行卡 <span>券商级 · 多张</span></h3>
          <button class="ba-link" type="button" @click="goBankManage">
            管理
          </button>
        </div>
        <div class="ba-card__body">
          <div v-if="detail.banks.length === 0" class="ba-empty">
            暂无绑定银行卡
          </div>
          <div v-for="b in detail.banks" :key="b.id" class="ba-bank">
            <div class="ba-bank__main">
              <!-- 对齐设计稿：主标题显示银行卡别名（如「招行卡A」），银行名/尾号在副行 -->
              <b>{{ b.cardAlias || bankLabel(b.bankName) }}</b>
              <Tag v-if="b.isPrimary === 1" color="blue">默认</Tag>
            </div>
            <div class="ba-bank__sub">
              {{ bankLabel(b.bankName) }} · {{ bankCardText(b.bankCardNo) }} ·
              {{ b.bindingScope }} · {{ b.accountStatus }}
            </div>
          </div>
        </div>
        <div class="ba-card__foot">
          银行卡为券商级主数据；银证转账按「银行卡 ↔ 券商交易账户」发生。
          银行卡主数据无余额字段，本页不展示余额。
        </div>
      </div>

      <!-- 月度入金计划汇总（替换原型出金计划卡） -->
      <div class="ba-card ba-card--4">
        <div class="ba-card__head">
          <h3>
            月度入金计划
            <span>{{ planSummary?.month ?? '' }} · 银证转账联动</span>
          </h3>
          <button class="ba-link" type="button" @click="goBankTransfer">
            编辑计划
          </button>
        </div>
        <div class="ba-card__body">
          <div class="ba-kv">
            <span>计划金额</span><b>{{ wan(planSummary?.plannedAmount) }} 万</b>
          </div>
          <div class="ba-kv">
            <span>本月已入金</span><b class="text-red-600">{{ wan(planSummary?.actualInAmount) }} 万</b>
          </div>
          <div class="ba-kv">
            <span>有对应计划入金</span><b>{{ wan(planSummary?.matchedPlanInAmount) }} 万</b>
          </div>
          <div class="ba-kv">
            <span>计划缺口</span><b>{{ wan(planSummary?.remainingAmount) }} 万</b>
          </div>
          <div class="ba-kv">
            <span>完成情况</span>
            <b>{{ planSummary?.completedPlanCount ?? 0 }} /
              {{ planSummary?.planCount ?? 0 }}</b>
          </div>
          <div v-if="planRows.length > 0" class="ba-plan-list">
            <div v-for="p in planRows" :key="p.accountCode" class="ba-plan">
              <span>{{ p.accountName }}</span>
              <span>{{ wan(p.actualInAmount) }} /
                {{ wan(p.plannedAmount) }} 万</span>
              <Tag :color="p.completed ? 'blue' : 'default'">
                {{ p.completed ? '已完成' : '未完成' }}
              </Tag>
            </div>
          </div>
          <div class="ba-capability">
            券商级出金计划：{{
              detail.capabilities.withdrawalPlan ? '已接入' : NOT_CONNECTED_TEXT
            }}
            <span>（需先定义出金周期实例与完成口径，当前不读取入金计划冒充）</span>
          </div>
        </div>
        <div class="ba-card__foot">
          缺口按账户分别计算，A 账户超额入金不抵扣 B
          账户计划；执行日不代表已取得资金转移授权。
        </div>
      </div>

      <!-- 行业预算（扩展能力，未接入不展示伪造数据） -->
      <div class="ba-card ba-card--4">
        <div class="ba-card__head">
          <h3>行业预算表 <span>池级 · 可按券商覆盖</span></h3>
          <span class="ba-capability-tag">{{
            detail.capabilities.industryBudget ? '已接入' : NOT_CONNECTED_TEXT
          }}</span>
        </div>
        <div class="ba-card__body">
          <div
            v-if="!detail.capabilities.industryBudget"
            class="ba-empty ba-empty--cap"
          >
            <b>待接入</b>
            <span>
              需先补齐行业预算表、行业分类标准与持仓行业关联；行业预算与类别预算交叉，
              不与类别金额相加、不重复扣减池总额。
            </span>
          </div>
          <div v-else class="ba-empty">行业预算数据加载中</div>
        </div>
        <div class="ba-card__foot">
          扩展契约：getIndustryBudget / saveIndustryBudget /
          resetIndustryBudget（模型补齐后开放）。
        </div>
      </div>

      <!-- 单笔上限 -->
      <div class="ba-card ba-card--4">
        <div class="ba-card__head">
          <h3>单笔上限 <span>按池内类别</span></h3>
          <Button size="small" @click="openConfig('limit')">按券商覆盖</Button>
        </div>
        <div class="ba-card__body">
          <div v-for="c in detail.categories" :key="c.poolType" class="ba-kv">
            <span>{{ c.poolName }} · 单笔买入上限</span>
            <b>{{ limitText(c.singleLimit) }}</b>
          </div>
          <div v-if="detail.categories.length === 0" class="ba-empty">
            暂无类别
          </div>
        </div>
        <div class="ba-card__foot">
          空 = 不限，0 = 禁止新增买入；显示配置不等于交易侧已完成风控拦截。
        </div>
      </div>

      <!-- 规则说明 -->
      <div class="ba-card ba-card--12">
        <div class="ba-card__head"><h3>规则说明</h3></div>
        <div class="ba-rules">
          <div v-for="r in RULES" :key="r.label" class="ba-kv">
            <span>{{ r.label }}</span><b>{{ r.value }}</b>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="loading" class="ba-loading">数据加载中…</div>
    <div v-else-if="!pageError" class="ba-loading">暂无数据</div>

    <ConfigModal @reload="reload" />
  </div>
</template>

<style scoped>
.ba-page {
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-height: 100%;
  padding: 14px 18px 18px;
}

.ba-page__head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.ba-page__acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: flex-end;
  padding-top: 2px;
  margin-left: auto;
}

.ba-page__sync {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
  white-space: nowrap;
}

.ba-page__sync i {
  width: 5px;
  height: 5px;
  background: hsl(142deg 70% 40%);
  border-radius: 50%;
}

/* ---- 券商切换条 ---- */
.ba-switch {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 8px 11px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 9px;
}

.ba-switch__label,
.ba-switch__note {
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
  white-space: nowrap;
}

.ba-switch__note {
  margin-left: auto;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ba-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  align-items: center;
  min-width: 0;
}

.ba-chip {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  height: 28px;
  padding: 0 11px;
  font-size: var(--font-small);
  color: hsl(var(--foreground));
  white-space: nowrap;
  cursor: pointer;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 7px;
}

.ba-chip:hover {
  border-color: hsl(var(--primary) / 50%);
}

.ba-chip.on {
  color: #fff;
  background: hsl(var(--primary));
  border-color: hsl(var(--primary));
}

.ba-chip i {
  width: 5px;
  height: 5px;
  background: hsl(142deg 70% 40%);
  border-radius: 50%;
}

.ba-chip.on i {
  background: #fff;
}

.ba-chip--select {
  max-width: 150px;
  padding-right: 4px;
}

/* 非 ACTIVE 券商：置灰禁用 */
.ba-chip:disabled {
  color: hsl(var(--muted-foreground));
  cursor: not-allowed;
  background: hsl(var(--accent));
  border-color: hsl(var(--border));
  opacity: 0.55;
}

.ba-chip:disabled:hover {
  border-color: hsl(var(--border));
}

.ba-chip:disabled i {
  background: hsl(var(--muted-foreground));
}

.ba-chip--select option:disabled,
.ba-chip--select option.ba-chip--select:disabled {
  color: #b3b3b3;
}

/* ---- 状态条 ---- */
.ba-banner {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  padding: 7px 11px;
  font-size: var(--font-small);
  line-height: 1.5;
  border: 1px solid transparent;
  border-radius: 8px;
}

.ba-banner--error {
  color: hsl(0deg 72% 40%);
  background: hsl(0deg 72% 51% / 8%);
  border-color: hsl(0deg 72% 51% / 30%);
}

/* ---- 网格 ---- */
.ba-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 11px;
  align-content: start;
}

.ba-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-column: 1 / -1;
  gap: 11px;
}

.ba-kpi {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 11px 13px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 9px;
}

.ba-kpi--accent {
  background: linear-gradient(
    135deg,
    hsl(var(--primary) / 6%),
    hsl(var(--card))
  );
}

.ba-kpi__lb {
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.ba-kpi__vl {
  font-size: 24px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
  letter-spacing: -0.4px;
}

.ba-kpi__vl small {
  margin-left: 3px;
  font-size: var(--font-small);
  font-weight: 500;
  color: hsl(var(--muted-foreground));
}

.ba-kpi__dl {
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.ba-grid__note {
  display: flex;
  grid-column: 1 / -1;
  gap: 8px;
  align-items: center;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.ba-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 9px;
}

.ba-card--12 {
  grid-column: span 12;
}

.ba-card--8 {
  grid-column: span 8;
}

.ba-card--4 {
  grid-column: span 4;
}

.ba-card__head {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 9px 12px;
  border-bottom: 1px solid hsl(var(--border) / 70%);
}

.ba-card__head h3 {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  align-items: baseline;
  font-size: 15px;
  font-weight: 600;
}

.ba-card__head h3 span,
.ba-card__head-acts {
  font-size: var(--font-small);
  font-weight: 400;
  color: hsl(var(--muted-foreground));
}

.ba-card__head-acts {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-left: auto;
}

.ba-card__body {
  flex: 1;
  min-height: 0;
  padding: 11px 12px;
}

.ba-card__foot {
  padding: 7px 12px;
  font-size: var(--font-small);
  line-height: 1.5;
  color: hsl(var(--muted-foreground));
  border-top: 1px solid hsl(var(--border) / 70%);
}

/* ---- 券商池卡片 ---- */
.ba-poolcards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-column: 1 / -1;
  gap: 11px;
}

.ba-poolcard {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 11px 13px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 9px;
}

.ba-poolcard__head {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.ba-poolcard__meta {
  margin-left: auto;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.ba-poolcard__val {
  font-size: 21px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.ba-bar {
  height: 7px;
  margin: 3px 0;
  overflow: hidden;
  background: hsl(var(--muted));
  border-radius: 4px;
}

.ba-bar i {
  display: block;
  height: 100%;
  background: hsl(var(--primary));
  border-radius: 4px;
}

.ba-bar i.is-over {
  background: hsl(0deg 72% 51%);
}

.ba-bar--lg {
  height: 8px;
  margin: 8px 0 11px;
}

.ba-poolcard__sub {
  display: flex;
  justify-content: space-between;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.ba-poolcard__cats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: var(--font-small);
  color: hsl(var(--foreground));
}

.ba-cat {
  padding: 1px 6px;
  background: hsl(var(--muted) / 60%);
  border-radius: 4px;
}

.ba-poolcard__foot {
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

/* ---- 表格 ---- */
.ba-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.ba-table {
  width: 100%;
  font-size: var(--font-body);
  white-space: nowrap;
  table-layout: auto;
  border-collapse: collapse;
}

.ba-table th {
  height: 30px;
  padding: 0 9px;
  font-size: var(--font-small);
  font-weight: 500;
  color: hsl(var(--muted-foreground));
  text-align: left;
  background: hsl(var(--muted) / 40%);
  border-bottom: 1px solid hsl(var(--border));
}

.ba-table td {
  height: 33px;
  padding: 0 9px;
  border-bottom: 1px solid hsl(var(--border) / 60%);
}

.ba-table tr:last-child td {
  border-bottom: none;
}

.ba-table tr.is-total td {
  font-weight: 600;
  background: hsl(var(--muted) / 35%);
}

.ba-table__ellipsis {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ba-code {
  margin-left: 6px;
  font-family: 'SF Mono', ui-monospace, Consolas, monospace;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.num {
  font-variant-numeric: tabular-nums;
}

.muted {
  color: hsl(var(--muted-foreground));
}

.ba-empty {
  padding: 18px 0;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
  text-align: center;
}

.ba-empty--cap {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: center;
  line-height: 1.6;
}

.ba-empty--cap b {
  font-size: var(--font-body);
  color: hsl(var(--foreground));
}

/* ---- 单券商上下文 ---- */
.ba-ctx {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 10px 13px;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.ba-ctx b {
  color: hsl(var(--foreground));
}

.ba-ctx__nm {
  font-size: 15px;
  font-weight: 600;
  color: hsl(var(--foreground));
}

.ba-ctx__sep {
  width: 1px;
  height: 20px;
  background: hsl(var(--border));
}

.ba-ctx__acts {
  display: flex;
  gap: 8px;
  margin-left: auto;
}

.ba-pool-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: baseline;
}

.ba-pool-summary__val {
  font-size: 21px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.ba-pool-summary__hint,
.ba-pool-summary__eq {
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.ba-pool-summary__eq {
  margin-left: auto;
}

.ba-inline-alert {
  padding: 6px 9px;
  margin-bottom: 9px;
  font-size: var(--font-small);
  color: hsl(0deg 72% 40%);
  background: hsl(0deg 72% 51% / 8%);
  border-radius: 6px;
}

/* ---- kv / 列表 ---- */
.ba-kv {
  display: flex;
  gap: 10px;
  justify-content: space-between;
  padding: 5px 0;
  font-size: var(--font-body);
  border-bottom: 1px dashed hsl(var(--border) / 70%);
}

.ba-kv:last-child {
  border-bottom: none;
}

.ba-kv span {
  color: hsl(var(--muted-foreground));
}

.ba-kv b {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.ba-bank {
  padding: 7px 0;
  border-bottom: 1px dashed hsl(var(--border) / 70%);
}

.ba-bank:last-child {
  border-bottom: none;
}

.ba-bank__main {
  display: flex;
  gap: 7px;
  align-items: center;
}

.ba-bank__sub {
  margin-top: 2px;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.ba-plan-list {
  margin-top: 8px;
  border-top: 1px solid hsl(var(--border) / 70%);
}

.ba-plan {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 5px 0;
  font-size: var(--font-small);
  border-bottom: 1px dashed hsl(var(--border) / 70%);
}

.ba-plan span:nth-child(2) {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}

.ba-capability {
  margin-top: 9px;
  font-size: var(--font-small);
  line-height: 1.5;
  color: hsl(var(--muted-foreground));
}

.ba-capability span {
  display: block;
}

.ba-capability-tag {
  margin-left: auto;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.ba-rules {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 22px;
  padding: 8px 12px;
}

.ba-link {
  font-size: var(--font-small);
  color: hsl(var(--primary));
  cursor: pointer;
  background: transparent;
  border: none;
}

.ba-link:hover {
  text-decoration: underline;
}

.ba-loading {
  padding: 40px 0;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
  text-align: center;
}

.r {
  text-align: right;
}

.c {
  text-align: center;
}

.b {
  font-weight: 600;
}
</style>
