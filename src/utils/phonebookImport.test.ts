import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractContactsFromPickerResult,
  mergeImportedContacts,
  parseTextOrCsvContacts,
  parseVCardContacts,
  validateImportedContacts,
} from "./phonebookImport.ts";

describe("phonebookImport utilities", () => {
  it("extracts name and primary phone from Contact Picker entries and omits duplicates", () => {
    const first = extractContactsFromPickerResult([
      { name: ["Ama Mensah"], tel: ["+233 24 123 4567", "0200000001"] },
      { name: ["Kwame Boateng"], tel: ["054 987 6543"] },
      { name: ["No Phone"], tel: [] },
    ]);

    assert.equal(first.addedCount, 2);
    assert.equal(first.skippedDuplicates, 0);
    assert.equal(first.contacts[0].fullName, "Ama Mensah");
    assert.equal(first.contacts[0].phone, "+233 24 123 4567");
    assert.equal(first.contacts[1].fullName, "Kwame Boateng");

    const second = extractContactsFromPickerResult(
      [
        { name: ["Ama M."], tel: ["+233241234567"] },
        { name: ["Esi Owusu"], tel: ["0271112233"] },
      ],
      first.contacts,
    );

    assert.equal(second.addedCount, 1);
    assert.equal(second.skippedDuplicates, 1);
    assert.equal(second.contacts.length, 3);
  });

  it("parses folded vCard (.vcf) blocks with FN/N fallback and TEL URIs", () => {
    const vcf = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Dr. Grace Osei",
      "TEL;TYPE=CELL:+233 24 555 0101",
      "ADR:;;12 Cantonments Rd;Accra;;;",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:4.0",
      "N:Appiah;Samuel;;Mr.;",
      "TEL;VALUE=URI:tel:0209998877",
      "END:VCARD",
    ].join("\r\n");

    const parsed = parseVCardContacts(vcf);
    assert.equal(parsed.length, 2);
    assert.deepEqual(parsed[0], { fullName: "Dr. Grace Osei", phone: "+233 24 555 0101" });
    assert.deepEqual(parsed[1], { fullName: "Mr. Samuel Appiah", phone: "0209998877" });
  });

  it("parses CSV, pipe, tab, and inline text contact lists while skipping headers", () => {
    const csv = [
      "Full Name,Location,Phone Number",
      '"Abena, Darko",Accra,+233 24 777 8899',
      "Kofi Asante | 050 444 3322",
      "Yaw Frimpong\t0261239876",
      "Naa Larteley 0558887766",
    ].join("\n");

    const parsed = parseTextOrCsvContacts(csv);
    assert.deepEqual(parsed, [
      { fullName: "Abena, Darko", phone: "+233 24 777 8899" },
      { fullName: "Kofi Asante", phone: "050 444 3322" },
      { fullName: "Yaw Frimpong", phone: "0261239876" },
      { fullName: "Naa Larteley", phone: "0558887766" },
    ]);
  });

  it("validates imported contacts bounds strictly", () => {
    assert.ok(validateImportedContacts([]));

    const valid = mergeImportedContacts([], [{ fullName: "Akosua B", phone: "+233240001122" }]).contacts;
    assert.equal(validateImportedContacts(valid), null);

    assert.ok(
      validateImportedContacts([{ id: "1", fullName: "Test User", phone: "12" }]),
    );
  });
});
