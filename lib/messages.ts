/**
 * Customizable notification message templates for WhatsApp, Email, and Web Push.
 * Shared between server (`lib/settings.ts`, `lib/draw-runner.ts`) and client
 * (`components/message-settings.tsx`).
 */

export type WhatsAppMessageMode = "text" | "template";

export interface MessageSettings {
  whatsappMode: WhatsAppMessageMode;
  whatsappBody: string;
  whatsappTemplateParam: string;
  emailSubject: string;
  emailBody: string;
  pushTitle: string;
  pushBody: string;
}

export const MESSAGE_DEFAULTS: MessageSettings = {
  whatsappMode: "text",
  whatsappBody:
    'Hi {{giver}}! For "{{draw}}", your secret santa match is {{receiver}}.{{budgetLine}}',
  whatsappTemplateParam: "{{receiver}}",
  emailSubject: "🎁 {{draw}}: your secret santa match",
  emailBody:
    'Hi {{giver}}! For "{{draw}}", your secret santa match is {{receiver}}.{{budgetLine}}',
  pushTitle: "🎁 {{draw}}",
  pushBody: "Your secret santa match is {{receiver}}.",
};

export const MESSAGE_KEYS = Object.keys(MESSAGE_DEFAULTS) as Array<
  keyof MessageSettings
>;

export interface MessageTemplateVars {
  giver: string;
  receiver: string;
  draw: string;
  budget?: number | null;
  revealUrl: string;
}

export const TEMPLATE_PLACEHOLDERS = [
  "{{giver}}",
  "{{receiver}}",
  "{{draw}}",
  "{{budget}}",
  "{{budgetLine}}",
  "{{revealUrl}}",
] as const;

/**
 * Replace `{{variable}}` placeholders in a notification template.
 * Unknown placeholders are left untouched.
 */
export function renderMessageTemplate(
  template: string,
  vars: MessageTemplateVars,
): string {
  const budgetStr = vars.budget != null ? String(vars.budget) : "";
  const budgetLine =
    vars.budget != null ? ` The budget is ${vars.budget}.` : "";

  const map: Record<string, string> = {
    giver: vars.giver,
    receiver: vars.receiver,
    draw: vars.draw,
    budget: budgetStr,
    budgetLine,
    revealUrl: vars.revealUrl,
  };

  return template.replace(/\{\{(\w+)\}\}/g, (full, key: string) =>
    key in map ? map[key] : full,
  );
}
