import { describe, expect, it } from "vitest";
import { parseHeartRateMeasurement } from "@/lib/sos/bluetooth-hr";
import {
  deriveDoseState,
  formatTimezoneDiffLabel,
  getLocalDateInTimezone,
  isGameActivelyPlaying,
  isWithinQuietHours,
  localDateTimeToUtcIso,
} from "@/lib/timezone";

describe("timezone & daily window calculations", () => {
  it("computes local YYYY-MM-DD cleanly across midnight in Asia/Dhaka vs America/Toronto", () => {
    // 2026-06-15 20:00 UTC is 2026-06-16 02:00 AM in Dhaka (UTC+6) and 16:00 EDT in Toronto (UTC-4)
    const instant = new Date("2026-06-15T20:00:00Z");
    expect(getLocalDateInTimezone(instant, "Asia/Dhaka")).toBe("2026-06-16");
    expect(getLocalDateInTimezone(instant, "America/Toronto")).toBe("2026-06-15");
  });

  it("converts local HH:mm in Guardian timezone to exact UTC ISO (including DST)", () => {
    // 08:00 AM Dhaka (UTC+6) -> 02:00 UTC
    expect(localDateTimeToUtcIso("2026-06-15", "08:00", "Asia/Dhaka")).toBe(
      "2026-06-15T02:00:00.000Z"
    );
    // 08:00 AM Toronto EDT (UTC-4) -> 12:00 UTC; EST in Jan (UTC-5) -> 13:00 UTC
    expect(
      localDateTimeToUtcIso("2026-07-15", "08:00", "America/Toronto")
    ).toBe("2026-07-15T12:00:00.000Z");
    expect(
      localDateTimeToUtcIso("2026-01-15", "08:00", "America/Toronto")
    ).toBe("2026-01-15T13:00:00.000Z");
  });

  it("formats abroad timezone difference label and handles overnight quiet hours", () => {
    const label = formatTimezoneDiffLabel("Asia/Dhaka", "America/Toronto", "en");
    expect(label).toContain("Dhaka time");
    expect(
      isWithinQuietHours(
        new Date("2026-06-15T17:30:00Z"), // 23:30 in Dhaka
        "Asia/Dhaka",
        "22:00",
        "07:00"
      )
    ).toBe(true);
    expect(
      isWithinQuietHours(
        new Date("2026-06-15T06:00:00Z"), // 12:00 noon in Dhaka
        "Asia/Dhaka",
        "22:00",
        "07:00"
      )
    ).toBe(false);
  });
});

describe("dose state, game presence & Bluetooth HR parsing", () => {
  it("distinguishes upcoming, snoozed, overdue without confirmation, confirmed and skipped", () => {
    const scheduledForUtc = "2026-06-15T08:00:00.000Z";
    const beforeMs = Date.parse("2026-06-15T07:45:00.000Z");
    const afterGraceMs = Date.parse("2026-06-15T08:40:00.000Z");

    expect(
      deriveDoseState(
        { status: "scheduled", scheduledForUtc, snoozedUntilUtc: null },
        beforeMs
      )
    ).toBe("upcoming");

    expect(
      deriveDoseState(
        {
          status: "scheduled",
          scheduledForUtc,
          snoozedUntilUtc: "2026-06-15T09:00:00.000Z",
        },
        afterGraceMs
      )
    ).toBe("snoozed");

    expect(
      deriveDoseState(
        { status: "scheduled", scheduledForUtc, snoozedUntilUtc: null },
        afterGraceMs
      )
    ).toBe("overdue");

    expect(
      deriveDoseState(
        { status: "taken", scheduledForUtc, snoozedUntilUtc: null },
        afterGraceMs
      )
    ).toBe("confirmed");

    expect(
      deriveDoseState(
        { status: "skipped", scheduledForUtc, snoozedUntilUtc: null },
        afterGraceMs
      )
    ).toBe("skipped");
  });

  it("expires active game presence cleanly on inactivity or pause", () => {
    const nowMs = Date.parse("2026-06-15T10:00:00.000Z");
    expect(
      isGameActivelyPlaying(
        { status: "playing", lastActivityAtUtc: "2026-06-15T09:59:10.000Z" },
        nowMs
      )
    ).toBe(true);
    expect(
      isGameActivelyPlaying(
        { status: "playing", lastActivityAtUtc: "2026-06-15T09:57:00.000Z" },
        nowMs
      )
    ).toBe(false);
    expect(
      isGameActivelyPlaying(
        { status: "paused", lastActivityAtUtc: "2026-06-15T09:59:55.000Z" },
        nowMs
      )
    ).toBe(false);
  });

  it("parses standard Bluetooth GATT 0x2A37 8-bit and 16-bit heart rate packets", () => {
    const uint8Buf = new DataView(new Uint8Array([0x00, 74]).buffer);
    expect(parseHeartRateMeasurement(uint8Buf)).toBe(74);

    const uint16Buf = new DataView(new Uint8Array([0x01, 0x82, 0x00]).buffer);
    expect(parseHeartRateMeasurement(uint16Buf)).toBe(130);
  });
});
