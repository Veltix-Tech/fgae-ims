import { describe, expect, it } from "vitest";
import { accounts } from "../mocks/identities";
import { mapFinanceAllowanceQueue } from "../services/contracts/finance-allowances-live";
import { mapFinanceQueueDto } from "../services/contracts/finance-dashboard";

const identity = accounts[0]!;

describe("live Finance contract mappers", () => {
  it("maps the supervisor queue without adding synthetic fields", () => {
    const queue = mapFinanceAllowanceQueue(
      [
        {
          id: "allowance-1",
          volunteerId: "volunteer-1",
          volunteerAssignmentId: "assignment-1",
          amount: 500,
          currency: "ETB",
          reason: "Transport allowance",
          status: "SUBMITTED",
          submittedAt: "2026-12-29T10:00:00.000Z",
          reviewedById: null,
          rejectionReason: null,
        },
      ],
      identity,
      "supervisor",
    );

    expect(queue.stage).toBe("supervisor");
    expect(queue.requests[0]).toMatchObject({
      id: "allowance-1",
      volunteerAssignmentId: "assignment-1",
      status: "SUBMITTED",
    });
  });

  it("uses neutral values when dashboard fields are absent", () => {
    const queue = mapFinanceQueueDto(
      [
        {
          id: "allowance-2",
          volunteerId: "volunteer-2",
          amount: 750,
          currency: "ETB",
          reason: "Field transport",
          status: "FORWARDED_TO_FINANCE",
        },
      ],
      true,
    );

    expect(queue[0]).toMatchObject({
      title: "—",
      projectName: "—",
      branchName: "—",
      submittedAt: "",
      href: null,
    });
    expect(queue[0]).not.toHaveProperty("version");
  });
});
