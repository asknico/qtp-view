<script setup lang="ts">
import type { FormInstance } from 'antdv-next';
import type { Rule } from 'antdv-next/dist/form/types';

import type { BankCard, BankCardSave } from '#/api/acc/bank-card/model';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { cloneDeep } from '@vben/utils';

import {
  Button,
  Divider,
  Form,
  FormItem,
  Input,
  RadioGroup,
  Select,
} from 'antdv-next';

import {
  bankCardAdd,
  bankCardCheckAliasUnique,
  bankCardInfo,
  bankCardUpdate,
} from '#/api/acc/bank-card';
import { useBeforeCloseDiff } from '#/utils/popup';

import {
  CARD_STATUS_OPTIONS,
  CARD_TYPE_OPTIONS,
  getBankDictOptions,
} from './data';

const emit = defineEmits<{ reload: [] }>();

const isUpdate = ref(false);
const title = computed(() => (isUpdate.value ? '编辑银行卡' : '新增银行卡'));
/** 设计稿 80_2.7-A 弹窗副标题：新增/编辑文案口径 */
const subTitle = computed(() =>
  isUpdate.value
    ? `${formData.value.cardAlias ?? ''}（${maskedCardNo.value}）— 保存后立即生效；绑定关系在列表中维护`
    : '银行卡为个人资产档案，保存后再绑定到券商；即可在「银证转账」中作为出入金通道',
);

/**
 * 表单数据类型（字段口径对齐 t_acc_bank_account 2.7 列）
 */
interface FormData {
  id?: number;
  cardAlias?: string;
  bankName?: string;
  cardNo?: string;
  holderName?: string;
  cardType?: string;
  cardStatus?: string;
  remark?: string;
}

const defaultValues: FormData = {
  id: undefined,
  cardAlias: '',
  bankName: '',
  cardNo: '',
  holderName: '',
  cardType: 'DEBIT',
  cardStatus: 'OK',
  remark: '',
};

const formData = ref<FormData>({ ...defaultValues });

/** 编辑态旧卡号脱敏值（卡号留空 = 不修改） */
const maskedCardNo = ref('');

/** 打开弹窗时的初始快照（新建=默认值；编辑=记录原值），供【重置】恢复 */
const initialSnapshot = ref<FormData>({ ...defaultValues });

type AntdFormRules<T> = Partial<Record<keyof T, Rule[]>> & {
  [key: string]: Rule[];
};

const formRules = ref<AntdFormRules<FormData>>({
  cardAlias: [
    { required: true, message: '请输入卡别名' },
    {
      // 别名全局唯一：失焦查库校验，重复则字段下方提示（提交时后端兜底）
      trigger: 'blur',
      validator: async (_rule: unknown, value: string) => {
        const alias = (value ?? '').trim();
        if (!alias) {
          return;
        }
        const available = await bankCardCheckAliasUnique(
          alias,
          isUpdate.value ? formData.value.id : undefined,
        );
        if (!available) {
          throw new Error(`卡别名已存在，须全局唯一，请更换`);
        }
      },
    },
  ],
  bankName: [{ required: true, message: '请选择开户银行' }],
  cardNo: [
    {
      validator: async (_rule: unknown, value: string) => {
        if (!isUpdate.value && !(value ?? '').trim()) {
          throw new Error('新增银行卡时卡号不能为空');
        }
        const no = (value ?? '').replaceAll(/\s+/g, '');
        if (no && !/^\d{13,19}$/.test(no)) {
          throw new Error('卡号须为 13–19 位数字');
        }
      },
    },
  ],
  holderName: [{ required: true, message: '请输入户主' }],
});

const formInstance = ref<FormInstance>();

function customFormValueGetter() {
  return JSON.stringify(formData.value);
}

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: customFormValueGetter,
    currentGetter: customFormValueGetter,
  },
);

const [BasicModal, modalApi] = useVbenModal({
  class: 'w-[600px]',
  fullscreenButton: false,
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { id } = modalApi.getData() as { id?: number | string };
    isUpdate.value = !!id;
    if (isUpdate.value && id) {
      const record: BankCard = await bankCardInfo(id);
      maskedCardNo.value = record.bankCardNo ?? '';
      formData.value = {
        id: record.id,
        cardAlias: record.cardAlias,
        bankName: record.bankName,
        cardNo: '',
        holderName: record.holderName ?? '',
        cardType: record.cardType,
        cardStatus: record.cardStatus,
        remark: record.remark ?? '',
      };
    } else {
      maskedCardNo.value = '';
      formData.value = { ...defaultValues };
    }
    initialSnapshot.value = cloneDeep(formData.value);
    await markInitialized();

    modalApi.modalLoading(false);
  },
});

/** 重置：恢复到打开弹窗时的初始值，清空校验提示 */
function handleReset() {
  formData.value = cloneDeep(initialSnapshot.value);
  formInstance.value?.clearValidate();
  markInitialized();
}

async function handleConfirm() {
  try {
    modalApi.lock(true);
    await formInstance.value?.validate();
    const data = cloneDeep(formData.value) as BankCardSave;
    data.cardNo = (data.cardNo ?? '').replaceAll(/\s+/g, '');
    await (isUpdate.value ? bankCardUpdate(data) : bankCardAdd(data));
    resetInitialized();
    emit('reload');
    modalApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}

async function handleClosed() {
  formData.value = { ...defaultValues };
  formInstance.value?.resetFields();
  resetInitialized();
}
</script>

<template>
  <BasicModal :title="title" :description="subTitle">
    <Form layout="vertical" ref="formInstance" :model="formData">
      <Divider plain class="mb-3! mt-0!" title-placement="left">
        基础信息<span class="ml-2 text-xs text-gray-400">卡号保存后脱敏展示，仅显示尾 4 位</span>
      </Divider>
      <div class="grid grid-cols-1 gap-x-4 lg:grid-cols-2">
        <FormItem
          label="卡别名"
          name="cardAlias"
          :rules="formRules.cardAlias"
          extra="全局唯一，不可与已有卡别名重复；同银行多张卡建议用 A/B/C 区分"
        >
          <Input
            v-model:value="formData.cardAlias"
            :maxlength="64"
            placeholder="如 招行卡A"
          />
        </FormItem>
        <FormItem label="开户银行" name="bankName" :rules="formRules.bankName">
          <Select
            v-model:value="formData.bankName"
            :options="getBankDictOptions()"
            option-filter-prop="label"
            placeholder="请选择银行，可输入名称模糊搜索"
            show-search
          />
        </FormItem>
        <FormItem
          label="卡号"
          name="cardNo"
          :rules="formRules.cardNo"
          :extra="
            isUpdate && maskedCardNo
              ? `脱敏：${maskedCardNo}（留空则不修改卡号）`
              : '仅支持本人借记卡；保存后脱敏展示'
          "
        >
          <Input
            v-model:value="formData.cardNo"
            :maxlength="19"
            :placeholder="isUpdate ? '' : '13–19 位借记卡号'"
          />
        </FormItem>
        <FormItem
          label="户主"
          name="holderName"
          :rules="formRules.holderName"
          extra="须与券商账户实名一致；列表中脱敏展示"
        >
          <Input
            v-model:value="formData.holderName"
            :maxlength="32"
            placeholder="开户人姓名"
          />
        </FormItem>
        <FormItem label="卡类型" name="cardType">
          <RadioGroup
            v-model:value="formData.cardType"
            button-style="solid"
            option-type="button"
            :options="CARD_TYPE_OPTIONS"
          />
        </FormItem>
        <FormItem
          label="状态"
          name="cardStatus"
          extra="停用后该卡全部绑定退出出入金通道"
        >
          <RadioGroup
            v-model:value="formData.cardStatus"
            button-style="solid"
            option-type="button"
            :options="CARD_STATUS_OPTIONS"
          />
        </FormItem>
        <FormItem label="备注" name="remark" class="lg:col-span-2">
          <Input
            v-model:value="formData.remark"
            :maxlength="100"
            placeholder="选填，如 招行工资卡 / 收租卡"
          />
        </FormItem>
      </div>

      <!-- 体系说明：一张卡可绑定多个券商，绑定关系在列表中维护 -->
      <div
        class="mt-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs leading-relaxed text-gray-600 dark:border-blue-900 dark:bg-blue-950 dark:text-gray-400"
      >
        💡 一张银行卡可<b>绑定多个券商</b>：保存后在列表行内「＋
        绑定券商」新增绑定，行内可「解绑 /
        设置默认」。<b>默认卡</b>每家券商有且仅有一张，为入金优先通道；出入金（银证转账）按券商取绑定卡。资金池为<b>券商级一对一</b>，在「预算分配」中配置。
      </div>
    </Form>
    <template #prepend-footer>
      <Button class="mr-auto" @click="handleReset">重 置</Button>
    </template>
  </BasicModal>
</template>
