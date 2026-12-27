-- New tables must have row level security on (nothing is readable through the public API)
ALTER TABLE "task_supervisor_assignments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_progress_submissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_progress_reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_progress_evidence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "performance_evaluations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "performance_evaluation_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "performance_evaluation_reviews" ENABLE ROW LEVEL SECURITY;