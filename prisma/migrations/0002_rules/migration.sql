-- Rules the database holds even if the app has a bug.

-- Tasks -------------------------------------------------------------------

ALTER TABLE "Task" ADD CONSTRAINT "Task_scope_target" CHECK (
  ("scope" = 'PERSON' AND "ownerId" IS NOT NULL AND "floorId" IS NULL) OR
  ("scope" = 'FLOOR'  AND "ownerId" IS NULL     AND "floorId" IS NOT NULL) OR
  ("scope" = 'HOUSE'  AND "ownerId" IS NULL     AND "floorId" IS NULL)
);
ALTER TABLE "Task" ADD CONSTRAINT "Task_points_positive" CHECK ("agreedPoints" > 0);
ALTER TABLE "PriceProposal" ADD CONSTRAINT "PriceProposal_points_positive" CHECK ("points" > 0);
ALTER TABLE "GridRule" ADD CONSTRAINT "GridRule_points_positive" CHECK ("points" > 0);
ALTER TABLE "GridChange" ADD CONSTRAINT "GridChange_points_positive" CHECK ("newPoints" > 0);
ALTER TABLE "GridChange" ADD CONSTRAINT "GridChange_two_people" CHECK ("agreedById" <> "proposerId");

ALTER TABLE "TaskSeries" ADD CONSTRAINT "TaskSeries_rule" CHECK (
  ("kind" = 'WEEKDAYS' AND cardinality("weekdays") > 0 AND "weekdays" <@ ARRAY[1,2,3,4,5,6,7]) OR
  ("kind" = 'AFTER_DAYS' AND "everyDays" > 0)
);

CREATE UNIQUE INDEX "Task_one_open_per_series" ON "Task" ("seriesId") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "TaskCompletion_one_active" ON "TaskCompletion" ("taskId") WHERE "undoneAt" IS NULL;
CREATE UNIQUE INDEX "PriceProposal_one_pending" ON "PriceProposal" ("taskId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "GridChange_one_pending" ON "GridChange" ("householdId", "effort") WHERE "status" = 'PENDING';

-- Ledger ------------------------------------------------------------------

CREATE UNIQUE INDEX "PointEntry_one_payment" ON "PointEntry" ("completionId") WHERE "kind" = 'EARN';

ALTER TABLE "PointEntry" ADD CONSTRAINT "PointEntry_shape" CHECK (
  ("kind" = 'EARN'          AND "amount" > 0 AND "reversesId" IS NULL) OR
  ("kind" = 'EARN_REVERSAL' AND "amount" < 0 AND "reversesId" IS NOT NULL) OR
  ("kind" = 'SPEND'         AND "amount" < 0 AND "reversesId" IS NULL) OR
  ("kind" = 'REFUND'        AND "amount" > 0 AND "reversesId" IS NOT NULL)
);

CREATE FUNCTION point_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  original "PointEntry"%ROWTYPE;
  balance  bigint;
BEGIN
  -- One writer per player at a time, so the sum below cannot go stale.
  PERFORM 1 FROM "Player" WHERE "id" = NEW."playerId" FOR UPDATE;

  IF NEW."reversesId" IS NOT NULL THEN
    SELECT * INTO original FROM "PointEntry" WHERE "id" = NEW."reversesId";
    IF original."playerId" <> NEW."playerId"
       OR original."amount" <> -NEW."amount"
       OR (NEW."kind" = 'EARN_REVERSAL' AND original."kind" <> 'EARN')
       OR (NEW."kind" = 'REFUND' AND original."kind" <> 'SPEND') THEN
      RAISE EXCEPTION 'point entry does not match the entry it reverses';
    END IF;
  END IF;

  SELECT COALESCE(SUM("amount"), 0) INTO balance FROM "PointEntry" WHERE "playerId" = NEW."playerId";
  IF balance + NEW."amount" < 0 THEN
    RAISE EXCEPTION 'balance cannot go below zero';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "PointEntry_guard" BEFORE INSERT ON "PointEntry"
  FOR EACH ROW EXECUTE FUNCTION point_entry_guard();

CREATE FUNCTION point_entry_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'the points ledger is append-only';
END $$;

CREATE TRIGGER "PointEntry_append_only" BEFORE UPDATE OR DELETE ON "PointEntry"
  FOR EACH ROW EXECUTE FUNCTION point_entry_append_only();
CREATE TRIGGER "PointEntry_no_truncate" BEFORE TRUNCATE ON "PointEntry"
  FOR EACH STATEMENT EXECUTE FUNCTION point_entry_append_only();
