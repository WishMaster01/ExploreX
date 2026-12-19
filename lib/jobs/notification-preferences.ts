export type QuietHours = { start: string; end: string; timeZone: string };

export function isWithinQuietHours(now: Date, quietHours: QuietHours): boolean {
  try {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      timeZone: quietHours.timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(now);
    const [hour, minute] = formatted.split(":").map(Number);
    const current = hour * 60 + minute;
    const [startHour, startMinute] = quietHours.start.split(":").map(Number);
    const [endHour, endMinute] = quietHours.end.split(":").map(Number);
    const start = startHour * 60 + startMinute;
    const end = endHour * 60 + endMinute;
    return start <= end
      ? current >= start && current < end
      : current >= start || current < end;
  } catch {
    return false;
  }
}
