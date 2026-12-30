import { useEffect, useMemo, useState, type FormEvent } from "react";
import { staffService } from "@staff-adapter";
import { Button } from "../../components/Button";
import { SessionNotice } from "../../components/SessionNotice";
import { useLocale } from "../../i18n/locale";
import type {
  StaffCreateInput,
  StaffCreateOptions,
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
  const [options, setOptions] = useState<StaffCreateOptions | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<Awaited<ReturnType<typeof staffService.importPreview>> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void Promise.resolve().then(() => {
      if (!active || controller.signal.aborted) return;
      setBusy(true);
      setError(null);
      const operation =
        mode === "detail" && id
          ? staffService
              .detail(id, controller.signal)
              .then((result) => setRecord(result.record))
          : mode === "create"
            ? staffService.options(controller.signal).then(setOptions)
          : mode === "edit"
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
    });
    return () => {
      active = false;
      controller.abort();
    };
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

  async function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function previewImport() {
    if (!importFile) return;
    setBusy(true);
    setError(null);
    try {
      setImportPreview(await staffService.importPreview(importFile));
    } catch (value) {
      setError(value instanceof Error && "code" in value ? String(value.code) : "UNAVAILABLE");
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport() {
    if (!importPreview?.validRows.length) return;
    setBusy(true);
    setError(null);
    try {
      await staffService.importConfirm(importPreview.validRows);
      setImportPreview(null);
      setImportFile(null);
    } catch (value) {
      setError(value instanceof Error && "code" in value ? String(value.code) : "UNAVAILABLE");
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
        <section className="application-card">
          <h2>Excel staff import</h2>
          <input
            type="file"
            accept=".xlsx"
            onChange={(event) => setImportFile(event.target.files?.[0] ?? null)}
          />
          <div className="access-actions">
            <Button className="secondary" type="button" onClick={() => void previewImport()} disabled={!importFile || busy}>
              Preview import
            </Button>
            <Button className="secondary" type="button" onClick={async () => {
              const blob = await staffService.downloadImportTemplate();
              await downloadBlob(blob, "staff-import-template.xlsx");
            }}>
              Download template
            </Button>
          </div>
          {importPreview && (
            <p className="field-hint">
              {importPreview.validCount} valid, {importPreview.invalidCount} invalid rows.
            </p>
          )}
          {importPreview?.invalidRows.length ? (
            <ul>{importPreview.invalidRows.map((row) => (
              <li key={row.row}>Row {row.row}: {row.errors.join(", ")}</li>
            ))}</ul>
          ) : null}
          {importPreview?.validRows.length ? (
            <Button className="primary" type="button" onClick={() => void confirmImport()} disabled={busy}>
              Confirm valid rows
            </Button>
          ) : null}
        </section>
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
                <label htmlFor="staff-organizationId">Organization</label>
                <select
                  id="staff-organizationId"
                  value={form.organizationId}
                  onChange={(event) => setForm((current) => ({
                    ...current,
                    organizationId: event.target.value,
                    areaId: "",
                    branchId: "",
                  }))}
                  disabled={!options}
                  required
                >
                  <option value="">Select organization</option>
                  {options?.organizations.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="staff-areaId">Area</label>
                <select
                  id="staff-areaId"
                  value={form.areaId ?? ""}
                  onChange={(event) => setForm((current) => ({
                    ...current,
                    areaId: event.target.value,
                    branchId: "",
                  }))}
                  disabled={!options || !form.organizationId}
                >
                  <option value="">Organization-wide or select area</option>
                  {options?.areas.filter((item) =>
                    item.organizationId === form.organizationId,
                  ).map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="staff-branchId">Branch</label>
                <select
                  id="staff-branchId"
                  value={form.branchId ?? ""}
                  onChange={(event) => setForm((current) => ({
                    ...current,
                    branchId: event.target.value,
                  }))}
                  disabled={!options || !form.organizationId}
                >
                  <option value="">Area-wide or select branch</option>
                  {options?.branches.filter((item) =>
                    item.organizationId === form.organizationId &&
                    (!form.areaId || item.areaId === form.areaId),
                  ).map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </div>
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
          <Button
            className="secondary"
            type="button"
            onClick={async () => {
              const blob = await staffService.exportRecords(
                visible.map((row) => row.id),
              );
              await downloadBlob(blob, "staff-export.xlsx");
            }}
          >
            Export staff
          </Button>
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
