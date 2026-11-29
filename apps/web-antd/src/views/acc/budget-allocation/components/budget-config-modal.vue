<script lang="ts" setup>
import type {
  BudgetDetail,
  BudgetPreview,
  BudgetSaveCategory,
  BudgetSavePayload,
  BudgetTemplate,
} from '#/api/acc/budget-allocation/model';

import { computed, reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Button } from 'antdv-next';

import {
  budgetDefaultTemplate,
  budgetInfo,
  budgetPreview,
  budgetSave,
} from '#/api/acc/budget-allocation';

import { formatThousand } from '../../_shared/format';
import { DATA_STATUS_TEXT } from '../data';

/**
 * 预算分配配置编辑器
 * ---------------------------------------------------------------------------
 * 「资金池配置」「池内调整」「单笔上限设置」共用本编辑器并聚焦不同字段，
 * 最终统一 preview → save，避免三条写入路径采用不同校验规则。
 * 契约：GET getInfo（含 configToken）→ 编辑草稿 → POST preview → POST save。
 * 默认模板只改变草稿，取消不写库；删除/改编码显式提交 removedPoolTypes。
 * 金额单位「元」；类别启用开关 V1 不展示（表无 enabled 字段）。
 */
defineOptions({ name: 'BudgetConfigModal' });

const emit = defineEmits<{ reload: [] }>();

/** focus：pool=资金池配置 / categories=池内调整 / limit=单笔上限 */
type Focus = 'categories' | 'limit' | 'pool';

interface FormRow {
  amount: null | number;
  capPct: null | number;
  key: number;
  poolName: string;
  poolType: string;
  remark: string;
  singleLimit: null | number;
}

const loading = ref(false);
const submitting = ref(false);
const previewing = ref(false);
const showLeaveConfirm = ref(false);
let forceClose = false;
let nextRowKey = 1;

const broker = ref<null | { code: string; name: string }>(null);
const detail = ref<BudgetDetail | null>(null);
const template = ref<BudgetTemplate | null>(null);
const focus = ref<Focus>('pool');
const previewResult = ref<BudgetPreview | null>(null);
const formError = ref('');
const baseline = ref<null | string>(null);

const form = reactive({
  poolCapPct: null as null | number,
  rows: [] as FormRow[],
});

/** 打开时的原始类别编码（用于计算 removedPoolTypes） */
const existingTypes = ref<string[]>([]);

function mkRow(
  poolType = '',
  poolName = '',
  amount: null | number = null,
  capPct: null | number = null,
  singleLimit: null | number = null,
  remark = '',
): FormRow {
  const row: FormRow = {
    amount,
    capPct,
    key: nextRowKey,
    poolName,
    poolType,
    remark,
    singleLimit,
  };
  nextRowKey += 1;
  return row;
}

function snapshot(): string {
  return JSON.stringify({
    cap: form.poolCapPct,
    rows: form.rows.map((r) => ({
      a: r.amount,
      c: r.capPct,
      n: r.poolName,
      r: r.remark,
      s: r.singleLimit,
      t: r.poolType,
    })),
  });
}

const dirty = computed(
  () => baseline.value !== null && snapshot() !== baseline.value,
);

/** 草稿 Σ类别额度（仅展示，不承担校验；校验由 preview 服务端完成） */
const draftAllocated = computed(() => {
  let sum = 0;
  for (const row of form.rows) {
    sum += row.amount ?? 0;
  }
  return sum;
});

const totalAssets = computed(() =>
  detail.value === null ? 0 : Number(detail.value.totalAssets ?? 0),
);

/** 草稿池上限（元）：poolCapPct 为空时用资产合计 */
const draftLimit = computed(() => {
  const cap = form.poolCapPct;
  if (cap === null) return totalAssets.value;
  return (totalAssets.value * cap) / 100;
});

const dataStatusText = computed(() =>
  detail.value === null
    ? ''
    : (DATA_STATUS_TEXT[detail.value.dataStatus] ?? detail.value.dataStatus),
);

const assetIncomplete = computed(
  () => detail.value?.dataStatus === 'INCOMPLETE',
);

function normalizeType(value: string): string {
  return value.trim().toUpperCase();
}

function fill(info: BudgetDetail) {
  detail.value = info;
  form.poolCapPct = info.poolCapPct === null ? null : Number(info.poolCapPct);
  existingTypes.value = info.categories.map((c) => c.poolType);
  form.rows = info.categories.map((c) =>
    mkRow(
      c.poolType,
      c.poolName,
      c.amount === null ? null : Number(c.amount),
      c.capPct === null ? null : Number(c.capPct),
      c.singleLimit === null ? null : Number(c.singleLimit),
      c.remark ?? '',
    ),
  );
  baseline.value = snapshot();
  previewResult.value = null;
  formError.value = '';
}

const [BasicModal, modalApi] = useVbenModal({
  class: 'w-[860px]',
  closeOnClickModal: false,
  confirmText: '保存配置',
  onBeforeClose() {
    if (submitting.value || !dirty.value || forceClose) {
      showLeaveConfirm.value = false;
      forceClose = false;
      return true;
    }
    showLeaveConfirm.value = true;
    return false;
  },
  async onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData() as {
      broker?: { code: string; name: string };
      focus?: Focus;
    };
    broker.value = data.broker ?? null;
    focus.value = data.focus ?? 'pool';
    detail.value = null;
    template.value = null;
    baseline.value = null;
    previewResult.value = null;
    formError.value = '';
    showLeaveConfirm.value = false;
    forceClose = false;
    form.poolCapPct = null;
    form.rows = [];
    if (!broker.value) return;
    loading.value = true;
    try {
      const [info, tpl] = await Promise.all([
        budgetInfo(broker.value.code),
        budgetDefaultTemplate(),
      ]);
      template.value = tpl;
      fill(info);
    } catch {
      window.message?.error('预算配置加载失败，请稍后重试');
    } finally {
      loading.value = false;
    }
  },
  title: '资金池配置',
});

/** 应用默认模板到草稿（不写库；建议金额 0，用户确认后自行填写） */
async function applyTemplate() {
  let tpl = template.value;
  if (!tpl) {
    try {
      tpl = await budgetDefaultTemplate();
      template.value = tpl;
    } catch {
      window.message?.error('默认模板加载失败');
      return;
    }
  }
  form.poolCapPct = tpl.poolCapPct === null ? null : Number(tpl.poolCapPct);
  form.rows = tpl.categories.map((c) =>
    mkRow(
      c.poolType,
      c.poolName,
      Number(c.amount),
      c.capPct === null ? null : Number(c.capPct),
      c.singleLimit === null ? null : Number(c.singleLimit),
      c.remark ?? '',
    ),
  );
  previewResult.value = null;
  formError.value = '';
  window.message?.info('已填入默认模板（建议金额为 0，请按券商资产填写）');
}

function addRow() {
  form.rows.push(mkRow());
  previewResult.value = null;
}

function removeRow(index: number) {
  form.rows.splice(index, 1);
  previewResult.value = null;
}

/** 构建 preview/save 共用入参；删除与改编码通过 removedPoolTypes 显式提交 */
function buildPayload(): BudgetSavePayload | null {
  formError.value = '';
  if (!broker.value) return null;
  const seen = new Set<string>();
  const categories: BudgetSaveCategory[] = [];
  for (const row of form.rows) {
    const poolType = normalizeType(row.poolType);
    if (!poolType) {
      formError.value = '类别编码不能为空';
      return null;
    }
    if (!row.poolName.trim()) {
      formError.value = `「${poolType}」类别名称不能为空`;
      return null;
    }
    if (row.amount === null || row.amount < 0) {
      formError.value = `「${poolType}」配置金额须 ≥ 0`;
      return null;
    }
    categories.push({
      amount: row.amount,
      capPct: row.capPct,
      poolName: row.poolName.trim(),
      poolType,
      remark: row.remark,
      singleLimit: row.singleLimit,
    });
    seen.add(poolType);
  }
  const removedPoolTypes = existingTypes.value.filter((t) => !seen.has(t));
  return {
    brokerCode: broker.value.code,
    categories,
    configToken: detail.value?.configToken,
    poolCapPct: form.poolCapPct,
    remark: undefined,
    removedPoolTypes,
  };
}

async function handlePreview() {
  const payload = buildPayload();
  if (!payload) return;
  previewing.value = true;
  try {
    previewResult.value = await budgetPreview(payload);
    if (previewResult.value.valid) {
      window.message?.success('预校验通过，可保存配置');
    } else {
      window.message?.warning('预校验未通过，请查看下方错误明细');
    }
  } catch {
    previewResult.value = null;
  } finally {
    previewing.value = false;
  }
}

function handleDiscard() {
  forceClose = true;
  showLeaveConfirm.value = false;
  modalApi.close();
}

function handleKeepEditing() {
  showLeaveConfirm.value = false;
}

async function handleSubmit() {
  const payload = buildPayload();
  if (!payload) return;
  if (assetIncomplete.value) {
    window.message?.error('资产资料不完整，请先补齐资产快照后再保存配置');
    return;
  }
  submitting.value = true;
  try {
    // 保存前用最新数据再次预校验（preview 通过不保证稍后保存成功）
    const check = await budgetPreview(payload);
    previewResult.value = check;
    if (!check.valid) {
      window.message?.error(check.errors[0]?.message ?? '配置校验未通过');
      return;
    }
    await budgetSave(payload);
    window.message?.success('券商资金池配置已保存，改数即生效');
    emit('reload');
    forceClose = true;
    modalApi.close();
  } catch {
    // 错误提示已由 http 层统一弹出（含 traceId）；保持弹窗打开
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BasicModal
    :close-on-click-modal="false"
    :title="`${broker?.name ?? ''} · 资金池配置`"
  >
    <div class="bcm">
      <!-- 券商上下文（锁定）与资产摘要 -->
      <div class="bcm__ctx">
        <div class="bcm__ctx-item">
          <span>券商（锁定）</span>
          <b>{{ broker?.name }}</b>
        </div>
        <div class="bcm__ctx-item">
          <span>旗下账户</span>
          <b>{{ detail?.accountCount ?? 0 }} 个</b>
        </div>
        <div class="bcm__ctx-item">
          <span>资产合计</span>
          <b>{{ formatThousand(totalAssets, 2) }} 元</b>
        </div>
        <div class="bcm__ctx-item">
          <span>卡片</span>
          <b>{{ detail?.bankBindingCount ?? 0 }} 张</b>
        </div>
        <div class="bcm__ctx-item">
          <span>快照状态</span>
          <b :class="assetIncomplete ? 'text-red-600' : ''">{{
            dataStatusText
          }}</b>
        </div>
        <Button size="small" type="primary" @click="applyTemplate">
          复制默认模板
        </Button>
      </div>

      <!-- 数据完整性 / 服务端提示 -->
      <div v-if="assetIncomplete" class="bcm__alert bcm__alert--danger">
        资产资料不完整（缺快照账户：{{
          (detail?.missingAccountCodes ?? []).join('、') || '—'
        }}），配置保存已禁用。请先在券商账户完成资产同步。
      </div>
      <div
        v-for="(w, i) in detail?.warnings ?? []"
        :key="`w-${i}`"
        class="bcm__alert"
      >
        {{ w }}
      </div>

      <!-- 池总额上限 -->
      <div class="bcm__cap">
        <label for="bcm-cap">池总额上限（券商资产合计占比 %）</label>
        <input
          id="bcm-cap"
          v-model.number="form.poolCapPct"
          class="bcm__inp bcm__inp--cap"
          max="100"
          min="0"
          placeholder="选填，空 = 不设上限（以资产合计为边界）"
          step="1"
          type="number"
        />
        <span class="bcm__cap-hint">
          上限金额 <b>{{ formatThousand(draftLimit, 2) }} 元</b> ·
          恒等式：资产合计 = 资金池 + 池外未配置
        </span>
      </div>

      <!-- 类别表（动态；V1 无启用开关；金额单位元） -->
      <div class="bcm__table">
        <div class="bcm__thead">
          <span>类别编码</span>
          <span>类别名称</span>
          <span class="r">配置金额（元）</span>
          <span class="r">占池上限 %</span>
          <span class="r">单笔上限（元）</span>
          <span class="r">备注</span>
          <span class="c">操作</span>
        </div>
        <div v-for="(row, index) in form.rows" :key="row.key" class="bcm__row">
          <input
            v-model.trim="row.poolType"
            class="bcm__inp"
            maxlength="20"
            placeholder="如 LONG"
          />
          <input
            v-model.trim="row.poolName"
            class="bcm__inp"
            maxlength="64"
            placeholder="如 长线池"
          />
          <input
            v-model.number="row.amount"
            class="bcm__inp r"
            min="0"
            placeholder="0.00"
            step="100"
            type="number"
          />
          <input
            v-model.number="row.capPct"
            class="bcm__inp r"
            max="100"
            min="0"
            placeholder="选填"
            step="1"
            type="number"
          />
          <input
            v-model.number="row.singleLimit"
            class="bcm__inp r"
            min="0"
            placeholder="选填，0=禁止"
            step="100"
            type="number"
          />
          <input
            v-model.trim="row.remark"
            class="bcm__inp"
            maxlength="500"
            placeholder="选填"
          />
          <button class="bcm__del" type="button" @click="removeRow(index)">
            删除
          </button>
        </div>
        <div v-if="form.rows.length === 0" class="bcm__empty">
          暂无类别：可「复制默认模板」或「新增类别」。保存时未提交的已有类别将按
          removedPoolTypes 明确删除。
        </div>
        <div class="bcm__tfoot">
          <span>合计（草稿，仅展示）</span>
          <b class="r">{{ formatThousand(draftAllocated, 2) }} 元</b>
          <span class="bcm__tfoot-hint">
            校验由服务端 preview 完成，不依赖前端浮点计算
          </span>
        </div>
      </div>

      <div class="bcm__actions">
        <Button size="small" @click="addRow">＋ 新增类别</Button>
        <Button :loading="previewing" size="small" @click="handlePreview">
          预校验
        </Button>
        <span class="bcm__actions-note">
          类别编码统一大写；改编码 = 删除旧类别 + 新增，保存时自动提交
          removedPoolTypes
        </span>
      </div>

      <!-- 预校验结果 -->
      <div v-if="formError" class="bcm__alert bcm__alert--danger">
        {{ formError }}
      </div>
      <div
        v-if="previewResult"
        :class="previewResult.valid ? 'bcm__preview--ok' : 'bcm__preview--bad'"
        class="bcm__preview"
      >
        <div class="bcm__preview-head">
          <b>{{ previewResult.valid ? '预校验通过' : '预校验未通过' }}</b>
          <span>
            Σ类别
            {{
              formatThousand(
                Number(previewResult.calculated.allocatedAmount),
                2,
              )
            }}
            元 · 池上限
            {{
              formatThousand(
                Number(previewResult.calculated.poolLimitAmount),
                2,
              )
            }}
            元 · 未配置
            {{
              formatThousand(
                Number(previewResult.calculated.unallocatedAmount),
                2,
              )
            }}
            元
          </span>
        </div>
        <div
          v-for="(err, i) in previewResult.errors"
          :key="`e-${i}`"
          class="bcm__preview-err"
        >
          [{{ err.errorCode }}] {{ err.message }}
        </div>
        <div
          v-for="(w, i) in previewResult.warnings"
          :key="`pw-${i}`"
          class="bcm__preview-warn"
        >
          {{ w }}
        </div>
      </div>

      <div class="bcm__note">
        校验规则：Σ类别额度 ≤ 券商资产合计；设了池总额上限时另要求 ≤ 资产 ×
        上限%； 每类额度 ≤ Σ类别额度 ×
        占池上限%。调整预算只改配置，不产生资金流水、
        不修改资产快照、不发起转账；跨券商资金调整走银证转账。
      </div>
      <div v-if="loading" class="bcm__loading">配置加载中…</div>
    </div>

    <template #footer>
      <div class="bcm-footer">
        <template v-if="showLeaveConfirm">
          <span class="bcm-footer__warn">有未保存的预算修改</span>
          <div class="bcm-footer__btns">
            <Button type="primary" @click="handleKeepEditing">继续编辑</Button>
            <Button danger @click="handleDiscard">放弃修改</Button>
          </div>
        </template>
        <template v-else>
          <span class="bcm-footer__note">
            {{
              dirty
                ? '配置已修改 · 权限码 acc:budgetAllocation:edit'
                : '未做修改 · 取消不写库'
            }}
          </span>
          <div class="bcm-footer__btns">
            <Button @click="modalApi.close()">取消</Button>
            <Button
              :disabled="assetIncomplete"
              :loading="submitting"
              type="primary"
              @click="handleSubmit"
            >
              保存配置
            </Button>
          </div>
        </template>
      </div>
    </template>
  </BasicModal>
</template>

<style scoped>
.bcm {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.bcm__ctx {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 9px 12px;
  background: hsl(var(--muted) / 45%);
  border-radius: 8px;
}

.bcm__ctx-item {
  display: flex;
  gap: 6px;
  align-items: baseline;
  min-width: 0;
}

.bcm__ctx-item span {
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
  white-space: nowrap;
}

.bcm__ctx-item b {
  font-size: var(--font-body);
  white-space: nowrap;
}

.bcm__ctx > button {
  margin-left: auto;
}

.bcm__alert {
  padding: 7px 10px;
  font-size: var(--font-small);
  line-height: 1.5;
  color: hsl(var(--foreground));
  background: hsl(var(--muted) / 45%);
  border: 1px solid hsl(var(--border));
  border-radius: 7px;
}

.bcm__alert--danger {
  color: hsl(0deg 72% 40%);
  background: hsl(0deg 72% 51% / 8%);
  border-color: hsl(0deg 72% 51% / 30%);
}

.bcm__cap {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  align-items: center;
}

.bcm__cap label {
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
  white-space: nowrap;
}

.bcm__inp--cap {
  flex: 0 0 220px;
  width: 220px;
}

.bcm__cap-hint {
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
  white-space: nowrap;
}

.bcm__cap-hint b {
  color: hsl(var(--foreground));
}

.bcm__table {
  overflow: hidden;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
}

.bcm__thead,
.bcm__row {
  display: grid;
  grid-template-columns:
    minmax(90px, 0.9fr) minmax(100px, 1fr) minmax(110px, 1fr)
    minmax(90px, 0.8fr) minmax(110px, 1fr) minmax(100px, 1fr) 52px;
  gap: 8px;
  align-items: center;
  padding: 0 10px;
}

.bcm__thead {
  height: 30px;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
  background: hsl(var(--muted) / 45%);
}

.bcm__row {
  min-height: 42px;
  box-shadow: 0 1px 0 0 hsl(var(--border) / 60%);
}

.bcm__inp {
  width: 100%;
  height: 26px;
  padding: 0 7px;
  font-size: var(--font-body);
  font-variant-numeric: tabular-nums;
  color: hsl(var(--foreground));
  outline: none;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border) / 70%);
  border-radius: 6px;
}

.bcm__inp:focus {
  border-color: hsl(var(--primary));
}

.bcm__inp::-webkit-inner-spin-button,
.bcm__inp::-webkit-outer-spin-button {
  margin: 0;
  appearance: none;
}

.bcm__del {
  height: 24px;
  padding: 0 8px;
  font-size: var(--font-small);
  color: hsl(0deg 72% 51%);
  cursor: pointer;
  background: transparent;
  border: 1px solid hsl(0deg 72% 51% / 35%);
  border-radius: 6px;
}

.bcm__del:hover {
  background: hsl(0deg 72% 51% / 10%);
}

.bcm__empty {
  padding: 14px 12px;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.bcm__tfoot {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 8px 10px;
  font-size: var(--font-small);
  background: hsl(var(--muted) / 30%);
}

.bcm__tfoot b {
  min-width: 120px;
}

.bcm__tfoot-hint {
  margin-left: auto;
  color: hsl(var(--muted-foreground));
}

.bcm__actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.bcm__actions-note {
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
  white-space: nowrap;
}

.bcm__preview {
  padding: 8px 10px;
  font-size: var(--font-small);
  border-radius: 7px;
}

.bcm__preview--ok {
  background: hsl(142deg 70% 45% / 8%);
  border: 1px solid hsl(142deg 70% 45% / 30%);
}

.bcm__preview--bad {
  background: hsl(0deg 72% 51% / 8%);
  border: 1px solid hsl(0deg 72% 51% / 30%);
}

.bcm__preview-head {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: baseline;
}

.bcm__preview-head span {
  color: hsl(var(--muted-foreground));
}

.bcm__preview-err {
  margin-top: 4px;
  color: hsl(0deg 72% 40%);
}

.bcm__preview-warn {
  margin-top: 4px;
  color: hsl(32deg 88% 38%);
}

.bcm__note {
  font-size: var(--font-small);
  line-height: 1.55;
  color: hsl(var(--muted-foreground));
}

.bcm__loading {
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.bcm-footer {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
}

.bcm-footer__note {
  font-size: var(--font-small);
  color: hsl(var(--muted-foreground));
}

.bcm-footer__warn {
  font-size: var(--font-small);
  font-weight: var(--font-weight-medium);
  color: hsl(32deg 88% 38%);
}

.bcm-footer__btns {
  display: inline-flex;
  gap: 8px;
  margin-left: auto;
}

.r {
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.c {
  text-align: center;
}
</style>
