import { describe, expect, it } from "vitest";
import { MESSAGE_DEFAULTS, renderMessageTemplate } from "./messages";

describe("renderMessageTemplate", () => {
  it("replaces all supported placeholders when budget is set", () => {
    const out = renderMessageTemplate(
      "Olá {{giver}}! Sorteio {{draw}}: tiraste {{receiver}} (limite {{budget}}€). Link: {{revealUrl}}",
      {
        giver: "Alice",
        receiver: "Bob",
        draw: "Natal 2026",
        budget: 20,
        revealUrl: "https://example.com/reveal/abc",
      },
    );
    expect(out).toBe(
      "Olá Alice! Sorteio Natal 2026: tiraste Bob (limite 20€). Link: https://example.com/reveal/abc",
    );
  });

  it("handles missing budget cleanly", () => {
    const out = renderMessageTemplate(MESSAGE_DEFAULTS.emailBody, {
      giver: "Alice",
      receiver: "Bob",
      draw: "Natal 2026",
      budget: null,
      revealUrl: "https://example.com/reveal/abc",
    });
    expect(out).toBe(
      'Hi Alice! For "Natal 2026", your secret santa match is Bob.',
    );
  });

  it("includes budgetLine when budget is present", () => {
    const out = renderMessageTemplate(MESSAGE_DEFAULTS.emailBody, {
      giver: "Alice",
      receiver: "Bob",
      draw: "Natal 2026",
      budget: 25,
      revealUrl: "https://example.com/reveal/abc",
    });
    expect(out).toBe(
      'Hi Alice! For "Natal 2026", your secret santa match is Bob. The budget is 25.',
    );
  });

  it("leaves unknown placeholders untouched", () => {
    const out = renderMessageTemplate("Hi {{giver}} {{unknown}}", {
      giver: "Alice",
      receiver: "Bob",
      draw: "Natal",
      revealUrl: "https://example.com/reveal/abc",
    });
    expect(out).toBe("Hi Alice {{unknown}}");
  });
});
