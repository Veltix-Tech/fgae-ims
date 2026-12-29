import { useCallback, useState, type FormEvent } from "react";
import { financeAllowanceService } from "@allowances-adapter";
import { Button } from "../../components/Button";
import { SessionNotice } from "../../components/SessionNotice";
import { useLocale } from "../../i18n/locale";
import {
  organizationError,
  useOrganizationSession,
} from "../organization/useOrganizationSession";
import {
  canReviewFinanceAllowance,
  canReviewSupervisorAllowance,
  type FinanceAllowanceQueue,
} from "../../services/contracts/finance-allowances-live";

export function LiveAllowances({
  mode = "list",
}: {
  mode?: "list" | "create" | "detail" | "edit";
}) {
  if (mode === "create") return <LiveAllowanceSubmit />;
  if (mode !== "list") return <LiveUnsupportedAllowance />;
  return <LiveAllowanceQueue />;
}

function LiveAllowanceQueue() {
  const { t } = useLocale();
  const loader = useCallback(
    (signal: AbortSignal) => financeAllowanceService.queue(signal),
    [],
  );
  const { data, busy, error, load } =
    useOrganizationSession<FinanceAllowanceQueue>(
      loader,
      (identity) =>
        canReviewFinanceAllowance(identity) ||
        canReviewSupervisorAllowance(identity),
    );

  return (
    <section
      className="workspace-page finance-page motion-enter"
      aria-labelledby="live-allowances-heading"
    >
      <div className="application-heading">
        <div>
          <p className="eyebrow">{t("financeNav")}</p>
          <h1 id="live-allowances-heading">Allowance review queue</h1>
          <p className="form-subtitle">
            Forwarded allowance requests available to Finance within your
            authorized scope.
          </p>
        </div>
      </div>
      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading allowance requests...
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
        <section className="application-card">
          <div className="directory-toolbar">
            <h2>Forwarded requests</h2>
            <Button className="secondary" onClick={() => void load()}>
              Refresh
            </Button>
          </div>
          {data.requests.length === 0 ? (
            <p>No allowance requests are awaiting Finance review.</p>
          ) : (
            <div className="membership-stack">
              {data.requests.map((request) => (
                <article className="application-card" key={request.id}>
                  <div className="directory-toolbar">
                    <div>
                      <h3>{request.reason}</h3>
                      <p className="field-hint">
                        Request {request.id} · Volunteer {request.volunteerId}
                      </p>
                    </div>
                    <span
                      className="facility-status"
                      data-state={request.status}
                    >
                      <span aria-hidden="true" />
                      {request.status}
                    </span>
                  </div>
                  <dl className="review-facts">
                    <div>
                      <dt>Amount</dt>
                      <dd>
                        {request.amount} {request.currency}
                      </dd>
                    </div>
                    <div>
                      <dt>Assignment</dt>
                      <dd>
                        {request.volunteerAssignmentId ?? "Not specified"}
                      </dd>
                    </div>
                    <div>
                      <dt>Submitted</dt>
                      <dd>
                        <time dateTime={request.submittedAt}>
                          {new Date(request.submittedAt).toLocaleString()}
                        </time>
                      </dd>
                    </div>
                  </dl>
                  <div className="review-actions">
                    {data.stage === "supervisor" ? (
                      <>
                        <Button
                          className="primary"
                          onClick={() =>
                            void transition(request.id, "forward", load)
                          }
                        >
                          Forward to Finance
                        </Button>
                        <RejectButton
                          id={request.id}
                          stage="supervisor"
                          load={load}
                        />
                      </>
                    ) : (
                      <>
                        <Button
                          className="primary"
                          onClick={() =>
                            void transition(request.id, "approve", load)
                          }
                        >
                          Approve
                        </Button>
                        <RejectButton
                          id={request.id}
                          stage="finance"
                          load={load}
                        />
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </section>
  );
}

function RejectButton({
  id,
  stage,
  load,
}: {
  id: string;
  stage: "supervisor" | "finance";
  load: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim().length < 5 || reason.trim().length > 1000) {
      setError("Enter a rejection reason between 5 and 1,000 characters.");
      return;
    }
    await transition(
      id,
      stage === "supervisor" ? "supervisor-reject" : "reject",
      load,
      reason.trim(),
    );
    setOpen(false);
  }
  if (!open)
    return (
      <Button className="secondary" onClick={() => setOpen(true)}>
        Reject
      </Button>
    );
  return (
    <form onSubmit={(event) => void submit(event)}>
      <label htmlFor={`allowance-reject-${id}`}>Reason</label>
      <textarea
        id={`allowance-reject-${id}`}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
          setError("");
        }}
      />
      <Button className="primary" type="submit">
        Confirm rejection
      </Button>
      {error && <p className="field-error">{error}</p>}
    </form>
  );
}

async function transition(
  id: string,
  action: "approve" | "reject" | "forward" | "supervisor-reject",
  load: () => Promise<void>,
  reason?: string,
) {
  if (action === "approve") await financeAllowanceService.financeApprove(id);
  else if (action === "forward") await financeAllowanceService.forward(id);
  else if (action === "supervisor-reject") {
    await financeAllowanceService.supervisorReject(id, reason ?? "");
  } else await financeAllowanceService.financeReject(id, reason ?? "");
  await load();
}

function LiveAllowanceSubmit() {
  const { t } = useLocale();
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("ETB");
  const [reason, setReason] = useState("");
  const [assignment, setAssignment] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await financeAllowanceService.submit({
        amount: Number(amount),
        currency,
        reason,
        ...(assignment.trim()
          ? { volunteerAssignmentId: assignment.trim() }
          : {}),
      });
      setSaved(result.id);
    } catch (err) {
      setError(t(organizationError(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="workspace-page finance-page motion-enter"
      aria-labelledby="allowance-submit-heading"
    >
      <div className="application-heading">
        <div>
          <p className="eyebrow">{t("financeNav")}</p>
          <h1 id="allowance-submit-heading">Submit allowance request</h1>
          <p className="form-subtitle">
            Submit the fields accepted by the Finance backend.
          </p>
        </div>
      </div>
      <section className="application-card">
        {saved ? (
          <>
            <h2>Request submitted</h2>
            <p>Allowance request {saved} was submitted.</p>
          </>
        ) : (
          <form onSubmit={(event) => void submit(event)}>
            <div className="field">
              <label htmlFor="allowance-amount">Amount</label>
              <input
                id="allowance-amount"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="allowance-currency">Currency</label>
              <input
                id="allowance-currency"
                maxLength={3}
                value={currency}
                onChange={(event) =>
                  setCurrency(event.target.value.toUpperCase())
                }
                required
              />
            </div>
            <div className="field">
              <label htmlFor="allowance-reason">Reason</label>
              <textarea
                id="allowance-reason"
                minLength={5}
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="allowance-assignment">
                Volunteer assignment ID (optional)
              </label>
              <input
                id="allowance-assignment"
                value={assignment}
                onChange={(event) => setAssignment(event.target.value)}
              />
            </div>
            {error && (
              <p className="feedback error" role="alert">
                {error}
              </p>
            )}
            <Button className="primary" type="submit" disabled={busy}>
              {busy ? "Submitting..." : "Submit request"}
            </Button>
          </form>
        )}
      </section>
    </section>
  );
}

function LiveUnsupportedAllowance() {
  return (
    <LiveUnavailable
      title="Allowance detail and editing are unavailable"
      body="The Finance backend does not expose generic allowance detail, edit, or delete endpoints. Use the review queue or the supported submit workflow."
    />
  );
}

function LiveUnavailable({ title, body }: { title: string; body: string }) {
  return (
    <section
      className="workspace-page finance-page motion-enter"
      aria-labelledby="finance-unavailable-heading"
    >
      <div className="application-heading">
        <div>
          <h1 id="finance-unavailable-heading">{title}</h1>
          <p className="form-subtitle">{body}</p>
        </div>
      </div>
    </section>
  );
}
