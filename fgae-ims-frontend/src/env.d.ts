/// <reference types="vite/client" />
declare module "@registration-adapter" {
  export const registrationService: import("./services/contracts/registration").RegistrationService;
}
declare module "@first-login-adapter" {
  export const firstLoginService: import("./services/contracts/first-login").FirstLoginService;
}
declare module "@auth-adapter" {
  export const authService: import("./services/contracts/auth").AuthService;
}
declare module "@recovery-adapter" {
  export const recoveryService: import("./services/contracts/recovery").RecoveryService;
}
declare module "@reset-adapter" {
  export const resetPasswordService: import("./services/contracts/reset-password").ResetPasswordService;
}

declare module "@application-adapter" {
  export const applicationService: import("./services/contracts/application").ApplicationService;
}

declare module "@correction-adapter" {
  export const correctionService: import("./services/contracts/corrections").CorrectionService;
}

declare module "@account-adapter" {
  export const accountService: import("./services/contracts/account").AccountService;
}

declare module "@overview-adapter" {
  export const overviewService: import("./services/contracts/overview").OverviewService;
}

declare module "@hr-overview-adapter" {
  export const hrOverviewService: import("./services/contracts/hr-overview").HrOverviewService;
}

declare module "@hr-dashboard-adapter" {
  export const hrDashboardService: import("./services/contracts/hr-dashboard").HrDashboardService;
}

declare module "@manager-overview-adapter" {
  export const managerOverviewService: import("./services/contracts/manager-overview").ManagerOverviewService;
}

declare module "@participant-overview-adapter" {
  export const participantOverviewService: import("./services/contracts/participant-overview").ParticipantOverviewService;
}

declare module "@portfolio-adapter" {
  export const portfolioService: import("./services/contracts/portfolio").PortfolioService;
}

declare module "@user-access-adapter" {
  export const accessService: import("./services/contracts/user-access").AccessService;
}

declare module "@areas-adapter" {
  export const areaService: import("./services/contracts/areas").AreaService;
}

declare module "@branches-adapter" {
  export const branchService: import("./services/contracts/branches").BranchService;
}

declare module "@facilities-adapter" {
  export const facilityService: import("./services/contracts/facilities").FacilityService;
}

declare module "@review-adapter" {
  export const reviewService: import("./services/contracts/review").ReviewService;
}

declare module "@volunteers-adapter" {
  export const volunteerService: import("./services/contracts/volunteers").VolunteerService;
}

declare module "@projects-adapter" {
  export const projectService: import("./services/contracts/projects").ProjectService;
}

declare module "@activities-adapter" {
  export const activityService: import("./services/contracts/activities").ActivityService;
}
declare module "@assignments-adapter" {
  export const assignmentService: import("./services/contracts/assignments").AssignmentService;
}
declare module "@attendance-adapter" {
  export const attendanceService: import("./services/contracts/attendance").AttendanceService;
}
declare module "@personnel-adapter" {
  export const personnelService: import("./services/contracts/personnel").PersonnelService;
}
declare module "@staff-adapter" {
  export const staffService: import("./services/contracts/staff").StaffService;
}
declare module "@membership-adapter" {
  export const membershipService: import("./services/contracts/membership").MembershipService;
}
declare module "@membership-reviews-adapter" {
  export const membershipReviewService: import("./services/contracts/membership-reviews").MembershipReviewService;
}
declare module "@budgets-adapter" {
  export const budgetService: import("./services/contracts/budgets").BudgetService;
}
declare module "@allowances-adapter" {
  export const allowanceService: import("./services/contracts/allowances").AllowanceService;
  export const financeAllowanceService: import("./services/contracts/finance-allowances-live").FinanceAllowanceService;
}
declare module "@payouts-adapter" {
  export const payoutService: import("./services/contracts/payouts").PayoutService;
}
declare module "@payments-adapter" {
  export const paymentService: import("./services/contracts/payments").PaymentService;
  export const financePaymentService: import("./services/contracts/finance-payments-live").FinancePaymentService;
}
declare module "@reports-adapter" {
  export const reportService: import("./services/contracts/reports").ReportService;
}
declare module "@notifications-adapter" {
  export const notificationService: import("./services/contracts/notifications").NotificationService;
}
declare module "@audit-adapter" {
  export const auditService: import("./services/contracts/audit").AuditService;
}
declare module "@settings-adapter" {
  export const settingsService: import("./services/contracts/settings").SettingsService;
}
declare module "@organizations-adapter" {
  export const organizationService: import("./services/contracts/organizations").OrganizationService;
}
declare module "@tasks-adapter" {
  export const taskService: import("./services/contracts/tasks").TaskService;
}
declare module "@task-workflow-adapter" {
  export const taskWorkflowService: import("./services/contracts/task-workflow").TaskWorkflowService;
}
declare module "@evaluations-adapter" {
  export const evaluationService: import("./services/contracts/evaluations").EvaluationService;
}
declare module "@attendance-ops-adapter" {
  export const attendanceOpsService: import("./services/contracts/attendance-ops").AttendanceOpsService;
}
declare module "@finance-dashboard-adapter" {
  export const financeDashboardService: import("./services/contracts/finance-dashboard").FinanceDashboardService;
}
declare module "@volunteer-extras-adapter" {
  export const volunteerExtrasService: import("./services/contracts/volunteer-extras").VolunteerExtrasService;
}
