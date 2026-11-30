export interface ImportedPhonebookContact {
  id: string;
  fullName: string;
  phone: string;
}

export interface ContactPickerEntry {
  name?: string[];
  tel?: string[];
}

export interface ContactsManagerLike {
  select: (
    properties: Array<"name" | "tel" | "email" | "address" | "icon">,
    options?: { multiple?: boolean },
  ) => Promise<ContactPickerEntry[]>;
  getProperties?: () => Promise<string[]>;
}

function makeContactId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `contact-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function getNavigatorContacts(): ContactsManagerLike | null {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as Navigator & { contacts?: ContactsManagerLike };
  if (nav.contacts && typeof nav.contacts.select === "function") {
    return nav.contacts;
  }
  return null;
}

export function supportsNativeContactPicker(): boolean {
  return getNavigatorContacts() !== null;
}

export function isIOSDevice(
  userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "",
  maxTouchPoints = typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0,
): boolean {
  if (!userAgent) return false;
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  // iPadOS reports MacIntel with multi-touch points
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

export async function selectContactsSafely(
  contactsApi: ContactsManagerLike,
): Promise<ContactPickerEntry[] | null> {
  if (!contactsApi || typeof contactsApi.select !== "function") {
    return null;
  }

  let requestedProps: Array<"name" | "tel"> = ["name", "tel"];
  if (typeof contactsApi.getProperties === "function") {
    try {
      const supported = await contactsApi.getProperties();
      if (Array.isArray(supported) && !supported.includes("tel")) {
        return null;
      }
      if (Array.isArray(supported) && !supported.includes("name")) {
        requestedProps = ["tel"] as unknown as Array<"name" | "tel">;
      }
    } catch {
      // Proceed with standard ["name", "tel"] request
    }
  }

  try {
    const entries = await contactsApi.select(requestedProps, { multiple: true });
    return Array.isArray(entries) ? entries : [];
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      const entries = await contactsApi.select(requestedProps);
      return Array.isArray(entries) ? entries : [];
    }
    throw err;
  }
}

export function normalizePhoneValue(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/^tel:/i, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim();
  return cleaned.replace(/\s+/g, " ");
}

export function normalizePhoneDedupeKey(raw: string): string {
  const trimmed = normalizePhoneValue(raw);
  if (!trimmed) return "";
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  return hasPlus ? `+${digits}` : digits;
}

export function mergeImportedContacts(
  existing: ImportedPhonebookContact[],
  incoming: Array<{ fullName: string; phone: string }>,
): { contacts: ImportedPhonebookContact[]; addedCount: number; skippedDuplicates: number } {
  const seenKeys = new Set(
    existing
      .map((item) => normalizePhoneDedupeKey(item.phone))
      .filter((key) => key.length >= 3),
  );

  const next = [...existing];
  let addedCount = 0;
  let skippedDuplicates = 0;

  for (const raw of incoming) {
    const fullName = String(raw.fullName || "").trim();
    const phone = normalizePhoneValue(raw.phone);
    const dedupeKey = normalizePhoneDedupeKey(phone);

    if (!fullName || dedupeKey.length < 3) {
      continue;
    }

    if (seenKeys.has(dedupeKey)) {
      skippedDuplicates += 1;
      continue;
    }

    seenKeys.add(dedupeKey);
    next.push({
      id: makeContactId(),
      fullName: fullName.slice(0, 200),
      phone: phone.slice(0, 50),
    });
    addedCount += 1;
  }

  return { contacts: next, addedCount, skippedDuplicates };
}

export function extractContactsFromPickerResult(
  entries: ContactPickerEntry[],
  existing: ImportedPhonebookContact[] = [],
): { contacts: ImportedPhonebookContact[]; addedCount: number; skippedDuplicates: number } {
  const flattened: Array<{ fullName: string; phone: string }> = [];

  for (const entry of entries || []) {
    const primaryName =
      (entry.name || []).map((n) => String(n || "").trim()).find(Boolean) || "";
    const phones = (entry.tel || [])
      .map((t) => normalizePhoneValue(String(t || "")))
      .filter((t) => normalizePhoneDedupeKey(t).length >= 3);

    if (!phones.length) continue;

    // Import primary phone for the selected contact; if name is blank, use the phone label
    const resolvedName = primaryName || phones[0];
    flattened.push({
      fullName: resolvedName,
      phone: phones[0],
    });
  }

  return mergeImportedContacts(existing, flattened);
}

function decodeQuotedPrintableUtf8(value: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === "=" && /^[0-9A-F]{2}$/i.test(value.slice(i + 1, i + 3))) {
      bytes.push(parseInt(value.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const encoded = new TextEncoder().encode(value[i]);
      for (const b of encoded) bytes.push(b);
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: false }).decode(new Uint8Array(bytes));
  } catch {
    return value;
  }
}

function unescapeVCardValue(value: string): string {
  return value
    .replace(/\\n/gi, " ")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

export function parseVCardContacts(vcfText: string): Array<{ fullName: string; phone: string }> {
  if (!vcfText || !vcfText.trim()) return [];

  // Normalize BOM / UTF-16 null bytes, Quoted-Printable soft line wraps, and RFC 6350 folded lines
  const normalizedText = vcfText
    .replace(/\uFEFF/g, "")
    .split("\0")
    .join("")
    .replace(/=\r?\n/g, "")
    .replace(/\r?\n[ \t]/g, "");

  const cards = normalizedText.split(/END:VCARD/i);
  const results: Array<{ fullName: string; phone: string }> = [];

  for (const block of cards) {
    if (!/BEGIN:VCARD/i.test(block)) continue;
    const lines = block.split(/\r?\n/);

    let fnName = "";
    let structuredName = "";
    let fallbackLabel = "";
    const tels: string[] = [];

    for (const line of lines) {
      const colonIdx = line.indexOf(":");
      if (colonIdx <= 0) continue;

      const propPart = line.slice(0, colonIdx).toUpperCase();
      let rawValue = line.slice(colonIdx + 1).trim();
      if (!rawValue) continue;

      if (/ENCODING=QUOTED-PRINTABLE/i.test(propPart)) {
        rawValue = decodeQuotedPrintableUtf8(rawValue);
      }

      // Apple iOS Contacts frequently prefixes properties with "item1.", "item2.", etc.
      const baseProp = propPart.split(";")[0].replace(/^ITEM\d+\./, "");

      if (baseProp === "FN" && !fnName) {
        fnName = unescapeVCardValue(rawValue);
      } else if (baseProp === "N" && !structuredName) {
        // N:Family;Given;Additional;Prefix;Suffix
        const parts = rawValue.split(";").map((p) => unescapeVCardValue(p));
        const ordered = [parts[3], parts[1], parts[2], parts[0], parts[4]]
          .filter(Boolean)
          .join(" ")
          .trim();
        if (ordered) structuredName = ordered;
      } else if ((baseProp === "NICKNAME" || baseProp === "ORG") && !fallbackLabel) {
        const cleanedLabel = unescapeVCardValue(rawValue.replace(/;/g, " "));
        if (cleanedLabel) fallbackLabel = cleanedLabel;
      } else if (baseProp === "TEL") {
        const cleaned = normalizePhoneValue(rawValue);
        if (normalizePhoneDedupeKey(cleaned).length >= 3) {
          tels.push(cleaned);
        }
      }
    }

    const fullName = fnName || structuredName || fallbackLabel;
    if (fullName && tels.length > 0) {
      results.push({ fullName, phone: tels[0] });
    }
  }

  return results;
}

function splitCsvRow(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

export function parseTextOrCsvContacts(text: string): Array<{ fullName: string; phone: string }> {
  if (!text || !text.trim()) return [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (!lines.length) return [];

  let nameCol = 0;
  let phoneCol = 1;
  let startIndex = 0;

  const detectDelimiter = (line: string): string => {
    if (line.includes("\t")) return "\t";
    if (line.includes("|")) return "|";
    if (line.includes(";") && !line.includes(",")) return ";";
    return ",";
  };

  const firstDelimiter = detectDelimiter(lines[0]);
  const firstCells = splitCsvRow(lines[0], firstDelimiter).map((c) => c.toLowerCase());
  const looksLikeHeader = firstCells.some((cell) =>
    /^(full\s*name|first\s*name|name|contact\s*name|phone|phone\s*number|mobile|tel|contact)$/.test(cell),
  );

  if (looksLikeHeader) {
    startIndex = 1;
    const foundNameIdx = firstCells.findIndex((c) =>
      /(full\s*name|\bname\b|first\s*name)/i.test(c),
    );
    const foundPhoneIdx = firstCells.findIndex((c) =>
      /(phone|mobile|tel|whatsapp|number|contact)/i.test(c) && !/name/i.test(c),
    );
    if (foundNameIdx >= 0) nameCol = foundNameIdx;
    if (foundPhoneIdx >= 0) phoneCol = foundPhoneIdx;
  }

  const parsed: Array<{ fullName: string; phone: string }> = [];

  for (let i = startIndex; i < lines.length; i += 1) {
    const line = lines[i];
    const delimiter = detectDelimiter(line);
    let cells = splitCsvRow(line, delimiter);

    if (cells.length === 1 && /\s{2,}|\s+\+?\d[\d\s\-()]{5,}$/.test(line)) {
      // Handle "Ama Mensah +233 24 123 4567" or "Ama Mensah 0241234567"
      const match = line.match(/^(.*?)\s+(\+?\d[\d\s\-()]{4,})$/);
      if (match) {
        cells = [match[1].trim(), match[2].trim()];
      }
    }

    if (cells.length < 2) continue;

    let rawName = cells[nameCol] ?? cells[0] ?? "";
    let rawPhone = cells[phoneCol] ?? cells[1] ?? "";

    // If delimiter split swapped columns when no header was provided
    if (!looksLikeHeader && !/\d{3,}/.test(rawPhone) && /\d{3,}/.test(rawName)) {
      const tmp = rawName;
      rawName = rawPhone;
      rawPhone = tmp;
    }

    const fullName = rawName.trim();
    const phone = normalizePhoneValue(rawPhone);
    if (fullName && normalizePhoneDedupeKey(phone).length >= 3) {
      parsed.push({ fullName, phone });
    }
  }

  return parsed;
}

export function validateImportedContacts(
  contacts: ImportedPhonebookContact[],
): string | null {
  if (!contacts.length) {
    return "Please import or add at least one contact before submitting.";
  }

  for (let i = 0; i < contacts.length; i += 1) {
    const contact = contacts[i];
    const name = contact.fullName.trim();
    const phone = contact.phone.trim();
    const digits = normalizePhoneDedupeKey(phone).replace(/\D/g, "");

    if (!name || name.length > 200) {
      return `Contact #${i + 1} must have a name between 1 and 200 characters.`;
    }
    if (phone.length < 3 || phone.length > 50 || digits.length < 3) {
      return `Contact "${name}" must have a valid phone number.`;
    }
  }

  return null;
}
