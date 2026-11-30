import { digitsOnly } from "./phone";

export interface ParticipantRecord {
  name: string;
  phone: string | null;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Serialize participants to a UTF-8 CSV (with BOM so Excel preserves accents).
 */
export function participantsToCsv(
  rows: Array<{ name: string; phone?: string | null }>,
): string {
  const lines = ["name,phone"];
  for (const r of rows) {
    lines.push(
      `${escapeCsvCell(r.name)},${escapeCsvCell(r.phone ? digitsOnly(r.phone) : "")}`,
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

const NAME_HEADERS = new Set(["name", "nome", "participant", "participante"]);
const PHONE_HEADERS = new Set([
  "phone",
  "telefone",
  "telemovel",
  "telemóvel",
  "whatsapp",
  "numero",
  "número",
]);

/**
 * Parse a CSV (comma or semicolon delimited) or JSON file containing
 * participants. Supports optional headers and ignores empty lines.
 */
export function parseParticipantsFile(raw: string): ParticipantRecord[] {
  const text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) return [];

  // JSON format: array of objects or { participants: [...] }
  if (text.startsWith("[") || text.startsWith("{")) {
    const parsed = JSON.parse(text) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as { participants?: unknown }).participants)
        ? (parsed as { participants: unknown[] }).participants
        : null;
    if (!arr) {
      throw new Error("JSON must be an array of { name, phone } objects.");
    }
    const out: ParticipantRecord[] = [];
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const rawName = rec.name ?? rec.nome;
      if (typeof rawName !== "string" || !rawName.trim()) continue;
      const rawPhone =
        rec.phone ?? rec.telefone ?? rec.telemovel ?? rec.whatsapp;
      const cleanedPhone =
        rawPhone != null ? digitsOnly(String(rawPhone)) : "";
      out.push({
        name: rawName.trim(),
        phone: cleanedPhone || null,
      });
    }
    return out;
  }

  // CSV format: detect delimiter (semicolon vs comma) from first non-empty line.
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0)
      ? ";"
      : ",";

  const firstCells = parseCsvLine(firstLine, delimiter).map((c) =>
    c.toLowerCase(),
  );
  let nameIdx = firstCells.findIndex((c) => NAME_HEADERS.has(c));
  let phoneIdx = firstCells.findIndex((c) => PHONE_HEADERS.has(c));
  const hasHeader = nameIdx !== -1 || phoneIdx !== -1;

  if (nameIdx === -1) nameIdx = 0;
  if (phoneIdx === -1) phoneIdx = 1;

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const out: ParticipantRecord[] = [];

  for (const line of dataLines) {
    const cells = parseCsvLine(line, delimiter);
    const name = (cells[nameIdx] ?? "").trim();
    if (!name) continue;
    const phoneDigits = digitsOnly(cells[phoneIdx] ?? "");
    out.push({
      name,
      phone: phoneDigits || null,
    });
  }

  return out;
}
