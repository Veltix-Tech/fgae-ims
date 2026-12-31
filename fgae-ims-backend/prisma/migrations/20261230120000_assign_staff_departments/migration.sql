-- Existing staff accounts get a department (mapping agreed with the leader). Only fills empty values.
UPDATE "users" SET "departmentId" = (SELECT id FROM "departments" WHERE code = 'SEED-OUT')
WHERE "departmentId" IS NULL
  AND email IN ('seed.pm@example.test', 'seed.volunteer.manager@example.test', 'seed.branch.manager@example.test', 'seed.admin@example.test', 'seed.tigist@example.test');

UPDATE "users" SET "departmentId" = (SELECT id FROM "departments" WHERE code = 'SEED-SRH')
WHERE "departmentId" IS NULL
  AND email IN ('seed.supervisor@example.test', 'seed.finance@example.test');