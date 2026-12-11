-- Apply once to a database created before operator accounts.
-- Only adds columns, tables and an index; no existing rows are deleted.
BEGIN;
ALTER TABLE "StaffMember" ADD COLUMN "passwordHash" TEXT, ADD COLUMN "username" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "name" TEXT NOT NULL DEFAULT 'Restaurant';
UPDATE "Tenant" SET "name"='Demo restaurant' WHERE "id"='demo';
CREATE TABLE "OperatorAccount" (
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "OperatorAccount_pkey" PRIMARY KEY ("username")
);
CREATE TABLE "OperatorSession" (
    "hash" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OperatorSession_pkey" PRIMARY KEY ("hash"),
    CONSTRAINT "OperatorSession_username_fkey" FOREIGN KEY ("username") REFERENCES "OperatorAccount" ("username") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "StaffMember_username_key" ON "StaffMember" ("username");
COMMIT;
