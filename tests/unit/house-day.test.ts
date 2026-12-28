import { describe, expect, it } from "vitest";
import { firstOn, nextOpening } from "@/server/repeats/repeats";
import { houseDay } from "@/server/time/house-day";

const paris = { timezone: "Europe/Paris", dayStartHour: 4 };

describe("the house day", () => {
  it.each([
    ["an ordinary night, 03:59", "2027-01-13T03:59:59+01:00", "2027-01-12"],
    ["an ordinary night, 04:00", "2027-01-13T04:00:00+01:00", "2027-01-13"],
    ["spring, before the change", "2027-03-28T01:59:59+01:00", "2027-03-27"],
    ["spring, just after the change", "2027-03-28T03:00:00+02:00", "2027-03-27"],
    ["spring, 03:59 summer time", "2027-03-28T03:59:59+02:00", "2027-03-27"],
    ["spring, 04:00 summer time", "2027-03-28T04:00:00+02:00", "2027-03-28"],
    ["autumn, 02:30 the first time", "2027-10-31T02:30:00+02:00", "2027-10-30"],
    ["autumn, 02:30 the second time", "2027-10-31T02:30:00+01:00", "2027-10-30"],
    ["autumn, 03:59 winter time", "2027-10-31T03:59:59+01:00", "2027-10-30"],
    ["autumn, 04:00 winter time", "2027-10-31T04:00:00+01:00", "2027-10-31"],
  ])("%s", (_, instant, day) => {
    expect(houseDay(new Date(instant), paris)).toBe(day);
  });
});

describe("the next repeat", () => {
  const mondays = { kind: "WEEKDAYS", weekdays: [1] } as const;
  it("starts on the first chosen day, today included", () => {
    expect(firstOn([1], "2027-01-11")).toBe("2027-01-11");
    expect(firstOn([1, 4], "2027-01-12")).toBe("2027-01-14");
  });
  it("skips the coming day when that copy was done early", () => {
    expect(nextOpening({ ...mondays, weekdays: [1] }, "2027-01-10", "2027-01-11")).toBe("2027-01-18");
  });
  it("drops missed days instead of piling them up", () => {
    expect(nextOpening({ ...mondays, weekdays: [1] }, "2027-01-26", "2027-01-11")).toBe("2027-02-01");
  });
  it("counts days from the finish, across a clock change", () => {
    expect(nextOpening({ kind: "AFTER_DAYS", everyDays: 3 }, "2027-03-27", null)).toBe("2027-03-30");
  });
});
