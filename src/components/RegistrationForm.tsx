import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { rawSupabase, supabase } from "@/integrations/supabase/client";
import { submitWithBackgroundSync } from "@/integrations/supabase/offlineSubmit";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeCanvas } from "qrcode.react";
import { BookUser, CheckCircle2, ClipboardPaste, Download, FileUp, Plus, Smartphone, Trash2, Users, X } from "lucide-react";
import { BIRTHDAY_MONTHS, buildBirthdayDateString, getDaysInBirthdayMonth } from "@/utils/birthday";
import {
  createSupabaseDirectoryCaller,
  fetchPublicChurchesWithCache,
  fetchPublicInvitersWithCache,
  getCachedPublicChurches,
  getCachedPublicInviters,
} from "@/utils/publicDirectoryCache";
import { chunkArray } from "@/utils/supabasePagination";
import {
  SELF_INVITE_VALUE,
  buildChurchOptions,
  filterInvitersByChurch,
  formatMemberRegistrationError,
  isSelfInviteSelection,
  resolveMemberRegistrationTarget,
  type PublicChurchOption,
  type PublicInviterOption,
} from "@/utils/registration";
import {
  extractContactsFromPickerResult,
  getNavigatorContacts,
  isIOSDevice,
  mergeImportedContacts,
  parseTextOrCsvContacts,
  parseVCardContacts,
  selectContactsSafely,
  supportsNativeContactPicker,
  validateImportedContacts,
  type ImportedPhonebookContact,
} from "@/utils/phonebookImport";

interface BatchSubmitSummary {
  count: number;
  inviterName: string;
  queued?: boolean;
}

function isMissingBatchRpcError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  const message = "message" in err ? String((err as { message?: unknown }).message ?? "") : "";
  return (
    code === "PGRST202" ||
    code === "42883" ||
    /register_members_batch/i.test(message) && /could not find|does not exist/i.test(message)
  );
}

const RegistrationForm = () => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { data: churches = [] } = useQuery<PublicChurchOption[]>({
    queryKey: ["churches-list"],
    initialData: () => {
      const cached = getCachedPublicChurches();
      return cached.length > 0 ? cached : undefined;
    },
    initialDataUpdatedAt: 0,
    queryFn: () =>
      fetchPublicChurchesWithCache(createSupabaseDirectoryCaller(rawSupabase as any)),
  });

  const { data: inviters = [] } = useQuery<PublicInviterOption[]>({
    queryKey: ["inviters"],
    initialData: () => {
      const cached = getCachedPublicInviters();
      return cached.length > 0 ? cached : undefined;
    },
    initialDataUpdatedAt: 0,
    queryFn: () =>
      fetchPublicInvitersWithCache(createSupabaseDirectoryCaller(rawSupabase as any)),
  });

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    occupation: "",
    location: "",
    birthMonth: "",
    birthDay: "",
    churchId: "",
    inviterId: "",
  });
  const [importedContacts, setImportedContacts] = useState<ImportedPhonebookContact[]>([]);
  const [phonebookDialogOpen, setPhonebookDialogOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [registeredMember, setRegisteredMember] = useState<{ id: string; name: string; queued?: boolean } | null>(null);
  const [batchResult, setBatchResult] = useState<BatchSubmitSummary | null>(null);

  const isBatchMode = importedContacts.length > 0;
  const hasNativePicker = supportsNativeContactPicker();
  const isIOS = isIOSDevice();
  const churchOptions = buildChurchOptions(churches, inviters);
  const isSelfInvite = isSelfInviteSelection(form.inviterId);
  const filteredInviters = filterInvitersByChurch(inviters, form.churchId);

  const birthdayDays = Array.from(
    { length: getDaysInBirthdayMonth(form.birthMonth || "01") },
    (_, index) => String(index + 1).padStart(2, "0"),
  );

  const applyMergedContacts = (incoming: Array<{ fullName: string; phone: string }>) => {
    const merged = mergeImportedContacts(importedContacts, incoming);
    if (merged.addedCount === 0 && merged.skippedDuplicates === 0) {
      toast.error("No contacts with a valid name and phone number were found.");
      return 0;
    }
    setImportedContacts(merged.contacts);
    if (merged.addedCount > 0) {
      const dupNote = merged.skippedDuplicates > 0 ? ` (${merged.skippedDuplicates} duplicates skipped)` : "";
      toast.success(`Imported ${merged.addedCount} contact${merged.addedCount === 1 ? "" : "s"}${dupNote}.`);
    } else if (merged.skippedDuplicates > 0) {
      toast.info("All selected contacts are already in your import list.");
    }
    return merged.addedCount;
  };

  const importRawContactText = (rawText: string, fileName = ""): number => {
    const isVCard = /\.vcf$/i.test(fileName) || /BEGIN:VCARD/i.test(rawText);
    const parsed = isVCard ? parseVCardContacts(rawText) : parseTextOrCsvContacts(rawText);
    return applyMergedContacts(parsed);
  };

  const handleOpenPhonebook = async () => {
    const contactsApi = getNavigatorContacts();
    if (contactsApi) {
      try {
        const picked = await selectContactsSafely(contactsApi);
        if (picked && picked.length > 0) {
          const extracted = extractContactsFromPickerResult(picked, importedContacts);
          if (extracted.addedCount === 0 && extracted.skippedDuplicates === 0) {
            toast.error("Selected contacts must include a phone number.");
            return;
          }
          setImportedContacts(extracted.contacts);
          if (extracted.addedCount > 0) {
            toast.success(
              `Imported ${extracted.addedCount} phonebook contact${extracted.addedCount === 1 ? "" : "s"} (Name & Phone only).`,
            );
          } else {
            toast.info("Selected contacts were already imported.");
          }
          return;
        }
        if (picked && picked.length === 0) {
          return;
        }
      } catch (err: unknown) {
        const errName = err instanceof Error ? err.name : "";
        if (errName === "AbortError") {
          return;
        }
        // Fallback cleanly to the cross-platform / iOS import modal
      }
    }
    setPhonebookDialogOpen(true);
  };

  const handleContactsFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      importRawContactText(text, file.name);
    } catch {
      toast.error("Could not read that contacts file. Please try a .vcf or .csv file.");
    }
  };

  const handlePasteFromClipboard = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.readText) {
      toast.info("Paste your contacts into the box below to import them.");
      return;
    }
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText || !clipText.trim()) {
        toast.info("Clipboard is empty. Copy contacts from your Contacts app first.");
        return;
      }
      const added = importRawContactText(clipText);
      if (added === 0 && !/BEGIN:VCARD/i.test(clipText)) {
        setPasteText(clipText);
      }
    } catch {
      toast.info("Long-press inside the Paste Contacts box below and tap Paste.");
    }
  };

  const handleAddPastedContacts = () => {
    if (!pasteText.trim()) {
      toast.error("Paste one or more contacts first (e.g. Name, Phone).");
      return;
    }
    const added = importRawContactText(pasteText);
    if (added > 0) {
      setPasteText("");
    }
  };

  const handleAddManualRow = () => {
    if (!manualName.trim() || !manualPhone.trim()) {
      toast.error("Enter both a contact name and phone number.");
      return;
    }
    const added = applyMergedContacts([{ fullName: manualName.trim(), phone: manualPhone.trim() }]);
    if (added > 0) {
      setManualName("");
      setManualPhone("");
    }
  };

  const handleUpdateImportedContact = (id: string, field: "fullName" | "phone", value: string) => {
    setImportedContacts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    );
  };

  const handleRemoveImportedContact = (id: string) => {
    setImportedContacts((prev) => prev.filter((item) => item.id !== id));
  };

  const handleChurchChange = (nextChurchId: string) => {
    setForm((p) => ({
      ...p,
      churchId: nextChurchId,
      inviterId: "",
    }));
  };

  const handleSubmitBatch = async () => {
    const validationError = validateImportedContacts(importedContacts);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    const target = resolveMemberRegistrationTarget(form.churchId, form.inviterId);
    if (target.ok === false) {
      toast.error(target.error);
      return;
    }

    setLoading(true);
    try {
      const inviterObj = target.inviterId ? inviters.find((inv) => inv.id === target.inviterId) : null;
      const inviterLabel = target.isSelfInvite
        ? "Self-Invite"
        : inviterObj
          ? `${inviterObj.full_name} (${inviterObj.church_name || "Church"})`
          : "Selected Inviter";

      const cleanContacts = importedContacts.map((c) => ({
        fullName: c.fullName.trim(),
        phone: c.phone.trim(),
      }));

      const contactChunks = chunkArray(cleanContacts, 250);
      const allReturnedIds: string[] = [];
      let totalInsertedCount = 0;
      let totalSkippedDuplicatesCount = 0;
      let queuedChunks = 0;
      let queuedContactCount = 0;

      for (let chunkIndex = 0; chunkIndex < contactChunks.length; chunkIndex += 1) {
        const contactChunk = contactChunks[chunkIndex];
        const chunkLabel =
          contactChunks.length > 1
            ? `Phonebook Import Part ${chunkIndex + 1}/${contactChunks.length} (${contactChunk.length} Attendees)`
            : `Phonebook Import (${contactChunk.length} Attendees)`;

        const syncResult = await submitWithBackgroundSync<any>({
          formType: "member_registration",
          label: chunkLabel,
          operation: "rpc",
          target: "register_members_batch",
          payload: {
            p_inviter_id: target.inviterId,
            p_contacts: contactChunk,
            p_church_id: target.churchId,
          },
          executeOnline: async () => {
            const batchRes = await (rawSupabase as any).rpc("register_members_batch", {
              p_inviter_id: target.inviterId,
              p_contacts: contactChunk,
              p_church_id: target.churchId,
            });

            if (!batchRes.error) {
              return batchRes;
            }

            if (isMissingBatchRpcError(batchRes.error)) {
              const fallbackIds: string[] = [];
              let fallbackSkippedDuplicates = 0;
              for (const contact of contactChunk) {
                const singleRes = await (rawSupabase as any).rpc("register_member", {
                  p_full_name: contact.fullName,
                  p_phone: contact.phone,
                  p_inviter_id: target.inviterId,
                  p_email: null,
                  p_occupation: null,
                  p_location: null,
                  p_date_of_birth: null,
                  p_church_id: target.churchId,
                });
                if (singleRes.error) {
                  const errMsg = String((singleRes.error as { message?: unknown })?.message ?? "");
                  if (/already registered/i.test(errMsg)) {
                    fallbackSkippedDuplicates += 1;
                    continue;
                  }
                  return { data: null, error: singleRes.error };
                }
                if (singleRes.data) {
                  fallbackIds.push(String(singleRes.data));
                }
              }
              return {
                data: {
                  insertedCount: fallbackIds.length,
                  skippedDuplicatesCount: fallbackSkippedDuplicates,
                  memberIds: fallbackIds,
                },
                error: null,
              };
            }

            return batchRes;
          },
        });

        if (syncResult.status === "queued") {
          queuedChunks += 1;
          queuedContactCount += contactChunk.length;
          continue;
        }

        const chunkIds = Array.isArray(syncResult.data?.memberIds)
          ? (syncResult.data.memberIds as string[])
          : [];
        const chunkInserted =
          syncResult.data?.insertedCount !== undefined
            ? Number(syncResult.data.insertedCount)
            : chunkIds.length;
        const chunkSkipped = Number(syncResult.data?.skippedDuplicatesCount || 0);

        allReturnedIds.push(...chunkIds);
        totalInsertedCount += chunkInserted;
        totalSkippedDuplicatesCount += chunkSkipped;
      }

      if (queuedChunks > 0) {
        if (allReturnedIds.length > 0) {
          void queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
          void queryClient.invalidateQueries({ queryKey: ["attendees"] });
          void queryClient.invalidateQueries({ queryKey: ["inviters"] });
          void queryClient.invalidateQueries({ queryKey: ["all-inviters"] });
          const { error: partialEmailError } = await supabase.functions.invoke("send-inviter-email", {
            body: { memberIds: allReturnedIds },
          });
          if (partialEmailError) {
            console.error("Partial batch notification email failed:", partialEmailError);
          }
        }
        toast.success(
          totalInsertedCount > 0
            ? `${totalInsertedCount} contacts uploaded and ${queuedContactCount} queued offline.`
            : "Saved offline! Your imported contacts are queued.",
          {
            description: "Queued contacts will automatically sync to Supabase as soon as connectivity returns.",
          },
        );
        setBatchResult({
          count: cleanContacts.length,
          inviterName: inviterLabel,
          queued: true,
        });
        setImportedContacts([]);
        setForm((p) => ({ ...p, churchId: "", inviterId: "" }));
        return;
      }

      void queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
      void queryClient.invalidateQueries({ queryKey: ["attendees"] });
      void queryClient.invalidateQueries({ queryKey: ["inviters"] });
      void queryClient.invalidateQueries({ queryKey: ["all-inviters"] });

      if (allReturnedIds.length > 0) {
        const { error: emailError } = await supabase.functions.invoke("send-inviter-email", {
          body: { memberIds: allReturnedIds },
        });
        if (emailError) {
          console.error("Batch notification email failed:", emailError);
        }
      }

      if (totalInsertedCount === 0 && totalSkippedDuplicatesCount > 0) {
        toast.info(
          `All ${totalSkippedDuplicatesCount} contact${totalSkippedDuplicatesCount === 1 ? " is" : "s are"} already registered in the system.`,
        );
      } else if (totalSkippedDuplicatesCount > 0) {
        toast.success(
          `${totalInsertedCount} contacts registered on behalf of ${inviterObj?.full_name || "Self-Invite"}! (${totalSkippedDuplicatesCount} duplicate${totalSkippedDuplicatesCount === 1 ? "" : "s"} skipped)`,
        );
      } else {
        toast.success(`${totalInsertedCount} contacts registered on behalf of ${inviterObj?.full_name || "Self-Invite"}!`);
      }
      setBatchResult({
        count: totalInsertedCount,
        inviterName: inviterLabel,
      });
      setImportedContacts([]);
      setForm((p) => ({ ...p, churchId: "", inviterId: "" }));
    } catch (err: unknown) {
      toast.error(formatMemberRegistrationError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBatchMode) {
      await handleSubmitBatch();
      return;
    }

    if (!form.fullName.trim() || !form.phone.trim()) {
      toast.error("Full Name and Phone are required.");
      return;
    }

    const target = resolveMemberRegistrationTarget(form.churchId, form.inviterId);
    if (target.ok === false) {
      toast.error(target.error);
      return;
    }

    if ((form.birthMonth && !form.birthDay) || (!form.birthMonth && form.birthDay)) {
      toast.error("Please select both month and day for your birthday, or leave both empty.");
      return;
    }

    setLoading(true);
    try {
      const birthdayDate = buildBirthdayDateString(form.birthMonth, form.birthDay);

      const syncResult = await submitWithBackgroundSync<string>({
        formType: "member_registration",
        label: "Attendee Registration",
        operation: "rpc",
        target: "register_member",
        payload: {
          p_full_name: form.fullName.trim(),
          p_phone: form.phone.trim(),
          p_inviter_id: target.inviterId,
          p_email: form.email.trim() || null,
          p_occupation: form.occupation.trim() || null,
          p_location: form.location.trim() || null,
          p_date_of_birth: birthdayDate,
          p_church_id: target.churchId,
        },
      });

      if (syncResult.status === "queued") {
        toast.success("Saved offline! Your registration is queued.", {
          description: "It will automatically be sent to Supabase as soon as your internet returns.",
        });
        setRegisteredMember({ id: `queued-${syncResult.queueId}`, name: form.fullName, queued: true });
        setForm({ fullName: "", email: "", phone: "", occupation: "", location: "", birthMonth: "", birthDay: "", churchId: "", inviterId: "" });
        return;
      }

      const insertedMember = { id: String(syncResult.data) };

      void queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
      void queryClient.invalidateQueries({ queryKey: ["attendees"] });

      const { error: emailError } = await supabase.functions.invoke("send-inviter-email", {
        body: { memberId: insertedMember.id },
      });

      if (emailError) {
        console.error("Inviter email notification failed:", emailError);
      }

      // 1. Direct synchronous frontend welcome email dispatch via Secure Vercel Proxy
      if (form.email.trim()) {
        try {
          const welcomeResponse = await fetch("/api/send_prayer_mail", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              from: "Korle Bu Stands in Worship",
              to: [form.email.trim()],
              subject: "Welcome to Korle Bu Stands in Worship!",
              html: `
                <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; padding: 40px; box-shadow: 0 4px 20px rgba(0,0,0,0.05); font-family: sans-serif; text-align: center; color: #0a1128;">
                  <div style="margin-bottom: 30px;">
                      <img src="https://answered-prayer-hub.web.app/logo.png" alt="Korle Bu Stands in Worship" style="max-height: 100px; width: auto; border-radius: 12px; margin: 0 auto; display: block;" onerror="this.src='https://placehold.co/100x100/0a1128/bf953f?text=KB'" />
                  </div>
                  <h1 style="color: #bf953f; font-size: 28px;">Welcome, ${form.fullName.trim()}!</h1>
                  <p style="font-size: 16px; color: #334155; line-height: 1.6; margin-bottom: 30px;">We are absolutely thrilled to have you with us.</p>
                </div>
              `,
            }),
          });
          const rawWelcome = await welcomeResponse.text();
          let d;
          try { d = JSON.parse(rawWelcome); } catch { d = rawWelcome; }

          if (!welcomeResponse.ok) console.error("Gmail SMTP rejected welcome email via proxy:", d);
        } catch (fetchErr) {
          console.error("Network proxy failed calling Gmail SMTP:", fetchErr);
        }
      }

      toast.success("Registration successful! Save your QR Code.");
      setRegisteredMember({ id: insertedMember.id, name: form.fullName });
      setForm({ fullName: "", email: "", phone: "", occupation: "", location: "", birthMonth: "", birthDay: "", churchId: "", inviterId: "" });
    } catch (err: unknown) {
      toast.error(formatMemberRegistrationError(err));
    } finally {
      setLoading(false);
    }
  };

  const downloadQRCode = () => {
    const canvas = document.getElementById("qr-gen") as HTMLCanvasElement;
    if (canvas) {
      const pngUrl = canvas.toDataURL("image/png").replace("image/png", "image/octet-stream");
      const downloadLink = document.createElement("a");
      downloadLink.href = pngUrl;
      const safeName = registeredMember?.name.replace(/[^a-zA-Z0-9]/g, "_") || "Attendee";
      downloadLink.download = `${safeName}_Ticket.png`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
    }
  };

  if (batchResult) {
    return (
      <div className="text-center space-y-6 animate-fade-up" data-testid="batch-registration-success">
        <div className="w-16 h-16 bg-green-500/20 text-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <h3 className="text-2xl font-display font-bold text-foreground">
          {batchResult.queued
            ? `${batchResult.count} Imported Contacts Queued!`
            : `${batchResult.count} Attendees Registered!`}
        </h3>
        <p className="text-muted-foreground font-body max-w-lg mx-auto">
          {batchResult.queued ? (
            <>
              All <strong>{batchResult.count}</strong> contacts for <strong>{batchResult.inviterName}</strong> are saved offline and will automatically sync as soon as connectivity returns.
            </>
          ) : (
            <>
              Successfully submitted <strong>{batchResult.count}</strong> imported phonebook contact{batchResult.count === 1 ? "" : "s"} under{" "}
              <strong>{batchResult.inviterName}</strong>. Your church administrator has been alerted.
            </>
          )}
        </p>
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => setBatchResult(null)}>
            Register More Attendees
          </Button>
        </div>
      </div>
    );
  }

  if (registeredMember) {
    return (
      <div className="text-center space-y-6 animate-fade-up">
        <div className="w-16 h-16 bg-green-500/20 text-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
        </div>
        <h3 className="text-2xl font-display font-bold text-foreground">
          {registeredMember.queued ? "Registration Queued for Sync!" : "Registration Successful!"}
        </h3>
        <p className="text-muted-foreground font-body">
          {registeredMember.queued ? (
            <>
              Thank you, <strong>{registeredMember.name}</strong>. Your registration has been saved offline and queued via Background Sync—it will be sent automatically as soon as connectivity returns.
            </>
          ) : (
            <>
              Welcome, <strong>{registeredMember.name}</strong>. Please save or screenshot this QR Code. You will need to show it at the event entrance for quick check-in.
            </>
          )}
        </p>
        {!registeredMember.queued && (
          <div className="bg-white p-4 rounded-xl inline-block shadow-lg mx-auto">
            <QRCodeCanvas id="qr-gen" value={registeredMember.id} size={200} level="M" />
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-3 justify-center items-center mt-4">
          {!registeredMember.queued && (
            <Button onClick={downloadQRCode} className="bg-gold hover:bg-gold-light text-navy font-bold flex items-center gap-2">
              <Download className="w-4 h-4" /> Download QR Code Ticket
            </Button>
          )}
          <Button variant="outline" onClick={() => setRegisteredMember(null)}>
            Register Another Attendee
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Phonebook Quick Import Banner */}
        <div className="rounded-2xl border border-gold/25 bg-gold/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-foreground flex items-center gap-2">
              <BookUser className="w-4 h-4 text-gold shrink-0" />
              Registering invited contacts from your phone?
            </p>
            <p className="text-xs text-muted-foreground">
              Import names and phone numbers from your phonebook (location omitted), then select your name below to submit them on your behalf.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={handleOpenPhonebook}
              data-testid="import-phonebook-btn"
              className="border-gold/40 bg-background/70 hover:bg-gold/15 hover:text-gold text-foreground font-semibold gap-2 w-full sm:w-auto"
            >
              <BookUser className="w-4 h-4 text-gold" />
              Import from Phonebook
            </Button>
            {hasNativePicker && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPhonebookDialogOpen(true)}
                className="text-xs text-muted-foreground hover:text-foreground"
                title="Import from .vcf / .csv file or paste contacts"
              >
                File / Paste
              </Button>
            )}
          </div>
        </div>

        {isBatchMode ? (
          <div className="space-y-3 rounded-2xl border border-border/60 bg-background/40 p-4" data-testid="imported-contacts-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/40">
              <div>
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Users className="w-4 h-4 text-gold" />
                  Imported Phonebook Contacts ({importedContacts.length})
                </h4>
                <p className="text-xs text-muted-foreground">
                  Only name and contact number are included (location omitted). Review or edit before submitting.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPhonebookDialogOpen(true)}
                  className="text-xs h-8 gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add More
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setImportedContacts([])}
                  className="text-xs h-8 text-muted-foreground hover:text-destructive gap-1"
                  data-testid="clear-imported-contacts-btn"
                >
                  <X className="w-3.5 h-3.5" /> Single Form
                </Button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {importedContacts.map((contact, idx) => (
                <div
                  key={contact.id}
                  data-testid="imported-contact-row"
                  className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center bg-card/70 p-2.5 rounded-xl border border-border/40"
                >
                  <Input
                    value={contact.fullName}
                    onChange={(e) => handleUpdateImportedContact(contact.id, "fullName", e.target.value)}
                    placeholder={`Contact #${idx + 1} Full Name`}
                    aria-label={`Imported contact ${idx + 1} name`}
                    className="h-9 text-sm"
                    required
                  />
                  <Input
                    value={contact.phone}
                    onChange={(e) => handleUpdateImportedContact(contact.id, "phone", e.target.value)}
                    placeholder="Phone number"
                    aria-label={`Imported contact ${idx + 1} phone`}
                    className="h-9 text-sm"
                    required
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveImportedContact(contact.id)}
                    aria-label={`Remove ${contact.fullName}`}
                    className="h-9 w-9 text-muted-foreground hover:text-destructive justify-self-end"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="fullName">Full Name *</Label>
              <Input id="fullName" value={form.fullName} onChange={e => setForm(p => ({ ...p, fullName: e.target.value }))} placeholder="Enter your full name" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="your@email.com" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone *</Label>
              <Input id="phone" value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="+233..." required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="occupation">Occupation</Label>
              <Input id="occupation" value={form.occupation} onChange={e => setForm(p => ({ ...p, occupation: e.target.value }))} placeholder="Your occupation" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="location">Location</Label>
              <Input id="location" value={form.location} onChange={e => setForm(p => ({ ...p, location: e.target.value }))} placeholder="City, Region" />
            </div>
            <div className="space-y-2">
              <Label>Birthday</Label>
              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={form.birthMonth}
                  onValueChange={(month) => {
                    const maxDay = getDaysInBirthdayMonth(month);
                    const nextDay = form.birthDay && Number(form.birthDay) > maxDay ? "" : form.birthDay;
                    setForm(p => ({ ...p, birthMonth: month, birthDay: nextDay }));
                  }}
                >
                  <SelectTrigger aria-label="Birthday month">
                    <SelectValue placeholder="Month" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[280px]">
                    {BIRTHDAY_MONTHS.map(month => (
                      <SelectItem key={month.value} value={month.value}>{month.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={form.birthDay}
                  onValueChange={(day) => setForm(p => ({ ...p, birthDay: day }))}
                >
                  <SelectTrigger aria-label="Birthday day">
                    <SelectValue placeholder="Day" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[280px]">
                    {birthdayDays.map(day => (
                      <SelectItem key={day} value={day}>{Number(day)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="church-select">Select Your Church *</Label>
            <Select value={form.churchId} onValueChange={handleChurchChange}>
              <SelectTrigger id="church-select" data-testid="church-select-trigger" aria-label="Select Your Church">
                <SelectValue placeholder="Choose your church" />
              </SelectTrigger>
              <SelectContent className="max-h-[300px] bg-card border-border shadow-2xl z-[60]">
                {churchOptions.map((church) => (
                  <SelectItem key={church.id} value={church.id}>
                    {church.name} {church.is_external ? "✦ (External Church)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2" data-testid="inviter-field-container">
            <Label htmlFor="inviter-select">
              {isBatchMode ? "Who Invited You? (Select Your Name or Self-Invite) *" : "Who Invited You? *"}
            </Label>
            <Select
              value={form.inviterId}
              onValueChange={(v) => setForm((p) => ({ ...p, inviterId: v }))}
              disabled={!form.churchId}
            >
              <SelectTrigger id="inviter-select" data-testid="inviter-select-trigger" aria-label="Who Invited You">
                <SelectValue
                  placeholder={
                    !form.churchId
                      ? "Select a church first"
                      : isBatchMode
                        ? "Select your name or Self-Invite"
                        : "Select who invited you or Self-Invite"
                  }
                />
              </SelectTrigger>
              <SelectContent className="max-h-[300px] bg-card border-border shadow-2xl z-[60]">
                <SelectItem value={SELF_INVITE_VALUE} className="font-bold text-gold" data-testid="self-invite-option">
                  Self-Invite
                </SelectItem>
                {filteredInviters.map((inv) => (
                  <SelectItem key={inv.id} value={inv.id}>
                    {inv.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {form.churchId && filteredInviters.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No invitee leaders have registered for this church yet — choose Self-Invite above.
              </p>
            )}
          </div>
        </div>

        <Button
          type="submit"
          disabled={loading}
          data-testid="submit-registration-btn"
          className="w-full bg-gradient-gold text-accent-foreground font-semibold shadow-gold hover:opacity-90 transition-opacity h-12 text-base"
        >
          {loading
            ? isBatchMode
              ? `Submitting ${importedContacts.length} Contacts...`
              : "Registering..."
            : isBatchMode
              ? `Submit ${importedContacts.length} Contact${importedContacts.length === 1 ? "" : "s"} to Attendee List`
              : "Register as Attendee"}
        </Button>
      </form>

      {/* Cross-Platform & iOS Phonebook Import Modal */}
      <Dialog open={phonebookDialogOpen} onOpenChange={setPhonebookDialogOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto bg-card border-border/60" data-testid="phonebook-import-dialog">
          <DialogHeader>
            <DialogTitle className="font-display text-xl flex items-center gap-2">
              <BookUser className="w-5 h-5 text-gold" />
              Import Contacts from Phonebook
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Import contact names and phone numbers (location omitted) from an exported contacts file (.vcf / .csv), your clipboard, or quick entry.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {hasNativePicker && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPhonebookDialogOpen(false);
                  void handleOpenPhonebook();
                }}
                className="w-full justify-center gap-2 min-h-[44px] border-gold/40 text-gold hover:bg-gold/10"
              >
                <BookUser className="w-4 h-4" />
                Open Device Phonebook Picker
              </Button>
            )}

            {isIOS && (
              <div
                data-testid="ios-import-guide"
                className="rounded-xl border border-gold/30 bg-gold/5 p-3.5 space-y-1.5 text-xs text-muted-foreground"
              >
                <p className="font-semibold text-foreground flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-gold shrink-0" />
                  How to import from iPhone / iPad Contacts
                </p>
                <p className="leading-relaxed">
                  Open the <strong>Contacts</strong> app → tap <strong>Lists</strong> → touch &amp; hold{" "}
                  <strong>All Contacts</strong> → tap <strong>Export</strong> → <strong>Save to Files</strong>, then tap{" "}
                  <strong>Choose File</strong> below to select the <code className="text-gold">.vcf</code> file. You can also copy contacts and tap <strong>Paste Clipboard</strong>.
                </p>
              </div>
            )}

            <div className="rounded-xl border border-dashed border-border/70 bg-background/50 p-3.5 flex items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-medium text-foreground">Upload Contacts File (.vcf or .csv)</p>
                <p className="text-xs text-muted-foreground">Works with iPhone / iPad vCard (.vcf), Android, and Google Contacts</p>
              </div>
              <input
                ref={fileInputRef}
                id="phonebook-file-input"
                type="file"
                accept=".vcf,.csv,.txt,text/vcard,text/x-vcard,text/directory,text/csv,text/plain"
                onChange={handleContactsFileUpload}
                className="sr-only"
                data-testid="phonebook-file-input"
              />
              <label
                htmlFor="phonebook-file-input"
                data-testid="phonebook-choose-file-btn"
                className="inline-flex items-center justify-center gap-1.5 shrink-0 min-h-[44px] px-3.5 rounded-md border border-input bg-background text-sm font-medium hover:bg-accent hover:text-accent-foreground cursor-pointer transition-colors"
              >
                <FileUp className="w-4 h-4 text-gold" /> Choose File
              </label>
            </div>

            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Quick Add Contact</Label>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                <Input
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Full Name"
                  data-testid="manual-contact-name"
                />
                <Input
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  placeholder="Phone Number"
                  data-testid="manual-contact-phone"
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleAddManualRow}
                  data-testid="quick-add-contact-btn"
                  className="gap-1 min-h-[40px]"
                >
                  <Plus className="w-4 h-4" /> Add
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="paste-contacts" className="text-xs uppercase tracking-wider text-muted-foreground">
                  Or Paste Multiple Contacts (Name, Phone or vCard)
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handlePasteFromClipboard}
                  data-testid="paste-clipboard-btn"
                  className="h-7 px-2 text-xs text-gold hover:text-gold hover:bg-gold/10 gap-1"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" /> Paste Clipboard
                </Button>
              </div>
              <Textarea
                id="paste-contacts"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={"Ama Mensah, +233 24 123 4567\nKwame Boateng, 054 987 6543"}
                rows={4}
                data-testid="paste-contacts-textarea"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddPastedContacts}
                data-testid="add-pasted-contacts-btn"
                className="w-full min-h-[40px]"
              >
                Import Pasted List
              </Button>
            </div>
          </div>

          <DialogFooter className="flex items-center justify-between sm:justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {importedContacts.length} contact{importedContacts.length === 1 ? "" : "s"} in list
            </span>
            <Button
              type="button"
              onClick={() => setPhonebookDialogOpen(false)}
              className="bg-gradient-gold text-navy font-semibold min-h-[40px]"
              data-testid="phonebook-dialog-done-btn"
            >
              Done ({importedContacts.length})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default RegistrationForm;
