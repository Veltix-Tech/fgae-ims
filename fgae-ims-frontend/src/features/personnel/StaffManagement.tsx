import { useEffect, useMemo, useState, type FormEvent } from "react";
import { staffService } from "@staff-adapter";
import { Button } from "../../components/Button";
import { SessionNotice } from "../../components/SessionNotice";
import { useLocale } from "../../i18n/locale";
import type {
  StaffCreateInput,
  StaffRecord,
  StaffRole,
  StaffSnapshot,
} from "../../services/contracts/staff";
import { staffRoles } from "../../services/contracts/staff";

const emptyForm: StaffCreateInput = {
  email: "",
  firstName: "",
  middleName: "",
  lastName: "",
  phone: "",
  roleCode: "HR",
  organizationId: "",
  areaId: "",
  branchId: "",
};

export function StaffManagement({
  id,
  mode = "list",
}: {
  id?: string;
  mode?: "list" | "detail" | "create" | "edit";
}) {
  const { t } = useLocale();
  const [snapshot, setSnapshot] = useState<StaffSnapshot | null>(null);
  const [record, setRecord] = useState<StaffRecord | null>(null);
  const [form, setForm] = useState<StaffCreateInput>(emptyForm);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createdPassword, setCreatedPassword] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError(null);
    const operation =
      mode === "detail" && id
        ? staffService
            .detail(id, controller.signal)
            .then((result) => setRecord(result.record))
        : mode === "create" || mode === "edit"
          ? Promise.resolve()
          : staffService
              .load({ limit: 100 }, controller.signal)
              .then((result) => setSnapshot(result));
    void operation
      .catch((value) => {
        if (!controller.signal.aborted)
          setError(
            value instanceof Error && "code" in value
              ? String(value.code)
              : "UNAVAILABLE",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [id, mode]);

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!snapshot) return [];
    return snapshot.records.filter(
      (row) =>
        !term ||
        [
          row.name,
          row.email,
          row.phone ?? "",
          ...row.roles.map((role) => role.name),
          ...row.assignments.map(
            (item) => item.branchName ?? item.areaName ?? "",
          ),
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(term),
    );
  }, [search, snapshot]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await staffService.create(form);
      setCreatedPassword(result.initialPassword);
      setRecord(result.staff);
    } catch (value) {
      setError(
        value instanceof Error && "code" in value
          ? String(value.code)
          : "UNAVAILABLE",
      );
    } finally {
      setBusy(false);
    }
  }

  if (busy)
    return (
      <section className="workspace-page personnel-page">
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          {t("personnelLoading")}
        </p>
      </section>
    );
  if (error === "SESSION_EXPIRED")
    return (
      <section className="workspace-page personnel-page">
        <SessionNotice />
      </section>
    );
  if (error)
    return (
      <section className="workspace-page personnel-page">
        <div className="feedback error" role="alert">
          <p>{t(error === "FORBIDDEN" ? "hrDeniedNote" : "hrUnavailable")}</p>
          <Button
            className="secondary"
            onClick={() => window.location.reload()}
          >
            {t("appRetry")}
          </Button>
        </div>
      </section>
    );

  if (mode === "edit")
    return (
      <section className="workspace-page personnel-page">
        <a
          className="text-link"
          href={id ? `/personnel/${encodeURIComponent(id)}` : "/personnel"}
        >
          {t("staffBack")}
        </a>
        <div className="application-heading">
          <div>
            <p className="eyebrow">{t("personnelNav")}</p>
            <h1>{t("staffEditUnavailable")}</h1>
            <p className="form-subtitle">{t("staffEditUnavailableNote")}</p>
          </div>
        </div>
      </section>
    );

  if (mode === "create")
    return (
      <section
        className="workspace-page personnel-page"
        aria-labelledby="staff-create-heading"
      >
        <a className="text-link" href="/personnel">
          {t("staffBack")}
        </a>
        <div className="application-heading">
          <div>
            <p className="eyebrow">{t("personnelNav")}</p>
            <h1 id="staff-create-heading">{t("staffCreateTitle")}</h1>
            <p className="form-subtitle">{t("staffCreateIntro")}</p>
          </div>
        </div>
        {createdPassword ? (
          <section className="application-card">
            <h2>{t("staffSaved")}</h2>
            <p>{t("staffTemporaryPassword")}</p>
            <input
              readOnly
              value={createdPassword}
              type="text"
              aria-label={t("staffTemporaryPassword")}
            />
            <div className="access-actions">
              <a className="secondary action-link" href="/personnel">
                {t("staffBack")}
              </a>
            </div>
          </section>
        ) : (
          <form
            className="application-card"
            onSubmit={(event) => void submit(event)}
            noValidate
          >
            <div className="access-form-grid">
              {(
                [
                  "firstName",
                  "middleName",
                  "lastName",
                  "email",
                  "phone",
                  "organizationId",
                  "areaId",
                  "branchId",
                ] as const
              ).map((field) => (
                <div className="field" key={field}>
                  <label htmlFor={`staff-${field}`}>
                    {t(
                      `staff${field[0]!.toUpperCase()}${field.slice(1)}` as never,
                    )}
                  </label>
                  <input
                    id={`staff-${field}`}
                    value={form[field] ?? ""}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        [field]: event.target.value,
                      }))
                    }
                    required={[
                      "firstName",
                      "lastName",
                      "email",
                      "organizationId",
                    ].includes(field)}
                  />
                </div>
              ))}
              <div className="field">
                <label htmlFor="staff-roleCode">{t("staffRole")}</label>
                <select
                  id="staff-roleCode"
                  value={form.roleCode}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      roleCode: event.target.value as StaffRole,
                    }))
                  }
                >
                  {staffRoles.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="access-actions">
              <Button className="primary" type="submit" disabled={busy}>
                {t("staffSave")}
              </Button>
              <a className="text-link" href="/personnel">
                {t("staffBack")}
              </a>
            </div>
          </form>
        )}
      </section>
    );

  if (mode === "detail" && record)
    return (
      <section className="workspace-page personnel-page">
        <a className="text-link" href="/personnel">
          {t("staffBack")}
        </a>
        <div className="application-heading">
          <div>
            <p className="eyebrow">{t("personnelNav")}</p>
            <h1>{record.name}</h1>
            <p className="form-subtitle">{t("staffReadOnlyDetail")}</p>
          </div>
        </div>
        <section className="application-card">
          <dl className="review-facts">
            <div>
              <dt>{t("staffEmail")}</dt>
              <dd>{record.email}</dd>
            </div>
            <div>
              <dt>{t("staffPhone")}</dt>
              <dd>{record.phone || t("staffNotRecorded")}</dd>
            </div>
            <div>
              <dt>{t("staffStatus")}</dt>
              <dd>{record.status}</dd>
            </div>
            <div>
              <dt>{t("staffRole")}</dt>
              <dd>
                {record.roles.map((role) => role.name).join(", ") ||
                  t("staffNotRecorded")}
              </dd>
            </div>
            <div>
              <dt>{t("staffLocation")}</dt>
              <dd>
                {record.assignments
                  .map(
                    (item) =>
                      item.branchName || item.areaName || item.organizationId,
                  )
                  .join(", ") || t("staffNotRecorded")}
              </dd>
            </div>
            <div>
              <dt>{t("staffCreated")}</dt>
              <dd>
                <time dateTime={record.createdAt}>{record.createdAt}</time>
              </dd>
            </div>
          </dl>
        </section>
      </section>
    );

  return (
    <section
      className="workspace-page personnel-page"
      aria-labelledby="staff-list-heading"
    >
      <div className="application-heading">
        <div>
          <p className="eyebrow">{t("personnelNav")}</p>
          <h1 id="staff-list-heading">{t("staffListTitle")}</h1>
          <p className="form-subtitle">{t("staffListIntro")}</p>
        </div>
        <div className="workspace-controls">
          <a className="primary action-link" href="/personnel/new">
            {t("personnelCreateNav")}
          </a>
        </div>
      </div>
      <section className="application-card area-directory">
        <div className="facility-tools">
          <label className="sr-only" htmlFor="staff-search">
            {t("staffSearch")}
          </label>
          <input
            id="staff-search"
            type="search"
            placeholder={t("staffSearch")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {visible.length ? (
          <ul className="activity-list">
            {visible.map((row) => (
              <li key={row.id}>
                <div className="activity-row-summary">
                  <div>
                    <h2>
                      <a
                        className="activity-title-link"
                        href={`/personnel/${encodeURIComponent(row.id)}`}
                      >
                        {row.name}
                      </a>
                    </h2>
                    <p>{row.email}</p>
                  </div>
                  <div>
                    <p>
                      {row.roles.map((role) => role.name).join(", ") ||
                        t("staffNotRecorded")}
                    </p>
                    <p className="field-hint">
                      {row.assignments
                        .map(
                          (item) =>
                            item.branchName ||
                            item.areaName ||
                            item.organizationId,
                        )
                        .join(", ") || t("staffNotRecorded")}
                    </p>
                  </div>
                  <div>
                    <span className="facility-status" data-state={row.status}>
                      <span aria-hidden="true" />
                      {row.status}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="workspace-empty">{t("staffNoRecords")}</p>
        )}
      </section>
    </section>
  );
}
