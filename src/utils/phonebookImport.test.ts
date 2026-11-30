import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractContactsFromPickerResult,
  isIOSDevice,
  mergeImportedContacts,
  parseTextOrCsvContacts,
  parseVCardContacts,
  selectContactsSafely,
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

  it("parses Apple iOS Contacts itemN grouped TEL properties, BOM, and Quoted-Printable names", () => {
    const iosVcf = [
      "\uFEFFBEGIN:VCARD",
      "VERSION:3.0",
      "PRODID:-//Apple Inc.//iPhone OS 18.0//EN",
      "N:Boateng;Adwoa;;;",
      "FN:Adwoa Boateng",
      "item1.TEL;waid=233241112233:+233 24 111 2233",
      "item1.X-ABLabel:Mobile",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:2.1",
      "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Nana=20Kwame=20Osei",
      "TEL;CELL:0551234567",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "ORG:Korle Bu Choir",
      "item2.TEL;type=IPHONE;type=CELL:+233501234567",
      "END:VCARD",
    ].join("\r\n");

    const parsed = parseVCardContacts(iosVcf);
    assert.deepEqual(parsed, [
      { fullName: "Adwoa Boateng", phone: "+233 24 111 2233" },
      { fullName: "Nana Kwame Osei", phone: "0551234567" },
      { fullName: "Korle Bu Choir", phone: "+233501234567" },
    ]);
  });

  it("detects iPhone, iPad, iPod, and iPadOS desktop-mode user agents cleanly", () => {
    assert.equal(
      isIOSDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15"),
      true,
    );
    assert.equal(
      isIOSDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", 5),
      true,
    );
    assert.equal(
      isIOSDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", 0),
      false,
    );
    assert.equal(
      isIOSDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0.0.0 Mobile"),
      false,
    );
  });

  it("retries Contact Picker safely without multiple option if browser rejects options with TypeError", async () => {
    let calls = 0;
    const entries = await selectContactsSafely({
      getProperties: async () => ["name", "tel"],
      select: async (_props, options) => {
        calls += 1;
        if (options && "multiple" in options) {
          throw new TypeError("Unsupported options");
        }
        return [{ name: ["Yaa Asantewaa"], tel: ["0249990000"] }];
      },
    });
    assert.equal(calls, 2);
    assert.deepEqual(entries, [{ name: ["Yaa Asantewaa"], tel: ["0249990000"] }]);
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
