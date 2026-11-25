import { isoDate } from "@pilla/finance";
import { describe, expect, it } from "vitest";
import { addCalendarDays, firstDueDateSuggestion, isNationalHoliday } from "./business-days";

const suggest = (today: string): string => firstDueDateSuggestion(isoDate(today));

describe("firstDueDateSuggestion", () => {
  it("keeps today+30 when it is a business day", () => {
    expect(suggest("2026-11-24")).toBe("2026-12-24");
  });

  it("steps back from a Saturday to Friday", () => {
    expect(suggest("2026-06-18")).toBe("2026-07-17");
  });

  it("steps back from a Sunday to Friday", () => {
    expect(suggest("2026-06-19")).toBe("2026-07-17");
  });

  it("steps back from a fixed holiday (Independence Day, Monday)", () => {
    expect(suggest("2026-08-08")).toBe("2026-09-04");
  });

  it("steps back from Christmas (Friday) to the 24th", () => {
    expect(suggest("2026-11-25")).toBe("2026-12-24");
  });

  it("steps back from Corpus Christi (movable) to Wednesday", () => {
    expect(suggest("2026-05-05")).toBe("2026-06-03");
  });

  it("steps back over Carnival Tuesday and Monday to Friday", () => {
    expect(suggest("2026-01-18")).toBe("2026-02-13");
  });

  it("steps back over Saturday and Good Friday (holiday glued to weekend)", () => {
    expect(suggest("2026-03-05")).toBe("2026-04-02");
  });

  it("steps back from New Year across the year boundary", () => {
    expect(suggest("2026-12-02")).toBe("2026-12-31");
  });

  it("crosses into the next year from a Saturday", () => {
    expect(suggest("2026-12-31")).toBe("2027-01-29");
  });
});

describe("isNationalHoliday", () => {
  it("knows Easter-based holidays in 2026 and 2027", () => {
    for (const date of [
      "2026-02-16",
      "2026-02-17",
      "2026-04-03",
      "2026-06-04",
      "2027-02-08",
      "2027-02-09",
      "2027-03-26",
      "2027-05-27",
    ]) {
      expect(isNationalHoliday(isoDate(date))).toBe(true);
    }
  });

  it("does not flag ordinary days", () => {
    expect(isNationalHoliday(isoDate("2026-11-24"))).toBe(false);
  });
});

describe("addCalendarDays", () => {
  it("handles month, year and leap-year boundaries", () => {
    expect(addCalendarDays(isoDate("2026-12-31"), 1)).toBe("2027-01-01");
    expect(addCalendarDays(isoDate("2028-02-28"), 1)).toBe("2028-02-29");
    expect(addCalendarDays(isoDate("2027-01-01"), -1)).toBe("2026-12-31");
  });
});
