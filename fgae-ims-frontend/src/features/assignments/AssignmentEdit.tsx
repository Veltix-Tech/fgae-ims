import { useEffect, useState } from "react";
import { assignmentService } from "@assignments-adapter";
import { Button } from "../../components/Button";
import type {
  AssignmentDetail,
  AssignmentOptions,
} from "../../services/contracts/assignments";

export function AssignmentEdit({
  detail,
  reload,
}: {
  detail: AssignmentDetail;
  reload: () => Promise<void>;
}) {
  const { record } = detail;
  const [values, setValues] = useState({
    branchId: record.branchId,
    supervisorId: record.supervisorId ?? "",
    healthFacilityId: record.healthFacilityId ?? "",
    startDate: record.startDate,
    endDate: record.endDate ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<AssignmentOptions | null>(null);
  useEffect(() => {
    void assignmentService
      .options()
      .then(setOptions)
      .catch(() => undefined);
  }, []);
  const scopedBranches =
    options?.branches.filter(
      (branch) => !record.areaId || branch.areaId === record.areaId,
    ) ?? [];
  const scopedFacilities =
    options?.facilities.filter(
      (facility) => facility.branchId === values.branchId,
    ) ?? [];
  const scopedSupervisors =
    options?.supervisors.filter(
      (supervisor) =>
        supervisor.branchIds.includes(values.branchId) &&
        (!record.areaId ||
          !supervisor.areaIds?.length ||
          supervisor.areaIds.includes(record.areaId)),
    ) ?? [];
  const update = (key: keyof typeof values, value: string) =>
    setValues((current) =>
      key === "branchId"
        ? { ...current, branchId: value, supervisorId: "", healthFacilityId: "" }
        : { ...current, [key]: value },
    );
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await assignmentService.update({
        id: record.id,
        ...values,
        healthFacilityId: values.healthFacilityId || null,
        endDate: values.endDate || null,
      });
      await reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to update assignment.",
      );
    } finally {
      setBusy(false);
    }
  };
  const transition = async (action: "complete" | "terminate") => {
    if (
      !window.confirm(
        `${action === "complete" ? "Complete" : "Terminate"} this assignment?`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    try {
      await assignmentService[action](record.id);
      window.location.href = `/assignments/${encodeURIComponent(record.id)}`;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : `Unable to ${action} assignment.`,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="form-grid">
      <p className="field-hint">
        Volunteer and project are fixed by the backend. Only deployment fields
        supported by PATCH can be changed.
      </p>
      {error && (
        <p className="feedback error" role="alert">
          {error}
        </p>
      )}
      <label>
        Volunteer
        <input value={record.volunteerName} readOnly />
      </label>
      <label>
        Project
        <input value={record.projectName ?? ""} readOnly />
      </label>
      <label>
        Branch
        <select
          value={values.branchId}
          onChange={(event) => update("branchId", event.target.value)}
          disabled={!options}
        >
          <option value="">Select branch</option>
          {scopedBranches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Supervisor
        <select
          value={values.supervisorId}
          onChange={(event) => update("supervisorId", event.target.value)}
          disabled={!options || !scopedSupervisors.length}
        >
          <option value="">Select supervisor</option>
          {scopedSupervisors.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Health facility
        <select
          value={values.healthFacilityId}
          onChange={(event) => update("healthFacilityId", event.target.value)}
          disabled={!options || !values.branchId || !scopedFacilities.length}
        >
          <option value="">No facility</option>
          {scopedFacilities.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Start date
        <input
          type="date"
          value={values.startDate}
          onChange={(event) => update("startDate", event.target.value)}
        />
      </label>
      <label>
        End date
        <input
          type="date"
          value={values.endDate}
          onChange={(event) => update("endDate", event.target.value)}
        />
      </label>
      <div className="form-actions">
        <Button className="primary" onClick={() => void save()} disabled={busy}>
          {busy ? "Saving..." : "Save changes"}
        </Button>
        {record.state === "ACTIVE" && (
          <>
            <Button
              className="secondary"
              onClick={() => void transition("complete")}
              disabled={busy}
            >
              Complete
            </Button>
            <Button
              className="secondary"
              onClick={() => void transition("terminate")}
              disabled={busy}
            >
              Terminate
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
