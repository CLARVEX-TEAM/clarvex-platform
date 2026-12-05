-- CreateTable
CREATE TABLE "RolePlay" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "evaluatorId" TEXT NOT NULL,
    "evaluatedId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "modality" TEXT NOT NULL,
    "checks" JSONB NOT NULL,
    "score" INTEGER NOT NULL,
    "didWell" TEXT,
    "missed" TEXT,
    "improve" TEXT,
    "evaluatorSignature" TEXT,
    "evaluatedSignature" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RolePlay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RolePlay_storeId_date_idx" ON "RolePlay"("storeId", "date");

-- CreateIndex
CREATE INDEX "RolePlay_evaluatedId_date_idx" ON "RolePlay"("evaluatedId", "date");

-- AddForeignKey
ALTER TABLE "RolePlay" ADD CONSTRAINT "RolePlay_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePlay" ADD CONSTRAINT "RolePlay_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePlay" ADD CONSTRAINT "RolePlay_evaluatedId_fkey" FOREIGN KEY ("evaluatedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

