import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { financeDashboardService } from "@finance-dashboard-adapter";
import {
  ArrowClockwiseIcon,
  CheckCircleIcon,
  DownloadSimpleIcon,
} from "@phosphor-icons/react";
import { Button } from "../../components/Button";
import { SessionNotice } from "../../components/SessionNotice";
import { useLocale } from "../../i18n/locale";
import { buildXlsxBlob, triggerFileDownload } from "../../lib/xlsx-export";
import { formatMoneyAmount } from "../../lib/formatters";
import {
  organizationError,
  useOrganizationSession,
} from "../organization/useOrganizationSession";
import { canReadBudgets } from "../../services/contracts/budgets";
import { canReadAllowances } from "../../services/contracts/allowances";
import { canReadPayouts } from "../../services/contracts/payouts";
import { canReadPayments } from "../../services/contracts/payments";
import { canReadReports } from "../../services/contracts/reports";
import {
  buildFinanceDashboardCsv,
  canReadFinanceDashboard,
  devAllowanceStatuses,
  devPaymentStatuses,
  validateFinanceRejectReason,
  type FinanceDashboardSnapshot,
  type FinanceQueueItem,
} from "../../services/contracts/finance-dashboard";
import { projectDate } from "../projects/Projects";
import { financeDashboardCopy } from "./dashboardCopy";

export function FinanceDashboard() {
  const { locale, t } = useLocale();
  const c = financeDashboardCopy[locale];
  const number = (n: number) => new Intl.NumberFormat(locale).format(n);
  const money = (amount: number, currency: string) =>
    formatMoneyAmount(amount, locale, currency);

  const loader = useCallback(
    (signal: AbortSignal) => financeDashboardService.load(signal),
    [],
  );
  const { data, busy, error, load } =
    useOrganizationSession<FinanceDashboardSnapshot>(
      loader,
      canReadFinanceDashboard,
    );
  const identity = data?.identity;

  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<FinanceQueueItem | null>(
    null,
  );
  const [rejectReason, setRejectReason] = useState("");
  const [rejectTouched, setRejectTouched] = useState(false);
  const rejectRef = useRef<HTMLTextAreaElement>(null);
  const idempotencyKeys = useRef(new Map<string, string>());

  useEffect(() => {
    if (rejectTarget) rejectRef.current?.focus({ preventScroll: false });
  }, [rejectTarget]);

  function keyFor(intent: string): string {
    let key = idempotencyKeys.current.get(intent);
    if (!key) {
      key = crypto.randomUUID();
      idempotencyKeys.current.set(intent, key);
    }
    return key;
  }

  async function handleApprove(item: FinanceQueueItem) {
    if (actionBusy || !item.canApprove) return;
    setActionError(null);
    setBanner(null);
    setActionBusy(item.id);
    const intent = `approve:${item.id}`;
    try {
      await financeDashboardService.approve({
        id: item.id,
        idempotencyKey: keyFor(intent),
      });
      idempotencyKeys.current.delete(intent);
      if (rejectTarget?.id === item.id) {
        setRejectTarget(null);
        setRejectReason("");
      }
      setBanner(c.savedApprove);
      await load();
    } catch (err) {
      setActionError(t(organizationError(err)));
    } finally {
      setActionBusy(null);
    }
  }

  async function handleRejectSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rejectTarget || actionBusy) return;
    setRejectTouched(true);
    if (validateFinanceRejectReason(rejectReason)) {
      rejectRef.current?.focus();
      return;
    }
    setActionError(null);
    setBanner(null);
    setActionBusy(rejectTarget.id);
    const trimmed = rejectReason.trim();
    const intent = `reject:${rejectTarget.id}:${trimmed}`;
    try {
      await financeDashboardService.reject({
        id: rejectTarget.id,
        reason: trimmed,
        idempotencyKey: keyFor(intent),
      });
      idempotencyKeys.current.delete(intent);
      setRejectTarget(null);
      setRejectReason("");
      setRejectTouched(false);
      setBanner(c.savedReject);
      await load();
    } catch (err) {
      setActionError(t(organizationError(err)));
    } finally {
      setActionBusy(null);
    }
  }

  function statusLabel(status: string): string {
    return (c[status as keyof typeof c] as string | undefined) ?? status;
  }

  function exportCsv() {
    if (!data) return;
    const csv = buildFinanceDashboardCsv(
      data,
      {
        section: c.colSection,
        currency: c.currencyCol,
        statusOrMetric: c.colMetric,
        count: c.colCount,
        amount: c.amountCol,
      },
      {
        generatedLabel: c.metaGenerated,
        timezoneLabel: c.metaTimezone,
        allowancesLabel: c.secAllowances,
        paymentsLabel: c.secPayments,
        queueLabel: c.secQueue,
      },
      statusLabel,
    );
    triggerFileDownload(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      `fgae-finance-dashboard-${data.generatedAt.slice(0, 10)}-${locale}.csv`,
    );
  }

  function exportExcel() {
    if (!data) return;
    const rows: (string | number | null)[][] = [];
    for (const cur of data.allowanceDashboard.currencies) {
      rows.push([
        c.secAllowances,
        cur.currency,
        c.totalRequestsMetric,
        cur.requestCount,
        cur.totalRequestedAmount,
      ]);
      rows.push([
        c.secAllowances,
        cur.currency,
        c.FINANCE_APPROVED,
        cur.statusCounts.FINANCE_APPROVED,
        cur.approvedAmount,
      ]);
      for (const s of devAllowanceStatuses) {
        if (s === "FINANCE_APPROVED") continue;
        rows.push([
          c.secAllowances,
          cur.currency,
          statusLabel(s),
          cur.statusCounts[s],
          null,
        ]);
      }
    }
    for (const cur of data.paymentDashboard.currencies) {
      rows.push([
        c.secPayments,
        cur.currency,
        c.totalPaymentsMetric,
        cur.totalPayments,
        cur.verifiedAmount,
      ]);
      for (const s of devPaymentStatuses) {
        rows.push([
          c.secPayments,
          cur.currency,
          statusLabel(s),
          cur.statusCounts[s],
          null,
        ]);
      }
    }
    for (const q of data.queue) {
      rows.push([
        c.secQueue,
        q.currency,
        `${q.title} · ${q.volunteerName}`,
        1,
        q.amount,
      ]);
    }
    const blob = buildXlsxBlob({
      sheetName: c.excelSheetName,
      meta: [
        [c.metaGenerated, data.generatedAt],
        [c.metaTimezone, data.timezone],
      ],
      headers: [
        c.colSection,
        c.currencyCol,
        c.colMetric,
        c.colCount,
        c.amountCol,
      ],
      rows,
    });
    triggerFileDownload(
      blob,
      `fgae-finance-dashboard-${data.generatedAt.slice(0, 10)}-${locale}.xlsx`,
    );
  }

  const quickLinks: { href: string; label: string }[] = [];
  if (identity) {
    if (canReadBudgets(identity))
      quickLinks.push({
        href: "/budgets?origin=finance-dashboard",
        label: c.linkBudgets,
      });
    if (canReadAllowances(identity))
      quickLinks.push({
        href: "/allowances?origin=finance-dashboard",
        label: c.linkAllowances,
      });
    if (canReadPayouts(identity))
      quickLinks.push({
        href: "/payouts?origin=finance-dashboard",
        label: c.linkPayouts,
      });
    if (canReadPayments(identity))
      quickLinks.push({
        href: "/payments?origin=finance-dashboard",
        label: c.linkPayments,
      });
    if (canReadReports(identity))
      quickLinks.push({
        href: "/reports?origin=finance-dashboard",
        label: c.linkReports,
      });
  }

  const allowanceCurrencies = data?.allowanceDashboard.currencies ?? [];
  const paymentCurrencies = data?.paymentDashboard.currencies ?? [];
  const primaryAllowance = allowanceCurrencies[0];
  const primaryPayment = paymentCurrencies[0];
  const allowTotalForwarded = allowanceCurrencies.reduce(
    (sum, cur) => sum + cur.statusCounts.FORWARDED_TO_FINANCE,
    0,
  );
  const payPendingProcessing = paymentCurrencies.reduce(
    (sum, cur) => sum + cur.statusCounts.PENDING + cur.statusCounts.PROCESSING,
    0,
  );
  const rejectErr =
    rejectTouched && validateFinanceRejectReason(rejectReason)
      ? c.rejectReasonInvalid
      : null;

  const queueTableLabels = {
    "--label-2": `"${c.scopeCol}"`,
    "--label-3": `"${c.amountCol}"`,
    "--label-4": `"${c.submittedCol}"`,
    "--label-5": `"${c.statusCol}"`,
    "--label-6": `"${c.actionsCol}"`,
  } as CSSProperties;

  const allowCurrencyLabels = {
    "--label-2": `"${c.requestsCol}"`,
    "--label-3": `"${c.requestedCol}"`,
    "--label-4": `"${c.approvedCol}"`,
  } as CSSProperties;

  const payCurrencyLabels = {
    "--label-2": `"${c.paymentsCol}"`,
    "--label-3": `"${c.verifiedCol}"`,
    "--label-4": `"${c.pendingPaymentsMetric}"`,
  } as CSSProperties;

  return (
    <section
      className="workspace-page areas-page review-page finance-page membership-page motion-enter"
      aria-labelledby="finance-dashboard-heading"
    >
      <div className="application-heading">
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 id="finance-dashboard-heading">{c.title}</h1>
          <p className="form-subtitle">{c.intro}</p>
        </div>
      </div>

      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          {c.loading}
        </p>
      )}
      {error === "homeSignInNote" ? (
        <SessionNotice />
      ) : (
        error && (
          <div className="feedback error" role="alert">
            <p>{t(error)}</p>
            <Button className="secondary" onClick={() => void load()}>
              {t("appRetry")}
            </Button>
          </div>
        )
      )}

      {!error && data && (
        <div className="membership-stack">
          {banner && (
            <div className="membership-banner" data-tone="ok" role="status">
              <CheckCircleIcon size={20} aria-hidden="true" />
              <p>{banner}</p>
            </div>
          )}
          {actionError && (
            <div className="feedback error" role="alert">
              <p>{actionError}</p>
            </div>
          )}

          {/* Header toolbar & shortcuts */}
          <section
            className="application-card area-directory"
            aria-labelledby="finance-allowances-heading"
          >
            <div className="task-summary-toolbar has-export-refresh">
              <h2 id="finance-allowances-heading">{c.allowancesHeading}</h2>
              <div className="finance-row-actions">
                <Button
                  className="primary finance-row-btn"
                  type="button"
                  onClick={exportExcel}
                >
                  <DownloadSimpleIcon size={17} aria-hidden="true" />
                  <span>{c.exportExcel}</span>
                </Button>
                <Button
                  className="secondary finance-row-btn"
                  type="button"
                  onClick={exportCsv}
                >
                  <DownloadSimpleIcon size={17} aria-hidden="true" />
                  <span>{c.exportCsv}</span>
                </Button>
              </div>
              <Button
                id="fin-dash-refresh"
                className="secondary facility-refresh"
                aria-label={c.refresh}
                title={c.refresh}
                onClick={() => void load()}
              >
                <ArrowClockwiseIcon size={19} aria-hidden="true" />
              </Button>
            </div>

            {quickLinks.length > 0 && (
              <nav aria-label={c.quickLinksLabel} className="finance-shortcuts">
                {quickLinks.map((link) => (
                  <a
                    key={link.href}
                    className="secondary action-link finance-shortcut-link"
                    href={link.href}
                  >
                    {link.label}
                  </a>
                ))}
              </nav>
            )}

            <dl className="review-facts activity-metrics finance-metrics payment-detail-metrics supervised-task-metrics">
              <div>
                <dt>{c.totalRequestsMetric}</dt>
                <dd>{number(data.allowanceDashboard.totalRequests)}</dd>
              </div>
              <div>
                <dt>{c.forwardedMetric}</dt>
                <dd>{number(allowTotalForwarded)}</dd>
              </div>
              <div>
                <dt>{c.approvedAmountMetric}</dt>
                <dd className="finance-available">
                  {allowanceCurrencies.length === 1 && primaryAllowance
                    ? money(
                        primaryAllowance.approvedAmount,
                        primaryAllowance.currency,
                      )
                    : allowanceCurrencies.length > 1
                      ? allowanceCurrencies
                          .map((cur) => money(cur.approvedAmount, cur.currency))
                          .join(" · ")
                      : "—"}
                </dd>
              </div>
              <div>
                <dt>{c.totalRequestedMetric}</dt>
                <dd>
                  {allowanceCurrencies.length === 1 && primaryAllowance
                    ? money(
                        primaryAllowance.totalRequestedAmount,
                        primaryAllowance.currency,
                      )
                    : allowanceCurrencies.length > 1
                      ? allowanceCurrencies
                          .map((cur) =>
                            money(cur.totalRequestedAmount, cur.currency),
                          )
                          .join(" · ")
                      : "—"}
                </dd>
              </div>
            </dl>

            <h3
              style={{
                marginBottom: "10px",
                fontSize: "13.5px",
                color: "var(--muted)",
              }}
            >
              {c.allowanceBreakdownLabel}
            </h3>
            {allowanceCurrencies.length > 0 ? (
              <>
                <dl
                  className="supervised-task-meta"
                  style={{
                    gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                    marginBottom: allowanceCurrencies.length > 1 ? "16px" : "0",
                  }}
                >
                  {devAllowanceStatuses.map((status) => (
                    <div key={status}>
                      <dt>{c[status]}</dt>
                      <dd>
                        {number(
                          allowanceCurrencies.reduce(
                            (sum, cur) => sum + cur.statusCounts[status],
                            0,
                          ),
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
                {allowanceCurrencies.length > 1 && (
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label={c.allowancesHeading}
                    className="table-wrapper finance-table-wrap"
                  >
                    <table
                      className="finance-table task-table"
                      style={allowCurrencyLabels}
                    >
                      <thead>
                        <tr>
                          <th scope="col">{c.currencyCol}</th>
                          <th scope="col">{c.requestsCol}</th>
                          <th scope="col">{c.requestedCol}</th>
                          <th scope="col">{c.approvedCol}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allowanceCurrencies.map((cur) => (
                          <tr key={cur.currency}>
                            <th scope="row">{cur.currency}</th>
                            <td>{number(cur.requestCount)}</td>
                            <td className="personnel-org-num">
                              {money(cur.totalRequestedAmount, cur.currency)}
                            </td>
                            <td className="personnel-org-num finance-available">
                              {money(cur.approvedAmount, cur.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <p className="workspace-empty">{c.emptyAllowances}</p>
            )}
          </section>

          {/* Payment summary */}
          <section
            className="application-card area-directory"
            aria-labelledby="finance-payments-heading"
          >
            <h2 id="finance-payments-heading" style={{ marginBottom: "16px" }}>
              {c.paymentsHeading}
            </h2>

            <dl className="review-facts activity-metrics finance-metrics payment-detail-metrics supervised-task-metrics">
              <div>
                <dt>{c.totalPaymentsMetric}</dt>
                <dd>{number(data.paymentDashboard.totalPayments)}</dd>
              </div>
              <div>
                <dt>{c.verifiedAmountMetric}</dt>
                <dd className="finance-available">
                  {paymentCurrencies.length === 1 && primaryPayment
                    ? money(
                        primaryPayment.verifiedAmount,
                        primaryPayment.currency,
                      )
                    : paymentCurrencies.length > 1
                      ? paymentCurrencies
                          .map((cur) => money(cur.verifiedAmount, cur.currency))
                          .join(" · ")
                      : "—"}
                </dd>
              </div>
              <div>
                <dt>{c.pendingPaymentsMetric}</dt>
                <dd>{number(payPendingProcessing)}</dd>
              </div>
            </dl>

            <h3
              style={{
                marginBottom: "10px",
                fontSize: "13.5px",
                color: "var(--muted)",
              }}
            >
              {c.paymentBreakdownLabel}
            </h3>
            {paymentCurrencies.length > 0 ? (
              <>
                <dl
                  className="supervised-task-meta"
                  style={{
                    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                    marginBottom: paymentCurrencies.length > 1 ? "16px" : "0",
                  }}
                >
                  {devPaymentStatuses.map((status) => (
                    <div key={status}>
                      <dt>{c[status]}</dt>
                      <dd>
                        {number(
                          paymentCurrencies.reduce(
                            (sum, cur) => sum + cur.statusCounts[status],
                            0,
                          ),
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
                {paymentCurrencies.length > 1 && (
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label={c.paymentsHeading}
                    className="table-wrapper finance-table-wrap"
                  >
                    <table
                      className="finance-table task-table"
                      style={payCurrencyLabels}
                    >
                      <thead>
                        <tr>
                          <th scope="col">{c.currencyCol}</th>
                          <th scope="col">{c.paymentsCol}</th>
                          <th scope="col">{c.verifiedCol}</th>
                          <th scope="col">{c.pendingPaymentsMetric}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paymentCurrencies.map((cur) => (
                          <tr key={cur.currency}>
                            <th scope="row">{cur.currency}</th>
                            <td>{number(cur.totalPayments)}</td>
                            <td className="personnel-org-num finance-available">
                              {money(cur.verifiedAmount, cur.currency)}
                            </td>
                            <td>
                              {number(
                                cur.statusCounts.PENDING +
                                  cur.statusCounts.PROCESSING,
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <p className="workspace-empty">{c.emptyPayments}</p>
            )}
          </section>

          {/* Forwarded allowance review queue */}
          <section
            className="application-card area-directory"
            aria-labelledby="finance-queue-heading"
          >
            <h2 id="finance-queue-heading" style={{ marginBottom: "14px" }}>
              {c.queueHeading}
            </h2>

            {!data.canReviewQueue ? (
              <p className="eval-notice">{c.readOnlyNotice}</p>
            ) : data.queue.length === 0 ? (
              <p className="workspace-empty">{c.emptyQueue}</p>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="finance-queue-caption"
                className="table-wrapper finance-table-wrap"
              >
                <table
                  className="finance-table task-table finance-queue-table"
                  style={queueTableLabels}
                >
                  <caption id="finance-queue-caption">{c.queueCaption}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{c.allowanceCol}</th>
                      <th scope="col">{c.scopeCol}</th>
                      <th scope="col">{c.amountCol}</th>
                      <th scope="col">{c.submittedCol}</th>
                      <th scope="col">{c.statusCol}</th>
                      <th scope="col" className="task-actions-col">
                        {c.actionsCol}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.queue.map((item) => (
                      <tr key={item.id}>
                        <th scope="row">
                          {item.href ? (
                            <a className="activity-title-link" href={item.href}>
                              {item.title}
                            </a>
                          ) : (
                            item.title
                          )}
                          <span className="field-hint finance-cell-sub">
                            {item.volunteerName}
                          </span>
                          {item.selfRequestBlocked && (
                            <span className="field-hint finance-cell-sub">
                              {c.selfApprovalNote}
                            </span>
                          )}
                        </th>
                        <td>
                          <span>{item.projectName}</span>
                          <span className="field-hint finance-cell-sub">
                            {item.branchName}
                          </span>
                        </td>
                        <td className="personnel-org-num finance-available">
                          {money(item.amount, item.currency)}
                        </td>
                        <td>
                          {item.submittedAt ? (
                            <time dateTime={item.submittedAt}>
                              {projectDate(
                                item.submittedAt.slice(0, 10),
                                locale,
                              )}
                            </time>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="task-status-cell">
                          <span
                            className="facility-status"
                            data-state="SUBMITTED"
                          >
                            <span aria-hidden="true" />
                            {c[item.status]}
                          </span>
                        </td>
                        <td className="task-actions-col">
                          <div className="finance-row-actions">
                            <Button
                              className="primary finance-row-btn"
                              disabled={
                                !item.canApprove || actionBusy === item.id
                              }
                              onClick={() => void handleApprove(item)}
                            >
                              {actionBusy === item.id
                                ? c.working
                                : c.approveButton}
                            </Button>
                            <Button
                              className="secondary finance-row-btn"
                              disabled={
                                !item.canReject || actionBusy === item.id
                              }
                              onClick={() => {
                                setRejectTarget(item);
                                setRejectReason("");
                                setRejectTouched(false);
                                setActionError(null);
                              }}
                            >
                              {c.rejectButton}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {rejectTarget && (
              <form
                onSubmit={(e) => void handleRejectSubmit(e)}
                noValidate
                className="supervised-task-card"
                style={{ marginTop: "18px" }}
                aria-labelledby="fin-reject-heading"
              >
                <div className="supervised-task-title-wrap">
                  <h3 id="fin-reject-heading" className="supervised-task-title">
                    {c.rejectFormTitle}
                  </h3>
                  <p className="supervised-task-sub">
                    {rejectTarget.title} · {rejectTarget.volunteerName} ·{" "}
                    {money(rejectTarget.amount, rejectTarget.currency)}
                  </p>
                </div>
                <div className="field">
                  <label htmlFor="fin-reject-reason">
                    {c.rejectReasonLabel}
                  </label>
                  <textarea
                    ref={rejectRef}
                    id="fin-reject-reason"
                    rows={3}
                    maxLength={1000}
                    required
                    value={rejectReason}
                    aria-invalid={rejectErr ? "true" : "false"}
                    aria-describedby={
                      rejectErr ? "fin-reject-error" : "fin-reject-hint"
                    }
                    onChange={(e) => {
                      setRejectReason(e.target.value);
                      setRejectTouched(false);
                    }}
                  />
                  <span id="fin-reject-hint" className="field-hint">
                    {c.rejectReasonHint}
                  </span>
                  {rejectErr && (
                    <span
                      id="fin-reject-error"
                      className="field-error"
                      role="alert"
                    >
                      {rejectErr}
                    </span>
                  )}
                </div>
                <div className="review-actions">
                  <Button
                    className="secondary"
                    type="button"
                    disabled={actionBusy === rejectTarget.id}
                    onClick={() => {
                      setRejectTarget(null);
                      setRejectReason("");
                      setRejectTouched(false);
                    }}
                  >
                    {c.cancelButton}
                  </Button>
                  <Button
                    className="primary"
                    type="submit"
                    disabled={actionBusy === rejectTarget.id}
                  >
                    {actionBusy === rejectTarget.id
                      ? c.working
                      : c.confirmRejectButton}
                  </Button>
                </div>
              </form>
            )}

            <p className="workspace-footnote">{c.footnote}</p>
          </section>
        </div>
      )}
    </section>
  );
}
