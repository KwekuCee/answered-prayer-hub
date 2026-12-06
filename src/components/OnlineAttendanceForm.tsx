import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  Globe,
  Loader2,
  MailCheck,
  Radio,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { rawSupabase } from "@/integrations/supabase/client";
import LocationPinpointPicker, {
  type SelectedLocationValue,
} from "@/components/LocationPinpointPicker";
import {
  SOCIAL_MEDIA_PLATFORMS,
  STREAM_PLATFORMS,
  extractPlatformFromSearch,
  validateOnlineRegistrationInput,
} from "@/utils/onlineAttendance";

interface RegistrationSuccessData {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  residentialAddress: string;
  socialPlatform: string;
  socialHandle: string;
  preferredStreamPlatform: string;
  accessCode: string;
  emailDispatched: boolean;
}

export const OnlineAttendanceForm = () => {
  const queryClient = useQueryClient();
  const routerLocation = useLocation();
  const initialPlatform =
    extractPlatformFromSearch(routerLocation.search) ?? "Website";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [locationValue, setLocationValue] = useState<SelectedLocationValue>({
    residentialAddress: "",
    latitude: null,
    longitude: null,
    placeId: null,
  });
  const [socialPlatform, setSocialPlatform] = useState<string>("Telegram");
  const [socialHandle, setSocialHandle] = useState("");
  const [preferredStreamPlatform, setPreferredStreamPlatform] =
    useState<string>(initialPlatform);
  const [prayerExpectation, setPrayerExpectation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successData, setSuccessData] =
    useState<RegistrationSuccessData | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validated = validateOnlineRegistrationInput({
      fullName,
      email,
      phone,
      residentialAddress: locationValue.residentialAddress,
      latitude: locationValue.latitude,
      longitude: locationValue.longitude,
      placeId: locationValue.placeId,
      socialPlatform,
      socialHandle,
      preferredStreamPlatform,
      prayerExpectation,
    });

    if (!validated.ok) {
      toast.error(validated.error);
      return;
    }

    const clean = validated.data;
    setSubmitting(true);
    try {
      const { data: rpcData, error } = await (rawSupabase as any).rpc(
        "register_online_participant",
        {
          p_full_name: clean.fullName,
          p_email: clean.email,
          p_phone: clean.phone,
          p_residential_address: clean.residentialAddress,
          p_social_platform: clean.socialPlatform,
          p_social_handle: clean.socialHandle,
          p_latitude: clean.latitude,
          p_longitude: clean.longitude,
          p_place_id: clean.placeId,
          p_preferred_stream_platform: clean.preferredStreamPlatform,
          p_prayer_expectation: clean.prayerExpectation,
        },
      );

      if (error) {
        throw new Error(error.message || "Could not complete online registration.");
      }

      const payload = (rpcData || {}) as {
        id?: string;
        access_code?: string;
        full_name?: string;
        email?: string;
      };
      const accessCode = String(payload.access_code || "").toUpperCase();
      if (!accessCode) {
        throw new Error("Registration saved without an access code. Please contact support.");
      }

      let emailDispatched = false;
      try {
        const emailRes = await fetch("/api/online_attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: clean.fullName,
            email: clean.email,
            phone: clean.phone,
            residentialAddress: clean.residentialAddress,
            latitude: clean.latitude,
            longitude: clean.longitude,
            socialPlatform: clean.socialPlatform,
            socialHandle: clean.socialHandle,
            preferredStreamPlatform: clean.preferredStreamPlatform,
            prayerExpectation: clean.prayerExpectation,
            accessCode,
          }),
        });
        if (emailRes.ok) {
          const emailJson = (await emailRes.json().catch(() => ({}))) as {
            sentToRegistrant?: boolean;
          };
          emailDispatched = Boolean(emailJson.sentToRegistrant);
        }
      } catch {
        // Keep confirmation non-blocking when local Vite preview lacks Vercel /api runtime
      }

      setSuccessData({
        id: payload.id || "",
        fullName: clean.fullName,
        email: clean.email,
        phone: clean.phone,
        residentialAddress: clean.residentialAddress,
        socialPlatform: clean.socialPlatform,
        socialHandle: clean.socialHandle,
        preferredStreamPlatform: clean.preferredStreamPlatform,
        accessCode,
        emailDispatched,
      });

      void queryClient.invalidateQueries({ queryKey: ["online-registrants"] });
      toast.success(
        `Registration confirmed! Your KSW Live Code is ${accessCode}.`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Online registration failed. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Copied ${code} to clipboard!`);
    } catch {
      toast.info(`Your access code is ${code}`);
    }
  };

  if (successData) {
    return (
      <div className="text-center py-6 space-y-6 animate-fade-up">
        <div className="w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto shadow-lg">
          <CheckCircle2 className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-gold/15 border border-gold/30 px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-gold">
            <Sparkles className="h-3.5 w-3.5" /> Confirmed Online Attendee
          </div>
          <h3 className="text-2xl sm:text-3xl font-display font-bold text-foreground">
            Congratulations, {successData.fullName}!
          </h3>
          <p className="text-sm text-muted-foreground font-body max-w-md mx-auto">
            {successData.emailDispatched
              ? `We have sent a confirmation email with your KSW live stream access code to ${successData.email}.`
              : `Your online participation is confirmed! Keep your KSW access code below ready to unlock the live broadcast.`}
          </p>
        </div>

        <div className="max-w-md mx-auto rounded-2xl border-2 border-gold/60 bg-zinc-950/90 p-6 shadow-gold/20 shadow-xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gold-light">
            Your Live Stream Access Code
          </p>
          <div
            data-testid="generated-ksw-code"
            className="font-mono text-4xl font-extrabold tracking-[0.2em] text-gold tabular-nums"
          >
            {successData.accessCode}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleCopyCode(successData.accessCode)}
            className="rounded-xl border-gold/40 text-gold hover:bg-gold/10 gap-2"
          >
            <Copy className="h-4 w-4" />
            Copy Access Code
          </Button>
        </div>

        <div className="max-w-md mx-auto rounded-2xl border border-border/50 bg-background/50 p-4 text-left text-xs space-y-2 font-body">
          <div className="flex items-center justify-between gap-2 border-b border-border/30 pb-2">
            <span className="text-muted-foreground">Email Alert:</span>
            <span className="font-semibold text-emerald-400 flex items-center gap-1">
              <MailCheck className="h-3.5 w-3.5" /> Confirmed
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-border/30 pb-2">
            <span className="text-muted-foreground">Social Handle:</span>
            <span className="font-semibold text-foreground">
              {successData.socialPlatform} ({successData.socialHandle})
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-border/30 pb-2">
            <span className="text-muted-foreground">Preferred Stream:</span>
            <span className="font-semibold text-foreground">
              {successData.preferredStreamPlatform}
            </span>
          </div>
          <div className="flex items-start justify-between gap-3">
            <span className="text-muted-foreground shrink-0">Address:</span>
            <span className="font-medium text-foreground text-right">
              {successData.residentialAddress}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link to={`/live?code=${encodeURIComponent(successData.accessCode)}`}>
            <Button className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold h-11 px-6 gap-2 whitespace-nowrap">
              <Radio className="h-4 w-4" />
              Enter Live Stream with Code
            </Button>
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSuccessData(null);
              setFullName("");
              setEmail("");
              setPhone("");
              setSocialHandle("");
              setPrayerExpectation("");
              setLocationValue({
                residentialAddress: "",
                latitude: null,
                longitude: null,
                placeId: null,
              });
            }}
            className="rounded-xl h-11"
          >
            Register Another Person
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="online-full-name" className="text-sm font-semibold">
            Full Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="online-full-name"
            placeholder="e.g. Grace Mensah"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            className="h-11 bg-background/80 border-border/70 focus-visible:ring-gold"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="online-email" className="text-sm font-semibold">
            Email Address <span className="text-destructive">*</span>
          </Label>
          <Input
            id="online-email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="h-11 bg-background/80 border-border/70 focus-visible:ring-gold"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="online-phone" className="text-sm font-semibold">
            Contact Number <span className="text-destructive">*</span>
          </Label>
          <Input
            id="online-phone"
            type="tel"
            placeholder="e.g. +233 24 000 0000"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            className="h-11 bg-background/80 border-border/70 focus-visible:ring-gold"
          />
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="online-stream-platform"
            className="text-sm font-semibold flex items-center gap-1.5"
          >
            <Globe className="h-4 w-4 text-gold" />
            Where Will You Watch From?
          </Label>
          <Select
            value={preferredStreamPlatform}
            onValueChange={setPreferredStreamPlatform}
          >
            <SelectTrigger
              id="online-stream-platform"
              className="h-11 bg-background/80 border-border/70"
            >
              <SelectValue placeholder="Select streaming platform" />
            </SelectTrigger>
            <SelectContent className="bg-zinc-950 border-gold/30">
              {STREAM_PLATFORMS.map((platform) => (
                <SelectItem key={platform} value={platform}>
                  {platform === "Website"
                    ? "Official Live Stream Portal (Website)"
                    : platform}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="online-social-platform"
            className="text-sm font-semibold"
          >
            Active Social Media Account <span className="text-destructive">*</span>
          </Label>
          <Select value={socialPlatform} onValueChange={setSocialPlatform}>
            <SelectTrigger
              id="online-social-platform"
              className="h-11 bg-background/80 border-border/70"
            >
              <SelectValue placeholder="Choose platform" />
            </SelectTrigger>
            <SelectContent className="bg-zinc-950 border-gold/30">
              {SOCIAL_MEDIA_PLATFORMS.map((platform) => (
                <SelectItem key={platform} value={platform}>
                  {platform}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="online-social-handle"
            className="text-sm font-semibold"
          >
            Social Media Handle <span className="text-destructive">*</span>
          </Label>
          <Input
            id="online-social-handle"
            placeholder={
              socialPlatform === "WhatsApp"
                ? "e.g. +233240000000"
                : "e.g. @yourhandle"
            }
            value={socialHandle}
            onChange={(e) => setSocialHandle(e.target.value)}
            required
            className="h-11 bg-background/80 border-border/70 focus-visible:ring-gold"
          />
        </div>
      </div>

      {/* Google Maps Pinpoint Address Picker */}
      <LocationPinpointPicker value={locationValue} onChange={setLocationValue} />

      <div className="space-y-2">
        <Label
          htmlFor="online-prayer-expectation"
          className="text-sm font-semibold"
        >
          Prayer Request / Expectation (Optional)
        </Label>
        <Textarea
          id="online-prayer-expectation"
          placeholder="Share what you are believing God for as you worship online..."
          value={prayerExpectation}
          onChange={(e) => setPrayerExpectation(e.target.value)}
          rows={3}
          maxLength={600}
          className="bg-background/80 border-border/70 focus-visible:ring-gold resize-none"
        />
      </div>

      <Button
        type="submit"
        disabled={submitting}
        className="w-full h-12 bg-gradient-gold text-navy font-bold font-body text-base rounded-2xl shadow-gold hover:opacity-95 transition-all"
      >
        {submitting ? (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin" />
            Confirming Your Online Seat...
          </span>
        ) : (
          "Register for Online Attendance"
        )}
      </Button>
    </form>
  );
};

export default OnlineAttendanceForm;
