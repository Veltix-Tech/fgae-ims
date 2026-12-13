import type {
  CreateProjectInput,
  UpdateProjectInput,
  ListProjectsQuery,
} from "./projects.schema.js";

export interface ProjectActor {
  id: string;
  areaIds: readonly string[];
}

export interface ProjectRepository {
  create(data: CreateProjectInput & { createdById: string }): Promise<unknown>;

  findById(id: string): Promise<unknown | null>;

  update(id: string, data: UpdateProjectInput): Promise<unknown>;

  list(query: ListProjectsQuery, actor: ProjectActor): Promise<unknown>;

  submit(id: string, submittedAt: Date): Promise<unknown>;

  review(
    id: string,
    data: {
      status: "APPROVED" | "REJECTED";
      reviewedById: string;
      reviewedAt: Date;
      rejectionReason?: string;
    },
  ): Promise<unknown>;
}

export interface ProjectActor {
  id: string;
  areaIds: readonly string[];
  isSuperAdmin: boolean;
}
