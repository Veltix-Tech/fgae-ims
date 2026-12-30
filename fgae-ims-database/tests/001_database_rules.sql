-- =====================================================================
-- helper: run a statement and compare the outcome with what we expect.
--   expected = 'ok'        -> the statement must succeed
--   expected = '<SQLSTATE>' -> it must fail with that error code
--     23505 unique_violation, 23514 check_violation,
--     23503 foreign_key_violation, P0001 raised by our own trigger
CREATE OR REPLACE FUNCTION pg_temp.expect(label text, stmt text, expected text)
RETURNS text LANGUAGE plpgsql AS $f$
BEGIN
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    IF expected = SQLSTATE THEN
      RETURN 'PASS  ' || label;
    END IF;
    RETURN 'FAIL  ' || label || '  (expected ' || expected || ', got ' || SQLSTATE || ': ' || SQLERRM || ')';
  END;
  IF expected = 'ok' THEN
    RETURN 'PASS  ' || label;
  END IF;
  RETURN 'FAIL  ' || label || '  (expected error ' || expected || ' but the statement succeeded)';
END $f$;

-- helper: a public-API role must not be able to read table data.
CREATE OR REPLACE FUNCTION pg_temp.rls_blocks(role_name text)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE n bigint;
BEGIN
  BEGIN
    EXECUTE format('SET LOCAL ROLE %I', role_name);
    EXECUTE 'SELECT count(*) FROM persons' INTO n;
    EXECUTE 'RESET ROLE';
    IF n = 0 THEN
      RETURN 'PASS  RLS: role ' || role_name || ' sees 0 rows in persons';
    END IF;
    RETURN 'FAIL  RLS: role ' || role_name || ' can read ' || n || ' rows in persons';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RETURN 'PASS  RLS: role ' || role_name || ' has no access to persons';
    WHEN undefined_object OR invalid_parameter_value THEN
      RETURN 'SKIP  RLS: role ' || role_name || ' does not exist in this database';
  END;
END $f$;

DO $test$
DECLARE
  results text[] := ARRAY[]::text[];
  r text;
  n bigint;
  pname text;
  passes int := 0;
  fails int := 0;
  skips int := 0;

  org uuid := gen_random_uuid();
  area uuid := gen_random_uuid();
  branch uuid := gen_random_uuid();
  dept uuid := gen_random_uuid();
  prog uuid := gen_random_uuid();
  proj uuid := gen_random_uuid();
  task uuid := gen_random_uuid();
  p_vol uuid := gen_random_uuid();
  p_other uuid := gen_random_uuid();
  u_sup uuid := gen_random_uuid();
  u_req uuid := gen_random_uuid();
  role_a uuid;
  role_b uuid;
  app uuid := gen_random_uuid();
  vol uuid := gen_random_uuid();
  asg uuid := gen_random_uuid();
  areq uuid := gen_random_uuid();
  disb uuid := gen_random_uuid();
BEGIN
  -- ------------------------------------------------------------------
  -- Test data (created inside this transaction only)
  -- ------------------------------------------------------------------
  INSERT INTO organizations (id, code, name, "updatedAt") VALUES (org, 'ZZ-TEST-ORG', 'ZZ Test Organization', now());
  INSERT INTO areas (id, "organizationId", code, name, "updatedAt") VALUES (area, org, 'ZZ-AREA', 'ZZ Test Area', now());
  INSERT INTO branches (id, "areaId", code, name, "updatedAt") VALUES (branch, area, 'ZZ-BR', 'ZZ Test Branch', now());
  INSERT INTO departments (id, code, name, "updatedAt") VALUES (dept, 'ZZ-DEP', 'ZZ Test Department', now());
  INSERT INTO programs (id, name, "updatedAt") VALUES (prog, 'ZZ Test Program', now());
  INSERT INTO projects (id, "programId", "areaId", "branchId", name, "startDate", "updatedAt") VALUES (proj, prog, area, branch, 'ZZ Test Project', '2026-01-01', now());
  INSERT INTO tasks (id, "projectId", "departmentId", title, "updatedAt") VALUES (task, proj, dept, 'ZZ Task', now());

  INSERT INTO persons (id, "firstName", "lastName", gender, email, phone, "dateOfBirth", "updatedAt")
    VALUES (p_vol, 'Tigist', 'Assefa', 'FEMALE', 'zz-tigist@example.test', '+251900000001', '1998-05-05', now());
  INSERT INTO persons (id, "firstName", "lastName", gender, email, phone, "dateOfBirth", "updatedAt")
    VALUES (p_other, 'Abebe', 'Kebede', 'MALE', 'zz-abebe@example.test', '+251900000002', '1995-03-03', now());

  INSERT INTO users (id, email, "firstName", "lastName", "updatedAt") VALUES (u_sup, 'zz-sup@example.test', 'Sara', 'Supervisor', now());
  INSERT INTO users (id, email, "firstName", "lastName", "updatedAt") VALUES (u_req, 'zz-req@example.test', 'Paul', 'Manager', now());

  INSERT INTO roles (id, code, name, "updatedAt") VALUES (gen_random_uuid(), 'FIELD_SUPERVISOR', 'FIELD SUPERVISOR', now()) ON CONFLICT (code) DO NOTHING;
  INSERT INTO roles (id, code, name, "updatedAt") VALUES (gen_random_uuid(), 'VOLUNTEER', 'VOLUNTEER', now()) ON CONFLICT (code) DO NOTHING;
  SELECT id INTO role_a FROM roles WHERE code = 'FIELD_SUPERVISOR';
  SELECT id INTO role_b FROM roles WHERE code = 'VOLUNTEER';

  INSERT INTO volunteer_applications (id, "personId", "submissionChannel", "departmentId", "preferredBranchId", "updatedAt")
    VALUES (app, p_vol, 'PUBLIC', dept, branch, now());
  INSERT INTO volunteers (id, "personId", "applicationId", "departmentId", "volunteerNumber", "updatedAt")
    VALUES (vol, p_vol, app, dept, 'ZZ-VOL-0001', now());
  INSERT INTO volunteer_assignments (id, "volunteerId", "projectId", "branchId", "supervisorId", "startDate", "updatedAt")
    VALUES (asg, vol, proj, branch, u_sup, '2026-11-01', now());
  INSERT INTO allowance_requests (id, "volunteerId", "requestedById", amount, reason, "updatedAt")
    VALUES (areq, vol, u_req, 500, 'ZZ test', now());
  INSERT INTO allowance_disbursements (id, "allowanceRequestId", method, amount, "recipientPhone", "idempotencyKey")
    VALUES (disb, areq, 'TELEBIRR_BULK', 500, '+251911223344', 'zz-idem-1');

  -- ------------------------------------------------------------------
  -- 1. Attendance partitions
  -- ------------------------------------------------------------------
  results := results || pg_temp.expect('attendance: insert a row for today', format(
    'INSERT INTO volunteer_attendance (id, "activityDate", "assignmentId") VALUES (gen_random_uuid(), current_date, %L)', asg), 'ok');
  SELECT tableoid::regclass::text INTO pname FROM volunteer_attendance WHERE "assignmentId" = asg AND "activityDate" = current_date;
  IF pname LIKE 'volunteer_attendance\_y%' THEN
    results := results || ('PASS  attendance: today lands in a monthly partition (' || pname || ')');
  ELSE
    results := results || ('FAIL  attendance: today landed in ' || coalesce(pname, 'nothing') || ' (create next months'' partitions!)');
  END IF;

  results := results || pg_temp.expect('attendance: a far-future date is accepted', format(
    'INSERT INTO volunteer_attendance (id, "activityDate", "assignmentId") VALUES (gen_random_uuid(), %L, %L)', '2040-01-15', asg), 'ok');
  SELECT tableoid::regclass::text INTO pname FROM volunteer_attendance WHERE "activityDate" = '2040-01-15';
  IF pname = 'volunteer_attendance_default' THEN
    results := results || 'PASS  attendance: a date with no monthly partition goes to the default partition'::text;
  ELSE
    results := results || ('FAIL  attendance: 2040 row landed in ' || coalesce(pname, 'nothing'));
  END IF;

  results := results || pg_temp.expect('attendance: same assignment twice on one day is rejected', format(
    'INSERT INTO volunteer_attendance (id, "activityDate", "assignmentId") VALUES (gen_random_uuid(), current_date, %L)', asg), '23505');
  results := results || pg_temp.expect('attendance: latitude outside -90..90 is rejected', format(
    'INSERT INTO volunteer_attendance (id, "activityDate", "assignmentId", latitude) VALUES (gen_random_uuid(), current_date + 2, %L, 123.4)', asg), '23514');
  results := results || pg_temp.expect('attendance: longitude outside -180..180 is rejected', format(
    'INSERT INTO volunteer_attendance (id, "activityDate", "assignmentId", longitude) VALUES (gen_random_uuid(), current_date + 3, %L, 200)', asg), '23514');
  results := results || pg_temp.expect('attendance: a valid GPS point is accepted', format(
    'INSERT INTO volunteer_attendance (id, "activityDate", "assignmentId", latitude, longitude) VALUES (gen_random_uuid(), current_date + 5, %L, 9.0054, 38.7636)', asg), 'ok');

  -- Partition upkeep (the scheduled job keeps these true)
  SELECT count(*) INTO n FROM generate_series(0, 5) AS i
   WHERE to_regclass(format('public.%I', 'volunteer_attendance_' ||
         to_char(date_trunc('month', current_date) + make_interval(months => i), '"y"YYYY"m"MM'))) IS NULL;
  IF n = 0 THEN
    results := results || 'PASS  partitions: this month and the next 5 all have a partition'::text;
  ELSE
    results := results || ('FAIL  partitions: ' || n || ' of the next 6 months have no partition (run: select public.create_attendance_partitions(24);)');
  END IF;

  SELECT count(*) INTO n FROM volunteer_attendance_default WHERE "activityDate" < current_date + interval '6 months';
  IF n = 0 THEN
    results := results || 'PASS  partitions: no near-term attendance is stuck in the default partition'::text;
  ELSE
    results := results || ('FAIL  partitions: ' || n || ' near-term attendance row(s) sit in the default partition');
  END IF;

  IF to_regprocedure('public.create_attendance_partitions(integer)') IS NULL THEN
    results := results || 'FAIL  partition job: function public.create_attendance_partitions does not exist (apply the partition migration)'::text;
  ELSE
    IF has_function_privilege('anon', 'public.create_attendance_partitions(integer)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.create_attendance_partitions(integer)', 'EXECUTE') THEN
      results := results || 'FAIL  partition job: anon or authenticated can run create_attendance_partitions through the API'::text;
    ELSE
      results := results || 'PASS  partition job: the API roles cannot run create_attendance_partitions'::text;
    END IF;
  END IF;

  -- ------------------------------------------------------------------
  -- 2. Money and dates must make sense
  -- ------------------------------------------------------------------
  results := results || pg_temp.expect('allowance request: amount 0 is rejected', format(
    'INSERT INTO allowance_requests (id, "volunteerId", "requestedById", amount, reason, "updatedAt") VALUES (gen_random_uuid(), %L, %L, 0, %L, now())', vol, u_req, 'ZZ'), '23514');
  results := results || pg_temp.expect('payment: amount 0 is rejected', format(
        'INSERT INTO payments (id, "applicationId", amount, "paymentReference", "merchantOrderId") VALUES (gen_random_uuid(), %L, 0, %L, %L)', app, 'ZZ-PAY-ZERO', 'ZZ-PAY-ZERO'), '23514');
  results := results || pg_temp.expect('disbursement: amount 0 is rejected', format(
    'INSERT INTO allowance_disbursements (id, "allowanceRequestId", method, amount, "recipientPhone", "idempotencyKey") VALUES (gen_random_uuid(), %L, %L, 0, %L, %L)', areq, 'TELEBIRR_BULK', '+251911223344', 'zz-idem-zero'), '23514');
    results := results || pg_temp.expect('project: end date before start date is rejected', format(
    'INSERT INTO projects (id, "programId", "areaId", "branchId", name, "startDate", "endDate", "updatedAt") VALUES (gen_random_uuid(), %L, %L, %L, %L, %L, %L, now())', prog, area, branch, 'ZZ Bad Dates', '2026-12-01', '2026-11-01'), '23514');
  results := results || pg_temp.expect('assignment: end date before start date is rejected', format(
    'INSERT INTO volunteer_assignments (id, "volunteerId", "projectId", "branchId", "supervisorId", "startDate", "endDate", "updatedAt") VALUES (gen_random_uuid(), %L, %L, %L, %L, %L, %L, now())', vol, proj, branch, u_sup, '2026-12-01', '2026-11-01'), '23514');

  -- ------------------------------------------------------------------
  -- 3. Duplicates (idempotency and identity)
  -- ------------------------------------------------------------------
  results := results || pg_temp.expect('payout: reusing an idempotency key is rejected', format(
    'INSERT INTO allowance_disbursements (id, "allowanceRequestId", method, amount, "recipientPhone", "idempotencyKey") VALUES (gen_random_uuid(), %L, %L, 500, %L, %L)', areq, 'TELEBIRR_BULK', '+251911223344', 'zz-idem-1'), '23505');
  results := results || pg_temp.expect('payment: first payment reference is accepted', format(
    'INSERT INTO payments (id, "applicationId", amount, "paymentReference", "merchantOrderId") VALUES (gen_random_uuid(), %L, 150, %L, %L)', app, 'ZZ-PAY-1', 'ZZ-PAY-1'), 'ok');
  results := results || pg_temp.expect('payment: reusing a payment reference is rejected', format(
    'INSERT INTO payments (id, "applicationId", amount, "paymentReference", "merchantOrderId") VALUES (gen_random_uuid(), %L, 150, %L, %L)', app, 'ZZ-PAY-1', 'ZZ-PAY-1'), '23505');
  results := results || pg_temp.expect('person: reusing a phone number is rejected', format(
    'INSERT INTO persons (id, "firstName", "lastName", gender, email, phone, "dateOfBirth", "updatedAt") VALUES (gen_random_uuid(), %L, %L, %L, %L, %L, %L, now())', 'Dup', 'Phone', 'MALE', 'zz-dup@example.test', '+251900000001', '2000-01-01'), '23505');

  -- ------------------------------------------------------------------
  -- 4. Payout ledger protection
  -- ------------------------------------------------------------------
  results := results || pg_temp.expect('ledger: a webhook can set status, provider id and completion time', format(
    'UPDATE allowance_disbursements SET status = %L, "providerTxnId" = %L, "completedAt" = now() WHERE id = %L', 'PAID', 'TB-ZZ-1', disb), 'ok');
  results := results || pg_temp.expect('ledger: changing the amount is blocked', format(
    'UPDATE allowance_disbursements SET amount = 9999 WHERE id = %L', disb), 'P0001');
  results := results || pg_temp.expect('ledger: changing the recipient is blocked', format(
    'UPDATE allowance_disbursements SET "recipientPhone" = %L WHERE id = %L', '+251922000000', disb), 'P0001');
  results := results || pg_temp.expect('ledger: changing the idempotency key is blocked', format(
    'UPDATE allowance_disbursements SET "idempotencyKey" = %L WHERE id = %L', 'zz-new-key', disb), 'P0001');
  results := results || pg_temp.expect('ledger: a PAID payout cannot change status again', format(
    'UPDATE allowance_disbursements SET status = %L WHERE id = %L', 'FAILED', disb), 'P0001');
  results := results || pg_temp.expect('ledger: deleting a payout is blocked', format(
    'DELETE FROM allowance_disbursements WHERE id = %L', disb), 'P0001');
  results := results || pg_temp.expect('ledger: truncating the table is blocked',
    'TRUNCATE allowance_disbursements', 'P0001');

    -- ------------------------------------------------------------------
  -- 4b. Allowance lifecycle and review history
  -- ------------------------------------------------------------------
  results := results || pg_temp.expect('allowance status: SUBMITTED cannot jump to PAID', format(
    'UPDATE allowance_requests SET status = %L WHERE id = %L', 'PAID', areq), 'P0001');
  results := results || pg_temp.expect('allowance status: SUBMITTED can be forwarded to Finance', format(
    'UPDATE allowance_requests SET status = %L WHERE id = %L', 'FORWARDED_TO_FINANCE', areq), 'ok');
  results := results || pg_temp.expect('allowance status: a forwarded request cannot go back to SUBMITTED', format(
    'UPDATE allowance_requests SET status = %L WHERE id = %L', 'SUBMITTED', areq), 'P0001');
  results := results || pg_temp.expect('allowance status: a forwarded request cannot jump to TRANSFER_PROCESSING', format(
    'UPDATE allowance_requests SET status = %L WHERE id = %L', 'TRANSFER_PROCESSING', areq), 'P0001');
  results := results || pg_temp.expect('allowance status: Finance can approve a forwarded request', format(
    'UPDATE allowance_requests SET status = %L WHERE id = %L', 'FINANCE_APPROVED', areq), 'ok');
  results := results || pg_temp.expect('allowance status: an approved request cannot go back to FORWARDED_TO_FINANCE', format(
    'UPDATE allowance_requests SET status = %L WHERE id = %L', 'FORWARDED_TO_FINANCE', areq), 'P0001');
  results := results || pg_temp.expect('review: a Finance approval is accepted', format(
    'INSERT INTO allowance_reviews (id, "allowanceRequestId", "reviewerId", stage, action) VALUES (gen_random_uuid(), %L, %L, %L, %L)', areq, u_req, 'FINANCE', 'APPROVED'), 'ok');
  results := results || pg_temp.expect('review: a rejection without a reason is rejected', format(
    'INSERT INTO allowance_reviews (id, "allowanceRequestId", "reviewerId", stage, action) VALUES (gen_random_uuid(), %L, %L, %L, %L)', areq, u_req, 'FIELD_SUPERVISOR', 'REJECTED'), '23514');
  results := results || pg_temp.expect('review: a forward decision is accepted', format(
    'INSERT INTO allowance_reviews (id, "allowanceRequestId", "reviewerId", stage, action) VALUES (gen_random_uuid(), %L, %L, %L, %L)', areq, u_req, 'FIELD_SUPERVISOR', 'FORWARDED'), 'ok');
  results := results || pg_temp.expect('review: history cannot be edited', format(
    'UPDATE allowance_reviews SET reason = %L WHERE "allowanceRequestId" = %L', 'changed', areq), 'P0001');
  results := results || pg_temp.expect('review: history cannot be deleted', format(
    'DELETE FROM allowance_reviews WHERE "allowanceRequestId" = %L', areq), 'P0001');
  results := results || pg_temp.expect('payout: a second active payout for the same request is rejected', format(
    'INSERT INTO allowance_disbursements (id, "allowanceRequestId", method, amount, "recipientPhone", "idempotencyKey") VALUES (gen_random_uuid(), %L, %L, 500, %L, %L)', areq, 'TELEBIRR_BULK', '+251911223344', 'zz-idem-second'), '23505');

  -- ------------------------------------------------------------------
  -- 5. Roles: one active role per user (leader's rule)
  -- ------------------------------------------------------------------
  results := results || pg_temp.expect('roles: a user can be given a first role', format(
    'INSERT INTO user_roles (id, "userId", "roleId") VALUES (gen_random_uuid(), %L, %L)', u_sup, role_a), 'ok');
  results := results || pg_temp.expect('roles: a second ACTIVE role for the same user is rejected', format(
    'INSERT INTO user_roles (id, "userId", "roleId") VALUES (gen_random_uuid(), %L, %L)', u_sup, role_b), '23505');
  results := results || pg_temp.expect('roles: the first role can be revoked', format(
    'UPDATE user_roles SET "revokedAt" = now() WHERE "userId" = %L', u_sup), 'ok');
  results := results || pg_temp.expect('roles: after revoking, a new role is accepted', format(
    'INSERT INTO user_roles (id, "userId", "roleId") VALUES (gen_random_uuid(), %L, %L)', u_sup, role_b), 'ok');

  -- ------------------------------------------------------------------
  -- 5b. Project approval and tasks
  -- ------------------------------------------------------------------
  results := results || pg_temp.expect('project: REJECTED without a reason is rejected', format(
    'UPDATE projects SET status = %L WHERE id = %L', 'REJECTED', proj), '23514');
  results := results || pg_temp.expect('project: REJECTED with a reason is accepted', format(
    'UPDATE projects SET status = %L, "rejectionReason" = %L WHERE id = %L', 'REJECTED', 'ZZ reason', proj), 'ok');
  results := results || pg_temp.expect('task assignment: first assignment is accepted', format(
    'INSERT INTO task_assignments (id, "taskId", "volunteerAssignmentId", "assignedById", "updatedAt") VALUES (gen_random_uuid(), %L, %L, %L, now())', task, asg, u_sup), 'ok');
  results := results || pg_temp.expect('task assignment: the same task twice for one deployment is rejected', format(
    'INSERT INTO task_assignments (id, "taskId", "volunteerAssignmentId", "assignedById", "updatedAt") VALUES (gen_random_uuid(), %L, %L, %L, now())', task, asg, u_sup), '23505');
  results := results || pg_temp.expect('project: a project without a branch is rejected', format(
    'INSERT INTO projects (id, "programId", "areaId", name, "startDate", "updatedAt") VALUES (gen_random_uuid(), %L, %L, %L, %L, now())', prog, area, 'ZZ No Branch', '2026-01-01'), '23502');
  results := results || pg_temp.expect('branch with projects cannot be deleted', format(
    'DELETE FROM branches WHERE id = %L', branch), '23503');
    results := results || pg_temp.expect('user: a username can be set', format(
    'UPDATE users SET username = %L WHERE id = %L', 'zz-user-one', u_sup), 'ok');
  results := results || pg_temp.expect('user: a duplicate username is rejected', format(
    'UPDATE users SET username = %L WHERE id = %L', 'zz-user-one', u_req), '23505');
  results := results || pg_temp.expect('user: an upper-case username is rejected', format(
    'UPDATE users SET username = %L WHERE id = %L', 'ZZ-Mixed', u_req), '23514');
  results := results || pg_temp.expect('notification: one without any recipient is rejected', format(
    'INSERT INTO notifications (id, type, message) VALUES (gen_random_uuid(), %L, %L)', 'PAYMENT', 'zz'), '23514');
    
  -- ------------------------------------------------------------------
  -- 6. History cannot be deleted from under records that depend on it
  -- ------------------------------------------------------------------
  results := results || pg_temp.expect('project with assignments cannot be deleted', format(
    'DELETE FROM projects WHERE id = %L', proj), '23503');
  results := results || pg_temp.expect('allowance request with a payout cannot be deleted', format(
    'DELETE FROM allowance_requests WHERE id = %L', areq), '23503');
  results := results || pg_temp.expect('person who is a volunteer cannot be deleted', format(
    'DELETE FROM persons WHERE id = %L', p_vol), '23503');
  results := results || pg_temp.expect('branch with an assignment cannot be deleted', format(
    'DELETE FROM branches WHERE id = %L', branch), '23503');

  -- ------------------------------------------------------------------
  -- 7. Row Level Security
  -- ------------------------------------------------------------------
  SELECT count(*) INTO n FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity;
  IF n = 0 THEN
    results := results || 'PASS  RLS: every table in the public schema has it enabled'::text;
  ELSE
    results := results || ('FAIL  RLS: ' || n || ' table(s) in public have RLS off: ' ||
      (SELECT string_agg(tablename, ', ') FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity));
  END IF;
  results := results || pg_temp.rls_blocks('anon');
  results := results || pg_temp.rls_blocks('authenticated');
  SELECT count(*) INTO n FROM persons;
  IF n >= 2 THEN
    results := results || 'PASS  RLS: the backend connection (table owner) can still read its own data'::text;
  ELSE
    results := results || ('FAIL  RLS: the backend connection sees only ' || n || ' persons');
  END IF;

  -- ------------------------------------------------------------------
  -- Report (raising an exception also rolls back every test row)
  -- ------------------------------------------------------------------
  FOREACH r IN ARRAY results LOOP
    IF r LIKE 'PASS%' THEN passes := passes + 1;
    ELSIF r LIKE 'SKIP%' THEN skips := skips + 1;
    ELSE fails := fails + 1; END IF;
  END LOOP;

  IF fails = 0 THEN
    RAISE EXCEPTION E'\n=== ALL % TESTS PASSED (% skipped) ===\n%\n\nNothing was saved: this run always rolls back.',
      passes, skips, array_to_string(results, E'\n');
  ELSE
    RAISE EXCEPTION E'\n=== % TEST(S) FAILED, % passed, % skipped ===\n%\n\nNothing was saved: this run always rolls back.',
      fails, passes, skips, array_to_string(results, E'\n');
  END IF;
END
$test$;
