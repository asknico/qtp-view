import type { RouteRecordRaw } from 'vue-router';

import { $t } from '#/locales';

const routes: RouteRecordRaw[] = [
  {
    meta: {
      order: 1,
      title: $t('page.acc.title'),
    },
    name: 'Acc',
    path: '/acc',
    redirect: '/acc/broker-accounts',
    children: [
      {
        name: 'BrokerAccounts',
        path: '/acc/broker-accounts',
        component: () => import('#/views/acc/broker-accounts/index.vue'),
        meta: {
          title: $t('page.acc.brokerAccounts'),
        },
      },
      {
        name: 'CashFlow',
        path: '/acc/cash-flow',
        component: () => import('#/views/acc/cash-flow/index.vue'),
        meta: {
          title: $t('page.acc.cashFlow'),
        },
      },
      {
        name: 'BankTransfer',
        path: '/acc/bank-transfer',
        component: () => import('#/views/acc/bank-transfer/index.vue'),
        meta: {
          title: $t('page.acc.bankTransfer'),
        },
      },
      {
        name: 'BudgetAllocation',
        path: '/acc/budget-allocation',
        component: () => import('#/views/acc/budget-allocation/index.vue'),
        meta: {
          title: $t('page.acc.budgetAllocation'),
        },
      },
      {
        name: 'BrokerManage',
        path: '/acc/broker-manage',
        component: () => import('#/views/acc/broker-manage/index.vue'),
        meta: {
          title: $t('page.acc.brokerManage'),
        },
      },
      {
        name: 'BankCard',
        path: '/acc/bank-card',
        component: () => import('#/views/acc/bank-card/index.vue'),
        meta: {
          title: $t('page.acc.bankCard'),
        },
      },
    ],
  },
];

export default routes;
