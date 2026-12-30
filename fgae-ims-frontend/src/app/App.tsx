import { Projects } from "../features/projects/Projects";
import { Activities } from "../features/activities/Activities";
import { BranchProgress } from "../features/activities/BranchProgress";
import { Assignments } from "../features/assignments/Assignments";
import { Attendance } from "../features/attendance/Attendance";
import { AttendanceReview } from "../features/attendance/AttendanceReview";
import { Personnel } from "../features/personnel/Personnel";
import { StaffManagement } from "../features/personnel/StaffManagement";
import { Membership } from "../features/membership/Membership";
import { MembershipReviews } from "../features/membership/MembershipReviews";
import { Budgets } from "../features/finance/Budgets";
import { Allowances } from "../features/finance/Allowances";
import { Payouts } from "../features/finance/Payouts";
import { Payments } from "../features/finance/Payments";
import { VolunteerPayments } from "../features/finance/VolunteerPayments";
import { PaymentReturn } from "../features/finance/PaymentReturn";
import { FinanceDashboard } from "../features/finance/FinanceDashboard";
import { MyAllowances } from "../features/finance/MyAllowances";
import { LiveAllowances } from "../features/finance/LiveAllowances";
import { LivePayments } from "../features/finance/LivePayments";
import { LiveFinanceUnavailable } from "../features/finance/LiveFinanceUnavailable";
import { ProjectRequests } from "../features/volunteers/ProjectRequests";
import { VolunteerProfiles } from "../features/volunteers/VolunteerProfiles";
import { Reports } from "../features/reports/Reports";
import { Notifications } from "../features/notifications/Notifications";
import { Audit } from "../features/audit/Audit";
import { Settings } from "../features/settings/Settings";
import { Volunteers } from "../features/volunteers/Volunteers";
import { Applications } from "../features/review/Applications";
import { FacilityEditor } from "../features/organization/FacilityEditor";
import { FacilityDetails } from "../features/organization/FacilityDetails";
import { Facilities } from "../features/organization/Facilities";
import { BranchDetails } from "../features/organization/BranchDetails";
import { Branches } from "../features/organization/Branches";
import { Organizations } from "../features/organization/Organizations";
import { OrganizationEditor } from "../features/organization/OrganizationEditor";
import { ProjectTasks } from "../features/tasks/ProjectTasks";
import { SupervisedTasks } from "../features/tasks/SupervisedTasks";
import { TaskSupervisors } from "../features/tasks/TaskSupervisors";
import { TaskAssignments } from "../features/tasks/TaskAssignments";
import { TaskProgress } from "../features/tasks/TaskProgress";
import { MyTaskProgress } from "../features/evaluations/MyTaskProgress";
import { Evaluations } from "../features/evaluations/Evaluations";
import { EvaluationSubmit } from "../features/evaluations/EvaluationSubmit";
import { EvaluationDetail } from "../features/evaluations/EvaluationDetail";
import { AttendanceToday } from "../features/attendance/AttendanceToday";
import { AttendanceReports } from "../features/attendance/AttendanceReports";
import { Areas } from "../features/areas/Areas";
import { UserAccess } from "../features/users/UserAccess";
import { WorkspaceNavigation } from "../components/WorkspaceNavigation";
import { PortfolioWorkspace } from "../features/workspaces/PortfolioWorkspace";
import type { PortfolioKind } from "../services/contracts/portfolio";
import { ParticipantOverview } from "../features/workspaces/ParticipantOverview";
import type { ParticipantKind } from "../services/contracts/participant-overview";
import { ManagerOverview } from "../features/workspaces/ManagerOverview";
import type { ManagerKind } from "../services/contracts/manager-overview";
import { HrOverview } from "../features/workspaces/HrOverview";
import { HrDashboardOverview } from "../features/workspaces/HrDashboardOverview";
import { SuperAdmin } from "../features/workspaces/SuperAdmin";
import { Account } from "../features/account/Account";
import { CorrectApplication } from "../features/applications/CorrectApplication";
import { MyApplication } from "../features/applications/MyApplication";
import {
  ClipboardTextIcon,
  UsersThreeIcon,
  HandshakeIcon,
} from "@phosphor-icons/react";
import { useLocale } from "../i18n/locale";
import { SignIn } from "../features/auth/SignIn";
import { LanguageSelector } from "../components/LanguageSelector";
import { ForgotPassword } from "../features/auth/ForgotPassword";
import { ResetPassword } from "../features/auth/ResetPassword";
import { FirstLogin } from "../features/auth/FirstLogin";
import { Register } from "../features/auth/Register";

export function App({
  protectedEntry = false,
  page = "sign-in",
  resetToken = "",
  personnelId,
  taskProjectId,
  supervisorTaskId,
  progressAssignmentId,
  evalAssignmentId,
  evalDetailId,
  membershipAppId,
  memReviewId,
  budgetId,
  allowanceId,
  payoutId,
  paymentId,
  projectId,
  activityId,
  assignmentId,
  attendanceId,
  volunteerId,
  reviewId,
  accessId,
  areaId,
  branchId,
  facilityId,
}: {
  personnelId?: string;
  taskProjectId?: string;
  supervisorTaskId?: string;
  progressAssignmentId?: string;
  evalAssignmentId?: string;
  evalDetailId?: string;
  membershipAppId?: string;
  memReviewId?: string;
  budgetId?: string;
  allowanceId?: string;
  payoutId?: string;
  paymentId?: string;
  projectId?: string;
  activityId?: string;
  assignmentId?: string;
  attendanceId?: string;
  volunteerId?: string;
  reviewId?: string;
  protectedEntry?: boolean;
  facilityId?: string;
  branchId?: string;
  areaId?: string;
  accessId?: string;
  page?:
    | "my-allowances"
    | "project-requests"
    | "volunteer-profiles"
    | "my-payments"
    | "finance-dashboard"
    | "organizations"
    | "project-tasks"
    | "supervised-tasks"
    | "task-supervisors"
    | "task-assignments"
    | "task-progress"
    | "my-task-progress"
    | "evaluations"
    | "eval-submit"
    | "eval-detail"
    | "att-today"
    | "att-reports"
    | "personnel-list"
    | "personnel-detail"
    | "personnel-edit"
    | "personnel-org"
    | "personnel-create"
    | "membership-overview"
    | "membership-apply"
    | "membership-detail"
    | "membership-edit"
    | "membership-renew"
    | "memreview-list"
    | "memreview-detail"
    | "budgets-list"
    | "budgets-create"
    | "budgets-detail"
    | "budgets-edit"
    | "allowances-list"
    | "allowances-create"
    | "allowances-detail"
    | "allowances-edit"
    | "payouts-list"
    | "payouts-detail"
    | "payments-list"
    | "payments-create"
    | "payments-detail"
    | "payments-return"
    | "reports"
    | "notifications"
    | "audit"
    | "settings"
    | "projects-list"
    | "projects-create"
    | "projects-detail"
    | "projects-edit"
    | "activities-list"
    | "activities-create"
    | "activities-detail"
    | "activities-edit"
    | "activities-allocate"
    | "branch-progress"
    | "assignments-list"
    | "assignments-create"
    | "assignments-detail"
    | "assignments-edit"
    | "attendance-review"
    | "attendance-list"
    | "attendance-create"
    | "attendance-detail"
    | "attendance-edit"
    | "volunteers-list"
    | "volunteer-detail"
    | "volunteer-edit"
    | "review-applications"
    | "staff-register"
    | "facilities-create"
    | "facilities-detail"
    | "facilities-edit"
    | "branches-detail"
    | "branches-edit"
    | "facilities-list"
    | "areas-edit"
    | "branches-list"
    | "branches-create"
    | "areas-list"
    | "areas-create"
    | "areas-detail"
    | "access-create"
    | "access-detail"
    | "access-edit"
    | "sign-in"
    | "recovery"
    | "reset"
    | "first"
    | "register"
    | "application"
    | "corrections"
    | "account"
    | "overview"
    | "hr"
    | ManagerKind
    | ParticipantKind
    | PortfolioKind;
  resetToken?: string;
}) {
  const { t } = useLocale();
  const organizationsPage = page === "organizations";
  const projectTasksPage = page === "project-tasks";
  const supervisedTasksPage = page === "supervised-tasks";
  const taskSupervisorsPage = page === "task-supervisors";
  const taskAssignmentsPage = page === "task-assignments";
  const taskProgressPage = page === "task-progress";
  const myTaskProgressPage = page === "my-task-progress";
  const evaluationsPage = page === "evaluations";
  const evalSubmitPage = page === "eval-submit";
  const evalDetailPage = page === "eval-detail";
  const attTodayPage = page === "att-today";
  const attReportsPage = page === "att-reports";
  const financeDashboardPage = page === "finance-dashboard";
  const myAllowancesPage = page === "my-allowances";
  const projectRequestsPage = page === "project-requests";
  const volunteerProfilesPage = page === "volunteer-profiles";
  const personnelPage =
    page === "personnel-list" ||
    page === "personnel-detail" ||
    page === "personnel-edit" ||
    page === "personnel-org" ||
    page === "personnel-create";
  const membershipPage =
    page === "membership-overview" ||
    page === "membership-apply" ||
    page === "membership-detail" ||
    page === "membership-edit" ||
    page === "membership-renew";
  const memReviewPage =
    page === "memreview-list" || page === "memreview-detail";
  const budgetsPage =
    page === "budgets-list" ||
    page === "budgets-create" ||
    page === "budgets-detail" ||
    page === "budgets-edit";
  const allowancesPage =
    page === "allowances-list" ||
    page === "allowances-create" ||
    page === "allowances-detail" ||
    page === "allowances-edit";
  const payoutsPage = page === "payouts-list" || page === "payouts-detail";
  const volunteerPaymentsPage = page === "my-payments";
  const paymentsPage =
    page === "payments-list" ||
    page === "payments-create" ||
    page === "payments-detail" ||
    page === "payments-return";
  const reportsPage = page === "reports";
  const notificationsPage = page === "notifications";
  const auditPage = page === "audit";
  const settingsPage = page === "settings";
  const projectPage =
    page === "projects-list" ||
    page === "projects-create" ||
    page === "projects-detail" ||
    page === "projects-edit";
  const activityPage =
    page === "activities-list" ||
    page === "activities-create" ||
    page === "activities-detail" ||
    page === "activities-edit" ||
    page === "activities-allocate";
  const branchProgressPage = page === "branch-progress";
  const assignmentPage =
    page === "assignments-list" ||
    page === "assignments-create" ||
    page === "assignments-detail" ||
    page === "assignments-edit";
  const attendanceReviewPage = page === "attendance-review";
  const attendancePage =
    page === "attendance-list" ||
    page === "attendance-create" ||
    page === "attendance-detail" ||
    page === "attendance-edit";
  const volunteerPage =
    page === "volunteers-list" ||
    page === "volunteer-detail" ||
    page === "volunteer-edit";
  const reviewPage =
    page === "review-applications" || page === "staff-register";
  const organizationPage =
    page === "facilities-create" ||
    page === "facilities-detail" ||
    page === "facilities-edit" ||
    page === "branches-detail" ||
    page === "branches-edit" ||
    page === "facilities-list" ||
    page === "areas-edit" ||
    page === "branches-list" ||
    page === "branches-create";
  const areaPage =
    page === "areas-list" || page === "areas-create" || page === "areas-detail";
  const accessPage =
    page === "access-create" ||
    page === "access-detail" ||
    page === "access-edit";
  const portfolioPage =
    page === "project-manager" || page === "member" || page === "users";
  const participantPage =
    page === "field-supervisor" ||
    page === "finance-officer" ||
    page === "volunteer";
  const managerPage =
    page === "area-manager" ||
    page === "branch-manager" ||
    page === "volunteer-manager";
  const headingId = myAllowancesPage
    ? "my-allowances-heading"
    : projectRequestsPage
      ? "proj-req-heading"
      : volunteerProfilesPage
        ? "vol-profiles-heading"
        : volunteerPaymentsPage
          ? "volunteer-payments-heading"
        : financeDashboardPage
          ? "finance-dashboard-heading"
          : organizationsPage
            ? "organizations-heading"
            : projectTasksPage
              ? "project-tasks-heading"
              : supervisedTasksPage
                ? "supervised-tasks-heading"
                : taskSupervisorsPage
                  ? "task-supervisors-heading"
                  : taskAssignmentsPage
                    ? "task-assignments-heading"
                    : taskProgressPage
                      ? "task-progress-heading"
                      : myTaskProgressPage
                        ? "my-task-progress-heading"
                        : evaluationsPage
                          ? "evaluations-heading"
                          : evalSubmitPage
                            ? "eval-submit-heading"
                            : evalDetailPage
                              ? "eval-detail-heading"
                              : attTodayPage
                                ? "attendance-today-heading"
                                : attReportsPage
                                  ? "attendance-reports-heading"
                                  : personnelPage
                                    ? "personnel-heading"
                                    : membershipPage
                                      ? "membership-heading"
                                      : memReviewPage
                                        ? "memreview-heading"
                                        : budgetsPage
                                          ? "budgets-heading"
                                          : allowancesPage
                                            ? "allowances-heading"
                                            : payoutsPage
                                              ? "payouts-heading"
                                              : paymentsPage
                                                ? "payments-heading"
                                                : reportsPage
                                                  ? "reports-heading"
                                                  : notificationsPage
                                                    ? "notifications-heading"
                                                    : auditPage
                                                      ? "audit-heading"
                                                      : settingsPage
                                                        ? "settings-heading"
                                                        : projectPage
                                                          ? "projects-heading"
                                                          : activityPage
                                                            ? "activities-heading"
                                                            : branchProgressPage
                                                              ? "branch-progress-heading"
                                                              : assignmentPage
                                                                ? "assignments-heading"
                                                                : attendanceReviewPage
                                                                  ? "attendance-heading"
                                                                : attendancePage
                                                                  ? "attendance-heading"
                                                                  : volunteerPage
                                                                    ? "volunteers-heading"
                                                                    : reviewPage
                                                                      ? "review-heading"
                                                                      : page ===
                                                                          "facilities-detail"
                                                                        ? "facility-detail-heading"
                                                                        : page ===
                                                                              "facilities-create" ||
                                                                            page ===
                                                                              "facilities-edit"
                                                                          ? "facility-editor-heading"
                                                                          : organizationPage
                                                                            ? page ===
                                                                              "branches-detail"
                                                                              ? "branch-detail-heading"
                                                                              : page ===
                                                                                  "facilities-list"
                                                                                ? "facilities-heading"
                                                                                : page ===
                                                                                    "branches-list"
                                                                                  ? "branches-heading"
                                                                                  : "organization-heading"
                                                                            : areaPage
                                                                              ? "areas-heading"
                                                                              : accessPage
                                                                                ? "access-heading"
                                                                                : portfolioPage
                                                                                  ? "portfolio-heading"
                                                                                  : participantPage
                                                                                    ? "participant-heading"
                                                                                    : managerPage
                                                                                      ? "manager-heading"
                                                                                      : page ===
                                                                                          "hr"
                                                                                        ? "hr-heading"
                                                                                        : page ===
                                                                                            "overview"
                                                                                          ? "overview-heading"
                                                                                          : page ===
                                                                                              "account"
                                                                                            ? "account-heading"
                                                                                            : page ===
                                                                                                "corrections"
                                                                                              ? "correction-heading"
                                                                                              : page ===
                                                                                                  "application"
                                                                                                ? "application-heading"
                                                                                                : page ===
                                                                                                    "register"
                                                                                                  ? "register-heading"
                                                                                                  : page ===
                                                                                                      "first"
                                                                                                    ? "first-heading"
                                                                                                    : page ===
                                                                                                        "reset"
                                                                                                      ? "reset-heading"
                                                                                                      : page ===
                                                                                                          "recovery"
                                                                                                        ? "recovery-heading"
                                                                                                        : "sign-in-heading";
  return (
    <>
      <a className="skip-link" href={`#${headingId}`}>
        {t(
          myAllowancesPage
            ? "myAllowancesNav"
            : projectRequestsPage
              ? "projectRequestsNav"
              : volunteerProfilesPage
                ? "volunteerProfilesNav"
                : financeDashboardPage
                  ? "financeDashboardNav"
                  : organizationsPage
                    ? "organizationsNav"
                    : projectTasksPage
                      ? "projectsNav"
                      : supervisedTasksPage
                        ? "supervisedTasksNav"
                        : taskSupervisorsPage ||
                            taskAssignmentsPage ||
                            taskProgressPage
                          ? "taskAssignmentsNav"
                          : myTaskProgressPage
                            ? "myTaskProgressNav"
                            : evaluationsPage ||
                                evalSubmitPage ||
                                evalDetailPage
                              ? "evaluationsNav"
                              : attTodayPage
                                ? "attTodayNav"
                                : attReportsPage
                                  ? "attReportsNav"
                                  : personnelPage
                                    ? "personnelNav"
                                    : membershipPage
                                      ? "membershipNav"
                                      : memReviewPage
                                        ? "memReviewNav"
                                        : budgetsPage
                                          ? "budgetsNav"
                                          : allowancesPage
                                            ? "allowancesNav"
                                            : payoutsPage
                                              ? "payoutsNav"
                                              : paymentsPage
                                                ? "paymentsNav"
                                                : reportsPage
                                                  ? "reportsNav"
                                                  : notificationsPage
                                                    ? "notificationsNav"
                                                    : auditPage
                                                      ? "auditNav"
                                                      : settingsPage
                                                        ? "settingsNav"
                                                        : projectPage
                                                          ? "projectsNav"
                                                          : activityPage
                                                            ? "activitiesNav"
                                                            : branchProgressPage
                                                              ? "branchProgressNav"
                                                              : assignmentPage
                                                                ? "assignmentsNav"
                                                                : attendanceReviewPage
                                                                  ? "attendanceReviewNav"
                                                                : attendancePage
                                                                  ? "attendanceNav"
                                                                  : volunteerPage
                                                                    ? "volunteerNav"
                                                                    : reviewPage
                                                                      ? "reviewNav"
                                                                      : organizationPage
                                                                        ? "orgScope"
                                                                        : areaPage
                                                                          ? "orgAreas"
                                                                          : accessPage
                                                                            ? "uaDetails"
                                                                            : portfolioPage ||
                                                                                participantPage ||
                                                                                managerPage
                                                                              ? "mgrSkip"
                                                                              : page ===
                                                                                  "hr"
                                                                                ? "hrSkip"
                                                                                : page ===
                                                                                    "overview"
                                                                                  ? "homeSkip"
                                                                                  : page ===
                                                                                      "account"
                                                                                    ? "acctSkip"
                                                                                    : page ===
                                                                                        "corrections"
                                                                                      ? "corrSkip"
                                                                                      : page ===
                                                                                          "application"
                                                                                        ? "appSkip"
                                                                                        : page ===
                                                                                            "register"
                                                                                          ? "regSkip"
                                                                                          : page ===
                                                                                              "first"
                                                                                            ? "firstSkip"
                                                                                            : page ===
                                                                                                "reset"
                                                                                              ? "resetSkip"
                                                                                              : page ===
                                                                                                  "recovery"
                                                                                                ? "recoverySkip"
                                                                                                : "skip",
        )}
      </a>
      <header className="site-header motion-enter">
        <div className="brand">
          <img src="/brand/mark.svg" width="46" height="46" alt="" />
          <div>
            <span className="wordmark">
              FGAE<span className="wordmark-divider">/</span>
              <span className="ims">IMS</span>
            </span>
            <p>{t("organization")}</p>
          </div>
        </div>
        <LanguageSelector />
      </header>
      <main
        className={
          myAllowancesPage ||
          projectRequestsPage ||
          volunteerProfilesPage ||
          volunteerPaymentsPage ||
          financeDashboardPage ||
          organizationsPage ||
          projectTasksPage ||
          supervisedTasksPage ||
          taskSupervisorsPage ||
          taskAssignmentsPage ||
          taskProgressPage ||
          myTaskProgressPage ||
          evaluationsPage ||
          evalSubmitPage ||
          evalDetailPage ||
          attTodayPage ||
          attReportsPage ||
          personnelPage ||
          membershipPage ||
          memReviewPage ||
          budgetsPage ||
          allowancesPage ||
          payoutsPage ||
          paymentsPage ||
          reportsPage ||
          notificationsPage ||
          auditPage ||
          settingsPage ||
          projectPage ||
          activityPage ||
          branchProgressPage ||
          assignmentPage ||
          attendanceReviewPage ||
          attendancePage ||
          volunteerPage ||
          reviewPage ||
          organizationPage ||
          areaPage ||
          accessPage ||
          portfolioPage ||
          participantPage ||
          managerPage ||
          page === "hr" ||
          page === "overview" ||
          page === "application" ||
          page === "corrections" ||
          page === "account"
            ? "application-layout workspace-shell"
            : "auth-layout"
        }
      >
        {(myAllowancesPage ||
          projectRequestsPage ||
          volunteerProfilesPage ||
          volunteerPaymentsPage ||
          financeDashboardPage ||
          organizationsPage ||
          projectTasksPage ||
          supervisedTasksPage ||
          taskSupervisorsPage ||
          taskAssignmentsPage ||
          taskProgressPage ||
          myTaskProgressPage ||
          evaluationsPage ||
          evalSubmitPage ||
          evalDetailPage ||
          attTodayPage ||
          attReportsPage ||
          personnelPage ||
          membershipPage ||
          memReviewPage ||
          budgetsPage ||
          allowancesPage ||
          payoutsPage ||
          paymentsPage ||
          reportsPage ||
          notificationsPage ||
          auditPage ||
          settingsPage ||
          projectPage ||
          activityPage ||
          branchProgressPage ||
          assignmentPage ||
          attendanceReviewPage ||
          attendancePage ||
          volunteerPage ||
          reviewPage ||
          organizationPage ||
          areaPage ||
          accessPage ||
          portfolioPage ||
          participantPage ||
          managerPage ||
          page === "hr" ||
          page === "overview" ||
          page === "account" ||
          page === "application" ||
          page === "corrections") && <WorkspaceNavigation />}
        {myAllowancesPage ? (
          <MyAllowances />
        ) : projectRequestsPage ? (
          <ProjectRequests />
        ) : volunteerProfilesPage ? (
          <VolunteerProfiles />
        ) : volunteerPaymentsPage ? (
          <VolunteerPayments />
        ) : financeDashboardPage ? (
          <FinanceDashboard />
        ) : organizationsPage ? (
          <Organizations />
        ) : projectTasksPage ? (
          <ProjectTasks projectId={taskProjectId!} />
        ) : supervisedTasksPage ? (
          <SupervisedTasks />
        ) : taskSupervisorsPage ? (
          <TaskSupervisors taskId={supervisorTaskId!} />
        ) : taskAssignmentsPage ? (
          <TaskAssignments />
        ) : taskProgressPage ? (
          <TaskProgress taskAssignmentId={progressAssignmentId!} />
        ) : myTaskProgressPage ? (
          <MyTaskProgress />
        ) : evaluationsPage ? (
          <Evaluations />
        ) : evalSubmitPage ? (
          <EvaluationSubmit taskAssignmentId={evalAssignmentId!} />
        ) : evalDetailPage ? (
          <EvaluationDetail evaluationId={evalDetailId!} />
        ) : attendanceReviewPage ? (
          <AttendanceReview />
        ) : attTodayPage ? (
          <AttendanceToday />
        ) : attReportsPage ? (
          <AttendanceReports />
        ) : personnelPage ? (
          import.meta.env.MODE === "live" ? (
            <StaffManagement
              id={personnelId}
              mode={
                page === "personnel-create"
                  ? "create"
                  : page === "personnel-edit"
                    ? "edit"
                    : page === "personnel-detail"
                      ? "detail"
                      : "list"
              }
            />
          ) : (
            <Personnel
              id={personnelId}
              mode={
                page === "personnel-org"
                  ? "organization"
                  : page === "personnel-edit"
                    ? "edit"
                    : page === "personnel-detail"
                      ? "detail"
                      : "list"
              }
            />
          )
        ) : membershipPage ? (
          <Membership
            id={membershipAppId}
            mode={
              page === "membership-apply"
                ? "apply"
                : page === "membership-detail"
                  ? "detail"
                  : page === "membership-edit"
                    ? "edit"
                    : page === "membership-renew"
                      ? "renew"
                      : "overview"
            }
          />
        ) : memReviewPage ? (
          <MembershipReviews
            id={memReviewId}
            mode={page === "memreview-detail" ? "detail" : "list"}
          />
        ) : budgetsPage ? (
          import.meta.env.MODE === "live" ? (
            <LiveFinanceUnavailable
              title="Budgets are not available in live Finance mode"
              body="No Finance budget endpoints are present in the current backend contract."
            />
          ) : (
            <Budgets
              id={budgetId}
              mode={
                page === "budgets-create"
                  ? "create"
                  : page === "budgets-edit"
                    ? "edit"
                    : page === "budgets-detail"
                      ? "detail"
                      : "list"
              }
            />
          )
        ) : allowancesPage ? (
          import.meta.env.MODE === "live" ? (
            <LiveAllowances
              mode={
                page === "allowances-create"
                  ? "create"
                  : page === "allowances-detail"
                    ? "detail"
                    : page === "allowances-edit"
                      ? "edit"
                      : "list"
              }
            />
          ) : (
            <Allowances
              id={allowanceId}
              mode={
                page === "allowances-create"
                  ? "create"
                  : page === "allowances-edit"
                    ? "edit"
                    : page === "allowances-detail"
                      ? "detail"
                      : "list"
              }
            />
          )
        ) : payoutsPage ? (
          import.meta.env.MODE === "live" ? (
            <LiveFinanceUnavailable
              title="Payouts are not available in live Finance mode"
              body="The current backend contract does not expose payout, disbursement, transfer, or reconciliation endpoints."
            />
          ) : (
            <Payouts
              id={payoutId}
              mode={page === "payouts-detail" ? "detail" : "list"}
            />
          )
        ) : paymentsPage ? (
          import.meta.env.MODE === "live" ? (
            <LivePayments
              id={paymentId}
              mode={
                page === "payments-create"
                  ? "create"
                  : page === "payments-detail"
                    ? "detail"
                    : page === "payments-return"
                      ? "return"
                      : "list"
              }
            />
          ) : page === "payments-return" ? (
            <PaymentReturn />
          ) : (
            <Payments
              id={paymentId}
              mode={
                page === "payments-create"
                  ? "create"
                  : page === "payments-detail"
                    ? "detail"
                    : "list"
              }
            />
          )
        ) : reportsPage ? (
          <Reports />
        ) : notificationsPage ? (
          <Notifications />
        ) : auditPage ? (
          <Audit />
        ) : settingsPage ? (
          <Settings />
        ) : projectPage ? (
          <Projects
            id={projectId}
            create={page === "projects-create"}
            edit={page === "projects-edit"}
          />
        ) : activityPage ? (
          <Activities
            id={activityId}
            mode={
              page === "activities-create"
                ? "create"
                : page === "activities-edit"
                  ? "edit"
                  : page === "activities-allocate"
                    ? "allocate"
                    : page === "activities-detail"
                      ? "detail"
                      : "list"
            }
          />
        ) : branchProgressPage ? (
          <BranchProgress />
        ) : assignmentPage ? (
          <Assignments
            id={assignmentId}
            mode={
              page === "assignments-create"
                ? "create"
                : page === "assignments-edit"
                  ? "edit"
                  : page === "assignments-detail"
                    ? "detail"
                    : "list"
            }
          />
        ) : attendancePage ? (
          <Attendance
            id={attendanceId}
            mode={
              page === "attendance-create"
                ? "create"
                : page === "attendance-edit"
                  ? "edit"
                  : page === "attendance-detail"
                    ? "detail"
                    : "list"
            }
          />
        ) : volunteerPage ? (
          <Volunteers id={volunteerId} edit={page === "volunteer-edit"} />
        ) : reviewPage ? (
          <Applications id={reviewId} staff={page === "staff-register"} />
        ) : organizationPage ? (
          page === "facilities-detail" ? (
            <FacilityDetails facilityId={facilityId!} />
          ) : page === "facilities-create" || page === "facilities-edit" ? (
            <FacilityEditor facilityId={facilityId} />
          ) : page === "branches-detail" ? (
            <BranchDetails branchId={branchId!} />
          ) : page === "facilities-list" ? (
            <Facilities />
          ) : page === "branches-list" ? (
            <Branches />
          ) : (
            <OrganizationEditor
              kind={
                page === "areas-edit"
                  ? "area"
                  : page === "branches-edit"
                    ? "branch-edit"
                    : "branch"
              }
              branchId={branchId}
              areaId={areaId}
            />
          )
        ) : areaPage ? (
          <Areas
            key={`${page}:${areaId}`}
            mode={
              page === "areas-create"
                ? "create"
                : page === "areas-detail"
                  ? "detail"
                  : "list"
            }
            areaId={areaId}
          />
        ) : accessPage ? (
          <UserAccess
            key={`${page}:${accessId}`}
            mode={
              page === "access-create"
                ? "create"
                : page === "access-edit"
                  ? "edit"
                  : "detail"
            }
            userId={accessId}
          />
        ) : portfolioPage ? (
          <PortfolioWorkspace key={page} kind={page} />
        ) : participantPage ? (
          <ParticipantOverview key={page} kind={page} />
        ) : managerPage ? (
          <ManagerOverview key={page} kind={page} />
        ) : page === "hr" ? (
          import.meta.env.MODE === "live" ? (
            <HrDashboardOverview />
          ) : (
            <HrOverview />
          )
        ) : page === "overview" ? (
          <SuperAdmin />
        ) : page === "account" ? (
          <Account />
        ) : page === "corrections" ? (
          <CorrectApplication />
        ) : page === "application" ? (
          <MyApplication />
        ) : (
          <>
            <section
              className="welcome-panel motion-enter"
              aria-labelledby="welcome-heading"
            >
              <p className="eyebrow">{t("eyebrow")}</p>
              <h2 id="welcome-heading">{t("headline")}</h2>
              <p className="introduction">{t("introduction")}</p>
              <ul className="purpose-list motion-stagger">
                <li>
                  <UsersThreeIcon
                    size={25}
                    weight="regular"
                    aria-hidden="true"
                  />
                  <div>
                    <h3>{t("people")}</h3>
                    <p>{t("peopleDetail")}</p>
                  </div>
                </li>
                <li>
                  <HandshakeIcon
                    size={25}
                    weight="regular"
                    aria-hidden="true"
                  />
                  <div>
                    <h3>{t("activities")}</h3>
                    <p>{t("activitiesDetail")}</p>
                  </div>
                </li>
                <li>
                  <ClipboardTextIcon
                    size={25}
                    weight="regular"
                    aria-hidden="true"
                  />
                  <div>
                    <h3>{t("progress")}</h3>
                    <p>{t("progressDetail")}</p>
                  </div>
                </li>
              </ul>
              <div className="panel-bottom">
                <span className="blue-line" aria-hidden="true" />
                <p>{t("internal")}</p>
              </div>
            </section>
            <div className="form-panel motion-enter">
              {page === "register" ? (
                <Register />
              ) : page === "first" ? (
                <FirstLogin />
              ) : page === "reset" ? (
                <ResetPassword token={resetToken} />
              ) : page === "recovery" ? (
                <ForgotPassword />
              ) : (
                <SignIn protectedEntry={protectedEntry} />
              )}
            </div>
          </>
        )}
      </main>
      <footer className="site-footer">
        <span>{t("footer")}</span>
        <span>{t("footerNote")}</span>
      </footer>
    </>
  );
}
