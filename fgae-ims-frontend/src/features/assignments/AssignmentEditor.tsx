import { useEffect, useState } from "react";
import { assignmentService } from "@assignments-adapter";
import { Button } from "../../components/Button";
import type { AssignmentOptions } from "../../services/contracts/assignments";

export function AssignmentEditor({ reload }: { reload: () => Promise<void> }) {
  const [options, setOptions] = useState<AssignmentOptions | null>(null);
  const [values, setValues] = useState({
    volunteerId: "",
    projectId: "",
    branchId: "",
    supervisorId: "",
    healthFacilityId: "",
    startDate: "",
    endDate: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void assignmentService
      .options()
      .then(setOptions)
      .catch(() =>
        setError("Assignment options are unavailable for this account."),
      );
  }, []);

  const update = (key: keyof typeof values, value: string) =>
    setValues((current) => {
      if (key === "projectId")
        return { ...current, projectId: value, branchId: "", supervisorId: "", healthFacilityId: "" };
      if (key === "branchId")
        return { ...current, branchId: value, supervisorId: "", healthFacilityId: "" };
      return { ...current, [key]: value };
    });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await assignmentService.create({
        ...values,
        healthFacilityId: values.healthFacilityId || undefined,
        endDate: values.endDate || undefined,
      });
      await reload();
      window.location.href = "/assignments";
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to create assignment.",
      );
    } finally {
      setSaving(false);
    }
  };

  const selectedProject = options?.projects.find(
    (project) => project.id === values.projectId,
  );
  const scopedBranches = options?.branches.filter(
    (branch) =>
      !selectedProject?.areaId || branch.areaId === selectedProject.areaId,
  ) ?? [];
  const scopedFacilities = options?.facilities.filter(
    (facility) => !values.branchId || facility.branchId === values.branchId,
  ) ?? [];
  const scopedSupervisors = options?.supervisors.filter(
    (supervisor) =>
      (!values.branchId || supervisor.branchIds.includes(values.branchId)) &&
      (!selectedProject?.areaId ||
        !supervisor.areaIds?.length ||
        supervisor.areaIds.includes(selectedProject.areaId)),
  ) ?? [];
  const ready =
    !!options &&
    values.volunteerId !== "" &&
    values.projectId !== "" &&
    values.branchId !== "" &&
    values.supervisorId !== "" &&
    values.startDate !== "" &&
    scopedBranches.length > 0 &&
    options.volunteers.length > 0 &&
    scopedSupervisors.length > 0;
  return (
    <form className="form-grid" onSubmit={submit}>
      <p className="field-hint">
        Only values returned by existing backend APIs are available. Health
        facilities and Field Supervisors are limited to active records in your
        organization scope.
      </p>
      {error && (
        <p className="feedback error" role="alert">
          {error}
        </p>
      )}
      <label>
        Volunteer
        <select
          value={values.volunteerId}
          onChange={(event) => update("volunteerId", event.target.value)}
          disabled={!options}
        >
          <option value="">Select volunteer</option>
          {options?.volunteers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Project
        <select
          value={values.projectId}
          onChange={(event) => update("projectId", event.target.value)}
          disabled={!options}
        >
          <option value="">Select project</option>
          {options?.projects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Branch
        <select
          value={values.branchId}
          onChange={(event) => update("branchId", event.target.value)}
          disabled={!options || !values.projectId}
        >
          <option value="">Select branch</option>
          {scopedBranches.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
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
        <Button className="primary" type="submit" disabled={!ready || saving}>
          {saving ? "Creating..." : "Create assignment"}
        </Button>
      </div>
    </form>
  );
}
