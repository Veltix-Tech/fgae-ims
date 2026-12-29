import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // The build mode selects one adapter at compile time. Live bundles cannot import fixtures.
  resolve: {
    alias: {
      "@staff-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/staff.ts"
            : "./src/services/adapters/live-staff.ts",
          import.meta.url,
        ),
      ),
      "@volunteer-extras-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/volunteer-extras.ts"
            : "./src/services/adapters/live-volunteer-extras.ts",
          import.meta.url,
        ),
      ),
      "@finance-dashboard-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/finance-dashboard.ts"
            : "./src/services/adapters/live-finance-dashboard.ts",
          import.meta.url,
        ),
      ),
      "@attendance-ops-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/attendance-ops.ts"
            : "./src/services/adapters/live-attendance-ops.ts",
          import.meta.url,
        ),
      ),
      "@evaluations-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/evaluations.ts"
            : "./src/services/adapters/live-evaluations.ts",
          import.meta.url,
        ),
      ),
      "@task-workflow-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/task-workflow.ts"
            : "./src/services/adapters/live-task-workflow.ts",
          import.meta.url,
        ),
      ),
      "@tasks-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/tasks.ts"
            : "./src/services/adapters/live-tasks.ts",
          import.meta.url,
        ),
      ),
      "@organizations-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/organizations.ts"
            : "./src/services/adapters/live-organizations.ts",
          import.meta.url,
        ),
      ),
      "@settings-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/settings.ts"
            : "./src/services/adapters/live-settings.ts",
          import.meta.url,
        ),
      ),
      "@audit-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/audit.ts"
            : "./src/services/adapters/live-audit.ts",
          import.meta.url,
        ),
      ),
      "@notifications-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/notifications.ts"
            : "./src/services/adapters/live-notifications.ts",
          import.meta.url,
        ),
      ),
      "@reports-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/reports.ts"
            : "./src/services/adapters/live-reports.ts",
          import.meta.url,
        ),
      ),
      "@payments-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/payments.ts"
            : "./src/services/adapters/live-payments.ts",
          import.meta.url,
        ),
      ),
      "@payouts-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/payouts.ts"
            : "./src/services/adapters/live-payouts.ts",
          import.meta.url,
        ),
      ),
      "@allowances-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/allowances.ts"
            : "./src/services/adapters/live-allowances.ts",
          import.meta.url,
        ),
      ),
      "@budgets-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/budgets.ts"
            : "./src/services/adapters/live-budgets.ts",
          import.meta.url,
        ),
      ),
      "@membership-reviews-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/membership-reviews.ts"
            : "./src/services/adapters/live-membership-reviews.ts",
          import.meta.url,
        ),
      ),
      "@membership-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/membership.ts"
            : "./src/services/adapters/live-membership.ts",
          import.meta.url,
        ),
      ),
      "@personnel-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/personnel.ts"
            : "./src/services/adapters/live-personnel.ts",
          import.meta.url,
        ),
      ),
      "@attendance-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/attendance.ts"
            : "./src/services/adapters/live-attendance.ts",
          import.meta.url,
        ),
      ),
      "@assignments-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/assignments.ts"
            : "./src/services/adapters/live-assignments.ts",
          import.meta.url,
        ),
      ),
      "@activities-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/activities.ts"
            : "./src/services/adapters/live-activities.ts",
          import.meta.url,
        ),
      ),
      "@projects-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/projects.ts"
            : "./src/services/adapters/live-projects.ts",
          import.meta.url,
        ),
      ),
      "@volunteers-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/volunteers.ts"
            : "./src/services/adapters/live-volunteers.ts",
          import.meta.url,
        ),
      ),
      "@review-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/review.ts"
            : "./src/services/adapters/live-review.ts",
          import.meta.url,
        ),
      ),
      "@facilities-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/facilities.ts"
            : "./src/services/adapters/live-facilities.ts",
          import.meta.url,
        ),
      ),
      "@branches-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/branches.ts"
            : "./src/services/adapters/live-branches.ts",
          import.meta.url,
        ),
      ),
      "@areas-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/areas.ts"
            : "./src/services/adapters/live-areas.ts",
          import.meta.url,
        ),
      ),
      "@user-access-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/user-access.ts"
            : "./src/services/adapters/live-user-access.ts",
          import.meta.url,
        ),
      ),
      "@portfolio-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/portfolio.ts"
            : "./src/services/adapters/live-portfolio.ts",
          import.meta.url,
        ),
      ),
      "@participant-overview-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/participant-overview.ts"
            : "./src/services/adapters/live-participant-overview.ts",
          import.meta.url,
        ),
      ),
      "@manager-overview-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/manager-overview.ts"
            : "./src/services/adapters/live-manager-overview.ts",
          import.meta.url,
        ),
      ),
      "@hr-overview-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/hr-overview.ts"
            : "./src/services/adapters/live-hr-overview.ts",
          import.meta.url,
        ),
      ),
      "@hr-dashboard-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/hr-dashboard.ts"
            : "./src/services/adapters/live-hr-dashboard.ts",
          import.meta.url,
        ),
      ),
      "@overview-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/overview.ts"
            : "./src/services/adapters/live-overview.ts",
          import.meta.url,
        ),
      ),
      "@account-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/account.ts"
            : "./src/services/adapters/live-account.ts",
          import.meta.url,
        ),
      ),
      "@correction-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/corrections.ts"
            : "./src/services/adapters/live-corrections.ts",
          import.meta.url,
        ),
      ),
      "@application-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/application.ts"
            : "./src/services/adapters/live-application.ts",
          import.meta.url,
        ),
      ),
      "@auth-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/auth.ts"
            : "./src/services/adapters/live-auth.ts",
          import.meta.url,
        ),
      ),
      "@recovery-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/recovery.ts"
            : "./src/services/adapters/live-recovery.ts",
          import.meta.url,
        ),
      ),
      "@reset-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/reset-password.ts"
            : "./src/services/adapters/live-reset-password.ts",
          import.meta.url,
        ),
      ),
      "@first-login-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/first-login.ts"
            : "./src/services/adapters/live-first-login.ts",
          import.meta.url,
        ),
      ),
      "@registration-adapter": fileURLToPath(
        new URL(
          mode === "mock" || mode === "test"
            ? "./src/mocks/registration.ts"
            : "./src/services/adapters/live-registration.ts",
          import.meta.url,
        ),
      ),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    restoreMocks: true,
  },
}));
