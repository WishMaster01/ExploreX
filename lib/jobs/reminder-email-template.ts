export type ReminderEmailTemplateInput = {
  type: string;
  message: string;
  remindAt: Date;
  timeZone: string;
};

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );
}

export function renderReminderEmail(input: ReminderEmailTemplateInput) {
  let localizedDate: string;
  try {
    localizedDate = new Intl.DateTimeFormat("en", {
      dateStyle: "full",
      timeStyle: "short",
      timeZone: input.timeZone,
    }).format(input.remindAt);
  } catch {
    localizedDate = input.remindAt.toISOString();
  }
  const label = `${input.type.slice(0, 1).toLocaleUpperCase()}${input.type.slice(1).toLocaleLowerCase()} reminder`;
  const safeLabel = escapeHtml(label);
  const safeMessage = escapeHtml(input.message).replace(/\r?\n/g, "<br>");
  const safeDate = escapeHtml(localizedDate);
  return {
    subject: `ExploreX reminder: ${label}`,
    text: `${label}\n\n${input.message}\n\nScheduled for ${localizedDate} (${input.timeZone}).\n\nManage your reminders in ExploreX settings.`,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a"><main style="max-width:560px;margin:24px auto;padding:28px;background:#fff;border-radius:16px"><p style="color:#c2410c;font-size:13px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase">ExploreX</p><h1 style="font-size:24px">${safeLabel}</h1><p style="font-size:16px;line-height:1.6">${safeMessage}</p><p style="font-size:13px;color:#475569">Scheduled for ${safeDate} (${escapeHtml(input.timeZone)}).</p><p style="font-size:12px;color:#64748b">Manage your reminders in ExploreX settings.</p></main></body></html>`,
  };
}
