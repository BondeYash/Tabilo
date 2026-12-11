-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Restaurant',

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Branch" (
    "tenantId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "guestQrHash" TEXT,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("tenantId","id")
);

-- CreateTable
CREATE TABLE "DiningTable" (
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "number" INTEGER,
    "qrHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "DiningTable_pkey" PRIMARY KEY ("tenantId","branchId","label")
);

-- CreateTable
CREATE TABLE "TableSession" (
    "hash" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "tableLabel" TEXT NOT NULL,

    CONSTRAINT "TableSession_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "MenuItem" (
    "tenantId" TEXT NOT NULL,
    "sourceRow" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "english" TEXT NOT NULL,
    "gujarati" TEXT NOT NULL,
    "serving" TEXT NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "pricePaise" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "reviewNote" TEXT NOT NULL,
    "variantNote" TEXT NOT NULL,

    CONSTRAINT "MenuItem_pkey" PRIMARY KEY ("tenantId","sourceRow")
);

-- CreateTable
CREATE TABLE "GuestOrder" (
    "reference" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "tableLabel" TEXT NOT NULL,
    "sessionHash" TEXT NOT NULL,
    "retryKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "totalPaise" INTEGER NOT NULL,
    "lines" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestOrder_pkey" PRIMARY KEY ("reference")
);

-- CreateTable
CREATE TABLE "StaffMember" (
    "id" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "username" TEXT,
    "passwordHash" TEXT,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "StaffMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffSession" (
    "hash" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffSession_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "OrderChange" (
    "reference" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "memberId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderChange_pkey" PRIMARY KEY ("reference","version")
);

-- CreateTable
CREATE TABLE "OperatorAccount" (
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "OperatorAccount_pkey" PRIMARY KEY ("username")
);

-- CreateTable
CREATE TABLE "OperatorSession" (
    "hash" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperatorSession_pkey" PRIMARY KEY ("hash")
);

-- CreateIndex
CREATE UNIQUE INDEX "Branch_guestQrHash_key" ON "Branch"("guestQrHash");

-- CreateIndex
CREATE UNIQUE INDEX "DiningTable_qrHash_key" ON "DiningTable"("qrHash");

-- CreateIndex
CREATE UNIQUE INDEX "DiningTable_tenantId_branchId_number_key" ON "DiningTable"("tenantId", "branchId", "number");

-- CreateIndex
CREATE INDEX "TableSession_expires_idx" ON "TableSession"("expires");

-- CreateIndex
CREATE INDEX "GuestOrder_tenantId_branchId_createdAt_idx" ON "GuestOrder"("tenantId", "branchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GuestOrder_sessionHash_retryKey_key" ON "GuestOrder"("sessionHash", "retryKey");

-- CreateIndex
CREATE UNIQUE INDEX "StaffMember_keyHash_key" ON "StaffMember"("keyHash");

-- CreateIndex
CREATE UNIQUE INDEX "StaffMember_username_key" ON "StaffMember"("username");

-- AddForeignKey
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiningTable" ADD CONSTRAINT "DiningTable_tenantId_branchId_fkey" FOREIGN KEY ("tenantId", "branchId") REFERENCES "Branch"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableSession" ADD CONSTRAINT "TableSession_tenantId_branchId_tableLabel_fkey" FOREIGN KEY ("tenantId", "branchId", "tableLabel") REFERENCES "DiningTable"("tenantId", "branchId", "label") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestOrder" ADD CONSTRAINT "GuestOrder_tenantId_branchId_tableLabel_fkey" FOREIGN KEY ("tenantId", "branchId", "tableLabel") REFERENCES "DiningTable"("tenantId", "branchId", "label") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffMember" ADD CONSTRAINT "StaffMember_tenantId_branchId_fkey" FOREIGN KEY ("tenantId", "branchId") REFERENCES "Branch"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffSession" ADD CONSTRAINT "StaffSession_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "StaffMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderChange" ADD CONSTRAINT "OrderChange_reference_fkey" FOREIGN KEY ("reference") REFERENCES "GuestOrder"("reference") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperatorSession" ADD CONSTRAINT "OperatorSession_username_fkey" FOREIGN KEY ("username") REFERENCES "OperatorAccount"("username") ON DELETE CASCADE ON UPDATE CASCADE;

