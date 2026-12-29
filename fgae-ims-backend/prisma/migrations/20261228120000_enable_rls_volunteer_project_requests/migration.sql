-- New tables must have row level security on (nothing is readable through the public API)
ALTER TABLE "volunteer_project_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "volunteer_project_request_reviews" ENABLE ROW LEVEL SECURITY;