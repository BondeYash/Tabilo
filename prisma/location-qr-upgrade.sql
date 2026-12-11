-- Add one location QR per branch and a table number unique within each branch.
-- Existing table links, orders and labels remain usable.
BEGIN;
ALTER TABLE "Branch" ADD COLUMN "guestQrHash" TEXT;
ALTER TABLE "DiningTable" ADD COLUMN "number" INTEGER;
WITH parsed AS (
  SELECT "tenantId","branchId","label",substring("label" from '[0-9]{1,4}$')::int AS num
  FROM "DiningTable"
  WHERE "label" ~* '^((demo )?table )?[0-9]{1,4}$'
), unambiguous AS (
  SELECT *,count(*) over (partition by "tenantId","branchId",num) AS matches
  FROM parsed
)
UPDATE "DiningTable" t
SET "number"=u.num
FROM unambiguous u
WHERE t."tenantId"=u."tenantId" AND t."branchId"=u."branchId" AND t."label"=u."label" AND u.matches=1 AND u.num>0;
CREATE UNIQUE INDEX "Branch_guestQrHash_key" ON "Branch" ("guestQrHash");
CREATE UNIQUE INDEX "DiningTable_tenantId_branchId_number_key" ON "DiningTable" ("tenantId","branchId","number");
COMMIT;
