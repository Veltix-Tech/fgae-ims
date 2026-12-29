import { Button } from "../../components/Button";
import {
  canManageAssignment,
  type AssignmentDetail,
} from "../../services/contracts/assignments";

export function AssignmentDetails({ detail }: { detail: AssignmentDetail }) {
  const { identity, record } = detail;
  const manageable = canManageAssignment(identity, record.branchId);
  return (
    <div className="assignment-detail-view">
      <dl className="review-facts">
        <div>
          <dt>Volunteer</dt>
          <dd>{record.volunteerName}</dd>
        </div>
        <div>
          <dt>Volunteer number</dt>
          <dd>{record.volunteerNumber ?? "Unavailable"}</dd>
        </div>
        <div>
          <dt>Project</dt>
          <dd>{record.projectName}</dd>
        </div>
        <div>
          <dt>Branch</dt>
          <dd>
            {record.branchName} ({record.branchCode})
          </dd>
        </div>
        <div>
          <dt>Health facility</dt>
          <dd>{record.healthFacilityName ?? "Not assigned"}</dd>
        </div>
        <div>
          <dt>Supervisor</dt>
          <dd>{record.supervisorName}</dd>
        </div>
        <div>
          <dt>Start date</dt>
          <dd>{record.startDate}</dd>
        </div>
        <div>
          <dt>End date</dt>
          <dd>{record.endDate ?? "Open-ended"}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{record.state}</dd>
        </div>
      </dl>
      {manageable && record.state === "ACTIVE" && (
        <div className="form-actions">
          <a
            className="primary action-link"
            href={`/assignments/${encodeURIComponent(record.id)}/edit`}
          >
            Edit assignment
          </a>
          <Button className="secondary" disabled>
            Complete or terminate in edit view
          </Button>
        </div>
      )}
    </div>
  );
}
