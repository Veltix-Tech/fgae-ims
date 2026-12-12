import {
  getRegistrationPaymentById,
  getRegistrationPaymentDashboard,
  listRegistrationPayments,
} from "./payment.repository.js";

import type { PaymentListQuery } from "./payment.validation.js";

export const createPaymentService = () => {
  const listPayments = (userId: string, query: PaymentListQuery) =>
    listRegistrationPayments(userId, query);

  const getPayment = (userId: string, paymentId: string) =>
    getRegistrationPaymentById(userId, paymentId);

  const getPaymentDashboard = async (userId: string) => {
    const groups = await getRegistrationPaymentDashboard(userId);

    const statuses = [
      "PENDING",
      "PROCESSING",
      "VERIFIED",
      "FAILED",
      "EXPIRED",
      "UNKNOWN",
    ] as const;

    const currencies = new Map<
      string,
      {
        currency: string;
        totalPayments: number;
        verifiedAmount: number;
        statusCounts: Record<(typeof statuses)[number], number>;
      }
    >();

    for (const group of groups) {
      let summary = currencies.get(group.currency);

      if (!summary) {
        summary = {
          currency: group.currency,
          totalPayments: 0,
          verifiedAmount: 0,
          statusCounts: {
            PENDING: 0,
            PROCESSING: 0,
            VERIFIED: 0,
            FAILED: 0,
            EXPIRED: 0,
            UNKNOWN: 0,
          },
        };

        currencies.set(group.currency, summary);
      }

      summary.totalPayments += group.count;
      summary.statusCounts[group.status] += group.count;

      if (group.status === "VERIFIED") {
        summary.verifiedAmount += group.amount;
      }
    }

    return {
      totalPayments: groups.reduce((total, group) => total + group.count, 0),
      currencies: [...currencies.values()].sort((a, b) =>
        a.currency.localeCompare(b.currency),
      ),
    };
  };

  return {
    listPayments,
    getPayment,
    getPaymentDashboard,
  };
};

export type PaymentService = ReturnType<typeof createPaymentService>;
