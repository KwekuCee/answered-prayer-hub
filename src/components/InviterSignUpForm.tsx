import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { rawSupabase, supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import {
  createSupabaseDirectoryCaller,
  fetchPublicChurchesWithCache,
  getCachedPublicChurches,
} from "@/utils/publicDirectoryCache";

const InviterSignUpForm = () => {
  const queryClient = useQueryClient();
  const { data: churches = [] } = useQuery({
    queryKey: ["churches-list"],
    initialData: () => {
      const cached = getCachedPublicChurches();
      return cached.length > 0 ? cached : undefined;
    },
    initialDataUpdatedAt: 0,
    queryFn: () =>
      fetchPublicChurchesWithCache(createSupabaseDirectoryCaller(rawSupabase as any)),
  });

  const [form, setForm] = useState({
    fullName: "", email: "", phone: "", churchId: "", authCode: "",
  });
  const [showAuthCode, setShowAuthCode] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.email.trim() || !form.phone.trim() || !form.churchId) {
      toast.error("All fields are required.");
      return;
    }
    if (!form.authCode.trim()) {
      toast.error("Please enter the authentication code for your church.");
      return;
    }

    setLoading(true);
    try {
      const { data: inviterId, error } = await supabase.rpc("register_inviter" as any, {
        p_full_name: form.fullName.trim(),
        p_email: form.email.trim(),
        p_phone: form.phone.trim(),
        p_church_id: form.churchId,
        p_auth_code: form.authCode.trim(),
      });
      if (error) throw error;

      void queryClient.invalidateQueries({ queryKey: ["inviters"] });
      void queryClient.invalidateQueries({ queryKey: ["all-inviters"] });

      if (inviterId) {
        const { error: alertError } = await supabase.functions.invoke("send-inviter-email", {
          body: { inviterId: String(inviterId) },
        });
        if (alertError) {
          console.error("Church administrator alert failed:", alertError);
        }
      }

      toast.success("You're now registered as an inviter! Start inviting members.");
      setForm({ fullName: "", email: "", phone: "", churchId: "", authCode: "" });
    } catch (err: any) {
      toast.error(err.message || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="inv-name">Full Name *</Label>
          <Input id="inv-name" value={form.fullName} onChange={e => setForm(p => ({ ...p, fullName: e.target.value }))} placeholder="Your full name" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="inv-email">Email *</Label>
          <Input id="inv-email" type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="your@email.com" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="inv-phone">Phone *</Label>
          <Input id="inv-phone" value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="+234..." required />
        </div>
        <div className="space-y-2">
          <Label>Church Name *</Label>
          <Select value={form.churchId} onValueChange={v => setForm(p => ({ ...p, churchId: v }))}>
            <SelectTrigger><SelectValue placeholder="Select your church" /></SelectTrigger>
            <SelectContent className="max-h-[300px]">
              {churches.map(c => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} {c.is_external ? "✦ (External Church)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="inv-code">Authentication Code *</Label>
        <div className="relative">
          <Input
            id="inv-code"
            type={showAuthCode ? "text" : "password"}
            value={form.authCode}
            onChange={e => setForm(p => ({ ...p, authCode: e.target.value }))}
            placeholder="Enter the auth code"
            className="pr-10"
            required
          />
          <button
            type="button"
            onClick={() => setShowAuthCode(!showAuthCode)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors p-1"
            title={showAuthCode ? "Hide code" : "Show code"}
          >
            {showAuthCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>
      <Button type="submit" disabled={loading} className="w-full bg-gradient-gold text-accent-foreground font-semibold shadow-gold hover:opacity-90 transition-opacity h-12 text-base">
        {loading ? "Signing Up..." : "Sign Up as Inviter"}
      </Button>
    </form>
  );
};

export default InviterSignUpForm;
