<script setup lang="ts">
import type { FormInstance } from 'antdv-next';
import type { Rule } from 'antdv-next/dist/form/types';

import type {
  BankCard,
  BankCardBindSave,
  BankCardBrokerOption,
} from '#/api/acc/bank-card/model';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { Form, FormItem, RadioGroup, Select } from 'antdv-next';

import { bankCardBind, bankCardBrokerOptions } from '#/api/acc/bank-card';

import { DEFAULT_OPTIONS, USE_OPTIONS } from './data';

const emit = defineEmits<{ reload: [] }>();

/** 绑定目标卡（列表行传入） */
const card = ref<BankCard>();

const title = computed(() => '绑定券商');
const subTitle = computed(() =>
  card.value
    ? `为「${card.value.cardAlias}（${card.value.bankCardNo}）」添加券商绑定；每家券商有且仅有一张默认卡`
    : '',
);

interface FormData {
  brokerCode?: string;
  useType?: 'BOTH' | 'IN' | 'OUT';
  isDefault?: 0 | 1;
}

const defaultValues: FormData = {
  brokerCode: undefined,
  useType: 'BOTH',
  isDefault: 0,
};

const formData = ref<FormData>({ ...defaultValues });

/** 未绑定券商选项（已绑定过滤；券商停用置灰并标注） */
const brokerOptions = ref<
  { disabled?: boolean; label: string; value: string }[]
>([]);

type AntdFormRules<T> = Partial<Record<keyof T, Rule[]>> & {
  [key: string]: Rule[];
};

const formRules: AntdFormRules<FormData> = {
  brokerCode: [{ required: true, message: '请选择券商' }],
};

const formInstance = ref<FormInstance>();

const [BasicModal, modalApi] = useVbenModal({
  class: 'w-[460px]',
  fullscreenButton: false,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { card: target } = modalApi.getData() as { card?: BankCard };
    card.value = target;
    // 仅列出未与该卡绑定的券商；变更归属可先解绑再重绑
    const options: BankCardBrokerOption[] = await bankCardBrokerOptions(
      target?.id,
    );
    brokerOptions.value = options
      .filter((o) => !o.bound)
      .map((o) => ({
        disabled: o.brokerStatus !== 'ACTIVE',
        label:
          o.brokerName + (o.brokerStatus === 'ACTIVE' ? '' : '（券商停用）'),
        value: o.brokerCode,
      }));
    formData.value = { ...defaultValues };
    formInstance.value?.clearValidate();

    modalApi.modalLoading(false);
  },
});

async function handleConfirm() {
  try {
    modalApi.lock(true);
    await formInstance.value?.validate();
    const data: BankCardBindSave = {
      bankAccountId: card.value?.id as number,
      brokerCode: formData.value.brokerCode as string,
      useType: formData.value.useType,
      isDefault: formData.value.isDefault,
    };
    await bankCardBind(data);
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
  brokerOptions.value = [];
  card.value = undefined;
  formInstance.value?.resetFields();
}
</script>

<template>
  <BasicModal :title="title" :description="subTitle">
    <Form layout="vertical" ref="formInstance" :model="formData">
      <FormItem
        label="券商"
        name="brokerCode"
        :rules="formRules.brokerCode"
        extra="仅列出未与该卡绑定的券商；变更归属可先解绑再重绑"
      >
        <Select
          v-model:value="formData.brokerCode"
          :options="brokerOptions"
          option-filter-prop="label"
          placeholder="请选择券商，可输入名称模糊搜索"
          show-search
        />
      </FormItem>
      <div class="flex items-start gap-6">
        <FormItem class="mb-4!" label="卡用途" name="useType">
          <RadioGroup
            v-model:value="formData.useType"
            button-style="solid"
            class="whitespace-nowrap!"
            option-type="button"
            :options="USE_OPTIONS"
          />
        </FormItem>
        <FormItem
          class="mb-4!"
          extra="设为默认自动替换该券商原默认卡"
          label="设为默认卡"
          name="isDefault"
        >
          <RadioGroup
            v-model:value="formData.isDefault"
            button-style="solid"
            option-type="button"
            :options="DEFAULT_OPTIONS"
          />
        </FormItem>
      </div>

      <!-- 体系说明 -->
      <div
        class="mt-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs leading-relaxed text-gray-600 dark:border-blue-900 dark:bg-blue-950 dark:text-gray-400"
      >
        💡
        绑定后该券商即可在「银证转账」中选择此卡作为出入金通道；<b>绑定日期</b>悬停列表绑定行可查看。
      </div>
    </Form>
  </BasicModal>
</template>
