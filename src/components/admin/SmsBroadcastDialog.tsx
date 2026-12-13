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
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  History,
  Loader2,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { buildCsvContent } from "@/utils/attendeeExport";
import {
  SMS_SENDER_ID,
  SMS_TEMPLATE_PRESETS,
  calculateSmsSegmentInfo,
  deriveAttendeeAccessCode,
  inspectRecipientsPhones,
  normalizePhoneToE164,
  prepareSmsDeliveryReportRows,
  renderSmsTemplate,
  selectAttendeeIdsByPreset,
  validateBroadcastTargetLink,
  type SmsAttendeeCandidate,
  type SmsMessageReportRow,
  type SmsPresetKey,
} from "@/utils/smsBroadcast";
import {
  fetchSmsBroadcastHistory,
  fetchSmsBroadcastStatus,
  sendSmsTestMessage,
  startSmsBroadcast,
  type SmsBroadcastRecord,
} from "@/lib/sms-broadcast";

export interface SmsBroadcastDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope?: "super_admin" | "church_admin";
  attendees: SmsAttendeeCandidate[];
  filteredAttendees?: SmsAttendeeCandidate[];
  selectedAttendeeIds: string[];
  selectedChurchId?: string | null;
  selectedChurchName?: string | null;
  defaultStreamUrl?: string | null;
}

type DialogView = "compose" | "progress" | "history";

export const SmsBroadcastDialog: React.FC<SmsBroadcastDialogProps> = ({
  open,
  onOpenChange,
  scope = "super_admin",
  attendees,
  filteredAttendees,
  selectedAttendeeIds,
  selectedChurchId = null,
  selectedChurchName = null,
  defaultStreamUrl = "",
}) => {
  const initialDefaultUrl = useMemo(() => {
    const candidate = String(defaultStreamUrl ?? "").trim();
    if (candidate) return candidate;
    if (typeof window !== "undefined") return `${window.location.origin}/live`;
    return "https://korlebustandsinworship.org/live";
  }, [defaultStreamUrl]);

  const [view, setView] = useState<DialogView>("compose");
  const [preset, setPreset] = useState<SmsPresetKey>("selected");
  const [title, setTitle] = useState(SMS_TEMPLATE_PRESETS[0].title);
  const [targetLink, setTargetLink] = useState(initialDefaultUrl);
  const [selectedTemplateId, setSelectedTemplateId] = useState(SMS_TEMPLATE_PRESETS[0].id);
  const [messageTemplate, setMessageTemplate] = useState(SMS_TEMPLATE_PRESETS[0].body);

  const [testPhone, setTestPhone] = useState("");
  const [sendingTest, setSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [startingBroadcast, setStartingBroadcast] = useState(false);

  const [activeBroadcast, setActiveBroadcast] = useState<SmsBroadcastRecord | null>(null);
  const [broadcastMessages, setBroadcastMessages] = useState<SmsMessageReportRow[]>([]);
  const [historyList, setHistoryList] = useState<SmsBroadcastRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmModalOpen(false);
      return;
    }
    setPreset(selectedAttendeeIds.length > 0 ? "selected" : "all_confirmed");
    setTargetLink((prev) => (prev?.trim() ? prev : initialDefaultUrl));
    setTestFeedback(null);
  }, [open, selectedAttendeeIds.length, initialDefaultUrl]);

  useEffect(() => {
    if (!open || !activeBroadcast?.id || activeBroadcast.status !== "processing") return;
    const timer = setInterval(async () => {
      const res = await fetchSmsBroadcastStatus(activeBroadcast.id);
      if (res.ok && res.broadcast) {
        setActiveBroadcast(res.broadcast);
        setBroadcastMessages(res.messages);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [open, activeBroadcast?.id, activeBroadcast?.status]);

  const resolvedRecipients = useMemo(() => {
    if (preset === "selected") {
      const selectedSet = new Set(selectedAttendeeIds);
      return attendees.filter((a) => selectedSet.has(a.id));
    }
    return selectAttendeeIdsByPreset(attendees, preset, {
      filteredAttendees,
      selectedChurchId,
      fallbackChurchName: selectedChurchName,
    });
  }, [preset, selectedAttendeeIds, attendees, filteredAttendees, selectedChurchId, selectedChurchName]);

  const recipientStats = useMemo(
    () => inspectRecipientsPhones(resolvedRecipients),
    [resolvedRecipients],
  );

  const linkValidation = useMemo(() => validateBroadcastTargetLink(targetLink), [targetLink]);

  const testPhoneValidation = useMemo(
    () => (testPhone.trim() ? normalizePhoneToE164(testPhone) : null),
    [testPhone],
  );

  const sampleRecipient = recipientStats.validRecipients[0] ?? resolvedRecipients[0] ?? null;

  const previewText = useMemo(
    () =>
      renderSmsTemplate(messageTemplate, {
        name: sampleRecipient?.full_name || "Ama Boateng",
        link: linkValidation.ok ? linkValidation.url : targetLink.trim() || initialDefaultUrl,
        code: sampleRecipient ? deriveAttendeeAccessCode(sampleRecipient) : "KSW4821",
        church:
          sampleRecipient?.churches?.name ||
          selectedChurchName ||
          "Korle Bu Central",
      }),
    [messageTemplate, sampleRecipient, linkValidation, targetLink, initialDefaultUrl, selectedChurchName],
  );

  const segmentInfo = useMemo(() => calculateSmsSegmentInfo(previewText), [previewText]);

  const handleTemplatePresetChange = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const found = SMS_TEMPLATE_PRESETS.find((t) => t.id === templateId);
    if (found) {
      setTitle(found.title);
      setMessageTemplate(found.body);
    }
  };

  const handleInsertVariable = (token: string) => {
    setMessageTemplate((prev) => {
      const separator = prev.endsWith(" ") || prev.endsWith("\n") || !prev ? "" : " ";
      return `${prev}${separator}${token}`;
    });
  };

  const handleSendTest = async () => {
    if (!linkValidation.ok) {
      toast.error(linkValidation.error || "Enter a valid broadcast link first.");
      return;
    }
    if (!messageTemplate.trim()) {
      toast.error("SMS message cannot be empty.");
      return;
    }
    const phoneCheck = normalizePhoneToE164(testPhone);
    if (!phoneCheck.ok) {
      setTestFeedback({
        ok: false,
        message: "Enter a valid Ghana (024XXXXXXX) or E.164 (+23324XXXXXXX) phone number.",
      });
      return;
    }

    setSendingTest(true);
    setTestFeedback(null);
    const res = await sendSmsTestMessage({
      phone: phoneCheck.e164,
      targetLink: linkValidation.url,
      messageTemplate,
      sampleName: sampleRecipient?.full_name || "Test Admin",
      sampleChurch: sampleRecipient?.churches?.name || selectedChurchName || "Korle Bu Central",
      sampleCode: sampleRecipient ? deriveAttendeeAccessCode(sampleRecipient) : "KSW1234",
    });
    setSendingTest(false);

    if (!res.ok) {
      setTestFeedback({ ok: false, message: res.error || "Failed to send test SMS." });
      toast.error(res.error || "Test SMS failed.");
      return;
    }

    setTestFeedback({
      ok: true,
      message: `Test SMS delivered to ${res.phoneE164} from Sender ID ${res.senderId || SMS_SENDER_ID}${
        res.providerMessageId ? ` (${res.providerMessageId})` : ""
      }.`,
    });
    toast.success(`Test SMS sent to ${res.phoneE164}!`);
  };

  const handleOpenConfirm = () => {
    if (!title.trim()) {
      toast.error("Please enter an SMS campaign title.");
      return;
    }
    if (!linkValidation.ok) {
      toast.error(linkValidation.error || "Enter a valid broadcast link.");
      return;
    }
    if (!messageTemplate.trim()) {
      toast.error("SMS message cannot be empty.");
      return;
    }
    if (resolvedRecipients.length === 0) {
      toast.error("No attendees match the selected audience.");
      return;
    }
    setConfirmModalOpen(true);
  };

  const handleConfirmAndDispatch = async () => {
    if (!linkValidation.ok) return;
    setStartingBroadcast(true);
    setConfirmModalOpen(false);
    setView("progress");
    setActiveBroadcast({
      id: "pending-init",
      title: title.trim(),
      message_template: messageTemplate,
      target_link: linkValidation.url,
      sender_id: SMS_SENDER_ID,
      provider: "bms_sms",
      total_recipients: resolvedRecipients.length,
      successful_count: 0,
      failed_count: 0,
      created_by: null,
      church_id:
        scope === "church_admin"
          ? selectedChurchId
          : selectedChurchId && selectedChurchId !== "all"
          ? selectedChurchId
          : null,
      status: "processing",
      created_at: new Date().toISOString(),
      completed_at: null,
    });
    setBroadcastMessages([]);

    const res = await startSmsBroadcast({
      title: title.trim(),
      targetLink: linkValidation.url,
      messageTemplate,
      recipientIds: resolvedRecipients.map((r) => r.id),
      churchId:
        scope === "church_admin"
          ? selectedChurchId
          : selectedChurchId && selectedChurchId !== "all"
          ? selectedChurchId
          : null,
    });

    setStartingBroadcast(false);

    if (!res.ok && !res.broadcast) {
      setActiveBroadcast((prev) =>
        prev ? { ...prev, status: "failed" } : null,
      );
      toast.error(res.error || "SMS broadcast could not be started.");
      return;
    }

    if (res.broadcast) {
      setActiveBroadcast(res.broadcast);
      setBroadcastMessages(res.messages ?? []);
      if (res.broadcast.successful_count > 0) {
        toast.success(
          `SMS broadcast dispatched: ${res.broadcast.successful_count} sent, ${res.broadcast.failed_count} failed.`,
        );
      } else if (res.broadcast.failed_count > 0) {
        toast.error(
          `SMS broadcast finished with 0 sent and ${res.broadcast.failed_count} failed.`,
        );
      }
    }
  };

  const handleLoadHistory = async () => {
    setView("history");
    setLoadingHistory(true);
    const res = await fetchSmsBroadcastHistory();
    setLoadingHistory(false);
    if (!res.ok) {
      toast.error(res.error || "Could not load SMS broadcast history.");
      return;
    }
    setHistoryList(res.broadcasts);
  };

  const handleInspectHistoryItem = async (item: SmsBroadcastRecord) => {
    setActiveBroadcast(item);
    setView("progress");
    const res = await fetchSmsBroadcastStatus(item.id);
    if (res.ok && res.broadcast) {
      setActiveBroadcast(res.broadcast);
      setBroadcastMessages(res.messages);
    }
  };

  const handleDownloadDeliveryReport = () => {
    if (!broadcastMessages.length) {
      toast.error("No SMS delivery records available to export yet.");
      return;
    }
    const rows = prepareSmsDeliveryReportRows(broadcastMessages);
    const csv = buildCsvContent(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sms-delivery-report-${activeBroadcast?.id?.slice(0, 8) || "campaign"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("SMS delivery report CSV downloaded!");
  };

  const progressStats = useMemo(() => {
    const total = activeBroadcast?.total_recipients ?? broadcastMessages.length ?? 0;
    const sent =
      broadcastMessages.length > 0
        ? broadcastMessages.filter((m) => m.status === "sent" || m.status === "delivered").length
        : (activeBroadcast?.successful_count ?? 0);
    const failed =
      broadcastMessages.length > 0
        ? broadcastMessages.filter((m) => m.status === "failed").length
        : (activeBroadcast?.failed_count ?? 0);
    const queued = Math.max(0, total - sent - failed);
    const pct = total > 0 ? Math.min(100, Math.round(((sent + failed) / total) * 100)) : 0;
    const errors = broadcastMessages.filter((m) => m.status === "failed");
    return { total, sent, failed, queued, pct, errors };
  }, [activeBroadcast, broadcastMessages]);

  return (
    <>
      <Dialog open={open && !confirmModalOpen} onOpenChange={onOpenChange}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader className="space-y-2 border-b border-border/50 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="font-display text-xl font-bold text-foreground">
                    SMS Alert Broadcast (BMS)
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    {scope === "church_admin"
                      ? `Send BMS SMS stream alerts & access codes to attendees registered under ${selectedChurchName || "your church"}.`
                      : "Dispatch BMS SMS stream links, KSW access codes, and announcements to registered attendees."}
                  </DialogDescription>
                </div>
              </div>

              <div className="flex items-center gap-1.5 rounded-2xl bg-zinc-900 border border-border/60 p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={view === "compose" ? "default" : "ghost"}
                  onClick={() => setView("compose")}
                  className={
                    view === "compose"
                      ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs h-8"
                      : "rounded-xl text-xs h-8 text-muted-foreground"
                  }
                >
                  Compose
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={view === "progress" ? "default" : "ghost"}
                  disabled={!activeBroadcast}
                  onClick={() => setView("progress")}
                  className={
                    view === "progress"
                      ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs h-8"
                      : "rounded-xl text-xs h-8 text-muted-foreground"
                  }
                >
                  Progress
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={view === "history" ? "default" : "ghost"}
                  onClick={handleLoadHistory}
                  className={
                    view === "history"
                      ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs h-8 gap-1"
                      : "rounded-xl text-xs h-8 text-muted-foreground gap-1"
                  }
                >
                  <History className="w-3.5 h-3.5" /> History
                </Button>
              </div>
            </div>
          </DialogHeader>

          {/* VIEW 1: COMPOSE & PREVIEW */}
          {view === "compose" && (
            <div className="space-y-5 py-2">
              <div className="rounded-2xl bg-zinc-900/80 border border-border/60 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <Label className="text-xs font-bold uppercase tracking-wider text-gold">
                    1. Recipient Audience
                  </Label>
                  <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                    <Badge variant="outline" className="border-border/60 text-foreground bg-zinc-950">
                      {recipientStats.total} Matched
                    </Badge>
                    <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 bg-emerald-500/10">
                      {recipientStats.validCount} Valid SMS
                    </Badge>
                    {recipientStats.invalidCount > 0 && (
                      <Badge variant="outline" className="border-amber-500/40 text-amber-300 bg-amber-500/10">
                        {recipientStats.invalidCount} Invalid Phone (Skipped)
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={preset === "selected" ? "default" : "outline"}
                    onClick={() => setPreset("selected")}
                    className={
                      preset === "selected"
                        ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs"
                        : "rounded-xl text-xs border-border/60 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                    }
                  >
                    Selected Attendees ({selectedAttendeeIds.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={preset === "all_confirmed" ? "default" : "outline"}
                    onClick={() => setPreset("all_confirmed")}
                    className={
                      preset === "all_confirmed"
                        ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs"
                        : "rounded-xl text-xs border-border/60 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                    }
                  >
                    All Confirmed Attendees
                  </Button>
                  {scope === "super_admin" ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant={preset === "dignitaries" ? "default" : "outline"}
                        onClick={() => setPreset("dignitaries")}
                        className={
                          preset === "dignitaries"
                            ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs"
                            : "rounded-xl text-xs border-border/60 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                        }
                      >
                        VIP Dignitaries &amp; Protocol
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={preset === "external_churches" ? "default" : "outline"}
                        onClick={() => setPreset("external_churches")}
                        className={
                          preset === "external_churches"
                            ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs"
                            : "rounded-xl text-xs border-border/60 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                        }
                      >
                        External Church Delegations
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={preset === "filtered_church" ? "default" : "outline"}
                        onClick={() => setPreset("filtered_church")}
                        className={
                          preset === "filtered_church"
                            ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs"
                            : "rounded-xl text-xs border-border/60 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                        }
                      >
                        Filtered Church Only
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant={preset === "all_attendees" ? "default" : "outline"}
                      onClick={() => setPreset("all_attendees")}
                      className={
                        preset === "all_attendees"
                          ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs"
                          : "rounded-xl text-xs border-border/60 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                      }
                    >
                      All Church Attendees ({attendees.length})
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="sms-campaign-title" className="text-xs font-semibold text-zinc-300">
                    Campaign Title *
                  </Label>
                  <Input
                    id="sms-campaign-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Korle Bu Stands in Worship — Live Stream SMS"
                    className="bg-zinc-900 border-border/60 h-10 text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-zinc-300">
                    BMS SMS Gateway &amp; Sender ID
                  </Label>
                  <div className="h-10 px-3 rounded-md bg-zinc-900 border border-border/60 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">BMS Bulk SMS Gateway</span>
                    <Badge variant="outline" className="border-gold/40 bg-gold/10 text-gold font-mono">
                      Sender ID: {SMS_SENDER_ID}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="sms-target-link" className="text-xs font-semibold text-zinc-300">
                    Target Stream / Program Link (&#123;&#123;link&#125;&#125;) *
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="sms-target-link"
                      type="url"
                      value={targetLink}
                      onChange={(e) => setTargetLink(e.target.value)}
                      placeholder="https://korlebustandsinworship.org/live"
                      className="bg-zinc-900 border-border/60 h-10 text-sm font-mono"
                    />
                    {linkValidation.ok && (
                      <a
                        href={linkValidation.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open target link"
                        className="shrink-0 p-2.5 rounded-xl border border-border/60 text-muted-foreground hover:text-gold"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                  {!linkValidation.ok && targetLink.trim() && (
                    <p className="text-xs text-red-400">{linkValidation.error}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="sms-message-template" className="text-xs font-semibold text-zinc-300">
                      SMS Message Template &amp; Composer
                    </Label>
                    <Select value={selectedTemplateId} onValueChange={handleTemplatePresetChange}>
                      <SelectTrigger aria-label="SMS Template Preset" className="w-[215px] bg-zinc-900 border-border/60 h-8 text-xs">
                        <SelectValue placeholder="Choose template" />
                      </SelectTrigger>
                      <SelectContent className="bg-zinc-950 border-gold/30 text-foreground">
                        {SMS_TEMPLATE_PRESETS.map((tpl) => (
                          <SelectItem key={tpl.id} value={tpl.id}>
                            {tpl.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <Textarea
                    id="sms-message-template"
                    rows={5}
                    value={messageTemplate}
                    onChange={(e) => setMessageTemplate(e.target.value)}
                    placeholder="Write your BMS SMS alert..."
                    className="bg-zinc-900 border-border/60 text-sm leading-relaxed"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-muted-foreground mr-1">Insert variable:</span>
                      {["{{name}}", "{{link}}", "{{code}}", "{{church}}"].map((token) => (
                        <Button
                          key={token}
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleInsertVariable(token)}
                          className="h-7 px-2 rounded-lg text-[11px] font-mono border-gold/30 text-gold hover:bg-gold/10"
                        >
                          {token}
                        </Button>
                      ))}
                    </div>

                    <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                      {segmentInfo.length} chars · {segmentInfo.segments} SMS ({segmentInfo.encoding})
                    </span>
                  </div>
                </div>

                <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl bg-zinc-900/90 border border-emerald-500/30 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" /> Real-Time SMS Preview
                    </span>
                    <span className="text-[11px] text-muted-foreground truncate max-w-[140px]">
                      {sampleRecipient?.full_name || "Sample Recipient"}
                    </span>
                  </div>

                  <div className="flex-1 rounded-2xl bg-[#0b1f1a] border border-emerald-500/25 p-3.5 text-xs text-zinc-100 whitespace-pre-wrap leading-relaxed font-body shadow-inner">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-emerald-400/90 mb-1.5">
                      FROM: {SMS_SENDER_ID}
                    </p>
                    {previewText || "Type a message to preview your SMS alert."}
                  </div>

                  <p className="text-[11px] text-muted-foreground">
                    Ghana numbers auto-normalize to <span className="font-mono text-zinc-300">+233XXXXXXXXX</span> before BMS dispatch.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-zinc-900/70 border border-border/60 p-4 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="sms-test-phone" className="text-xs font-semibold text-zinc-300">
                      Send Single Test SMS Before Broadcast
                    </Label>
                    <Input
                      id="sms-test-phone"
                      value={testPhone}
                      onChange={(e) => {
                        setTestPhone(e.target.value);
                        setTestFeedback(null);
                      }}
                      placeholder="Enter your phone number (e.g. 0241234567 or +233241234567)"
                      className="bg-zinc-950 border-border/60 h-10 text-sm font-mono"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={sendingTest || !testPhone.trim()}
                    onClick={handleSendTest}
                    className="sm:mt-5 h-10 rounded-xl border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 hover:text-emerald-200 gap-2 shrink-0"
                  >
                    {sendingTest ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Sending Test...
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" /> Test Send
                      </>
                    )}
                  </Button>
                </div>

                {testPhoneValidation && (
                  <p className="text-[11px] text-muted-foreground font-mono">
                    {testPhoneValidation.ok
                      ? `Normalized E.164: ${testPhoneValidation.e164}`
                      : "Invalid phone format — use 024XXXXXXX or +CountryCodeNumber"}
                  </p>
                )}

                {testFeedback && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs flex items-center gap-2 ${
                      testFeedback.ok
                        ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                        : "bg-red-500/10 border border-red-500/30 text-red-300"
                    }`}
                  >
                    {testFeedback.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{testFeedback.message}</span>
                  </div>
                )}
              </div>

              <DialogFooter className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-border/50">
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl">
                  Close
                </Button>
                <Button
                  type="button"
                  disabled={resolvedRecipients.length === 0 || !linkValidation.ok || !messageTemplate.trim()}
                  onClick={handleOpenConfirm}
                  className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold gap-2 h-11 px-6"
                >
                  <MessageSquare className="w-4 h-4" />
                  Review &amp; Send SMS ({recipientStats.validCount} valid)
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* VIEW 2: PROGRESS & DELIVERY REPORT */}
          {view === "progress" && activeBroadcast && (
            <div className="space-y-5 py-2">
              <div className="rounded-2xl bg-zinc-900/90 border border-border/60 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-foreground">
                      {activeBroadcast.title}
                    </h3>
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">
                      Sender ID: {activeBroadcast.sender_id || SMS_SENDER_ID} · Link: {activeBroadcast.target_link}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      activeBroadcast.status === "completed"
                        ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10"
                        : activeBroadcast.status === "failed"
                        ? "border-red-500/40 text-red-400 bg-red-500/10"
                        : "border-gold/40 text-gold bg-gold/10"
                    }
                  >
                    {activeBroadcast.status === "processing" ? "Dispatching..." : activeBroadcast.status}
                  </Badge>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-muted-foreground">SMS Dispatch Progress</span>
                    <span className="font-bold text-foreground">{progressStats.pct}%</span>
                  </div>
                  <Progress value={progressStats.pct} className="h-3 bg-zinc-950 [&>div]:bg-gradient-gold" />
                </div>

                <div className="grid grid-cols-3 gap-3 text-center tabular-nums">
                  <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3">
                    <p className="text-2xl font-display font-bold text-emerald-400">{progressStats.sent}</p>
                    <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">Sent</p>
                  </div>
                  <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3">
                    <p className="text-2xl font-display font-bold text-red-400">{progressStats.failed}</p>
                    <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">Failed</p>
                  </div>
                  <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3">
                    <p className="text-2xl font-display font-bold text-amber-300">{progressStats.queued}</p>
                    <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">Queued</p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-zinc-900/70 border border-border/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Delivery Errors &amp; Skipped Numbers ({progressStats.errors.length})
                  </h4>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={broadcastMessages.length === 0}
                    onClick={handleDownloadDeliveryReport}
                    className="rounded-xl text-xs gap-1.5 h-9 border-gold/40 text-gold hover:bg-gold/10 hover:text-gold"
                  >
                    <Download className="w-3.5 h-3.5" /> Download Delivery Report
                  </Button>
                </div>

                {progressStats.errors.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-3">
                    {startingBroadcast || activeBroadcast.status === "processing"
                      ? "Processing recipients..."
                      : "No SMS delivery failures recorded in this broadcast."}
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-border/40 rounded-xl border border-border/40 bg-zinc-950/70">
                    {progressStats.errors.map((errItem) => (
                      <div key={errItem.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">
                            {errItem.attendee_name || "Attendee"}
                          </p>
                          <p className="font-mono text-muted-foreground text-[11px]">
                            {errItem.phone_e164 || errItem.phone_raw || "No phone"}
                          </p>
                        </div>
                        <span className="text-red-400 text-[11px] font-medium text-right flex items-center gap-1 shrink-0">
                          <XCircle className="w-3.5 h-3.5" />
                          {errItem.error_message || "Failed"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <DialogFooter className="pt-2 border-t border-border/50 flex justify-between">
                <Button type="button" variant="outline" onClick={() => setView("compose")} className="rounded-xl">
                  Back to Composer
                </Button>
                <Button type="button" onClick={() => onOpenChange(false)} className="rounded-xl bg-gradient-gold text-navy font-bold">
                  Done
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* VIEW 3: BROADCAST HISTORY */}
          {view === "history" && (
            <div className="space-y-4 py-2">
              {loadingHistory ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin text-gold" /> Loading SMS broadcast history...
                </div>
              ) : historyList.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground border border-dashed border-border/60 rounded-2xl">
                  No BMS SMS broadcasts have been dispatched yet.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[55vh] overflow-y-auto">
                  {historyList.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-zinc-900/80 border border-border/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-sm text-foreground truncate">{item.title}</p>
                          <Badge variant="outline" className="text-[10px] border-gold/40 text-gold">
                            {item.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground font-mono truncate">
                          Sender: {item.sender_id || SMS_SENDER_ID} · {item.successful_count} sent · {item.failed_count} failed ·{" "}
                          {new Date(item.created_at).toLocaleString()}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleInspectHistoryItem(item)}
                        className="rounded-xl text-xs shrink-0"
                      >
                        View Report
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* EXPLICIT CONFIRMATION MODAL GUARDRAIL */}
      <Dialog open={confirmModalOpen} onOpenChange={setConfirmModalOpen}>
        <DialogContent className="bg-zinc-950 border-gold/50 text-foreground rounded-3xl max-w-md">
          <DialogHeader className="space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-gold/10 border border-gold/40 flex items-center justify-center text-gold mb-1">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <DialogTitle className="font-display text-xl font-bold">
              Confirm BMS SMS Broadcast
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Review recipient counts and estimated SMS volume before dispatching from Sender ID {SMS_SENDER_ID}.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-2xl bg-zinc-900/90 border border-border/60 p-4 space-y-2.5 text-xs tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Total Selected Records</span>
              <span className="font-bold text-foreground">{recipientStats.total}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Valid Phone Numbers (SMS Dispatch Volume)</span>
              <span className="font-bold text-emerald-400">
                {recipientStats.validCount} recipients ({recipientStats.validCount * Math.max(1, segmentInfo.segments)} SMS segments)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Invalid / Duplicate Numbers Skipped</span>
              <span className="font-bold text-amber-300">{recipientStats.total - recipientStats.validCount}</span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-border/40">
              <span className="text-muted-foreground">Sender ID</span>
              <span className="font-mono font-bold text-gold">{SMS_SENDER_ID}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Target Link</span>
              <span className="font-mono text-gold truncate max-w-[200px]">{linkValidation.url}</span>
            </div>
          </div>

          {recipientStats.validCount === 0 && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
              None of the selected attendees have a valid phone number. Dispatch will mark them as &ldquo;Invalid Phone&rdquo;.
            </p>
          )}

          <DialogFooter className="gap-2 sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setConfirmModalOpen(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button
              type="button"
              disabled={startingBroadcast}
              onClick={handleConfirmAndDispatch}
              className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold gap-2"
            >
              <Send className="w-4 h-4" /> Confirm &amp; Send SMS ({recipientStats.validCount})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
