-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PlayerStatus" AS ENUM ('INVITED', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TaskScope" AS ENUM ('PERSON', 'FLOOR', 'HOUSE');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('OPEN', 'DONE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TaskSource" AS ENUM ('NORMAL', 'SOS', 'HELP_DAY', 'GAME');

-- CreateEnum
CREATE TYPE "PriceSource" AS ENUM ('PERSON', 'AGREEMENT', 'FALLBACK', 'SERIES');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('PENDING', 'ACCEPTED', 'COUNTERED', 'WITHDRAWN', 'EXPIRED');

-- CreateEnum
CREATE TYPE "EntryKind" AS ENUM ('EARN', 'EARN_REVERSAL', 'SPEND', 'REFUND');

-- CreateEnum
CREATE TYPE "Effort" AS ENUM ('TINY', 'MEDIUM', 'BIG', 'DREADED');

-- CreateEnum
CREATE TYPE "GridChangeStatus" AS ENUM ('PENDING', 'APPLIED', 'SUPERSEDED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "RepeatKind" AS ENUM ('WEEKDAYS', 'AFTER_DAYS');

-- CreateTable
CREATE TABLE "Household" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Paris',
    "dayStartHour" INTEGER NOT NULL DEFAULT 4,

    CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Floor" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Floor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Player" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "floorId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "oidcSubject" TEXT,
    "founder" BOOLEAN NOT NULL DEFAULT false,
    "status" "PlayerStatus" NOT NULL DEFAULT 'INVITED',
    "away" BOOLEAN NOT NULL DEFAULT false,
    "awayUntil" DATE,
    "preferences" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "playerId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskSeries" (
    "id" UUID NOT NULL,
    "kind" "RepeatKind" NOT NULL,
    "weekdays" INTEGER[],
    "everyDays" INTEGER,
    "agreedPoints" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "nextOn" DATE,

    CONSTRAINT "TaskSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "topic" TEXT,
    "scope" "TaskScope" NOT NULL,
    "ownerId" UUID,
    "floorId" UUID,
    "status" "TaskStatus" NOT NULL DEFAULT 'OPEN',
    "source" "TaskSource" NOT NULL DEFAULT 'NORMAL',
    "dueOn" DATE,
    "needsHome" BOOLEAN NOT NULL DEFAULT true,
    "cantWait" BOOLEAN NOT NULL DEFAULT false,
    "agreedPoints" INTEGER,
    "priceSource" "PriceSource",
    "pricedById" UUID,
    "pricedAt" TIMESTAMPTZ(3),
    "priceClockAt" TIMESTAMPTZ(3) NOT NULL,
    "seriesId" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "archivedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskCompletion" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "playerId" UUID NOT NULL,
    "finishedAt" TIMESTAMPTZ(3) NOT NULL,
    "houseDay" DATE NOT NULL,
    "undoneAt" TIMESTAMPTZ(3),
    "requestKey" TEXT NOT NULL,

    CONSTRAINT "TaskCompletion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceProposal" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "proposerId" UUID NOT NULL,
    "points" INTEGER NOT NULL,
    "status" "ProposalStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PriceProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PointEntry" (
    "id" UUID NOT NULL,
    "playerId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "kind" "EntryKind" NOT NULL,
    "reason" TEXT NOT NULL,
    "completionId" UUID,
    "reversesId" UUID,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PointEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GridRule" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "effort" "Effort" NOT NULL,
    "points" INTEGER NOT NULL,

    CONSTRAINT "GridRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GridChange" (
    "id" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "effort" "Effort" NOT NULL,
    "oldPoints" INTEGER NOT NULL,
    "newPoints" INTEGER NOT NULL,
    "proposerId" UUID NOT NULL,
    "agreedById" UUID,
    "status" "GridChangeStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "appliedAt" TIMESTAMPTZ(3),

    CONSTRAINT "GridChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TodayOrder" (
    "playerId" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "houseDay" DATE NOT NULL,

    CONSTRAINT "TodayOrder_pkey" PRIMARY KEY ("playerId","taskId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Floor_householdId_position_key" ON "Floor"("householdId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Player_oidcSubject_key" ON "Player"("oidcSubject");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Task_householdId_status_idx" ON "Task"("householdId", "status");

-- CreateIndex
CREATE INDEX "TaskCompletion_playerId_houseDay_idx" ON "TaskCompletion"("playerId", "houseDay");

-- CreateIndex
CREATE UNIQUE INDEX "TaskCompletion_playerId_requestKey_key" ON "TaskCompletion"("playerId", "requestKey");

-- CreateIndex
CREATE INDEX "PriceProposal_taskId_idx" ON "PriceProposal"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX "PointEntry_reversesId_key" ON "PointEntry"("reversesId");

-- CreateIndex
CREATE UNIQUE INDEX "PointEntry_playerId_idempotencyKey_key" ON "PointEntry"("playerId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "GridRule_householdId_effort_key" ON "GridRule"("householdId", "effort");

-- AddForeignKey
ALTER TABLE "Floor" ADD CONSTRAINT "Floor_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "Floor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_pricedById_fkey" FOREIGN KEY ("pricedById") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "Floor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "TaskSeries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskCompletion" ADD CONSTRAINT "TaskCompletion_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskCompletion" ADD CONSTRAINT "TaskCompletion_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceProposal" ADD CONSTRAINT "PriceProposal_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceProposal" ADD CONSTRAINT "PriceProposal_proposerId_fkey" FOREIGN KEY ("proposerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointEntry" ADD CONSTRAINT "PointEntry_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointEntry" ADD CONSTRAINT "PointEntry_completionId_fkey" FOREIGN KEY ("completionId") REFERENCES "TaskCompletion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointEntry" ADD CONSTRAINT "PointEntry_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "PointEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GridRule" ADD CONSTRAINT "GridRule_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GridChange" ADD CONSTRAINT "GridChange_householdId_fkey" FOREIGN KEY ("householdId") REFERENCES "Household"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GridChange" ADD CONSTRAINT "GridChange_proposerId_fkey" FOREIGN KEY ("proposerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GridChange" ADD CONSTRAINT "GridChange_agreedById_fkey" FOREIGN KEY ("agreedById") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TodayOrder" ADD CONSTRAINT "TodayOrder_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TodayOrder" ADD CONSTRAINT "TodayOrder_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
