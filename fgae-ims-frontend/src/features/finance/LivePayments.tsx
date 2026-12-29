import { useCallback, useState } from "react";
import { financePaymentService } from "@payments-adapter";
import { Button } from "../../components/Button";
import { SessionNotice } from "../../components/SessionNotice";
import { useLocale } from "../../i18n/locale";
import { useOrganizationSession } from "../organization/useOrganizationSession";
import {
  canReadFinancePayments,
  type RegistrationPayment,
  type RegistrationPaymentDashboard,
  type RegistrationPaymentList,
} from "../../services/contracts/finance-payments-live";

export function LivePayments({
  id,
  mode = "list",
}: {
  id?: string;
  mode?: "list" | "create" | "detail" | "return";
}) {
  if (mode === "create" || mode === "return") return <LivePaymentUnsupported />;
  if (mode === "detail" && id) return <LivePaymentDetail id={id} />;
  return <LivePaymentList />;
}

function LivePaymentList() {
  const { t } = useLocale();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const loader = useCallback(async (signal: AbortSignal) => {
    const [list, dashboard] = await Promise.all([
      financePaymentService.list(
        {
          page: 1,
          limit: 100,
          ...(from ? { from: new Date(`${from}T00:00:00.000Z`).toISOString() } : {}),
          ...(to ? { to: new Date(`${to}T23:59:59.999Z`).toISOString() } : {}),
        },
        signal,
      ),
      financePaymentService.dashboard(signal),
    ]);
    return { list, dashboard };
  }, [from, to]);
  const { data, busy, error, load } = useOrganizationSession<{
    identity: RegistrationPaymentList["identity"];
    list: RegistrationPaymentList;
    dashboard: RegistrationPaymentDashboard;
  }>(async (signal) => {
    const result = await loader(signal);
    return { identity: result.list.identity, ...result };
  }, canReadFinancePayments);
  return (
    <section
      className="workspace-page finance-page motion-enter"
      aria-labelledby="live-payments-heading"
    >
      <div className="application-heading">
        <div>
          <p className="eyebrow">{t("financeNav")}</p>
          <h1 id="live-payments-heading">Registration payments</h1>
          <p className="form-subtitle">
            Read-only registration-fee payment tracking within your authorized
            scope.
          </p>
        </div>
      </div>
      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading registration payments...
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
        <>
          <section className="application-card">
            <div className="form-grid">
              <label>
                From date
                <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
              </label>
              <label>
                To date
                <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
              </label>
              <div className="form-actions">
                <Button className="secondary" onClick={() => void load()}>
                  Apply filters
                </Button>
              </div>
            </div>
          </section>
          <PaymentSummary dashboard={data.dashboard} />
          <section className="application-card">
            <div className="directory-toolbar">
              <h2>Payment records</h2>
              <Button className="secondary" onClick={() => void load()}>
                Refresh
              </Button>
            </div>
            {data.list.items.length === 0 ? (
              <p>No registration payments are inside your permitted scope.</p>
            ) : (
              <div className="membership-stack">
                {data.list.items.map((item) => (
                  <PaymentRow key={item.id} item={item} />
                ))}
              </div>
            )}
            <p className="field-hint">
              Showing page {data.list.pagination.page} of{" "}
              {Math.max(1, data.list.pagination.totalPages)}.
            </p>
          </section>
        </>
      )}
    </section>
  );
}

function PaymentSummary({
  dashboard,
}: {
  dashboard: RegistrationPaymentDashboard;
}) {
  return (
    <dl className="review-facts activity-metrics finance-metrics">
      {dashboard.currencies.map((currency) => (
        <div key={currency.currency}>
          <dt>{currency.currency} payments</dt>
          <dd>
            {currency.totalPayments} · verified {currency.verifiedAmount}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PaymentRow({ item }: { item: RegistrationPayment }) {
  const person = `${item.application.person.firstName} ${item.application.person.lastName}`;
  return (
    <article className="application-card">
      <div className="directory-toolbar">
        <div>
          <h3>{person}</h3>
          <p className="field-hint">
            Payment {item.id} · Application {item.applicationId}
          </p>
        </div>
        <span className="facility-status" data-state={item.status}>
          <span aria-hidden="true" />
          {item.status}
        </span>
      </div>
      <dl className="review-facts">
        <div>
          <dt>Amount</dt>
          <dd>
            {item.amount} {item.currency}
          </dd>
        </div>
        <div>
          <dt>Branch</dt>
          <dd>{item.application.preferredBranch?.name ?? "Not assigned"}</dd>
        </div>
        <div>
          <dt>Payment reference</dt>
          <dd>{item.paymentReference ?? "Not available"}</dd>
        </div>
        <div>
          <dt>Created</dt>
          <dd>
            <time dateTime={item.createdAt}>
              {new Date(item.createdAt).toLocaleString()}
            </time>
          </dd>
        </div>
      </dl>
      <a
        className="secondary action-link"
        href={`/payments/${encodeURIComponent(item.id)}`}
      >
        View details
      </a>
    </article>
  );
}

function LivePaymentDetail({ id }: { id: string }) {
  const { t } = useLocale();
  const loader = useCallback(
    (signal: AbortSignal) => financePaymentService.detail(id, signal),
    [id],
  );
  const { data, busy, error, load } = useOrganizationSession<{
    identity: RegistrationPaymentList["identity"];
    item: RegistrationPayment;
  }>(loader, canReadFinancePayments);
  return (
    <section
      className="workspace-page finance-page motion-enter"
      aria-labelledby="live-payment-detail-heading"
    >
      <a className="text-link" href="/payments">
        Back to payments
      </a>
      <div className="application-heading">
        <div>
          <p className="eyebrow">{t("financeNav")}</p>
          <h1 id="live-payment-detail-heading">Registration payment detail</h1>
          <p className="form-subtitle">
            Read-only payment and application data returned by Finance.
          </p>
        </div>
      </div>
      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading payment...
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
      {!error && data && <PaymentDetailCard item={data.item} />}
    </section>
  );
}

function PaymentDetailCard({ item }: { item: RegistrationPayment }) {
  const person = `${item.application.person.firstName} ${item.application.person.lastName}`;
  return (
    <section className="application-card">
      <div className="directory-toolbar">
        <div>
          <h2>{person}</h2>
          <p className="field-hint">{item.id}</p>
        </div>
        <span className="facility-status" data-state={item.status}>
          <span aria-hidden="true" />
          {item.status}
        </span>
      </div>
      <dl className="review-facts">
        <div>
          <dt>Amount</dt>
          <dd>
            {item.amount} {item.currency}
          </dd>
        </div>
        <div>
          <dt>Application</dt>
          <dd>
            {item.applicationId} ({item.application.status})
          </dd>
        </div>
        <div>
          <dt>Applicant phone</dt>
          <dd>
            {item.applicantPhone ??
              item.application.person.phone ??
              "Not available"}
          </dd>
        </div>
        <div>
          <dt>Payment reference</dt>
          <dd>{item.paymentReference ?? "Not available"}</dd>
        </div>
        <div>
          <dt>Transaction reference</dt>
          <dd>{item.transactionReference ?? "Not available"}</dd>
        </div>
        <div>
          <dt>Created</dt>
          <dd>{new Date(item.createdAt).toLocaleString()}</dd>
        </div>
        <div>
          <dt>Verified</dt>
          <dd>
            {item.verifiedAt
              ? new Date(item.verifiedAt).toLocaleString()
              : "Not verified"}
          </dd>
        </div>
        <div>
          <dt>Failure reason</dt>
          <dd>{item.failureReason ?? "None"}</dd>
        </div>
      </dl>
    </section>
  );
}

function LivePaymentUnsupported() {
  return (
    <section
      className="workspace-page finance-page motion-enter"
      aria-labelledby="payment-unavailable-heading"
    >
      <div className="application-heading">
        <div>
          <h1 id="payment-unavailable-heading">
            Payment initiation is unavailable
          </h1>
          <p className="form-subtitle">
            Finance exposes registration-payment list, dashboard, and detail
            endpoints only. Telebirr initiation and verification remain in the
            volunteer application payment flow.
          </p>
        </div>
      </div>
    </section>
  );
}
