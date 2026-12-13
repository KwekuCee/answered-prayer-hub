import React, { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRightCircle,
  CheckCircle2,
  Globe,
  Loader2,
  Send,
  XCircle,
} from "lucide-react";
import {
  SMS_SENDER_ID,
  buildOnlineMigrationSmsMessage,
  calculateSmsSegmentInfo,
  inspectRecipientsPhones,
  renderSmsTemplate,
  validateBroadcastTargetLink,
  type SmsAttendeeCandidate,
} from "@/utils/smsBroadcast";
import {
  migrateAttendeesToOnline,
  type MigrateToOnlineResultItem,
} from "@/lib/sms-broadcast";

export interface MigrateToOnlineDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  attendees: SmsAttendeeCandidate[];
  defaultStreamUrl?: string | null;
  onMigrated?: () => void | Promise<void>;
}

const DEFAULT_CONGRATS_TEMPLATE =
  "Congratulations {{name}}! You have been registered to join Korle Bu Stands in Worship 2026 online. Your access code is {{code}}. Watch live: {{link}}";

export const MigrateToOnlineDialog: React.FC<MigrateToOnlineDialogProps> = ({
  open,
  onOpenChange,
  attendees,
  defaultStreamUrl = "",
  onMigrated,
}) => {
  const fallbackStreamUrl = useMemo(() => {
    const clean = String(defaultStreamUrl ?? "").trim();
    if (clean) return clean;
    if (typeof window !== "undefined") return `${window.location.origin}/live`;
    return "https://korlebustandsinworship.org/live";
  }, [defaultStreamUrl]);

  const [streamUrl, setStreamUrl] = useState(fallbackStreamUrl);
  const [customMessage, setCustomMessage] = useState(DEFAULT_CONGRATS_TEMPLATE);
  const [removeFromMembers, setRemoveFromMembers] = useState(true);
  const [migrating, setMigrating] = useState(false);
  const [results, setResults] = useState<MigrateToOnlineResultItem[] | null>(null);

  useEffect(() => {
    if (!open) {
      setResults(null);
      setMigrating(false);
      return;
    }
    setStreamUrl((prev) => (prev?.trim() ? prev : fallbackStreamUrl));
    setResults(null);
  }, [open, fallbackStreamUrl]);

  const phoneInspection = useMemo(() => inspectRecipientsPhones(attendees), [attendees]);
  const urlValidation = useMemo(() => validateBroadcastTargetLink(streamUrl), [streamUrl]);
  const sampleAttendee = attendees[0] ?? null;

  const previewSms = useMemo(() => {
    if (customMessage.trim()) {
      return renderSmsTemplate(customMessage, {
        name: sampleAttendee?.full_name || "Ama Boateng",
        code: "KSW4829",
        link: urlValidation.ok ? urlValidation.url : streamUrl.trim() || fallbackStreamUrl,
        church: sampleAttendee?.churches?.name || "Korle Bu Central",
      });
    }
    return buildOnlineMigrationSmsMessage({
      fullName: sampleAttendee?.full_name || "Ama Boateng",
      accessCode: "KSW4829",
      streamUrl: urlValidation.ok ? urlValidation.url : fallbackStreamUrl,
    });
  }, [customMessage, sampleAttendee, urlValidation, streamUrl, fallbackStreamUrl]);

  const segmentStats = useMemo(() => calculateSmsSegmentInfo(previewSms), [previewSms]);

  const handleMigrate = async () => {
    if (attendees.length === 0 || migrating) return;
    if (streamUrl.trim() && !urlValidation.ok) {
      toast.error(urlValidation.error || "Enter a valid stream URL.");
      return;
    }

    setMigrating(true);
    const res = await migrateAttendeesToOnline({
      attendeeIds: attendees.map((a) => a.id),
      streamUrl: urlValidation.ok ? urlValidation.url : undefined,
      removeFromMembers,
      customMessage: customMessage.trim() || undefined,
    });
    setMigrating(false);

    if (!res.ok && res.results.length === 0) {
      toast.error(res.error || "Failed to migrate attendee(s) to online attendance.");
      return;
    }

    setResults(res.results);

    if ((res.migratedCount ?? 0) > 0 && (res.smsSentCount ?? 0) > 0) {
      toast.success(
        `Migrated ${res.migratedCount} attendee${res.migratedCount === 1 ? "" : "s"} online & sent ${res.smsSentCount} congratulatory SMS from ${res.senderId || SMS_SENDER_ID}!`,
      );
    } else if ((res.migratedCount ?? 0) > 0) {
      toast.error(
        `Migrated ${res.migratedCount} attendee(s) online, but SMS failed: ${res.results.find((r) => r.smsError)?.smsError || "Check BMS SMS config."}`,
      );
    } else {
      toast.error("No attendees could be migrated. Check phone numbers and try again.");
    }

    if (onMigrated) {
      await onMigrated();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="space-y-2 border-b border-border/50 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gold/15 border border-gold/40 flex items-center justify-center text-gold">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="font-display text-xl font-bold">
                Migrate to Online Attendance &amp; Send Access Code SMS
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Generates a unique KSW 4-digit access code, adds attendee(s) to the Online List, and sends a congratulatory SMS from Sender ID{" "}
                <span className="font-mono font-bold text-gold">{SMS_SENDER_ID}</span>.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {!results ? (
          <div className="space-y-4 py-2">
            {/* Selected Attendees Summary */}
            <div className="rounded-2xl bg-zinc-900/80 border border-border/60 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold uppercase tracking-wider text-gold">
                  Selected for Online Migration ({attendees.length})
                </span>
                <div className="flex items-center gap-2 tabular-nums">
                  <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 bg-emerald-500/10">
                    {phoneInspection.validCount} Valid Phone
                  </Badge>
                  {phoneInspection.invalidCount > 0 && (
                    <Badge variant="outline" className="border-amber-500/40 text-amber-300 bg-amber-500/10">
                      {phoneInspection.invalidCount} Invalid Phone
                    </Badge>
                  )}
                </div>
              </div>

              <div className="max-h-32 overflow-y-auto divide-y divide-border/40 rounded-xl border border-border/40 bg-zinc-950/60">
                {attendees.map((a) => (
                  <div key={a.id} className="px-3 py-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground truncate">{a.full_name}</span>
                    <span className="font-mono text-muted-foreground">{a.phone || "No phone"}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Stream URL */}
            <div className="space-y-1.5">
              <Label htmlFor="migrate-stream-url" className="text-xs font-semibold text-zinc-300">
                Live Stream URL (&#123;&#123;link&#125;&#125;)
              </Label>
              <Input
                id="migrate-stream-url"
                type="url"
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                placeholder="https://korlebustandsinworship.org/live"
                className="bg-zinc-900 border-border/60 h-10 text-sm font-mono"
              />
              {streamUrl.trim() && !urlValidation.ok && (
                <p className="text-xs text-red-400">{urlValidation.error}</p>
              )}
            </div>

            {/* Congratulatory SMS Message */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="migrate-sms-template" className="text-xs font-semibold text-zinc-300">
                  Congratulatory SMS Template (Sender: {SMS_SENDER_ID})
                </Label>
                <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                  {segmentStats.length} chars · {segmentStats.segments} SMS
                </span>
              </div>
              <Textarea
                id="migrate-sms-template"
                rows={3}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                className="bg-zinc-900 border-border/60 text-sm"
              />
              <div className="rounded-xl bg-[#0b1f1a] border border-emerald-500/25 p-3 text-xs text-zinc-100">
                <p className="text-[10px] font-mono uppercase tracking-wider text-emerald-400/90 mb-1">
                  PREVIEW · FROM {SMS_SENDER_ID}
                </p>
                {previewSms}
              </div>
            </div>

            {/* Move vs Keep in In-Person List */}
            <label className="flex items-start gap-2.5 rounded-2xl bg-zinc-900/70 border border-border/50 p-3.5 cursor-pointer text-xs">
              <Checkbox
                checked={removeFromMembers}
                onCheckedChange={(c) => setRemoveFromMembers(Boolean(c))}
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <p className="font-semibold text-foreground">
                  Remove from in-person church list after migrating
                </p>
                <p className="text-muted-foreground">
                  Recommended so migrated attendees are counted in Online Attendance instead of both lists. Uncheck to keep a record in both.
                </p>
              </div>
            </label>

            <DialogFooter className="pt-2 border-t border-border/50 gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl">
                Cancel
              </Button>
              <Button
                type="button"
                disabled={migrating || attendees.length === 0}
                onClick={handleMigrate}
                className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold gap-2"
              >
                {migrating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Migrating &amp; Sending SMS...
                  </>
                ) : (
                  <>
                    <ArrowRightCircle className="w-4 h-4" /> Migrate &amp; Send Access Code SMS ({attendees.length})
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            <div className="max-h-72 overflow-y-auto divide-y divide-border/40 rounded-2xl border border-border/60 bg-zinc-900/80">
              {results.map((item) => (
                <div key={item.attendeeId} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{item.fullName}</span>
                      {item.accessCode && (
                        <Badge variant="outline" className="font-mono border-gold/40 bg-gold/10 text-gold">
                          {item.accessCode}
                        </Badge>
                      )}
                      {item.removedFromMembers && (
                        <Badge variant="outline" className="text-[10px] border-border/60 text-muted-foreground">
                          Moved from Church List
                        </Badge>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {item.phoneE164 || item.phoneRaw}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {item.smsSent ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-4 h-4" /> SMS Sent ({SMS_SENDER_ID})
                      </span>
                    ) : item.accessCode ? (
                      <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                        <AlertTriangle className="w-4 h-4" /> {item.smsError || "Migrated (SMS not sent)"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-400 font-medium">
                        <XCircle className="w-4 h-4" /> {item.smsError || "Migration failed"}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <DialogFooter className="pt-2 border-t border-border/50">
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold gap-2"
              >
                <Send className="w-4 h-4" /> Done
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
