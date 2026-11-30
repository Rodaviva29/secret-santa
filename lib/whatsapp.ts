import "server-only";

/**
 * Meta WhatsApp Cloud API delivery.
 *
 * Replaces the old hardcoded axios call (routes/sorteio.js): phone-number
 * id and template name now come from env, the template name bug is fixed
 * (WA_TEMPLATE_NAME, not the token), and per-recipient errors are
 * collected and returned instead of being swallowed in a console.error.
 */

const GRAPH_VERSION = "v19.0";

export interface SendInput {
  /** recipient phone in international format, digits only e.g. 351912345678 */
  to: string;
  /** "text" sends a free-form WhatsApp message; "template" uses WA_TEMPLATE_NAME. */
  mode?: "text" | "template";
  /** free-form message body when mode === "text" */
  text?: string;
  /** first template body param — always the giver's name (mode === "template") */
  giverName?: string;
  /** second template body param — assignee name, reveal URL, or custom text */
  secondParam?: string;
}

export interface SendResult {
  to: string;
  ok: boolean;
  error?: string;
}

function getBaseConfig() {
  const token = process.env.WA_API_TOKEN;
  const phoneId = process.env.WA_PHONE_NUMBER_ID;
  if (!token || !phoneId) {
    throw new Error(
      "WhatsApp not configured: set WA_API_TOKEN and WA_PHONE_NUMBER_ID.",
    );
  }
  return {
    token,
    phoneId,
    template: process.env.WA_TEMPLATE_NAME,
    language: process.env.WA_TEMPLATE_LANGUAGE ?? "pt_PT",
  };
}

/** True when the env is configured enough to attempt WhatsApp sends. */
export function isWhatsAppConfigured(): boolean {
  return Boolean(process.env.WA_API_TOKEN && process.env.WA_PHONE_NUMBER_ID);
}

async function sendOne(input: SendInput): Promise<SendResult> {
  const { token, phoneId, template, language } = getBaseConfig();
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`;
  const mode = input.mode ?? "template";

  let body: Record<string, unknown>;
  if (mode === "text") {
    body = {
      messaging_product: "whatsapp",
      to: input.to,
      type: "text",
      text: { body: input.text ?? "" },
    };
  } else {
    if (!template) {
      return {
        to: input.to,
        ok: false,
        error: "WA_TEMPLATE_NAME is not set for template mode.",
      };
    }
    body = {
      messaging_product: "whatsapp",
      to: input.to,
      type: "template",
      template: {
        name: template,
        language: { code: language },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: input.giverName ?? "" },
              { type: "text", text: input.secondParam ?? "" },
            ],
          },
        ],
      },
    };
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      return { to: input.to, ok: false, error: `HTTP ${res.status}: ${text}` };
    }
    return { to: input.to, ok: true };
  } catch (e) {
    return {
      to: input.to,
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/** Send to every recipient, collecting per-recipient results. */
export async function sendBatch(inputs: SendInput[]): Promise<SendResult[]> {
  return Promise.all(inputs.map(sendOne));
}
