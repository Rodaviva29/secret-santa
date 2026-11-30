import { describe, expect, it } from "vitest";
import { parseParticipantsFile, participantsToCsv } from "./participants-io";

describe("participants-io", () => {
  it("exports and re-imports CSV round-trip with accents and commas", () => {
    const original = [
      { name: "João Silva", phone: "351912345678" },
      { name: "Maria, Jr.", phone: null },
    ];
    const csv = participantsToCsv(original);
    expect(csv.startsWith("\uFEFFname,phone")).toBe(true);
    expect(parseParticipantsFile(csv)).toEqual(original);
  });

  it("parses semicolon-delimited Portuguese Excel CSV", () => {
    const csv = "Nome;Telemóvel\nAna Costa;+351 912 345 678\nBruno;\n";
    expect(parseParticipantsFile(csv)).toEqual([
      { name: "Ana Costa", phone: "351912345678" },
      { name: "Bruno", phone: null },
    ]);
  });

  it("parses headerless CSV", () => {
    const csv = "Alice,351911111111\nBob\n";
    expect(parseParticipantsFile(csv)).toEqual([
      { name: "Alice", phone: "351911111111" },
      { name: "Bob", phone: null },
    ]);
  });

  it("parses JSON array or wrapped object", () => {
    const json = JSON.stringify([
      { name: "Alice", phone: "+351 912 000 111" },
      { name: "Bob" },
    ]);
    expect(parseParticipantsFile(json)).toEqual([
      { name: "Alice", phone: "351912000111" },
      { name: "Bob", phone: null },
    ]);

    const wrapped = JSON.stringify({
      participants: [{ nome: "Carlos", telefone: "351999888777" }],
    });
    expect(parseParticipantsFile(wrapped)).toEqual([
      { name: "Carlos", phone: "351999888777" },
    ]);
  });
});
