import { useCallback } from "react";
import { assignmentService } from "@assignments-adapter";
import { Button } from "../../components/Button";
import { SessionNotice } from "../../components/SessionNotice";
import { useOrganizationSession } from "../organization/useOrganizationSession";
import { AreaError } from "../../services/contracts/areas";
import {
  canManageAssignment,
  canReadAssignments,
  canScheduleAssignments,
  type AssignmentDetail,
  type AssignmentRecord,
  type AssignmentSnapshot,
} from "../../services/contracts/assignments";
import { AssignmentDetails } from "./AssignmentDetails";
import { AssignmentEdit } from "./AssignmentEdit";
import { AssignmentEditor } from "./AssignmentEditor";

export function Assignments({
  id,
  mode = "list",
}: {
  id?: string;
  mode?: "list" | "create" | "detail" | "edit";
}) {
  const create = mode === "create";
  const editing = mode === "edit";
  const viewingDetail = mode === "detail";
  const loader = useCallback(
    async (
      signal: AbortSignal,
    ): Promise<AssignmentSnapshot | AssignmentDetail> => {
      if (create) {
        const snapshot = await assignmentService.load(1, 100, signal);
        if (!canScheduleAssignments(snapshot.identity))
          throw new AreaError("FORBIDDEN");
        return snapshot;
      }
      if (id && (editing || viewingDetail))
        return assignmentService.detail(id, signal);
      return assignmentService.load(1, 100, signal);
    },
    [create, editing, id, viewingDetail],
  );
  const { data, busy, error, load } = useOrganizationSession<
    AssignmentSnapshot | AssignmentDetail
  >(loader, canReadAssignments);
  const heading = create
    ? "Create assignment"
    : editing
      ? "Edit assignment"
      : viewingDetail
        ? "Assignment details"
        : "Volunteer assignments";
  return (
    <section
      className="workspace-page assignments-page motion-enter"
      aria-labelledby="assignments-heading"
    >
      {mode !== "list" && (
        <a
          className="text-link"
          href={
            editing && id
              ? `/assignments/${encodeURIComponent(id)}`
              : "/assignments"
          }
        >
          Back to assignments
        </a>
      )}
      <div className="application-heading">
        <div>
          <p className="eyebrow">Volunteer assignments</p>
          <h1 id="assignments-heading">{heading}</h1>
          <p className="form-subtitle">
            Live deployment records from the Volunteer Assignments API.
          </p>
        </div>
      </div>
      {busy && (
        <p className="session-check" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading assignments...
        </p>
      )}
      {error === "homeSignInNote" ? (
        <SessionNotice />
      ) : (
        error && (
          <div className="feedback error" role="alert">
            <p>{error}</p>
            <Button className="secondary" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        )
      )}
      {data &&
        (create ? (
          <AssignmentEditor reload={load} />
        ) : editing ? (
          <AssignmentEdit detail={data as AssignmentDetail} reload={load} />
        ) : viewingDetail ? (
          <AssignmentDetails detail={data as AssignmentDetail} />
        ) : (
          <Directory data={data as AssignmentSnapshot} />
        ))}
    </section>
  );
}

function Directory({ data }: { data: AssignmentSnapshot }) {
  return (
    <div className="directory-shell">
      {canScheduleAssignments(data.identity) && (
        <p>
          <a className="primary action-link" href="/assignments/new">
            Create assignment
          </a>
        </p>
      )}
      {!data.records.length ? (
        <p className="field-hint">
          No assignments were returned for your organization scope.
        </p>
      ) : (
        <ul className="activity-list">
          {data.records.map((record) => (
            <AssignmentRow
              key={record.id}
              record={record}
              identity={data.identity}
            />
          ))}
        </ul>
      )}
      <p className="field-hint">
        Page {data.pagination.page} of {data.pagination.totalPages} ·{" "}
        {data.pagination.total} total assignments
      </p>
    </div>
  );
}

function AssignmentRow({
  record,
  identity,
}: {
  record: AssignmentRecord;
  identity: AssignmentSnapshot["identity"];
}) {
  return (
    <li className="activity-row-summary assignment-row-summary">
      <div className="area-identity">
        <div>
          <h3>
            <a
              className="activity-title-link"
              href={`/assignments/${encodeURIComponent(record.id)}`}
            >
              {record.volunteerName}
            </a>
          </h3>
          <span className="facility-code">
            {record.volunteerNumber ?? "Volunteer"}
          </span>
        </div>
      </div>
      <div className="assignment-work-cell">
        <p className="assignment-activity-name">{record.projectName}</p>
        <p className="field-hint">
          {record.branchName}
          {record.healthFacilityName ? ` · ${record.healthFacilityName}` : ""}
        </p>
      </div>
      <p className="activity-dates-cell">
        {record.startDate} - {record.endDate ?? "Open-ended"}
      </p>
      <div className="activity-badges">
        <span className="facility-status" data-state={record.state}>
          <span aria-hidden="true" />
          {record.state}
        </span>
      </div>
      <p className="activity-places-cell">
        Supervisor: {record.supervisorName}
      </p>
      {canManageAssignment(identity, record.branchId) &&
        record.state === "ACTIVE" && (
          <a
            className="secondary action-link"
            href={`/assignments/${encodeURIComponent(record.id)}/edit`}
          >
            Edit
          </a>
        )}
    </li>
  );
}
