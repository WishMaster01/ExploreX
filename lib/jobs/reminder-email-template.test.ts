import { describe, expect, it } from "vitest";
import { renderReminderEmail } from "./reminder-email-template";

describe("transactional reminder email template", () => {
  it("renders the reminder time in its saved timezone with text and HTML alternatives", () => {
    const result = renderReminderEmail({
      type: "TRIP",
      message: "Check in for the Jaipur trip.",
      remindAt: new Date("2027-01-10T04:30:00Z"),
      timeZone: "Asia/Kolkata",
    });
    expect(result.subject).toContain("Trip reminder");
    expect(result.text).toContain("10:00");
    expect(result.html).toContain("Check in for the Jaipur trip.");
  });

  it("escapes user supplied reminder text before including it in HTML", () => {
    const result = renderReminderEmail({
      type: "booking",
      message: "<script>alert('x')</script>",
      remindAt: new Date("2027-01-10T04:30:00Z"),
      timeZone: "UTC",
    });
    expect(result.html).not.toContain("<script>");
    expect(result.html).toContain("&lt;script&gt;");
    expect(result.text).toContain("<script>alert('x')</script>");
  });
});
