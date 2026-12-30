import "./styles/projects.css";
import "./styles/tasks.css";
import "./styles/date-picker.css";
import "./styles/activities.css";
import "./styles/assignments.css";
import "./styles/attendance.css";
import "./styles/personnel.css";
import "./styles/membership.css";
import "./styles/finance.css";
import "./styles/volunteers.css";
import "./styles/review.css";
import "./styles/areas.css";
import "./styles/user-access.css";
import { portfolioKinds, portfolioPath } from "./services/contracts/portfolio";
import "./styles/portfolio.css";
import { participantKinds } from "./services/contracts/participant-overview";
import "./styles/participants.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/noto-sans/wght.css";
import "@fontsource-variable/noto-serif-ethiopic/wght.css";
import { App } from "./app/App";
import { LocaleProvider } from "./i18n/locale";
import { installActionLinkRipple } from "./lib/action-link-ripple";
import "./styles/global.css";
import "./styles/motion.css";
import "./styles/scrolling.css";
import "./styles/registration.css";
import "./styles/application.css";
import "./styles/corrections.css";
import "./styles/account.css";
import "./styles/workspace.css";
import "./styles/hr.css";
import "./styles/managers.css";
import { managerKinds } from "./services/contracts/manager-overview";

// Only reviewed/current pages are routed; future destinations have no placeholder UI.
const managerPage = managerKinds.find(
  (kind) => window.location.pathname === `/workspaces/${kind}`,
);
const participantPage = participantKinds.find(
  (kind) => window.location.pathname === `/workspaces/${kind}`,
);
const portfolioPage = portfolioKinds.find(
  (kind) => window.location.pathname === portfolioPath(kind),
);
const accessRoute = /^\/users\/([^/]+)(\/edit)?$/.exec(
  window.location.pathname,
);
let accessId: string | undefined;
if (accessRoute && accessRoute[1] !== "new") {
  try {
    accessId = decodeURIComponent(accessRoute[1]!);
  } catch {
    accessId = "invalid-path";
  }
}
const accessPage = accessRoute
  ? accessRoute[1] === "new"
    ? "access-create"
    : accessRoute[2]
      ? "access-edit"
      : "access-detail"
  : undefined;
const areaRoute = /^\/areas(?:\/([^/]+))?(\/edit)?$/.exec(
  window.location.pathname,
);
let areaId: string | undefined;
if (areaRoute?.[1] && areaRoute[1] !== "new") {
  try {
    areaId = decodeURIComponent(areaRoute[1]);
  } catch {
    areaId = "invalid-path";
  }
}
const areaPage = areaRoute
  ? !areaRoute[1]
    ? "areas-list"
    : areaRoute[1] === "new"
      ? "areas-create"
      : areaRoute[2]
        ? "areas-edit"
        : "areas-detail"
  : undefined;
const branchRoute = /^\/branches\/([^/]+)(\/edit)?$/.exec(
  window.location.pathname,
);
let branchId: string | undefined;
if (branchRoute && branchRoute[1] !== "new") {
  try {
    branchId = decodeURIComponent(branchRoute[1]!);
  } catch {
    branchId = "invalid-path";
  }
}
const branchPage =
  window.location.pathname === "/branches"
    ? "branches-list"
    : window.location.pathname === "/branches/new"
      ? "branches-create"
      : branchRoute && branchId
        ? branchRoute[2]
          ? "branches-edit"
          : "branches-detail"
        : undefined;
const facilityRoute = /^\/facilities\/([^/]+)(\/edit)?$/.exec(
  window.location.pathname,
);
let facilityId: string | undefined;
if (facilityRoute && facilityRoute[1] !== "new") {
  try {
    facilityId = decodeURIComponent(facilityRoute[1]!);
  } catch {
    facilityId = "invalid-path";
  }
}
const facilityPage =
  window.location.pathname === "/facilities"
    ? "facilities-list"
    : window.location.pathname === "/facilities/new"
      ? "facilities-create"
      : facilityRoute && facilityId
        ? facilityRoute[2]
          ? "facilities-edit"
          : "facilities-detail"
        : undefined;
const reviewRoute = /^\/applications(?:\/([^/]+))?$/.exec(
  window.location.pathname,
);
let reviewId: string | undefined;
if (reviewRoute?.[1]) {
  try {
    reviewId = decodeURIComponent(reviewRoute[1]);
  } catch {
    reviewId = "invalid-path";
  }
}
const reviewPage =
  window.location.pathname === "/volunteers/register"
    ? "staff-register"
    : reviewRoute
      ? "review-applications"
      : undefined;
const volunteerRoute = /^\/volunteers(?:\/([^/]+))?(\/edit)?$/.exec(
  window.location.pathname,
);
let volunteerId: string | undefined;
if (volunteerRoute?.[1] && volunteerRoute[1] !== "register") {
  try {
    volunteerId = decodeURIComponent(volunteerRoute[1]);
  } catch {
    volunteerId = "invalid-path";
  }
}
const volunteerPage =
  volunteerRoute && volunteerRoute[1] !== "register"
    ? volunteerRoute[2]
      ? "volunteer-edit"
      : volunteerId
        ? "volunteer-detail"
        : "volunteers-list"
    : undefined;
const projectRoute = /^\/projects(?:\/([^/]+))?(\/edit)?$/.exec(
  window.location.pathname,
);
let projectId: string | undefined;
if (projectRoute?.[1] && projectRoute[1] !== "new") {
  try {
    projectId = decodeURIComponent(projectRoute[1]);
  } catch {
    projectId = "invalid-path";
  }
}
const projectPage = projectRoute
  ? projectRoute[1] === "new" && !projectRoute[2]
    ? "projects-create"
    : projectId
      ? projectRoute[2]
        ? "projects-edit"
        : "projects-detail"
      : "projects-list"
  : undefined;
const activityRoute = /^\/activities(?:\/([^/]+))?(?:\/(edit|allocate))?$/.exec(
  window.location.pathname,
);
let activityId: string | undefined;
if (activityRoute?.[1] && activityRoute[1] !== "new") {
  try {
    activityId = decodeURIComponent(activityRoute[1]);
  } catch {
    activityId = "invalid-path";
  }
}
const activityPage = activityRoute
  ? activityRoute[1] === "new" && !activityRoute[2]
    ? "activities-create"
    : activityId
      ? activityRoute[2] === "edit"
        ? "activities-edit"
        : activityRoute[2] === "allocate"
          ? "activities-allocate"
          : "activities-detail"
      : activityRoute[2]
        ? undefined
        : "activities-list"
  : undefined;
const branchProgressPage =
  window.location.pathname === "/branch-progress"
    ? "branch-progress"
    : undefined;
const assignmentRoute = /^\/assignments(?:\/([^/]+))?(\/edit)?$/.exec(
  window.location.pathname,
);
let assignmentId: string | undefined;
if (assignmentRoute?.[1] && assignmentRoute[1] !== "new") {
  try {
    assignmentId = decodeURIComponent(assignmentRoute[1]);
  } catch {
    assignmentId = "invalid-path";
  }
}
const assignmentPage = assignmentRoute
  ? assignmentRoute[1] === "new" && !assignmentRoute[2]
    ? "assignments-create"
    : assignmentId
      ? assignmentRoute[2]
        ? "assignments-edit"
        : "assignments-detail"
      : assignmentRoute[2]
        ? undefined
        : "assignments-list"
  : undefined;
const attendanceReviewPage =
  window.location.pathname === "/attendance/review"
    ? "attendance-review"
    : undefined;
const attendanceRoute = attendanceReviewPage
  ? null
  : /^\/attendance(?:\/([^/]+))?(\/edit)?$/.exec(window.location.pathname);
let attendanceId: string | undefined;
if (attendanceRoute?.[1] && attendanceRoute[1] !== "new") {
  try {
    attendanceId = decodeURIComponent(attendanceRoute[1]);
  } catch {
    attendanceId = "invalid-path";
  }
}
const attendancePage = attendanceRoute
  ? attendanceRoute[1] === "new" && !attendanceRoute[2]
    ? "attendance-create"
    : attendanceId
      ? attendanceRoute[2]
        ? "attendance-edit"
        : "attendance-detail"
      : attendanceRoute[2]
        ? undefined
        : "attendance-list"
  : undefined;
const personnelRoute = /^\/personnel(?:\/([^/]+))?(\/edit)?$/.exec(
  window.location.pathname,
);
let personnelId: string | undefined;
if (personnelRoute?.[1] && personnelRoute[1] !== "organization") {
  try {
    personnelId = decodeURIComponent(personnelRoute[1]);
  } catch {
    personnelId = "invalid-path";
  }
}
const personnelPage = personnelRoute
  ? personnelRoute[1] === "organization"
    ? personnelRoute[2]
      ? undefined
      : "personnel-org"
    : personnelRoute[1] === "new"
      ? "personnel-create"
      : personnelId
        ? personnelRoute[2]
          ? "personnel-edit"
          : "personnel-detail"
        : personnelRoute[2]
          ? undefined
          : "personnel-list"
  : undefined;
const membershipAppRoute =
  /^\/membership\/applications\/([^/]+)(\/edit)?$/.exec(
    window.location.pathname,
  );
let membershipAppId: string | undefined;
if (membershipAppRoute?.[1]) {
  try {
    membershipAppId = decodeURIComponent(membershipAppRoute[1]);
  } catch {
    membershipAppId = "invalid-path";
  }
}
const membershipPage =
  window.location.pathname === "/membership"
    ? "membership-overview"
    : window.location.pathname === "/membership/apply"
      ? "membership-apply"
      : window.location.pathname === "/membership/renew"
        ? "membership-renew"
        : membershipAppRoute && membershipAppId
          ? membershipAppRoute[2]
            ? "membership-edit"
            : "membership-detail"
          : undefined;
const memReviewRoute = /^\/membership-reviews(?:\/([^/]+))?$/.exec(
  window.location.pathname,
);
let memReviewId: string | undefined;
if (memReviewRoute?.[1]) {
  try {
    memReviewId = decodeURIComponent(memReviewRoute[1]);
  } catch {
    memReviewId = "invalid-path";
  }
}
const memReviewPage = memReviewRoute
  ? memReviewId
    ? "memreview-detail"
    : "memreview-list"
  : undefined;
const budgetsRoute = /^\/budgets(?:\/([^/]+))?(\/edit)?$/.exec(
  window.location.pathname,
);
let budgetId: string | undefined;
if (budgetsRoute?.[1] && budgetsRoute[1] !== "new") {
  try {
    budgetId = decodeURIComponent(budgetsRoute[1]);
  } catch {
    budgetId = "invalid-path";
  }
}
const budgetsPage = budgetsRoute
  ? budgetsRoute[1] === "new" && !budgetsRoute[2]
    ? "budgets-create"
    : budgetId
      ? budgetsRoute[2]
        ? "budgets-edit"
        : "budgets-detail"
      : budgetsRoute[2]
        ? undefined
        : "budgets-list"
  : undefined;
const myAllowancesPage =
  window.location.pathname === "/allowances/my" ? "my-allowances" : undefined;
const projectRequestsPage =
  window.location.pathname === "/volunteer-project-requests"
    ? "project-requests"
    : undefined;
const volunteerProfilesPage =
  window.location.pathname === "/volunteer-profiles"
    ? "volunteer-profiles"
    : undefined;
const volunteerPaymentsPage =
  window.location.pathname === "/my-payments" ? "my-payments" : undefined;
const allowancesRoute = /^\/allowances(?:\/([^/]+))?(\/edit)?$/.exec(
  window.location.pathname,
);
let allowanceId: string | undefined;
if (
  allowancesRoute?.[1] &&
  allowancesRoute[1] !== "new" &&
  allowancesRoute[1] !== "my"
) {
  try {
    allowanceId = decodeURIComponent(allowancesRoute[1]);
  } catch {
    allowanceId = "invalid-path";
  }
}
const allowancesPage =
  !myAllowancesPage && allowancesRoute
    ? allowancesRoute[1] === "new" && !allowancesRoute[2]
      ? "allowances-create"
      : allowanceId
        ? allowancesRoute[2]
          ? "allowances-edit"
          : "allowances-detail"
        : allowancesRoute[2]
          ? undefined
          : "allowances-list"
    : undefined;
const payoutsRoute = /^\/payouts(?:\/([^/]+))?$/.exec(window.location.pathname);
let payoutId: string | undefined;
if (payoutsRoute?.[1]) {
  try {
    payoutId = decodeURIComponent(payoutsRoute[1]);
  } catch {
    payoutId = "invalid-path";
  }
}
const payoutsPage = payoutsRoute
  ? payoutId
    ? "payouts-detail"
    : "payouts-list"
  : undefined;
const paymentsRoute = /^\/payments(?:\/([^/]+))?$/.exec(
  window.location.pathname,
);
let paymentId: string | undefined;
if (
  paymentsRoute?.[1] &&
  paymentsRoute[1] !== "new" &&
  paymentsRoute[1] !== "return"
) {
  try {
    paymentId = decodeURIComponent(paymentsRoute[1]);
  } catch {
    paymentId = "invalid-path";
  }
}
const paymentsPage = paymentsRoute
  ? paymentsRoute[1] === "new"
    ? "payments-create"
    : paymentsRoute[1] === "return"
      ? "payments-return"
      : paymentId
        ? "payments-detail"
        : "payments-list"
  : undefined;
const reportsPage =
  window.location.pathname === "/reports" ? "reports" : undefined;
const notificationsPage =
  window.location.pathname === "/notifications" ? "notifications" : undefined;
const auditPage = window.location.pathname === "/audit" ? "audit" : undefined;
const projectTasksRoute = /^\/projects\/([^/]+)\/tasks$/.exec(
  window.location.pathname,
);
let taskProjectId: string | undefined;
if (projectTasksRoute?.[1] && projectTasksRoute[1] !== "new") {
  try {
    taskProjectId = decodeURIComponent(projectTasksRoute[1]);
  } catch {
    taskProjectId = "invalid-path";
  }
}
const organizationsPage =
  window.location.pathname === "/organizations" ? "organizations" : undefined;
const projectTasksPage = taskProjectId ? "project-tasks" : undefined;
const supervisedTasksPage =
  window.location.pathname === "/tasks/supervised"
    ? "supervised-tasks"
    : undefined;
const taskSupRoute = /^\/tasks\/([^/]+)\/supervisors$/.exec(
  window.location.pathname,
);
let supervisorTaskId: string | undefined;
if (taskSupRoute?.[1]) {
  try {
    supervisorTaskId = decodeURIComponent(taskSupRoute[1]);
  } catch {
    supervisorTaskId = "invalid-path";
  }
}
const taskSupervisorsPage = supervisorTaskId ? "task-supervisors" : undefined;
const taskAssignmentsPage =
  window.location.pathname === "/task-assignments"
    ? "task-assignments"
    : undefined;
const taskProgRoute = /^\/task-assignments\/([^/]+)\/progress$/.exec(
  window.location.pathname,
);
let progressAssignmentId: string | undefined;
if (taskProgRoute?.[1]) {
  try {
    progressAssignmentId = decodeURIComponent(taskProgRoute[1]);
  } catch {
    progressAssignmentId = "invalid-path";
  }
}
const taskProgressPage = progressAssignmentId ? "task-progress" : undefined;
const myTaskProgressPage =
  window.location.pathname === "/task-progress/my"
    ? "my-task-progress"
    : undefined;
const evaluationsPage =
  window.location.pathname === "/performance-evaluations"
    ? "evaluations"
    : undefined;
const evalSubmitRoute = /^\/task-assignments\/([^/]+)\/evaluations$/.exec(
  window.location.pathname,
);
let evalAssignmentId: string | undefined;
if (evalSubmitRoute?.[1]) {
  try {
    evalAssignmentId = decodeURIComponent(evalSubmitRoute[1]);
  } catch {
    evalAssignmentId = "invalid-path";
  }
}
const evalSubmitPage = evalAssignmentId ? "eval-submit" : undefined;
const evalDetailRoute = /^\/performance-evaluations\/([^/]+)$/.exec(
  window.location.pathname,
);
let evalDetailId: string | undefined;
if (evalDetailRoute?.[1]) {
  try {
    evalDetailId = decodeURIComponent(evalDetailRoute[1]);
  } catch {
    evalDetailId = "invalid-path";
  }
}
const evalDetailPage = evalDetailId ? "eval-detail" : undefined;
const attTodayPage =
  window.location.pathname === "/attendance/today" ? "att-today" : undefined;
const attReportsPage =
  window.location.pathname === "/attendance/reports"
    ? "att-reports"
    : undefined;
const financeDashboardPage =
  window.location.pathname === "/finance/dashboard"
    ? "finance-dashboard"
    : undefined;
const settingsPage =
  window.location.pathname === "/settings" ? "settings" : undefined;
const page =
  myAllowancesPage ??
  projectRequestsPage ??
  volunteerProfilesPage ??
  volunteerPaymentsPage ??
  organizationsPage ??
  projectTasksPage ??
  supervisedTasksPage ??
  taskSupervisorsPage ??
  taskAssignmentsPage ??
  taskProgressPage ??
  myTaskProgressPage ??
  evalDetailPage ??
  evaluationsPage ??
  evalSubmitPage ??
  attTodayPage ??
  attReportsPage ??
  financeDashboardPage ??
  personnelPage ??
  membershipPage ??
  memReviewPage ??
  budgetsPage ??
  allowancesPage ??
  payoutsPage ??
  paymentsPage ??
  reportsPage ??
  notificationsPage ??
  auditPage ??
  settingsPage ??
  projectPage ??
  activityPage ??
  branchProgressPage ??
  assignmentPage ??
  attendanceReviewPage ??
  attendancePage ??
  volunteerPage ??
  reviewPage ??
  facilityPage ??
  branchPage ??
  areaPage ??
  accessPage ??
  portfolioPage ??
  participantPage ??
  managerPage ??
  (window.location.pathname === "/workspaces/hr"
    ? "hr"
    : window.location.pathname === "/workspaces/super-admin"
      ? "overview"
      : window.location.pathname === "/account"
        ? "account"
        : window.location.pathname === "/my-application/edit"
          ? "corrections"
          : window.location.pathname === "/my-application"
            ? "application"
            : window.location.pathname === "/register"
              ? "register"
              : window.location.pathname === "/first-login"
                ? "first"
                : window.location.pathname === "/reset-password"
                  ? "reset"
                  : window.location.pathname === "/forgot-password"
                    ? "recovery"
                    : "sign-in");
const protectedEntry =
  !myAllowancesPage &&
  !projectRequestsPage &&
  !volunteerProfilesPage &&
  !volunteerPaymentsPage &&
  !organizationsPage &&
  !projectTasksPage &&
  !supervisedTasksPage &&
  !taskSupervisorsPage &&
  !taskAssignmentsPage &&
  !taskProgressPage &&
  !myTaskProgressPage &&
  !evalDetailPage &&
  !evaluationsPage &&
  !evalSubmitPage &&
  !attTodayPage &&
  !attReportsPage &&
  !financeDashboardPage &&
  !personnelPage &&
  !membershipPage &&
  !memReviewPage &&
  !budgetsPage &&
  !allowancesPage &&
  !payoutsPage &&
  !paymentsPage &&
  !reportsPage &&
  !notificationsPage &&
  !auditPage &&
  !settingsPage &&
  !projectPage &&
  !activityPage &&
  !branchProgressPage &&
  !assignmentPage &&
  !attendanceReviewPage &&
  !attendancePage &&
  !volunteerPage &&
  !reviewPage &&
  !facilityPage &&
  !branchPage &&
  !areaPage &&
  !accessPage &&
  !portfolioPage &&
  !participantPage &&
  !managerPage &&
  ![
    "/",
    "/sign-in",
    "/forgot-password",
    "/reset-password",
    "/first-login",
    "/register",
    "/my-application",
    "/my-application/edit",
    "/account",
    "/workspaces/super-admin",
    "/workspaces/hr",
  ].includes(window.location.pathname);
// C-AUTH-06: the email link carries a fragment token, consumed into memory and removed from history.
const resetTokens =
  page === "reset"
    ? new URLSearchParams(window.location.hash.slice(1)).getAll("token")
    : [];
const resetToken =
  resetTokens.length === 1 && resetTokens[0]!.length <= 2048
    ? resetTokens[0]!
    : "";
if (page === "reset") history.replaceState(null, "", "/reset-password");
if (page === "sign-in" && window.location.pathname !== "/sign-in")
  history.replaceState(null, "", "/sign-in");
installActionLinkRipple();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LocaleProvider>
      <App
        personnelId={personnelId}
        taskProjectId={taskProjectId}
        supervisorTaskId={supervisorTaskId}
        progressAssignmentId={progressAssignmentId}
        evalAssignmentId={evalAssignmentId}
        evalDetailId={evalDetailId}
        membershipAppId={membershipAppId}
        memReviewId={memReviewId}
        budgetId={budgetId}
        allowanceId={allowanceId}
        payoutId={payoutId}
        paymentId={paymentId}
        projectId={projectId}
        activityId={activityId}
        assignmentId={assignmentId}
        attendanceId={attendanceId}
        volunteerId={volunteerId}
        reviewId={reviewId}
        facilityId={facilityId}
        branchId={branchId}
        areaId={areaId}
        accessId={accessId}
        page={page}
        protectedEntry={protectedEntry}
        resetToken={resetToken}
      />
    </LocaleProvider>
  </StrictMode>,
);
