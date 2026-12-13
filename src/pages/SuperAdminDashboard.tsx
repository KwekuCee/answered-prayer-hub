import React, { Suspense, useEffect, useMemo, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  LayoutDashboard, Church, Shield, UserCheck, Users, Trophy, Download,
  LogOut, Menu, X, TrendingUp, Target, Medal, Pencil, Trash2, Activity, MapPin, MessageCircle, Eye, Mail, Bus, Calendar, Heart, PlusCircle, Search, ChevronLeft, ChevronRight, Video, CheckCircle2, ShieldAlert, FileText, Check,
  History, Clock, ShoppingBag, EyeOff, Lock, LockOpen, Phone, Globe, Wifi, Copy, ExternalLink, MessageSquare, ArrowRightCircle, RefreshCw,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LineChart, Line, PieChart, Pie, Legend } from "recharts";
import logo from "@/assets/logo.webp";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { NotificationsMenu } from "@/components/NotificationsMenu";
import { DuplicateAttendeesDialog } from "@/components/admin/DuplicateAttendeesDialog";
import { assignAdminChurch, assignChurchAdminRole, deleteAdminAccount } from "@/lib/admin-church";
import {
  buildCsvContent,
  filterExternalChurchAttendees,
  formatBirthdayDisplay,
  prepareAttendeeExportRows,
} from "@/utils/attendeeExport";
import { findDuplicateAttendees, hasDuplicateAttendeeContact } from "@/utils/attendeeDuplicates";
import { normalizePrivacyMode, sanitizeChurchExportRow } from "@/utils/externalChurchAuth";
import { formatInvitedByLabel } from "@/utils/registration";
import { buildLiveInviterCounts, enrichInvitersWithLiveCounts } from "@/utils/churchAdminFilters";
import {
  buildAttendeeUpdatePayload,
  filterChurchInviters,
  resolveAttendeeChurchChange,
  verifyAttendeeUpdateResult,
} from "@/utils/superAdminAttendeeEdit";
import {
  STREAM_PLATFORMS,
  summarizeOnlineAttendance,
  prepareOnlineRegistrantsExportRows,
  preparePlatformParticipantsExportRows,
  buildGoogleMapsPinUrl,
  normalizeStreamPlatform,
  formatCoordinatesLabel,
  type OnlineRegistrantRecord,
  type LivePlatformParticipantRecord,
} from "@/utils/onlineAttendance";
import { chunkArray, fetchAllPaginated } from "@/utils/supabasePagination";
import type { Tables } from "@/integrations/supabase/types";
import WorshipLoader from "@/components/WorshipLoader";
import {
  dispatchVercelAttendeeWelcomeEmail,
  dispatchVercelChurchAttendeeAlert,
  triggerOnlineCountdownReminders,
} from "@/lib/vercel-alerts";
import {
  REMINDER_MILESTONE_DAYS,
  extractProgramDateYmd,
  formatProgramDateLabel,
} from "@/utils/onlineReminders";
import { SmsBroadcastDialog } from "@/components/admin/SmsBroadcastDialog";
import { MigrateToOnlineDialog } from "@/components/admin/MigrateToOnlineDialog";
import {
  invertAttendeeSelection,
  selectAttendeeIdsByPreset,
  type SmsAttendeeCandidate,
} from "@/utils/smsBroadcast";
import { CleanLivePlayer } from "@/components/CleanLivePlayer";
import { combineCrossPlatformAudience } from "@/utils/liveAudience";
import { fetchLiveAudienceReport, updateNativePlatformViewerCount } from "@/lib/live-audience";

const SuperAdminShopSection = React.lazy(() => import("@/components/admin/SuperAdminShopSection"));

type AttendeeFilter = "all" | "confirmed" | "pending";

const GOLD_COLORS = [
  "hsl(var(--gold))",
  "hsl(var(--gold-light))",
  "hsl(var(--gold-dark))",
  "hsl(var(--accent))",
];

const SuperAdminDashboard = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState("overview");
  const [dashboardProgramId, setDashboardProgramId] = useState<string>("all");
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 1024);
  const [authLoading, setAuthLoading] = useState(true);

  const [churchSearch, setChurchSearch] = useState("");
  const [inviterSearch, setInviterSearch] = useState("");
  const [attendeeSearch, setAttendeeSearch] = useState("");
  const [attendeeFilter, setAttendeeFilter] = useState<AttendeeFilter>("all");
  const [attendeeCategoryFilter, setAttendeeCategoryFilter] = useState<string>("all");
  const [attendeeChurchFilter, setAttendeeChurchFilter] = useState("all");
  const [inviterChurchFilter, setInviterChurchFilter] = useState("all");

  // Pagination states
  const [attendeePage, setAttendeePage] = useState(1);
  const itemsPerPage = 12;

  const [churchPage, setChurchPage] = useState(1);
  const churchItemsPerPage = 10;

  const [inviterPage, setInviterPage] = useState(1);
  const inviterItemsPerPage = 10;

  const [prayerPointPage, setPrayerPointPage] = useState(1);
  const prayerPointsPerPage = 10;

  const [testimonialPage, setTestimonialPage] = useState(1);
  const testimonialsPerPage = 10;

  const [selectedAttendees, setSelectedAttendees] = useState<Set<string>>(new Set());

  const [editingChurch, setEditingChurch] = useState<any>(null);
  const [editingAttendee, setEditingAttendee] = useState<any>(null);
  const [savingAttendee, setSavingAttendee] = useState(false);
  const [attendeeEditError, setAttendeeEditError] = useState("");
  const [editingInviter, setEditingInviter] = useState<any>(null);
  const [editingAdmin, setEditingAdmin] = useState<any>(null);
  const [savingAdminChurch, setSavingAdminChurch] = useState(false);
  const [adminChurchError, setAdminChurchError] = useState("");
  const [assigningRoleUserId, setAssigningRoleUserId] = useState<string | null>(null);
  const [currentAdminUserId, setCurrentAdminUserId] = useState<string | null>(null);
  const [deletingAdmin, setDeletingAdmin] = useState<any>(null);
  const [isDeletingAdmin, setIsDeletingAdmin] = useState(false);
  const [deleteAdminError, setDeleteAdminError] = useState("");
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [deletingDuplicates, setDeletingDuplicates] = useState(false);
  const [editingTestimonial, setEditingTestimonial] = useState<any>(null);
  const [editingResource, setEditingResource] = useState<any>(null);
  const [viewingAttendee, setViewingAttendee] = useState<any>(null);
  const [showMaskedPreview, setShowMaskedPreview] = useState(false);
  const [updatingChurchPrivacyId, setUpdatingChurchPrivacyId] = useState<string | null>(null);

  const [isAddingTestimonial, setIsAddingTestimonial] = useState(false);
  const [newTestimonial, setNewTestimonial] = useState({ author_name: "", church_name: "", content: "", is_approved: true });

  const [isAddingChurch, setIsAddingChurch] = useState(false);
  const [newChurch, setNewChurch] = useState({ name: "", target: 100 });

  const [isAddingAttendee, setIsAddingAttendee] = useState(false);
  const [newAttendee, setNewAttendee] = useState<any>({ church_id: "", full_name: "", phone: "", email: "", occupation: "", location: "", date_of_birth: "", inviter_id: "none" });

  const [isAddingInviter, setIsAddingInviter] = useState(false);
  const [newInviter, setNewInviter] = useState<any>({ church_id: "", full_name: "", phone: "", email: "" });

  const [isAddingResource, setIsAddingResource] = useState(false);
  const [newResource, setNewResource] = useState({ title: "", description: "", category: "general", is_public: true });
  const [uploadingFile, setUploadingFile] = useState(false);
  const [resourceSearch, setResourceSearch] = useState("");
  const [resourceCategoryFilter, setResourceCategoryFilter] = useState("all");

  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailRecipients, setEmailRecipients] = useState<string[]>([]);
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  // Online Attendance & Cross-Platform Streaming states
  const [onlineSearch, setOnlineSearch] = useState("");
  const [onlineStatusFilter, setOnlineStatusFilter] = useState<"all" | "attended" | "awaiting">("all");
  const [onlinePlatformFilter, setOnlinePlatformFilter] = useState<string>("all");
  const [onlinePage, setOnlinePage] = useState(1);
  const onlineItemsPerPage = 12;
  const [participantPlatformFilter, setParticipantPlatformFilter] = useState<string>("all");
  const [participantSearch, setParticipantSearch] = useState("");
  const [viewingOnlineRegistrant, setViewingOnlineRegistrant] = useState<OnlineRegistrantRecord | null>(null);
  const [isRecordingPlatformParticipant, setIsRecordingPlatformParticipant] = useState(false);
  const [savingPlatformParticipant, setSavingPlatformParticipant] = useState(false);
  const [newPlatformParticipant, setNewPlatformParticipant] = useState({
    name: "",
    platform: "YouTube",
    social_handle: "",
    contact: "",
    location: "",
    notes: "",
  });
  const [deletingOnlineTarget, setDeletingOnlineTarget] = useState<{
    type: "registrant" | "participant";
    id: string;
    label: string;
  } | null>(null);
  const [selectedReminderDays, setSelectedReminderDays] = useState<number>(10);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [isSmsBroadcastOpen, setIsSmsBroadcastOpen] = useState(false);
  const [migrateOnlineOpen, setMigrateOnlineOpen] = useState(false);
  const [migrateTargets, setMigrateTargets] = useState<SmsAttendeeCandidate[]>([]);

  useEffect(() => {
    const checkAuth = async () => {
      setAuthLoading(true);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          navigate("/admin");
          return;
        }
        setCurrentAdminUserId(user.id);

        const { data: roles, error } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id);

        if (error) throw error;

        if (!roles?.some(r => r.role === "super_admin")) {
          toast.error("Super Admin access required.");
          navigate("/church-admin");
          return;
        }
      } catch (error: any) {
        toast.error(error.message || "Failed to load super admin dashboard");
        navigate("/admin");
      } finally {
        setAuthLoading(false);
      }
    };

    checkAuth();
  }, [navigate]);

  const { data: attendees = [] } = useQuery({
    queryKey: ["all-attendees"],
    queryFn: () =>
      fetchAllPaginated<Tables<"members"> & { program_id?: string | null; category?: string; dignitary_office?: string; inviters: { full_name: string } | null; churches: { id: string; name: string; is_external?: boolean; privacy_mode?: string } | null }>(
        async (from, to) =>
          await supabase
            .from("members")
            .select("*, inviters(full_name), churches(id, name, is_external, privacy_mode)", { count: "exact" })
            .order("created_at", { ascending: false })
            .range(from, to),
        { pageSize: 1000 },
      ),
  });

  const { data: inviters = [] } = useQuery({
    queryKey: ["all-inviters"],
    queryFn: () =>
      fetchAllPaginated<Tables<"inviters"> & { churches: { name: string } | null }>(
        async (from, to) =>
          await supabase
            .from("inviters")
            .select("*, churches(name)", { count: "exact" })
            .order("full_name")
            .range(from, to),
        { pageSize: 1000 },
      ),
  });

  const { data: churches = [], isLoading: churchesLoading, isError: churchesError } = useQuery({
    queryKey: ["all-churches"],
    queryFn: () =>
      fetchAllPaginated<Tables<"churches"> & { is_external?: boolean; privacy_mode?: string; pastor_name?: string; pastor_email?: string; pastor_phone?: string; location?: string; delegation_notes?: string }>(
        async (from, to) =>
          await supabase
            .from("churches")
            .select("id, name, target, confirmed, is_external, pastor_name, pastor_email, pastor_phone, location, privacy_mode, delegation_notes, created_at", { count: "exact" })
            .order("name")
            .range(from, to),
        { pageSize: 1000 },
      ),
  });

  const { data: admins = [] } = useQuery({
    queryKey: ["all-admins"],
    queryFn: async () => {
      const profilesData = await fetchAllPaginated<Tables<"profiles"> & { churches: { name: string } | null }>(
        async (from, to) =>
          await supabase
            .from("profiles")
            .select("*, churches(name)", { count: "exact" })
            .order("created_at", { ascending: false })
            .range(from, to),
        { pageSize: 1000 },
      );

      const rolesData = await fetchAllPaginated<{ user_id: string; role: string }>(
        async (from, to) =>
          await supabase
            .from("user_roles")
            .select("user_id, role", { count: "exact" })
            .range(from, to),
        { pageSize: 1000 },
      );

      return profilesData.map((p: any) => ({
        ...p,
        roles: rolesData.filter((r) => r.user_id === p.user_id),
      }));
    },
  });

  const { data: auditLogs = [], isLoading: auditLogsLoading } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      const userIds = [...new Set((data || []).map((l: any) => l.user_id).filter(Boolean))];
      const profileMap: Record<string, { full_name: string; email: string }> = {};
      for (const idChunk of chunkArray(userIds, 100)) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("user_id, full_name, email")
          .in("user_id", idChunk);
        (profiles || []).forEach((p: any) => { profileMap[p.user_id] = p; });
      }
      return (data || []).map((log: any) => ({
        ...log,
        profiles: profileMap[log.user_id] || null,
      }));
    },
  });

  const [auditPage, setAuditPage] = useState(1);
  const itemsPerAuditPage = 15;
  const paginatedAudit = useMemo(() => {
    return auditLogs.slice((auditPage - 1) * itemsPerAuditPage, auditPage * itemsPerAuditPage);
  }, [auditLogs, auditPage]);
  const auditTotalPages = Math.ceil(auditLogs.length / itemsPerAuditPage);

  const { data: liveParticipants = [], error: liveParticipantsError } = useQuery({
    refetchInterval: 15000,
    queryKey: ["live-participants"],
    queryFn: () =>
      fetchAllPaginated<Tables<"live_participants">>(
        async (from, to) =>
          await supabase
            .from("live_participants")
            .select("*", { count: "exact" })
            .order("joined_at", { ascending: false })
            .range(from, to),
        { pageSize: 1000 },
      ),
  });

  const { data: onlineRegistrants = [], error: onlineRegistrantsError } = useQuery({
    queryKey: ["online-registrants"],
    refetchInterval: 15000,
    queryFn: async (): Promise<OnlineRegistrantRecord[]> =>
      await fetchAllPaginated<OnlineRegistrantRecord>(
        async (from, to) =>
          await supabase
            .from("online_registrants")
            .select("*", { count: "exact" })
            .order("created_at", { ascending: false })
            .range(from, to),
        { pageSize: 1000 },
      ),
  });

  const { data: testimonials = [] } = useQuery({
    queryKey: ["all-testimonials"],
    queryFn: () =>
      fetchAllPaginated<Tables<"testimonials">>(
        async (from, to) =>
          await supabase
            .from("testimonials")
            .select("*", { count: "exact" })
            .order("created_at", { ascending: false })
            .range(from, to),
        { pageSize: 1000 },
      ),
  });

  const { data: resources = [], error: resourcesError } = useQuery({
    queryKey: ["all-resources"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resources")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) {
        console.warn("Resources table note:", error);
        return [];
      }
      return data || [];
    },
  });

  useEffect(() => {
    if (resourcesError && (resourcesError as { code?: string }).code !== 'PGRST205' && !resourcesError.message?.includes('schema cache')) {
      console.warn("Resources query note:", resourcesError);
    }
  }, [resourcesError]);

  const { data: programs = [], refetch: refetchPrograms } = useQuery({
    queryKey: ["all-programs"],
    queryFn: async () => {
      const { data, error } = await supabase.from("programs").select("*").order("start_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const [isAddingProgram, setIsAddingProgram] = useState(false);
  const [newProgram, setNewProgram] = useState({ name: "", location_name: "", map_iframe_url: "", start_date: "" });
  const [editingProgram, setEditingProgram] = useState<any>(null);

  const normalizeMapIframeUrl = (value: string) => {
    if (!value) return "";
    let clean = value.trim();
    const srcMatch = clean.match(/src\s*=\s*["']([^"']+)["']/i);
    if (srcMatch) {
      clean = srcMatch[1];
    }
    clean = clean.replace(/^src\s*=\s*/i, "");
    if ((clean.startsWith('"') && clean.endsWith('"')) || (clean.startsWith("'") && clean.endsWith("'"))) {
      clean = clean.slice(1, -1);
    }
    return clean;
  };

  const activeProgram = programs.find((p: any) => p.is_active);

  const handleCreateProgram = async () => {
    if (!newProgram.name || !newProgram.location_name) {
      toast.error("Name and location are required.");
      return;
    }
    const isFirst = programs.length === 0;
    const payload = {
      ...newProgram,
      map_iframe_url: normalizeMapIframeUrl(newProgram.map_iframe_url),
      is_active: isFirst,
    };
    const { error } = await supabase.from("programs").insert(payload);
    if (error) { toast.error("Failed."); return; }
    toast.success("Program created!");
    setIsAddingProgram(false);
    setNewProgram({ name: "", location_name: "", map_iframe_url: "", start_date: "" });
    queryClient.invalidateQueries({ queryKey: ["all-programs"] });
  };

  const handleSaveProgram = async () => {
    if (!editingProgram) return;
    const { error } = await supabase.from("programs").update({
      name: editingProgram.name,
      location_name: editingProgram.location_name,
      map_iframe_url: normalizeMapIframeUrl(editingProgram.map_iframe_url),
      start_date: editingProgram.start_date || null
    }).eq("id", editingProgram.id);
    if (error) { toast.error("Failed."); return; }
    toast.success("Program updated!");
    setEditingProgram(null);
    queryClient.invalidateQueries({ queryKey: ["all-programs"] });
  };

  const handleDeleteProgram = async (id: string) => {
    if (!window.confirm("Delete this program? This cascades and deletes ALL attendees, bus routes, and inviters explicitly tied to this program! THIS CANNOT BE UNDONE.")) return;
    const { error } = await supabase.from("programs").delete().eq("id", id);
    if (error) { toast.error("Failed."); return; }
    toast.success("Program deleted.");
    queryClient.invalidateQueries({ queryKey: ["all-programs"] });
  };

  const handleSetProgramActive = async (id: string) => {
    await supabase.from("programs").update({ is_active: false }).neq("id", id);
    const { error } = await supabase.from("programs").update({ is_active: true }).eq("id", id);
    if (error) { toast.error("Failed."); return; }
    toast.success("Active program updated! Website will now display this program.");
    queryClient.invalidateQueries({ queryKey: ["all-programs"] });
  };

  const handleDeactivateAllPrograms = async () => {
    if (!window.confirm("Deactivate all programs? This will disable new data writes until a program is activated.")) return;
    try {
      const { data: rows, error: selErr } = await supabase.from('programs').select('id');
      if (selErr) { toast.error('Failed to fetch programs: ' + (selErr.message || selErr)); return; }
      for (const r of rows || []) {
        const { error: upErr } = await supabase.from('programs').update({ is_active: false }).eq('id', r.id);
        if (upErr) {
          console.debug('Failed to deactivate program', r.id, upErr.message || upErr);
        }
      }
      toast.success('All programs deactivated. Writes are now disabled until a program is activated.');
      queryClient.invalidateQueries({ queryKey: ['all-programs'] });
    } catch (err) {
      toast.error('Failed to deactivate programs: ' + (err as any).message || err);
    }
  };

  const handleMarkProgramCompleted = async (id: string) => {
    if (!window.confirm("Mark this program as completed? This will deactivate it but keep the record.")) return;
    const { error: e1 } = await supabase.from("programs").update({ is_active: false }).eq("id", id);
    if (e1) { toast.error("Failed to deactivate program: " + (e1.message || e1)); return; }

    try {
      const { error: e2 } = await supabase.from("programs").update({ completed_at: new Date().toISOString() }).eq("id", id);
      if (e2) {
        console.debug('completed_at update skipped or failed:', e2.message || e2);
      }
    } catch (err) {
      console.debug('completed_at update threw:', err);
    }

    toast.success("Program marked completed and deactivated.");
    queryClient.invalidateQueries({ queryKey: ["all-programs"] });
  };

  const { data: busPoints = [], refetch: refetchBusPoints } = useQuery({
    queryKey: ["all-bus-points"],
    queryFn: async () => {
      const { data, error } = await supabase.from("bus_points").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });

  const [isAddingBusPoint, setIsAddingBusPoint] = useState(false);
  const [newBusPoint, setNewBusPoint] = useState<{ name: string, location: string, departure_time: string, program_id?: string }>({ name: "", location: "", departure_time: "" });
  const [editingBusPoint, setEditingBusPoint] = useState<any>(null);

  const handleCreateBusPoint = async () => {
    if (!newBusPoint.name || !newBusPoint.location) {
      toast.error("Name and location are required.");
      return;
    }
    const payload = { ...newBusPoint, program_id: newBusPoint.program_id || programs[0]?.id };
    const { error } = await supabase.from("bus_points").insert(payload);
    if (error) { toast.error("Failed."); return; }
    toast.success("Bus Route created!");
    setIsAddingBusPoint(false);
    setNewBusPoint({ name: "", location: "", departure_time: "" });
    queryClient.invalidateQueries({ queryKey: ["all-bus-points"] });
  };

  const handleSaveBusPoint = async () => {
    if (!editingBusPoint) return;
    const { error } = await supabase.from("bus_points").update({
      name: editingBusPoint.name,
      location: editingBusPoint.location,
      departure_time: editingBusPoint.departure_time,
      program_id: editingBusPoint.program_id
    }).eq("id", editingBusPoint.id);
    if (error) { toast.error("Failed."); return; }
    toast.success("Bus Route updated!");
    setEditingBusPoint(null);
    queryClient.invalidateQueries({ queryKey: ["all-bus-points"] });
  };

  const handleDeleteBusPoint = async (id: string) => {
    if (!window.confirm("Delete bus route?")) return;
    const { error } = await supabase.from("bus_points").delete().eq("id", id);
    if (error) { toast.error("Failed."); return; }
    toast.success("Deleted.");
    queryClient.invalidateQueries({ queryKey: ["all-bus-points"] });
  };

  const { data: liveStreamSettings, refetch: refetchLiveStream } = useQuery({
    queryKey: ["live-stream"],
    queryFn: async () => {
      const { data, error } = await supabase.from("live_stream_settings").select("*").order("updated_at", { ascending: false }).limit(1);
      if (error) throw error;
      return data?.[0] || null;
    },
  });

  const { data: presenceSamples = [], refetch: refetchPresenceSamples } = useQuery({
    queryKey: ["live-presence-samples", activeProgram?.id],
    queryFn: async () => {
      if (activeProgram?.id) {
        const { data, error } = await supabase.from("live_presence_samples").select("*").eq("program_id", activeProgram.id).order("recorded_at", { ascending: true }).limit(1000);
        if (error) throw error;
        return data;
      }
      const { data, error } = await supabase.from("live_presence_samples").select("*").order("recorded_at", { ascending: true }).limit(1000);
      if (error) throw error;
      return data;
    },
    enabled: activeTab === "live-analytics",
  });

  const [isEditingStream, setIsEditingStream] = useState(false);
  const [streamUrl, setStreamUrl] = useState("");
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [syncingLiveAudience, setSyncingLiveAudience] = useState(false);
  const [editingNativePlatform, setEditingNativePlatform] = useState<string | null>(null);
  const [nativeViewerInput, setNativeViewerInput] = useState("0");

  const { data: liveAudienceReport, refetch: refetchLiveAudience } = useQuery({
    queryKey: ["live-audience-report"],
    queryFn: () => fetchLiveAudienceReport(true),
    enabled: activeTab === "live-stream" || activeTab === "online-attendance",
    refetchInterval: 20_000,
  });

  const [liveChats, setLiveChats] = useState<any[]>([]);
  const [liveViewers, setLiveViewers] = useState(0);
  const [totalJoins, setTotalJoins] = useState(0);
  const [totalLeaves, setTotalLeaves] = useState(0);
  const [uniqueViewerIds, setUniqueViewerIds] = useState<Set<string>>(new Set());

  const channelRef = useRef<any>(null);

  useEffect(() => {
    const fetchRecentChats = async () => {
      const { data } = await supabase
        .from("live_chats")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (data) setLiveChats(data.reverse());
    };
    fetchRecentChats();

    const channel = supabase.channel("ksw-live-stream-admin", {
      config: { presence: { key: `admin-${Math.random().toString(36).substring(2, 9)}` } }
    });
    channelRef.current = channel;

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        let count = 0;
        const currentIds = new Set<string>();
        Object.keys(state).forEach((key) => {
          const presences = state[key] as any[];
          count += presences.length;
          presences.forEach((p) => {
            if (p.viewerId) currentIds.add(p.viewerId);
          });
        });
        setLiveViewers(count);
        setUniqueViewerIds((prev) => {
          const next = new Set(prev);
          currentIds.forEach((id) => next.add(id));
          return next;
        });
      })
      .on("presence", { event: "join" }, ({ newPresences }) => {
        setTotalJoins((prev) => prev + newPresences.length);
        newPresences.forEach((p: any) => {
          if (p.viewerId) setUniqueViewerIds((prev) => new Set(prev).add(p.viewerId));
        });
      })
      .on("presence", { event: "leave" }, ({ leftPresences }) => {
        setTotalLeaves((prev) => prev + leftPresences.length);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "live_chats" }, (payload) => {
        setLiveChats((prev) => [...prev, payload.new]);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const handleUpdateStreamUrl = async () => {
    if (!liveStreamSettings?.id) {
      const { error } = await supabase.from("live_stream_settings").insert({ stream_url: streamUrl, is_active: true });
      if (error) { toast.error("Failed."); return; }
    } else {
      const { error } = await supabase.from("live_stream_settings").update({ stream_url: streamUrl, updated_at: new Date().toISOString() }).eq("id", liveStreamSettings.id);
      if (error) { toast.error("Failed."); return; }
    }
    toast.success("Stream URL updated!");
    setIsEditingStream(false);
    refetchLiveStream();
  };

  const handleToggleStreamActive = async () => {
    const nextState = !liveStreamSettings?.is_active;
    if (!liveStreamSettings?.id) {
      const { error } = await supabase.from("live_stream_settings").insert({ stream_url: "", is_active: nextState });
      if (error) { toast.error("Failed."); return; }
    } else {
      const { error } = await supabase.from("live_stream_settings").update({ is_active: nextState, updated_at: new Date().toISOString() }).eq("id", liveStreamSettings.id);
      if (error) { toast.error("Failed."); return; }
    }
    toast.success(nextState ? "Live Stream activated!" : "Live Stream deactivated.");
    refetchLiveStream();
  };

  const handleDeleteChat = async (id: string) => {
    const { error } = await supabase.from("live_chats").delete().eq("id", id);
    if (error) { toast.error("Failed."); return; }
    setLiveChats((prev) => prev.filter((c) => c.id !== id));
    toast.success("Message deleted.");
  };

  const { data: prayerPoints = [], refetch: refetchPrayerPoints } = useQuery({
    queryKey: ["all-prayer-points"],
    queryFn: async () => {
      const { data, error } = await supabase.from("prayer_points").select("*, programs(name)").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const handleDeletePrayerPoint = async (id: string) => {
    if (!window.confirm("Delete this prayer request?")) return;
    const { error } = await supabase.from("prayer_points").delete().eq("id", id);
    if (error) { toast.error("Failed."); return; }
    toast.success("Deleted.");
    queryClient.invalidateQueries({ queryKey: ["all-prayer-points"] });
  };

  const handleTogglePrayerPointStatus = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === "pending" ? "prayed_for" : "pending";
    const { error } = await supabase.from("prayer_points").update({ status: newStatus }).eq("id", id);
    if (error) { toast.error("Failed to update status."); return; }
    toast.success(newStatus === "prayed_for" ? "Marked as Prayed For!" : "Marked as Pending.");
    queryClient.invalidateQueries({ queryKey: ["all-prayer-points"] });
  };

  const programAttendees = useMemo(() => {
    if (dashboardProgramId === "all") return attendees;
    return attendees.filter(a => a.program_id === dashboardProgramId);
  }, [attendees, dashboardProgramId]);

  const programOnlineRegistrants = useMemo(() => {
    if (dashboardProgramId === "all") return onlineRegistrants;
    return onlineRegistrants.filter((r) => r.program_id === dashboardProgramId || !r.program_id);
  }, [onlineRegistrants, dashboardProgramId]);

  const typedLiveParticipants = useMemo(() => {
    const rows = liveParticipants as unknown as LivePlatformParticipantRecord[];
    return dashboardProgramId === "all" ? rows : rows.filter(p => p.program_id === dashboardProgramId);
  }, [liveParticipants, dashboardProgramId]);

  const onlineSummary = useMemo(
    () => summarizeOnlineAttendance(programOnlineRegistrants, typedLiveParticipants),
    [programOnlineRegistrants, typedLiveParticipants],
  );

  const unifiedAudience = useMemo(
    () =>
      combineCrossPlatformAudience({
        onlineSummary,
        linkWatchersByPlatform: liveAudienceReport?.linkWatchersByPlatform || {},
        nativeMetrics: liveAudienceReport?.nativeMetrics || [],
      }),
    [onlineSummary, liveAudienceReport],
  );

  const filteredOnlineRegistrants = useMemo(() => {
    const q = onlineSearch.trim().toLowerCase();
    return programOnlineRegistrants.filter((r) => {
      const matchesSearch =
        !q ||
        r.full_name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.access_code.toLowerCase().includes(q) ||
        r.social_handle.toLowerCase().includes(q) ||
        r.residential_address.toLowerCase().includes(q);

      const matchesStatus =
        onlineStatusFilter === "all" ||
        (onlineStatusFilter === "attended" && r.attended) ||
        (onlineStatusFilter === "awaiting" && !r.attended);

      const plat = normalizeStreamPlatform(
        r.connected_platform || r.preferred_stream_platform || r.social_platform,
      );
      const matchesPlatform = onlinePlatformFilter === "all" || plat === onlinePlatformFilter;

      return matchesSearch && matchesStatus && matchesPlatform;
    });
  }, [programOnlineRegistrants, onlineSearch, onlineStatusFilter, onlinePlatformFilter]);

  const paginatedOnlineRegistrants = useMemo(() => {
    const start = (onlinePage - 1) * onlineItemsPerPage;
    return filteredOnlineRegistrants.slice(start, start + onlineItemsPerPage);
  }, [filteredOnlineRegistrants, onlinePage]);

  const onlineTotalPages = Math.ceil(filteredOnlineRegistrants.length / onlineItemsPerPage);

  const filteredPlatformParticipants = useMemo(() => {
    const q = participantSearch.trim().toLowerCase();
    return typedLiveParticipants.filter((p) => {
      const plat = normalizeStreamPlatform(p.platform || p.social_platform || "Website");
      const matchesPlat = participantPlatformFilter === "all" || plat === participantPlatformFilter;
      const matchesSearch =
        !q ||
        (p.name || "").toLowerCase().includes(q) ||
        (p.social_handle || "").toLowerCase().includes(q) ||
        (p.access_code || "").toLowerCase().includes(q) ||
        (p.contact || "").toLowerCase().includes(q) ||
        (p.location || "").toLowerCase().includes(q);
      return matchesPlat && matchesSearch;
    });
  }, [typedLiveParticipants, participantPlatformFilter, participantSearch]);

  const filteredAttendees = useMemo(() => {
    return programAttendees.filter((m) => {
      const matchesSearch =
        m.full_name.toLowerCase().includes(attendeeSearch.toLowerCase()) ||
        formatInvitedByLabel((m.inviters as any)?.full_name).toLowerCase().includes(attendeeSearch.toLowerCase()) ||
        ((m.churches as any)?.name || "").toLowerCase().includes(attendeeSearch.toLowerCase()) ||
        (m.dignitary_office || "").toLowerCase().includes(attendeeSearch.toLowerCase());

      const matchesStatus =
        attendeeFilter === "all" ||
        (attendeeFilter === "confirmed" && m.confirmed) ||
        (attendeeFilter === "pending" && !m.confirmed);

      const matchesChurch =
        attendeeChurchFilter === "all" || m.church_id === attendeeChurchFilter;

      const matchesCategory =
        attendeeCategoryFilter === "all" ||
        (attendeeCategoryFilter === "dignitary" && m.category === "dignitary") ||
        (attendeeCategoryFilter === "choir_member" && m.category === "choir_member") ||
        (attendeeCategoryFilter === "general" && (!m.category || m.category === "general")) ||
        (attendeeCategoryFilter === "external" && (m.churches as any)?.is_external);

      return matchesSearch && matchesStatus && matchesChurch && matchesCategory;
    });
  }, [programAttendees, attendeeSearch, attendeeFilter, attendeeChurchFilter, attendeeCategoryFilter]);

  const paginatedAttendees = useMemo(() => {
    const start = (attendeePage - 1) * itemsPerPage;
    return filteredAttendees.slice(start, start + itemsPerPage);
  }, [filteredAttendees, attendeePage]);

  const attendeeTotalPages = Math.ceil(filteredAttendees.length / itemsPerPage);

  const filteredChurches = useMemo(() => {
    return churches.filter((c) =>
      c.name.toLowerCase().includes(churchSearch.toLowerCase())
    );
  }, [churches, churchSearch]);

  const paginatedChurches = useMemo(() => {
    const start = (churchPage - 1) * churchItemsPerPage;
    return filteredChurches.slice(start, start + churchItemsPerPage);
  }, [filteredChurches, churchPage]);

  const churchTotalPages = Math.ceil(filteredChurches.length / churchItemsPerPage);

  const filteredInviters = useMemo(() => {
    return inviters.filter((inv) => {
      const matchesSearch =
        inv.full_name.toLowerCase().includes(inviterSearch.toLowerCase()) ||
        ((inv.churches as any)?.name || "").toLowerCase().includes(inviterSearch.toLowerCase());

      const matchesChurch =
        inviterChurchFilter === "all" || inv.church_id === inviterChurchFilter;

      return matchesSearch && matchesChurch;
    });
  }, [inviters, inviterSearch, inviterChurchFilter]);

  const paginatedInviters = useMemo(() => {
    const start = (inviterPage - 1) * inviterItemsPerPage;
    return filteredInviters.slice(start, start + inviterItemsPerPage);
  }, [filteredInviters, inviterPage]);

  const inviterTotalPages = Math.ceil(filteredInviters.length / inviterItemsPerPage);

  const paginatedPrayerPoints = useMemo(() => {
    const start = (prayerPointPage - 1) * prayerPointsPerPage;
    return prayerPoints.slice(start, start + prayerPointsPerPage);
  }, [prayerPoints, prayerPointPage]);

  const prayerPointTotalPages = Math.ceil(prayerPoints.length / prayerPointsPerPage);

  const paginatedTestimonials = useMemo(() => {
    const start = (testimonialPage - 1) * testimonialsPerPage;
    return testimonials.slice(start, start + testimonialsPerPage);
  }, [testimonials, testimonialPage]);

  const testimonialTotalPages = Math.ceil(testimonials.length / testimonialsPerPage);

  const filteredResources = useMemo(() => {
    return resources.filter((res: any) => {
      const matchesSearch =
        res.title.toLowerCase().includes(resourceSearch.toLowerCase()) ||
        (res.description || "").toLowerCase().includes(resourceSearch.toLowerCase());
      const matchesCategory =
        resourceCategoryFilter === "all" || res.category === resourceCategoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [resources, resourceSearch, resourceCategoryFilter]);

  const totalAttendeesCount = programAttendees.length;
  const totalConfirmed = programAttendees.filter((m) => m.confirmed).length;
  const totalPending = totalAttendeesCount - totalConfirmed;

  const totalChurchTarget = churches.reduce((sum, c) => sum + (c.target || 0), 0);
  const overallTargetProgress = totalChurchTarget > 0 ? Math.round((totalConfirmed / totalChurchTarget) * 100) : 0;

  const churchLeaderboard = useMemo(() => {
    return churches
      .map((c) => {
        const churchMembers = programAttendees.filter((m) => m.church_id === c.id);
        const confirmed = churchMembers.filter((m) => m.confirmed).length;
        const target = c.target || 100;
        const pct = Math.round((confirmed / target) * 100);
        return {
          id: c.id,
          name: c.name,
          registered: churchMembers.length,
          confirmed,
          target,
          pct,
        };
      })
      .sort((a, b) => b.confirmed - a.confirmed);
  }, [churches, programAttendees]);

  const liveInviterCounts = useMemo(
    () => buildLiveInviterCounts(inviters, programAttendees),
    [inviters, programAttendees],
  );

  const inviterLeaderboard = useMemo(() => {
    return inviters
      .map((inv) => {
        const counts = liveInviterCounts.get(inv.id);
        return {
          id: inv.id,
          name: inv.full_name,
          churchName: (inv.churches as any)?.name || "—",
          invites: counts?.total ?? 0,
          confirmed: counts?.confirmed ?? 0,
        };
      })
      .sort((a, b) => b.confirmed - a.confirmed)
      .slice(0, 10);
  }, [inviters, liveInviterCounts]);

  const chartData = useMemo(() => {
    return churchLeaderboard.slice(0, 8).map((c) => ({
      name: c.name.length > 15 ? c.name.slice(0, 12) + "..." : c.name,
      Confirmed: c.confirmed,
      Target: c.target,
    }));
  }, [churchLeaderboard]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedAttendees(new Set(paginatedAttendees.map((m) => m.id)));
    } else {
      setSelectedAttendees(new Set());
    }
  };

  const handleSelectAllFiltered = () => {
    setSelectedAttendees(new Set(filteredAttendees.map((m) => m.id)));
  };

  const handleInvertSelection = () => {
    setSelectedAttendees((prev) =>
      invertAttendeeSelection(
        filteredAttendees.map((m) => m.id),
        prev,
      ),
    );
  };

  const handleApplySelectionPreset = (
    preset: "all_confirmed" | "dignitaries" | "external_churches" | "filtered_church",
  ) => {
    const matched = selectAttendeeIdsByPreset(programAttendees, preset, {
      filteredAttendees,
      selectedChurchId: attendeeChurchFilter,
    });
    setSelectedAttendees(new Set(matched.map((m) => m.id)));
    toast.success(`Selected ${matched.length} attendee${matched.length === 1 ? "" : "s"} for broadcast.`);
  };

  const handleSelectOne = (id: string, checked: boolean) => {
    const next = new Set(selectedAttendees);
    if (checked) next.add(id);
    else next.delete(id);
    setSelectedAttendees(next);
  };

  const handleBulkConfirm = async () => {
    if (!selectedAttendees.size) return;
    const ids = Array.from(selectedAttendees);

    for (const idChunk of chunkArray(ids, 100)) {
      const { error } = await supabase
        .from("members")
        .update({ confirmed: true })
        .in("id", idChunk);

      if (error) {
        toast.error("Bulk confirm failed.");
        return;
      }
    }

    toast.success(`${ids.length} attendees confirmed!`);
    setSelectedAttendees(new Set());
    queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
    queryClient.invalidateQueries({ queryKey: ["all-inviters"] });
  };

  const handleBulkDelete = async () => {
    if (!selectedAttendees.size) return;
    if (!window.confirm(`Delete ${selectedAttendees.size} selected attendees? This cannot be undone.`)) return;

    const ids = Array.from(selectedAttendees);
    for (const idChunk of chunkArray(ids, 100)) {
      const { error } = await supabase.from("members").delete().in("id", idChunk);
      if (error) {
        toast.error("Bulk delete failed.");
        return;
      }
    }

    toast.success(`${ids.length} attendees deleted!`);
    setSelectedAttendees(new Set());
    queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
    queryClient.invalidateQueries({ queryKey: ["all-inviters"] });
  };

  const handleConfirmSingle = async (id: string, currentStatus: boolean) => {
    const { error } = await supabase
      .from("members")
      .update({ confirmed: !currentStatus })
      .eq("id", id);

    if (error) {
      toast.error("Failed to update status.");
      return;
    }

    toast.success(!currentStatus ? "Attendee confirmed!" : "Confirmation removed.");
    queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
  };

  const handleToggleChurchPrivacy = async (churchId: string, currentMode?: string | null) => {
    const nextMode = normalizePrivacyMode(currentMode) === "masked" ? "open" : "masked";
    setUpdatingChurchPrivacyId(churchId);
    try {
      const { error: rpcError } = await (supabase as any).rpc("set_church_privacy_mode", {
        p_church_id: churchId,
        p_privacy_mode: nextMode,
      });
      if (rpcError) {
        const { error: directError } = await supabase
          .from("churches")
          .update({ privacy_mode: nextMode })
          .eq("id", churchId);
        if (directError) throw directError;
      }

      toast.success(
        nextMode === "open"
          ? "Church set to Open for call-center follow-up."
          : "Church set to Masked mode."
      );
      queryClient.invalidateQueries({ queryKey: ["all-churches"] });
      queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to update church privacy mode.");
    } finally {
      setUpdatingChurchPrivacyId(null);
    }
  };

  const handleSaveChurch = async () => {
    if (!editingChurch) return;
    const updatePayload: Record<string, any> = {
      name: editingChurch.name,
      target: editingChurch.target,
    };
    if (editingChurch.is_external) {
      updatePayload.privacy_mode = normalizePrivacyMode(editingChurch.privacy_mode);
    }

    const { error } = await supabase
      .from("churches")
      .update(updatePayload)
      .eq("id", editingChurch.id);

    if (error) {
      toast.error("Failed to save church.");
      return;
    }

    toast.success("Church updated!");
    setEditingChurch(null);
    queryClient.invalidateQueries({ queryKey: ["all-churches"] });
    queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
  };

  const handleCreateChurch = async () => {
    if (!newChurch.name) {
      toast.error("Church name is required.");
      return;
    }

    const { error } = await supabase.from("churches").insert(newChurch);

    if (error) {
      toast.error("Failed to create church.");
      return;
    }

    toast.success("Church created!");
    setIsAddingChurch(false);
    setNewChurch({ name: "", target: 100 });
    queryClient.invalidateQueries({ queryKey: ["all-churches"] });
  };

  const handleDeleteChurch = async (id: string) => {
    if (!window.confirm("Delete this church? WARNING: This cascades and deletes ALL attendees and inviters linked to this church!")) return;

    const { error } = await supabase.from("churches").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete church.");
      return;
    }

    toast.success("Church deleted!");
    queryClient.invalidateQueries({ queryKey: ["all-churches"] });
  };

  const handleSaveAttendee = async () => {
    if (!editingAttendee || savingAttendee) return;

    const prepared = buildAttendeeUpdatePayload(editingAttendee, inviters);
    if (prepared.ok === false) {
      setAttendeeEditError(prepared.error);
      toast.error(prepared.error);
      return;
    }

    setSavingAttendee(true);
    setAttendeeEditError("");
    try {
      const { data: savedRow, error } = await supabase
        .from("members")
        .update(prepared.payload)
        .eq("id", editingAttendee.id)
        .select("id, church_id, inviter_id")
        .maybeSingle();

      if (error) {
        const msg = error.message || "Failed to save attendee.";
        setAttendeeEditError(msg);
        toast.error(msg);
        return;
      }

      const verified = verifyAttendeeUpdateResult(
        savedRow,
        editingAttendee.id,
        prepared.payload.church_id,
        prepared.payload.inviter_id,
      );

      if (verified.ok === false) {
        setAttendeeEditError(verified.error);
        toast.error(verified.error);
        return;
      }

      toast.success("Attendee updated!");
      setEditingAttendee(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["all-attendees"] }),
        queryClient.invalidateQueries({ queryKey: ["all-inviters"] }),
        queryClient.invalidateQueries({ queryKey: ["all-churches"] }),
      ]);
    } finally {
      setSavingAttendee(false);
    }
  };

  const duplicateGroups = useMemo(
    () => findDuplicateAttendees(programAttendees),
    [programAttendees]
  );

  const handleDeleteDuplicates = async (duplicateIds: string[]) => {
    if (duplicateIds.length === 0) return;
    setDeletingDuplicates(true);
    try {
      for (const idChunk of chunkArray(duplicateIds, 100)) {
        const { error } = await supabase
          .from("members")
          .delete()
          .in("id", idChunk);

        if (error) {
          toast.error(error.message || "Failed to delete duplicate attendees.");
          return;
        }
      }

      toast.success(`Removed ${duplicateIds.length} duplicate attendee${duplicateIds.length === 1 ? "" : "s"} from the database.`);
      setDuplicateDialogOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["all-attendees"] }),
        queryClient.invalidateQueries({ queryKey: ["all-inviters"] }),
      ]);
    } finally {
      setDeletingDuplicates(false);
    }
  };

  const handleCreateAttendee = async () => {
    if (!newAttendee.full_name || !newAttendee.phone || !newAttendee.church_id) {
      toast.error("Name, Phone, and Church are required.");
      return;
    }

    if (hasDuplicateAttendeeContact(programAttendees, newAttendee.phone)) {
      toast.error("An attendee with this phone contact is already registered.");
      return;
    }

    const { data: insertedMember, error } = await supabase.from("members").insert({
      ...newAttendee,
      email: newAttendee.email || null,
      occupation: newAttendee.occupation || null,
      location: newAttendee.location || null,
      date_of_birth: newAttendee.date_of_birth || null,
      inviter_id: newAttendee.inviter_id === "none" ? null : newAttendee.inviter_id,
      program_id: dashboardProgramId === "all" ? (programs.find((p: any) => p.is_active)?.id || null) : dashboardProgramId,
      confirmed: true,
    }).select("id").single();

    if (error) {
      toast.error("Failed to create attendee.");
      return;
    }

    if (insertedMember?.id) {
      const selectedChurchName =
        churches.find((c: any) => c.id === newAttendee.church_id)?.name || "Registered Church";
      const inviterDisplayName =
        newAttendee.inviter_id === "none"
          ? "Self-Invite"
          : inviters.find((i: any) => i.id === newAttendee.inviter_id)?.full_name || "Super Admin";

      void supabase.functions.invoke("send-inviter-email", {
        body: { memberId: insertedMember.id },
      });

      void dispatchVercelChurchAttendeeAlert({
        churchId: newAttendee.church_id,
        churchName: selectedChurchName,
        inviterId: newAttendee.inviter_id === "none" ? null : newAttendee.inviter_id,
        inviterName: inviterDisplayName,
        attendees: [
          {
            fullName: newAttendee.full_name.trim(),
            phone: newAttendee.phone.trim(),
          },
        ],
      });

      if (newAttendee.email?.trim()) {
        void dispatchVercelAttendeeWelcomeEmail({
          email: newAttendee.email.trim(),
          fullName: newAttendee.full_name.trim(),
          churchName: selectedChurchName,
          inviterName: inviterDisplayName,
        });
      }
    }

    toast.success("Attendee added!");
    setIsAddingAttendee(false);
    setNewAttendee({ church_id: "", full_name: "", phone: "", email: "", occupation: "", location: "", date_of_birth: "", inviter_id: "none" });
    queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
  };

  const handleSendOnlineCountdownReminders = async () => {
    if (sendingReminders) return;
    setSendingReminders(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        toast.error("Please sign in again to dispatch reminder emails.");
        return;
      }
      const activeProg = programs.find((p: any) => p.is_active);
      const programDateYmd = extractProgramDateYmd(activeProg?.start_date);
      const result = await triggerOnlineCountdownReminders({
        accessToken,
        milestoneDays: selectedReminderDays,
        programDate: programDateYmd,
      });
      if (!result.ok) {
        toast.error(result.error || "Could not send countdown reminders.");
        return;
      }
      toast.success(
        `Sent ${result.sentCount ?? 0} ${selectedReminderDays}-day reminder email${result.sentCount === 1 ? "" : "s"}` +
          (result.skippedAlreadySent ? ` (${result.skippedAlreadySent} already notified)` : "") +
          (result.failedCount ? ` — ${result.failedCount} failed` : ""),
      );
    } finally {
      setSendingReminders(false);
    }
  };

  const handleDeleteAttendee = async (id: string) => {
    if (!window.confirm("Delete this attendee?")) return;
    const { error } = await supabase.from("members").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete attendee.");
      return;
    }
    toast.success("Attendee deleted!");
    queryClient.invalidateQueries({ queryKey: ["all-attendees"] });
  };

  const handleSaveInviter = async () => {
    if (!editingInviter) return;
    const { error } = await supabase
      .from("inviters")
      .update({
        full_name: editingInviter.full_name,
        phone: editingInviter.phone,
        email: editingInviter.email,
        church_id: editingInviter.church_id,
      })
      .eq("id", editingInviter.id);

    if (error) {
      toast.error("Failed to save inviter.");
      return;
    }

    toast.success("Inviter updated!");
    setEditingInviter(null);
    queryClient.invalidateQueries({ queryKey: ["all-inviters"] });
  };

  const handleCreateInviter = async () => {
    if (!newInviter.full_name || !newInviter.phone || !newInviter.email || !newInviter.church_id) {
      toast.error("Name, Phone, Email, and Church are required.");
      return;
    }

    const { error } = await supabase.from("inviters").insert(newInviter);

    if (error) {
      toast.error("Failed to create inviter.");
      return;
    }

    toast.success("Inviter created!");
    setIsAddingInviter(false);
    setNewInviter({ church_id: "", full_name: "", phone: "", email: "" });
    queryClient.invalidateQueries({ queryKey: ["all-inviters"] });
  };

  const handleDeleteInviter = async (id: string) => {
    if (!window.confirm("Delete this inviter?")) return;
    const { error } = await supabase.from("inviters").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete inviter.");
      return;
    }
    toast.success("Inviter deleted!");
    queryClient.invalidateQueries({ queryKey: ["all-inviters"] });
  };

  const handleAssignChurchAdminRole = async (adm: any) => {
    if (!adm?.user_id || assigningRoleUserId) return;
    setAssigningRoleUserId(adm.user_id);
    try {
      await assignChurchAdminRole(adm.user_id);
      await queryClient.invalidateQueries({ queryKey: ["all-admins"] });
      toast.success(`${adm.full_name || adm.email || "Administrator"} assigned as Church Admin.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not assign church admin role.";
      toast.error(message);
    } finally {
      setAssigningRoleUserId(null);
    }
  };

  const handleSaveAdminChurch = async () => {
    if (!editingAdmin || savingAdminChurch || !editingAdmin.church_id) return;
    setSavingAdminChurch(true);
    setAdminChurchError("");
    try {
      await assignAdminChurch(editingAdmin.id, editingAdmin.church_id);
      await queryClient.invalidateQueries({ queryKey: ["all-admins"] });
      toast.success("Administrator's church updated.");
      setEditingAdmin(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save the church assignment. Check your database permissions.";
      setAdminChurchError(message);
      toast.error(message);
    } finally {
      setSavingAdminChurch(false);
    }
  };

  const handleDeleteAdmin = async () => {
    if (!deletingAdmin || isDeletingAdmin) return;
    setIsDeletingAdmin(true);
    setDeleteAdminError("");
    try {
      await deleteAdminAccount({
        userId: deletingAdmin.user_id,
        profileId: deletingAdmin.id,
        currentUserId: currentAdminUserId,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["all-admins"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-logs"] }),
      ]);
      toast.success(`${deletingAdmin.full_name || deletingAdmin.email || "Administrator"} deleted from the system.`);
      setDeletingAdmin(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not delete the administrator account. Check your permissions.";
      setDeleteAdminError(message);
      toast.error(message);
    } finally {
      setIsDeletingAdmin(false);
    }
  };

  const handleCreateTestimonial = async () => {
    if (!newTestimonial.content) {
      toast.error("Content is required.");
      return;
    }
    const { error } = await supabase.from("testimonials").insert([{
      author_name: newTestimonial.author_name || "Anonymous",
      church_name: newTestimonial.church_name || null,
      content: newTestimonial.content,
      is_approved: newTestimonial.is_approved,
    }]);

    if (error) {
      toast.error("Failed to add testimonial.");
      return;
    }

    toast.success("Testimonial added!");
    setIsAddingTestimonial(false);
    setNewTestimonial({ author_name: "", church_name: "", content: "", is_approved: true });
    queryClient.invalidateQueries({ queryKey: ["all-testimonials"] });
  };

  const handleToggleTestimonialApproved = async (id: string, current: boolean) => {
    const { error } = await supabase.from("testimonials").update({ is_approved: !current }).eq("id", id);
    if (error) { toast.error("Failed."); return; }
    toast.success(!current ? "Testimonial Approved for public website!" : "Testimonial Hidden.");
    queryClient.invalidateQueries({ queryKey: ["all-testimonials"] });
  };

  const handleDeleteTestimonial = async (id: string) => {
    if (!window.confirm("Delete this testimonial?")) return;
    const { error } = await supabase.from("testimonials").delete().eq("id", id);
    if (error) { toast.error("Failed."); return; }
    toast.success("Deleted.");
    queryClient.invalidateQueries({ queryKey: ["all-testimonials"] });
  };

  const handleCreateResource = async (file: File | null) => {
    if (!newResource.title) {
      toast.error("Title is required.");
      return;
    }

    setUploadingFile(true);
    let file_path = "";
    let file_name = "";
    let file_size = 0;
    let file_type = "pdf";

    if (file) {
      file_name = file.name;
      file_size = file.size;
      file_type = file.name.split('.').pop() || 'pdf';
      file_path = `${Date.now()}_${file.name}`;

      const { error: uploadError } = await supabase.storage.from("resources").upload(file_path, file);
      if (uploadError) {
        toast.error("Failed to upload file to storage: " + uploadError.message);
        setUploadingFile(false);
        return;
      }
    }

    const { error } = await supabase.from("resources").insert({
      title: newResource.title,
      description: newResource.description,
      category: newResource.category,
      is_public: newResource.is_public,
      file_path,
      file_name,
      file_size,
      file_type,
    });

    setUploadingFile(false);

    if (error) {
      toast.error("Failed to save resource record.");
      return;
    }

    toast.success("Resource uploaded successfully!");
    setIsAddingResource(false);
    setNewResource({ title: "", description: "", category: "general", is_public: true });
    queryClient.invalidateQueries({ queryKey: ["all-resources"] });
  };

  const handleDeleteResource = async (res: any) => {
    if (!window.confirm("Delete this resource file?")) return;

    if (res.file_path) {
      await supabase.storage.from("resources").remove([res.file_path]);
    }

    const { error } = await supabase.from("resources").delete().eq("id", res.id);
    if (error) { toast.error("Failed to delete resource."); return; }
    toast.success("Resource deleted.");
    queryClient.invalidateQueries({ queryKey: ["all-resources"] });
  };

  const handleSendEmailBroadcast = async () => {
    if (!emailSubject.trim() || !emailBody.trim()) {
      toast.error("Subject and message body are required.");
      return;
    }

    setIsSendingEmail(true);
    let successCount = 0;
    let failCount = 0;

    for (const recipientEmail of emailRecipients) {
      try {
        const { error } = await supabase.functions.invoke("send-general-email", {
          body: {
            to: recipientEmail,
            subject: emailSubject,
            html: emailBody.replace(/\n/g, "<br>"),
          },
        });
        if (error) failCount++;
        else successCount++;
      } catch {
        failCount++;
      }
    }

    setIsSendingEmail(false);
    setIsEmailModalOpen(false);
    toast.success(`Broadcast Sent! ${successCount} delivered successfully, ${failCount} failed.`);
    setEmailSubject("");
    setEmailBody("");
    setEmailRecipients([]);
  };

  const handleToggleOnlineAttended = async (reg: OnlineRegistrantRecord) => {
    const nextAttended = !reg.attended;
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from("online_registrants")
      .update({
        attended: nextAttended,
        connected_at: nextAttended ? (reg.connected_at || nowIso) : null,
        connected_platform: nextAttended
          ? reg.connected_platform || reg.preferred_stream_platform || "Website"
          : null,
        last_seen_at: nextAttended ? nowIso : null,
      })
      .eq("id", reg.id);

    if (error) {
      toast.error("Failed to update online attendance status.");
      return;
    }

    toast.success(
      nextAttended
        ? `${reg.full_name} marked as attended (${reg.access_code}).`
        : `${reg.full_name} reverted to awaiting live check-in.`,
    );
    setViewingOnlineRegistrant((current) =>
      current?.id === reg.id ? { ...current, attended: nextAttended } : current,
    );
    queryClient.invalidateQueries({ queryKey: ["online-registrants"] });
  };

  const handleConfirmDeleteOnlineTarget = async () => {
    if (!deletingOnlineTarget) return;
    if (deletingOnlineTarget.type === "registrant") {
      const { error } = await supabase
        .from("online_registrants")
        .delete()
        .eq("id", deletingOnlineTarget.id);
      if (error) {
        toast.error("Failed to delete online registrant.");
        return;
      }
      toast.success("Online registrant removed.");
      if (viewingOnlineRegistrant?.id === deletingOnlineTarget.id) {
        setViewingOnlineRegistrant(null);
      }
      queryClient.invalidateQueries({ queryKey: ["online-registrants"] });
    } else {
      const { error } = await supabase
        .from("live_participants")
        .delete()
        .eq("id", deletingOnlineTarget.id);
      if (error) {
        toast.error("Failed to remove platform participant.");
        return;
      }
      toast.success("Platform participant removed.");
      queryClient.invalidateQueries({ queryKey: ["live-participants"] });
    }
    setDeletingOnlineTarget(null);
  };

  const handleCopyPlatformLink = async (platform: string) => {
    const url =
      platform === "Website"
        ? `${window.location.origin}/live`
        : `${window.location.origin}/live?platform=${encodeURIComponent(platform.toLowerCase())}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`${platform} tracking link copied!`);
    } catch {
      toast.info(`Share link: ${url}`);
    }
  };

  const handleSyncLiveAudience = async () => {
    setSyncingLiveAudience(true);
    try {
      await refetchLiveAudience();
      toast.success("Cross-platform live viewer counts synced.");
    } finally {
      setSyncingLiveAudience(false);
    }
  };

  const handleSaveNativePlatformCount = async (platform: string) => {
    const parsed = Math.max(0, Number.parseInt(nativeViewerInput, 10) || 0);
    const res = await updateNativePlatformViewerCount({
      platform: normalizeStreamPlatform(platform),
      liveViewers: parsed,
    });
    if (!res.ok) {
      toast.error(res.error || "Failed to update native platform viewer count.");
      return;
    }
    toast.success(`${platform} native live count updated to ${parsed}.`);
    setEditingNativePlatform(null);
    await refetchLiveAudience();
  };

  const handleRecordPlatformParticipant = async () => {
    if (!newPlatformParticipant.name.trim()) {
      toast.error("Participant name is required.");
      return;
    }
    setSavingPlatformParticipant(true);
    try {
      const { error } = await supabase.rpc("record_platform_stream_participant", {
        p_name: newPlatformParticipant.name.trim(),
        p_platform: newPlatformParticipant.platform,
        p_social_handle: newPlatformParticipant.social_handle.trim() || null,
        p_contact: newPlatformParticipant.contact.trim() || null,
        p_location: newPlatformParticipant.location.trim() || null,
        p_notes: newPlatformParticipant.notes.trim() || null,
        p_source_type: "admin_manual",
      });
      if (error) throw error;
      toast.success(`Participant recorded on ${newPlatformParticipant.platform}!`);
      setNewPlatformParticipant({
        name: "",
        platform: "YouTube",
        social_handle: "",
        contact: "",
        location: "",
        notes: "",
      });
      setIsRecordingPlatformParticipant(false);
      queryClient.invalidateQueries({ queryKey: ["live-participants"] });
      queryClient.invalidateQueries({ queryKey: ["online-registrants"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to record platform participant.");
    } finally {
      setSavingPlatformParticipant(false);
    }
  };

  const exportCSV = (data: Record<string, any>[], filename: string) => {
    if (!data.length) {
      toast.error("No data to export.");
      return;
    }

    const csv = buildCsvContent(data);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    toast.success(`${filename}.csv exported!`);
  };

  const exportAttendeeCSV = (list: any[], filename: string) => {
    if (!list.length) {
      toast.error("No attendees available to export.");
      return;
    }
    const rows = prepareAttendeeExportRows(list);
    exportCSV(rows, filename);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/admin");
  };

  const navItems = [
    { id: "overview", label: "Overview Analytics", icon: LayoutDashboard },
    { id: "churches", label: "Manage Churches", icon: Church },
    { id: "inviters", label: "Manage Inviters", icon: UserCheck },
    { id: "attendees", label: "Manage Attendees", icon: Users },
    { id: "online-attendance", label: "Online Attendance", icon: Globe },
    { id: "programs", label: "Program Seasons", icon: Calendar },
    { id: "bus", label: "Bus Services", icon: Bus },
    { id: "live-stream", label: "Live Broadcast", icon: Video },
    { id: "prayer-points", label: "Private Prayer Points", icon: ShieldAlert },
    { id: "testimonials", label: "Testimonial Reviews", icon: MessageCircle },
    { id: "resources", label: "Digital Library", icon: FileText },
    { id: "shop", label: "Shop & Orders", icon: ShoppingBag },
    { id: "admins", label: "System Admins", icon: Shield },
    { id: "audit-logs", label: "Audit Logs", icon: History },
    { id: "export", label: "Data Export Center", icon: Download },
  ];

  const ActiveTabIcon = navItems.find((item) => item.id === activeTab)?.icon ?? LayoutDashboard;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4 selection:bg-gold/30 selection:text-gold">
        <Card className="w-full max-w-md border-gold/30 bg-card/80 backdrop-blur-xl shadow-2xl rounded-3xl p-8 text-center space-y-4">
          <WorshipLoader size="lg" className="mx-auto" srLabel="Loading Executive Portal" />
          <h2 className="font-display text-2xl font-bold text-foreground">Loading Executive Portal</h2>
          <p className="text-sm text-muted-foreground font-body">Verifying Super Admin authorization...</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex selection:bg-gold/30 selection:text-gold text-foreground">
      {/* Sidebar Navigation */}
      <aside className={`${sidebarOpen ? "w-64" : "w-0 overflow-hidden"} bg-zinc-950 border-r border-border/50 transition-all duration-300 flex flex-col relative lg:fixed lg:inset-y-0 left-0 z-40 shrink-0`}>
        <div className="p-6 border-b border-border/50 space-y-3">
          <img src={logo} alt="Korle Bu Stands in Worship" loading="lazy" decoding="async" className="w-36 drop-shadow" />
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-gold text-navy font-bold text-xs shadow-gold">
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Super Admin Portal</span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto custom-scrollbar">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  if (window.innerWidth < 1024) setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl font-body text-xs font-semibold transition-all duration-200 ${
                  isActive
                    ? "bg-gradient-gold text-navy shadow-gold font-bold"
                    : "text-muted-foreground hover:text-foreground hover:bg-zinc-900/80"
                }`}
              >
                <item.icon className={`h-4 w-4 ${isActive ? "text-navy" : "text-gold"}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border/50">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-2xl font-body text-xs text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors font-semibold"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Container */}
      <main className={`${sidebarOpen ? "lg:ml-64" : "lg:ml-0"} flex-1 min-w-0 min-h-screen transition-all duration-300 flex flex-col`}>
        {/* Header Bar */}
        <header className="min-h-16 border-b border-border flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-6 bg-card sticky top-0 z-30">
          <div className="flex items-center gap-4">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 rounded-xl border border-border/50 text-foreground hover:bg-zinc-900">
              {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div>
              <h1 className="font-display font-bold text-xl capitalize text-foreground flex items-center gap-2">
                <ActiveTabIcon className="w-5 h-5 text-gold" />
                {activeTab.replace("-", " ")}
              </h1>
              <p className="text-xs text-muted-foreground font-body">Executive Management Portal</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {programs.length > 0 && (
              <Select value={dashboardProgramId} onValueChange={setDashboardProgramId}>
                <SelectTrigger className="w-[160px] sm:w-[200px] bg-card border-gold/30 rounded-xl text-xs text-foreground">
                  <SelectValue placeholder="Select Program Database" />
                </SelectTrigger>
                <SelectContent className="bg-zinc-950 border-gold/30 text-foreground">
                  <SelectItem value="all">Global DB (All Programs)</SelectItem>
                  {programs.map((p: any) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <NotificationsMenu logs={auditLogs} isLoading={auditLogsLoading} />
          </div>
        </header>

        {/* Tab Content Area */}
        <div className="p-6 md:p-8 max-w-7xl w-full mx-auto space-y-8 flex-1">

          {/* TAB 1: OVERVIEW ANALYTICS */}
          {activeTab === "overview" && (
            <div className="space-y-8 animate-fade-up">
              {/* Metrics Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                {[
                  { label: "Total Registrations", value: totalAttendeesCount, icon: Users, sub: "Combined verified headcount", tab: "attendees" },
                  { label: "Confirmed Attendance", value: totalConfirmed, icon: CheckCircle2, sub: "Verified & confirmed attendees", tab: "attendees" },
                  {
                    label: "Online Registered",
                    value: onlineSummary.totalRegistered,
                    icon: Globe,
                    sub: `${onlineSummary.totalConfirmed} confirmed · ${onlineSummary.totalAttended} attended live`,
                    tab: "online-attendance",
                  },
                  { label: "External Partner Churches", value: churches.filter(c => c.is_external).length, icon: Church, sub: `${churches.length} total church centers`, tab: "churches" },
                  { label: "VIP Dignitaries & Protocol", value: programAttendees.filter(m => m.category === "dignitary").length, icon: Trophy, sub: "Government, royal & clergy VIPs", tab: "attendees" },
                ].map((stat) => (
                  <Card
                    key={stat.label}
                    onClick={() => setActiveTab(stat.tab)}
                    className="bg-card/80 backdrop-blur-xl border-border/60 hover:border-gold/40 hover:shadow-gold/15 transition-all rounded-3xl p-5 group cursor-pointer"
                  >
                    <CardContent className="p-0 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-muted-foreground font-body uppercase font-bold tracking-wider">{stat.label}</span>
                        <div className="w-9 h-9 rounded-2xl bg-gold/10 border border-gold/20 flex items-center justify-center text-gold group-hover:scale-110 transition-transform shrink-0">
                          <stat.icon className="h-4 w-4" />
                        </div>
                      </div>
                      <p className="text-3xl font-display font-bold text-foreground tabular-nums">{stat.value.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground font-body">{stat.sub}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Progress & Charts Section */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <Card className="lg:col-span-8 bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl p-6 shadow-xl space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display font-bold text-xl text-foreground">Church Mobilization Comparison</h3>
                      <p className="text-xs text-muted-foreground font-body">Confirmed vs Target numbers by church</p>
                    </div>
                    <Badge variant="outline" className="border-gold/40 text-gold bg-gold/5 text-xs">
                      Top Centers
                    </Badge>
                  </div>

                  <div className="h-[300px] w-full pt-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <XAxis dataKey="name" stroke="#a1a1aa" fontSize={11} />
                        <YAxis stroke="#a1a1aa" fontSize={11} />
                        <Tooltip contentStyle={{ backgroundColor: "#09090b", borderColor: "#d4af37", borderRadius: "1rem", color: "#fff" }} />
                        <Bar dataKey="Confirmed" fill="#d4af37" radius={[8, 8, 0, 0]} />
                        <Bar dataKey="Target" fill="#27272a" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                {/* Overall Target Card */}
                <Card className="lg:col-span-4 bg-card/80 backdrop-blur-xl border-gold/30 rounded-3xl p-6 shadow-xl flex flex-col justify-between space-y-6">
                  <div className="space-y-2">
                    <div className="w-12 h-12 rounded-2xl bg-gold/10 border border-gold/30 flex items-center justify-center text-gold">
                      <Target className="w-6 h-6" />
                    </div>
                    <h3 className="font-display font-bold text-xl text-foreground">Overall Mobilization Target</h3>
                    <p className="text-xs text-muted-foreground font-body">Progress toward total church target</p>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-end justify-between">
                      <div className="text-4xl font-display font-bold text-foreground">
                        {totalConfirmed} <span className="text-sm font-normal text-muted-foreground">/ {totalChurchTarget}</span>
                      </div>
                      <div className="text-2xl font-bold text-gold">{overallTargetProgress}%</div>
                    </div>
                    <Progress value={Math.min(overallTargetProgress, 100)} className="h-3.5 bg-zinc-900 [&>div]:bg-gradient-gold rounded-full" />
                  </div>

                  <div className="p-4 rounded-2xl bg-zinc-900/90 border border-border/40 text-xs text-muted-foreground space-y-1">
                    <div className="font-semibold text-foreground">Campaign Status</div>
                    <div>{overallTargetProgress >= 100 ? "🎉 Mobilization Goal Achieved!" : "Active Mobilization Campaign in Progress"}</div>
                  </div>
                </Card>
              </div>

              {/* Church Leaderboard Ranking Table */}
              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-xl text-foreground flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-gold" /> Participating Church Leaderboard
                  </h3>
                  <Button variant="outline" size="sm" onClick={() => exportCSV(churchLeaderboard as any, "church-rankings")} className="rounded-xl border-border/60 text-xs gap-1.5">
                    <Download className="w-4 h-4" /> Export CSV
                  </Button>
                </div>

                <Table>
                  <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                    <TableRow>
                      <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Rank</TableHead>
                      <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Church Name</TableHead>
                      <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Registered</TableHead>
                      <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Confirmed</TableHead>
                      <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Target</TableHead>
                      <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Achievement</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {churchLeaderboard.map((c, idx) => (
                      <TableRow key={c.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                        <TableCell className="font-bold font-display text-sm">
                          <span className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs ${
                            idx === 0 ? "bg-gradient-gold text-navy font-bold shadow-gold" :
                            idx === 1 ? "bg-gold/20 text-gold border border-gold/30" : "bg-zinc-800 text-muted-foreground"
                          }`}>
                            {idx + 1}
                          </span>
                        </TableCell>
                        <TableCell className="font-semibold text-foreground text-sm">{c.name}</TableCell>
                        <TableCell className="text-center font-mono text-sm">{c.registered}</TableCell>
                        <TableCell className="text-center font-mono text-sm font-bold text-gold">{c.confirmed}</TableCell>
                        <TableCell className="text-center font-mono text-sm text-muted-foreground">{c.target}</TableCell>
                        <TableCell className="text-center">
                          <Badge variant="outline" className={c.pct >= 100 ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10" : "border-gold/40 text-gold bg-gold/10"}>
                            {c.pct}%
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </div>
          )}

          {/* TAB 2: CHURCHES */}
          {activeTab === "churches" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="relative w-full md:w-80">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Search churches..."
                    value={churchSearch}
                    onChange={(e) => { setChurchSearch(e.target.value); setChurchPage(1); }}
                    className="pl-10 bg-zinc-900 border-border/60 rounded-2xl h-11 text-sm"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <Button onClick={() => setIsAddingChurch(true)} className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold hover:shadow-gold/80 h-11 px-5">
                    <PlusCircle className="h-4 w-4" /> Add Church Center
                  </Button>
                  <Button variant="outline" onClick={() => exportCSV(churches.map((c: any) => sanitizeChurchExportRow(c)), "churches")} className="border-border/60 rounded-2xl gap-2 h-11">
                    <Download className="h-4 w-4" /> Export CSV
                  </Button>
                </div>
              </div>

              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                      <TableRow>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Church Center Name</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Network &amp; Call-Center Access</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Pastor / Contact</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Headcount</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Target Goal</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedChurches.map((c) => {
                        const mode = normalizePrivacyMode(c.privacy_mode);
                        return (
                        <TableRow key={c.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                          <TableCell className="font-semibold text-foreground text-sm">
                            <div className="flex items-center gap-2">
                              <span>{c.name}</span>
                              {c.location && <span className="text-xs text-muted-foreground">({c.location})</span>}
                            </div>
                          </TableCell>
                          <TableCell>
                            {c.is_external ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="outline" className={mode === "open" ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10 text-xs font-semibold" : "border-amber-500/40 text-amber-300 bg-amber-500/10 text-xs font-semibold"}>
                                  External · {mode === "open" ? "Open" : "Masked"}
                                </Badge>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={updatingChurchPrivacyId === c.id}
                                  onClick={() => handleToggleChurchPrivacy(c.id, c.privacy_mode)}
                                  aria-label={`Switch ${c.name} to ${mode === "masked" ? "Open" : "Masked"}`}
                                  className="h-7 px-2.5 text-[11px] rounded-lg border-border/60 gap-1"
                                >
                                  {mode === "masked" ? <LockOpen className="w-3 h-3 text-emerald-400" /> : <Lock className="w-3 h-3 text-amber-400" />}
                                  {mode === "masked" ? "Set Open" : "Set Masked"}
                                </Button>
                              </div>
                            ) : (
                              <Badge variant="outline" className="border-gold/40 text-gold bg-gold/10 text-xs font-semibold">
                                Christ Embassy
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            {c.pastor_name ? (
                              <div>
                                <span className="font-medium text-foreground">{c.pastor_name}</span>
                                {c.pastor_phone && <p className="text-muted-foreground font-mono">{c.pastor_phone}</p>}
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center font-mono font-bold text-foreground text-sm">
                            {c.confirmed || 0}
                          </TableCell>
                          <TableCell className="text-center font-mono font-bold text-gold text-sm">{c.target || 100}</TableCell>
                          <TableCell className="text-center">
                            <div className="flex items-center justify-center gap-2">
                              <Button size="sm" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => setEditingChurch({ ...c, privacy_mode: normalizePrivacyMode(c.privacy_mode) })} className="hover:text-gold rounded-lg">
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button size="sm" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => handleDeleteChurch(c.id)} className="hover:text-red-400 rounded-lg">
                                <Trash2 className="h-4 w-4 text-red-400" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ); })}

                      {filteredChurches.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                            No church centers found.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>

                {churchTotalPages > 1 && (
                  <div className="p-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Page <strong>{churchPage}</strong> of <strong>{churchTotalPages}</strong> ({filteredChurches.length} churches)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" disabled={churchPage === 1} onClick={() => setChurchPage(p => Math.max(1, p - 1))} className="rounded-xl border-border/60">
                        <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                      </Button>
                      <Button variant="outline" size="sm" disabled={churchPage >= churchTotalPages} onClick={() => setChurchPage(p => Math.min(churchTotalPages, p + 1))} className="rounded-xl border-border/60">
                        Next <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 3: INVITERS */}
          {activeTab === "inviters" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                  <div className="relative w-full md:w-72">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder="Search inviter name or church..."
                      value={inviterSearch}
                      onChange={(e) => { setInviterSearch(e.target.value); setInviterPage(1); }}
                      className="pl-10 bg-zinc-900 border-border/60 rounded-2xl h-11 text-sm"
                    />
                  </div>
                  <Select value={inviterChurchFilter} onValueChange={(v) => { setInviterChurchFilter(v); setInviterPage(1); }}>
                    <SelectTrigger className="w-[180px] bg-zinc-900 border-border/60 rounded-2xl h-11 text-xs">
                      <SelectValue placeholder="All Churches" />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30">
                      <SelectItem value="all">All Churches</SelectItem>
                      {churches.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center gap-3">
                  <Button onClick={() => setIsAddingInviter(true)} className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold hover:shadow-gold/80 h-11 px-5">
                    <PlusCircle className="h-4 w-4" /> Add Inviter
                  </Button>
                  <Button variant="outline" onClick={() => exportCSV(enrichInvitersWithLiveCounts(filteredInviters as any, liveInviterCounts) as any, "inviters")} className="border-border/60 rounded-2xl gap-2 h-11">
                    <Download className="h-4 w-4" /> Export CSV
                  </Button>
                </div>
              </div>

              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                      <TableRow>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Full Name</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Church Center</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Phone</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Email</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Invites</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedInviters.map((inv) => {
                        const liveCounts = liveInviterCounts.get(inv.id);
                        return (
                        <TableRow key={inv.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                          <TableCell className="font-semibold text-foreground text-sm">{inv.full_name}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{(inv.churches as any)?.name || "—"}</TableCell>
                          <TableCell className="text-sm font-mono text-foreground">{inv.phone || "—"}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{inv.email || "—"}</TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className="border-gold/40 text-gold bg-gold/5 font-mono">
                              {liveCounts?.total ?? inv.invite_count ?? 0}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <Button size="sm" variant="ghost" onClick={() => setEditingInviter({ ...inv })} className="hover:text-gold rounded-lg">
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => handleDeleteInviter(inv.id)} className="hover:text-red-400 rounded-lg">
                                <Trash2 className="h-4 w-4 text-red-400" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                        );
                      })}

                      {filteredInviters.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                            No inviter records found.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>

                {inviterTotalPages > 1 && (
                  <div className="p-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Page <strong>{inviterPage}</strong> of <strong>{inviterTotalPages}</strong> ({filteredInviters.length} total)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" disabled={inviterPage === 1} onClick={() => setInviterPage(p => Math.max(1, p - 1))} className="rounded-xl border-border/60">
                        <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                      </Button>
                      <Button variant="outline" size="sm" disabled={inviterPage >= inviterTotalPages} onClick={() => setInviterPage(p => Math.min(inviterTotalPages, p + 1))} className="rounded-xl border-border/60">
                        Next <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 4: ATTENDEES */}
          {activeTab === "attendees" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                  <div className="relative w-full md:w-72">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder="Search attendee, inviter, church..."
                      value={attendeeSearch}
                      onChange={(e) => { setAttendeeSearch(e.target.value); setAttendeePage(1); }}
                      className="pl-10 bg-zinc-900 border-border/60 rounded-2xl h-11 text-sm"
                    />
                  </div>

                  <Select value={attendeeChurchFilter} onValueChange={(v) => { setAttendeeChurchFilter(v); setAttendeePage(1); }}>
                    <SelectTrigger className="w-[170px] bg-zinc-900 border-border/60 rounded-2xl h-11 text-xs">
                      <SelectValue placeholder="All Churches" />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30">
                      <SelectItem value="all">All Churches</SelectItem>
                      {churches.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Button variant={attendeeFilter === "all" ? "default" : "outline"} size="sm" onClick={() => { setAttendeeFilter("all"); setAttendeePage(1); }} className="rounded-xl text-xs">All Status</Button>
                    <Button variant={attendeeFilter === "confirmed" ? "default" : "outline"} size="sm" onClick={() => { setAttendeeFilter("confirmed"); setAttendeePage(1); }} className="rounded-xl text-xs">Confirmed</Button>
                    <Button variant={attendeeFilter === "pending" ? "default" : "outline"} size="sm" onClick={() => { setAttendeeFilter("pending"); setAttendeePage(1); }} className="rounded-xl text-xs">Pending</Button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap pt-1 md:pt-0">
                    <Button variant={attendeeCategoryFilter === "all" ? "default" : "outline"} size="sm" onClick={() => { setAttendeeCategoryFilter("all"); setAttendeePage(1); }} className="rounded-xl text-xs border-gold/30">All Types</Button>
                    <Button variant={attendeeCategoryFilter === "dignitary" ? "default" : "outline"} size="sm" onClick={() => { setAttendeeCategoryFilter("dignitary"); setAttendeePage(1); }} className="rounded-xl text-xs border-gold/40 text-gold">VIP Dignitaries</Button>
                    <Button variant={attendeeCategoryFilter === "choir_member" ? "default" : "outline"} size="sm" onClick={() => { setAttendeeCategoryFilter("choir_member"); setAttendeePage(1); }} className="rounded-xl text-xs border-indigo-500/40 text-indigo-400">Special Choirs</Button>
                    <Button variant={attendeeCategoryFilter === "external" ? "default" : "outline"} size="sm" onClick={() => { setAttendeeCategoryFilter("external"); setAttendeePage(1); }} className="rounded-xl text-xs border-emerald-500/40 text-emerald-400">External Churches</Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => setIsAddingAttendee(true)} className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold hover:shadow-gold/80 h-11 px-4 text-xs">
                    <PlusCircle className="h-4 w-4" /> Add Attendee
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsSmsBroadcastOpen(true)}
                    className="rounded-2xl gap-1.5 text-xs h-11 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 hover:text-emerald-200 font-semibold"
                  >
                    <MessageSquare className="h-4 w-4" />
                    {selectedAttendees.size > 0
                      ? `SMS Broadcast (${selectedAttendees.size})`
                      : "SMS Broadcast"}
                  </Button>
                  {selectedAttendees.size > 0 && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const targets = programAttendees.filter((m) => selectedAttendees.has(m.id));
                          if (targets.length === 0) return;
                          setMigrateTargets(targets as SmsAttendeeCandidate[]);
                          setMigrateOnlineOpen(true);
                        }}
                        className="rounded-xl gap-1.5 text-xs border-sky-500/40 text-sky-300 hover:bg-sky-500/10 hover:text-sky-200 font-semibold"
                      >
                        <ArrowRightCircle className="h-3.5 w-3.5" />
                        Migrate to Online ({selectedAttendees.size})
                      </Button>
                      <Button size="sm" onClick={handleBulkConfirm} className="bg-emerald-500 text-white font-bold rounded-xl text-xs">
                        Confirm ({selectedAttendees.size})
                      </Button>
                      <Button size="sm" variant="destructive" onClick={handleBulkDelete} className="rounded-xl text-xs">
                        Delete ({selectedAttendees.size})
                      </Button>
                    </>
                  )}
                  <Button
                    variant={showMaskedPreview ? "default" : "outline"}
                    size="sm"
                    onClick={() => setShowMaskedPreview((prev) => !prev)}
                    className="rounded-xl gap-1.5 text-xs h-11"
                  >
                    {showMaskedPreview ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    {showMaskedPreview ? "Show Full Details" : "Preview Masked"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setDuplicateDialogOpen(true)}
                    className="rounded-xl gap-1.5 text-xs h-11 border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                  >
                    <Trash2 className="h-4 w-4" /> Remove Duplicates
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => exportAttendeeCSV(filteredAttendees, "attendees-follow-up")} className="rounded-xl gap-1.5 text-xs h-11">
                    <Download className="h-4 w-4" /> Export CSV
                  </Button>
                </div>
              </div>

              {/* Attendee Selection & Broadcast Preset Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-900/70 border border-border/50 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
                    Selection:
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleSelectAll(true)}
                    disabled={paginatedAttendees.length === 0}
                    className="h-7 rounded-lg text-[11px] border-border/60"
                  >
                    Select Page ({paginatedAttendees.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleSelectAllFiltered}
                    disabled={filteredAttendees.length === 0}
                    className="h-7 rounded-lg text-[11px] border-border/60"
                  >
                    Select All Filtered ({filteredAttendees.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleInvertSelection}
                    disabled={filteredAttendees.length === 0}
                    className="h-7 rounded-lg text-[11px] border-border/60"
                  >
                    Invert Selection
                  </Button>
                  {selectedAttendees.size > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedAttendees(new Set())}
                      className="h-7 rounded-lg text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Clear ({selectedAttendees.size})
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
                    Presets:
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleApplySelectionPreset("all_confirmed")}
                    className="h-7 rounded-lg text-[11px] border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200 focus-visible:text-emerald-200"
                  >
                    All Confirmed Attendees
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleApplySelectionPreset("dignitaries")}
                    className="h-7 rounded-lg text-[11px] border-gold/40 bg-gold/10 text-gold hover:bg-gold/20 hover:text-gold focus-visible:text-gold"
                  >
                    VIP Dignitaries &amp; Protocol
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleApplySelectionPreset("external_churches")}
                    className="h-7 rounded-lg text-[11px] border-border/60 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                  >
                    External Church Delegations
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleApplySelectionPreset("filtered_church")}
                    className="h-7 rounded-lg text-[11px] border-border/60 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                  >
                    Filtered Church Only
                  </Button>
                </div>
              </div>

              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            checked={paginatedAttendees.length > 0 && paginatedAttendees.every((m) => selectedAttendees.has(m.id))}
                            onCheckedChange={handleSelectAll}
                          />
                        </TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Attendee Name</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Category</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Phone</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Church Center</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Invited By</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Status</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedAttendees.map((m) => {
                        const churchInfo = m.churches as { id?: string; name?: string; is_external?: boolean; privacy_mode?: string } | null;
                        const isExternal = Boolean(churchInfo?.is_external);
                        const churchPrivacy = isExternal ? normalizePrivacyMode(churchInfo?.privacy_mode) : "open";
                        const isMaskedPreview = showMaskedPreview && churchPrivacy === "masked";
                        const displayName = isMaskedPreview ? `Member #···${m.id.substring(0, 4)}` : m.full_name;
                        const displayPhone = isMaskedPreview ? "Confidential (Preview Masked)" : (m.phone || "—");

                        return (
                          <TableRow key={m.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                            <TableCell>
                              <Checkbox
                                checked={selectedAttendees.has(m.id)}
                                onCheckedChange={(c) => handleSelectOne(m.id, !!c)}
                              />
                            </TableCell>
                            <TableCell className="font-semibold text-foreground text-sm">
                              <div className="flex flex-wrap items-center gap-2">
                                <span>{displayName}</span>
                                {isExternal && (
                                  <Badge
                                    variant="outline"
                                    className={
                                      churchPrivacy === "open"
                                        ? "text-[10px] bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                                        : "text-[10px] bg-amber-500/10 border-amber-500/40 text-amber-300"
                                    }
                                  >
                                    {churchPrivacy === "open" ? "Open" : "Masked"}
                                  </Badge>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              {m.category === "dignitary" && (
                                <Badge className="bg-gold/20 text-gold border-gold/40 text-[11px] font-semibold">
                                  VIP Dignitary
                                </Badge>
                              )}
                              {m.category === "choir_member" && (
                                <Badge className="bg-indigo-500/20 text-indigo-300 border-indigo-500/40 text-[11px] font-semibold">
                                  Special Choir
                                </Badge>
                              )}
                              {(!m.category || m.category === "general") && (
                                <span className="text-xs text-muted-foreground">General</span>
                              )}
                            </TableCell>
                            <TableCell className={`text-sm font-mono ${isMaskedPreview ? "text-muted-foreground italic text-xs" : "text-foreground"}`}>
                              {displayPhone}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              <span>{churchInfo?.name || "Direct Self-Registration"}</span>
                              {isExternal && (
                                <span className="ml-1.5 text-[10px] text-emerald-400 font-semibold">(External)</span>
                              )}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">{formatInvitedByLabel((m.inviters as any)?.full_name)}</TableCell>
                            <TableCell className="text-center">
                              <Badge variant="outline" className={m.confirmed ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10" : "border-amber-500/40 text-amber-400 bg-amber-500/10"}>
                                {m.confirmed ? "Confirmed" : "Pending"}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <Button size="sm" variant="ghost" aria-label={`View details for ${m.full_name}`} onClick={() => setViewingAttendee(m)} className="hover:text-gold rounded-lg" title="View Full Details">
                                  <Eye className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Edit ${m.full_name}`}
                                  onClick={() => {
                                    setAttendeeEditError("");
                                    setEditingAttendee({
                                      ...m,
                                      church_id: m.church_id || "",
                                      inviter_id: m.inviter_id || "none",
                                    });
                                  }}
                                  className="hover:text-gold rounded-lg"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button size="sm" variant="ghost" aria-label={`Delete ${m.full_name}`} onClick={() => handleDeleteAttendee(m.id)} className="hover:text-red-400 rounded-lg">
                                  <Trash2 className="h-4 w-4 text-red-400" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Migrate ${m.full_name} to online`}
                                  title="Migrate to Online & Send Access Code SMS"
                                  onClick={() => {
                                    setMigrateTargets([m as SmsAttendeeCandidate]);
                                    setMigrateOnlineOpen(true);
                                  }}
                                  className="text-sky-400 hover:text-sky-300 hover:bg-sky-500/10 rounded-lg"
                                >
                                  <Globe className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant={m.confirmed ? "outline" : "default"}
                                  onClick={() => handleConfirmSingle(m.id, m.confirmed)}
                                  className={!m.confirmed ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs px-3" : "rounded-xl text-xs"}
                                >
                                  {m.confirmed ? "Undo" : "Confirm"}
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}

                      {filteredAttendees.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                            No attendee records match your filter criteria.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>

                {attendeeTotalPages > 1 && (
                  <div className="p-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Page <strong>{attendeePage}</strong> of <strong>{attendeeTotalPages}</strong> ({filteredAttendees.length} records)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" disabled={attendeePage === 1} onClick={() => setAttendeePage(p => Math.max(1, p - 1))} className="rounded-xl border-border/60">
                        <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                      </Button>
                      <Button variant="outline" size="sm" disabled={attendeePage >= attendeeTotalPages} onClick={() => setAttendeePage(p => Math.min(attendeeTotalPages, p + 1))} className="rounded-xl border-border/60">
                        Next <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 4B: ONLINE ATTENDANCE & STREAMING PLATFORMS */}
          {activeTab === "online-attendance" && (
            <div className="space-y-8 animate-fade-up">
              {/* Online KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {[
                  {
                    label: "Total Online Registered",
                    value: onlineSummary.totalRegistered,
                    sub: `${onlineSummary.totalConfirmed} auto-confirmed`,
                    icon: Globe,
                  },
                  {
                    label: "Attended on Live Stream",
                    value: onlineSummary.totalAttended,
                    sub: "Verified with KSW access code",
                    icon: CheckCircle2,
                  },
                  {
                    label: "Awaiting Live Check-In",
                    value: onlineSummary.pendingWatchCount,
                    sub: "Confirmed & ready to join live",
                    icon: Clock,
                  },
                  {
                    label: "Platform Participants Logged",
                    value: onlineSummary.totalStreamParticipants,
                    sub: "Code attendance + external link check-ins",
                    icon: Wifi,
                  },
                ].map((stat) => (
                  <Card key={stat.label} className="bg-card/80 backdrop-blur-xl border-border/60 hover:border-gold/40 rounded-3xl p-6">
                    <CardContent className="p-0 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground font-body uppercase font-bold tracking-wider">{stat.label}</span>
                        <div className="w-10 h-10 rounded-2xl bg-gold/10 border border-gold/20 flex items-center justify-center text-gold">
                          <stat.icon className="h-5 w-5" />
                        </div>
                      </div>
                      <p className="text-3xl md:text-4xl font-display font-bold text-foreground tabular-nums">{stat.value.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground font-body">{stat.sub}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Cross-Platform Tracking & Recording Card */}
              <Card className="bg-card/80 backdrop-blur-xl border-gold/30 rounded-3xl p-6 shadow-xl space-y-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/40 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display font-bold text-xl text-foreground flex items-center gap-2">
                        <Wifi className="w-5 h-5 text-gold" /> Streaming Platform Links &amp; Connected Participants
                      </h3>
                      <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-300 tabular-nums">
                        {unifiedAudience.totalWatchingLiveNow} Watching Live Now
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground font-body mt-1">
                      Automatic session heartbeats track everyone watching via your shared links across YouTube, Instagram, TikTok, Telegram, and Facebook, combined with API &amp; KSW code attendance.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={syncingLiveAudience}
                      onClick={handleSyncLiveAudience}
                      className="rounded-2xl border-border/60 gap-2 h-10 text-xs"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncingLiveAudience ? "animate-spin" : ""}`} />
                      Sync Live Counts
                    </Button>
                    <Button
                      onClick={() => setIsRecordingPlatformParticipant(true)}
                      className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold h-10 px-4"
                    >
                      <PlusCircle className="h-4 w-4" /> Record Platform Participant
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
                  {onlineSummary.platformBreakdown.map((item) => (
                    <div
                      key={item.platform}
                      className="rounded-2xl bg-zinc-900/90 border border-border/50 p-4 flex flex-col justify-between space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-foreground">{item.platform}</span>
                        <Badge variant="outline" className="border-gold/40 text-gold bg-gold/5 font-mono tabular-nums text-[11px]">
                          {item.connectedCount}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-muted-foreground space-y-0.5 tabular-nums">
                        <div>KSW Code: <span className="text-foreground font-semibold">{item.codeVerifiedCount}</span></div>
                        <div>Link / Social: <span className="text-foreground font-semibold">{item.linkParticipantsCount}</span></div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleCopyPlatformLink(item.platform)}
                        className="w-full h-8 rounded-xl border-border/60 text-[11px] gap-1.5"
                      >
                        <Copy className="w-3 h-3" /> Copy Link
                      </Button>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Automated & On-Demand Online Countdown Email Reminders (10, 8, 6, 4, 2, 1 days before) */}
              <Card className="bg-card/80 backdrop-blur-xl border-gold/25 rounded-3xl p-6 shadow-xl space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="font-display font-bold text-lg text-foreground flex items-center gap-2">
                      <Mail className="w-5 h-5 text-gold" /> Online Attendee Countdown Email Alerts
                    </h3>
                    <p className="text-xs text-muted-foreground font-body">
                      Automatic Resend emails go out at <strong>10, 8, 6, 4, 2, and 1 days</strong> before{" "}
                      <strong>
                        {formatProgramDateLabel(
                          extractProgramDateYmd(programs.find((p: any) => p.is_active)?.start_date),
                        )}
                      </strong>{" "}
                      with each registrant&apos;s KSW access code and live check-in instructions.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 rounded-2xl bg-zinc-900 border border-border/60 p-1">
                      {REMINDER_MILESTONE_DAYS.map((days) => (
                        <button
                          key={days}
                          type="button"
                          onClick={() => setSelectedReminderDays(days)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all tabular-nums ${
                            selectedReminderDays === days
                              ? "bg-gradient-gold text-navy shadow-sm"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {days}d
                        </button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      disabled={sendingReminders}
                      onClick={handleSendOnlineCountdownReminders}
                      className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold h-10 px-4"
                    >
                      <Mail className="h-4 w-4" />
                      {sendingReminders
                        ? "Sending Reminders..."
                        : `Send ${selectedReminderDays}-Day Alert Now`}
                    </Button>
                  </div>
                </div>
              </Card>

              {/* Registered Online Attendees Table */}
              <div className="space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display font-bold text-xl text-foreground">Online Attendance Registrants</h3>
                    <p className="text-xs text-muted-foreground font-body">
                      Every registrant is auto-confirmed and issued a unique KSW access code for live check-in.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="relative w-full sm:w-64">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        placeholder="Search name, KSW code, handle..."
                        value={onlineSearch}
                        onChange={(e) => { setOnlineSearch(e.target.value); setOnlinePage(1); }}
                        className="pl-10 bg-zinc-900 border-border/60 rounded-2xl h-10 text-sm"
                      />
                    </div>
                    <Select value={onlineStatusFilter} onValueChange={(v) => { setOnlineStatusFilter(v as "all" | "attended" | "awaiting"); setOnlinePage(1); }}>
                      <SelectTrigger className="w-[155px] bg-zinc-900 border-border/60 rounded-2xl h-10 text-xs">
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                      <SelectContent className="bg-zinc-950 border-gold/30">
                        <SelectItem value="all">All Statuses</SelectItem>
                        <SelectItem value="attended">Attended Live</SelectItem>
                        <SelectItem value="awaiting">Awaiting Check-In</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={onlinePlatformFilter} onValueChange={(v) => { setOnlinePlatformFilter(v); setOnlinePage(1); }}>
                      <SelectTrigger className="w-[145px] bg-zinc-900 border-border/60 rounded-2xl h-10 text-xs">
                        <SelectValue placeholder="Platform" />
                      </SelectTrigger>
                      <SelectContent className="bg-zinc-950 border-gold/30">
                        <SelectItem value="all">All Platforms</SelectItem>
                        {STREAM_PLATFORMS.map((plat) => (
                          <SelectItem key={plat} value={plat}>{plat}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      onClick={() =>
                        exportCSV(
                          prepareOnlineRegistrantsExportRows(filteredOnlineRegistrants),
                          "online-attendance-registrants",
                        )
                      }
                      className="border-border/60 rounded-2xl gap-2 h-10"
                    >
                      <Download className="h-4 w-4" /> Export CSV
                    </Button>
                  </div>
                </div>

                <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                        <TableRow>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Registrant</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Access Code</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Contact &amp; Address</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Social Account</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Status</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedOnlineRegistrants.map((reg) => {
                          const mapPinUrl = buildGoogleMapsPinUrl(
                            reg.latitude,
                            reg.longitude,
                            reg.residential_address,
                          );
                          return (
                            <TableRow key={reg.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                              <TableCell className="text-sm">
                                <div className="font-semibold text-foreground">{reg.full_name}</div>
                                <div className="text-xs text-muted-foreground">{reg.email}</div>
                              </TableCell>
                              <TableCell>
                                <Badge variant="outline" className="border-gold/50 bg-gold/10 text-gold font-mono tracking-wider tabular-nums">
                                  {reg.access_code}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs max-w-[240px]">
                                <div className="font-mono text-foreground">{reg.phone}</div>
                                <div className="text-muted-foreground truncate" title={reg.residential_address}>
                                  {reg.residential_address}
                                </div>
                                {mapPinUrl && (
                                  <a
                                    href={mapPinUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] text-gold hover:underline mt-0.5"
                                  >
                                    <MapPin className="w-3 h-3" /> Open Pin
                                  </a>
                                )}
                              </TableCell>
                              <TableCell className="text-xs">
                                <div className="font-semibold text-foreground">{reg.social_platform}</div>
                                <div className="text-muted-foreground font-mono">{reg.social_handle}</div>
                              </TableCell>
                              <TableCell className="text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <Badge
                                    variant="outline"
                                    className={
                                      reg.attended
                                        ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10"
                                        : "border-gold/40 text-gold bg-gold/10"
                                    }
                                  >
                                    {reg.attended ? "Attended Live" : "Confirmed"}
                                  </Badge>
                                  {reg.connected_platform && (
                                    <span className="text-[11px] text-muted-foreground">
                                      via {reg.connected_platform}
                                    </span>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`View details for ${reg.full_name}`}
                                    onClick={() => setViewingOnlineRegistrant(reg)}
                                    className="hover:text-gold rounded-lg"
                                  >
                                    <Eye className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant={reg.attended ? "outline" : "default"}
                                    onClick={() => handleToggleOnlineAttended(reg)}
                                    className={!reg.attended ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs px-3" : "rounded-xl text-xs"}
                                  >
                                    {reg.attended ? "Undo" : "Mark Attended"}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Delete ${reg.full_name}`}
                                    onClick={() =>
                                      setDeletingOnlineTarget({
                                        type: "registrant",
                                        id: reg.id,
                                        label: reg.full_name,
                                      })
                                    }
                                    className="hover:text-red-400 rounded-lg"
                                  >
                                    <Trash2 className="h-4 w-4 text-red-400" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}

                        {filteredOnlineRegistrants.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                              No online registration records match your filters yet.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>

                  {onlineTotalPages > 1 && (
                    <div className="p-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        Page <strong>{onlinePage}</strong> of <strong>{onlineTotalPages}</strong> ({filteredOnlineRegistrants.length} records)
                      </span>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" disabled={onlinePage === 1} onClick={() => setOnlinePage((p) => Math.max(1, p - 1))} className="rounded-xl border-border/60">
                          <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                        </Button>
                        <Button variant="outline" size="sm" disabled={onlinePage >= onlineTotalPages} onClick={() => setOnlinePage((p) => Math.min(onlineTotalPages, p + 1))} className="rounded-xl border-border/60">
                          Next <ChevronRight className="w-4 h-4 ml-1" />
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              </div>

              {/* Connected Platform Participants Log */}
              <div className="space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display font-bold text-xl text-foreground">Platform Stream Participants Roster</h3>
                    <p className="text-xs text-muted-foreground font-body">
                      Combined check-ins from Website KSW codes, streaming platform links, and social channel logs.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="relative w-full sm:w-56">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        placeholder="Search participant or handle..."
                        value={participantSearch}
                        onChange={(e) => setParticipantSearch(e.target.value)}
                        className="pl-10 bg-zinc-900 border-border/60 rounded-2xl h-10 text-sm"
                      />
                    </div>
                    <Select value={participantPlatformFilter} onValueChange={setParticipantPlatformFilter}>
                      <SelectTrigger className="w-[150px] bg-zinc-900 border-border/60 rounded-2xl h-10 text-xs">
                        <SelectValue placeholder="All Platforms" />
                      </SelectTrigger>
                      <SelectContent className="bg-zinc-950 border-gold/30">
                        <SelectItem value="all">All Platforms</SelectItem>
                        {STREAM_PLATFORMS.map((plat) => (
                          <SelectItem key={plat} value={plat}>{plat}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      onClick={() =>
                        exportCSV(
                          preparePlatformParticipantsExportRows(filteredPlatformParticipants),
                          "stream-platform-participants",
                        )
                      }
                      className="border-border/60 rounded-2xl gap-2 h-10"
                    >
                      <Download className="h-4 w-4" /> Export CSV
                    </Button>
                  </div>
                </div>

                <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                        <TableRow>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Participant</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Platform</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Code / Entry Type</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Handle &amp; Location</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Connected At</TableHead>
                          <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredPlatformParticipants.slice(0, 50).map((p) => (
                          <TableRow key={p.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                            <TableCell className="text-sm">
                              <div className="font-semibold text-foreground">{p.name || "Online Viewer"}</div>
                              {p.contact && <div className="text-xs text-muted-foreground font-mono">{p.contact}</div>}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className="border-gold/40 text-gold bg-gold/5 text-xs">
                                {normalizeStreamPlatform(p.platform || p.social_platform)}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs">
                              {p.access_code ? (
                                <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 bg-emerald-500/10 font-mono">
                                  {p.access_code}
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="border-border/60 text-muted-foreground">
                                  {(p.source_type || "platform_link").replace("_", " ")}
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {p.social_handle && <div className="font-mono text-foreground">{p.social_handle}</div>}
                              <div>{p.location || "—"}</div>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground tabular-nums">
                              {p.joined_at || p.created_at
                                ? new Date((p.joined_at || p.created_at)!).toLocaleString()
                                : "—"}
                            </TableCell>
                            <TableCell className="text-center">
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Delete participant ${p.name || "viewer"}`}
                                onClick={() =>
                                  setDeletingOnlineTarget({
                                    type: "participant",
                                    id: p.id,
                                    label: p.name || "Participant",
                                  })
                                }
                                className="hover:text-red-400 rounded-lg"
                              >
                                <Trash2 className="h-4 w-4 text-red-400" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                        {filteredPlatformParticipants.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                              No platform stream participants recorded yet.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* TAB 5: PROGRAMS */}
          {activeTab === "programs" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-display font-bold text-xl text-foreground">Program Seasons</h3>
                  <p className="text-xs text-muted-foreground font-body">Manage active program seasons, dates, and locations</p>
                </div>
                <div className="flex items-center gap-3">
                  <Button onClick={() => setIsAddingProgram(true)} className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold hover:shadow-gold/80 h-11 px-5">
                    <PlusCircle className="h-4 w-4" /> Create Season
                  </Button>
                  <Button variant="outline" onClick={handleDeactivateAllPrograms} className="border-red-500/30 text-red-400 hover:bg-red-500/10 rounded-2xl h-11 text-xs">
                    Deactivate All
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {programs.map((p: any) => (
                  <Card key={p.id} className={`bg-card/80 backdrop-blur-xl border rounded-3xl p-6 shadow-xl space-y-4 ${p.is_active ? "border-gold/60 shadow-gold/10" : "border-border/60"}`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <h4 className="font-display font-bold text-lg text-foreground">{p.name}</h4>
                          {p.is_active && (
                            <Badge className="bg-gradient-gold text-navy font-bold border-0 text-[10px]">
                              Active Season
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground font-body flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-gold" /> {p.location_name || "Location TBD"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEditingProgram({ ...p })} className="hover:text-gold rounded-lg">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteProgram(p.id)} className="hover:text-red-400 rounded-lg">
                          <Trash2 className="h-4 w-4 text-red-400" />
                        </Button>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-border/40 flex items-center justify-between gap-2">
                      <Button
                        size="sm"
                        variant={p.is_active ? "outline" : "default"}
                        onClick={() => handleSetProgramActive(p.id)}
                        className={!p.is_active ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs" : "rounded-xl text-xs"}
                      >
                        {p.is_active ? "Currently Active" : "Set Active"}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => handleMarkProgramCompleted(p.id)} className="rounded-xl text-xs border-border/60">
                        Mark Completed
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* TAB 6: BUS SERVICES */}
          {activeTab === "bus" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-display font-bold text-xl text-foreground">Free Bus Service Pickup Routes</h3>
                  <p className="text-xs text-muted-foreground font-body">Manage pickup points and departure times across Accra</p>
                </div>
                <Button onClick={() => setIsAddingBusPoint(true)} className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold hover:shadow-gold/80 h-11 px-5">
                  <PlusCircle className="h-4 w-4" /> Add Bus Route
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {busPoints.map((bp: any) => (
                  <Card key={bp.id} className="bg-card/80 backdrop-blur-xl border border-border/60 rounded-3xl p-6 shadow-xl space-y-4">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-gold/10 border border-gold/30 flex items-center justify-center text-gold">
                          <Bus className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="font-display font-bold text-base text-foreground">{bp.name}</h4>
                          <p className="text-xs text-muted-foreground font-body leading-tight">{bp.location}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEditingBusPoint({ ...bp })} className="hover:text-gold rounded-lg">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteBusPoint(bp.id)} className="hover:text-red-400 rounded-lg">
                          <Trash2 className="h-4 w-4 text-red-400" />
                        </Button>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-border/40 flex items-center justify-between text-xs">
                      <span className="text-muted-foreground font-body">Departure:</span>
                      <Badge variant="outline" className="border-gold/40 text-gold bg-gold/5 font-mono">
                        {bp.departure_time || "TBD"}
                      </Badge>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* TAB 7: LIVE BROADCAST */}
          {activeTab === "live-stream" && (
            <div className="space-y-6 animate-fade-up">
              <Card className="bg-card/80 backdrop-blur-xl border border-gold/30 rounded-3xl p-8 shadow-2xl space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/40 pb-6">
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className="font-display font-bold text-2xl text-foreground">Live Broadcast Settings</h3>
                      <Badge className={liveStreamSettings?.is_active ? "bg-red-500 text-white font-bold animate-pulse" : "bg-zinc-800 text-zinc-400"}>
                        {liveStreamSettings?.is_active ? "LIVE BROADCAST ACTIVE" : "OFFLINE"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground font-body">Manage live stream embed URL, chat, and active state</p>
                  </div>

                  <Button
                    onClick={handleToggleStreamActive}
                    className={liveStreamSettings?.is_active ? "bg-red-600 text-white font-bold rounded-2xl" : "bg-gradient-gold text-navy font-bold rounded-2xl"}
                  >
                    {liveStreamSettings?.is_active ? "Deactivate Broadcast" : "Activate Live Broadcast"}
                  </Button>
                </div>

                <div className="space-y-3">
                  <Label className="text-xs font-semibold text-zinc-300">Live Video Stream Embed URL (YouTube/Vimeo/HLS)</Label>
                  <div className="flex flex-wrap items-center gap-3">
                    <Input
                      value={isEditingStream ? streamUrl : (liveStreamSettings?.stream_url || (liveStreamSettings as any)?.url || "")}
                      onChange={(e) => setStreamUrl(e.target.value)}
                      disabled={!isEditingStream}
                      placeholder="e.g. https://www.youtube.com/live/LIVE_STREAM_ID"
                      className="bg-zinc-900 border-border/60 rounded-2xl h-12 text-sm text-foreground flex-1 min-w-[240px]"
                    />
                    {isEditingStream ? (
                      <Button onClick={handleUpdateStreamUrl} className="bg-gradient-gold text-navy font-bold rounded-2xl h-12 px-6">Save URL</Button>
                    ) : (
                      <Button variant="outline" onClick={() => { setStreamUrl(liveStreamSettings?.stream_url || (liveStreamSettings as any)?.url || ""); setIsEditingStream(true); }} className="rounded-2xl h-12 px-6 border-border/60">
                        Edit URL
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowLivePreview((prev) => !prev)}
                      className="rounded-2xl h-12 px-5 border-gold/40 bg-gold/5 text-gold hover:bg-gold/15 hover:text-gold gap-2"
                    >
                      <Video className="w-4 h-4" />
                      {showLivePreview ? "Hide Video Preview" : "Preview Video Only"}
                    </Button>
                  </div>

                  {showLivePreview && (
                    <div className="pt-2 space-y-2">
                      <p className="text-[11px] text-muted-foreground">
                        Clean video-only preview — YouTube thumbnails, title bar, Watch Later, and overlays are hidden.
                      </p>
                      <div className="w-full max-w-2xl aspect-video rounded-2xl overflow-hidden border border-gold/30 bg-black shadow-2xl">
                        {(liveStreamSettings?.stream_url || (liveStreamSettings as any)?.url) ? (
                          <CleanLivePlayer
                            url={liveStreamSettings?.stream_url || (liveStreamSettings as any)?.url || ""}
                            title="Admin Video-Only Live Preview"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-muted-foreground">
                            Save a stream URL above to preview the video-only player.
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Real-time viewer stats */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-4 border-t border-border/40 tabular-nums">
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center">
                    <div className="text-2xl font-bold font-display text-emerald-400">{unifiedAudience.totalWatchingLiveNow}</div>
                    <div className="text-xs text-muted-foreground">Full Live Audience (All Platforms)</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-zinc-900/80 border border-border/40 text-center">
                    <div className="text-2xl font-bold font-display text-gold">{unifiedAudience.totalLinkWatchersNow}</div>
                    <div className="text-xs text-muted-foreground">Active via Share Link Now</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-zinc-900/80 border border-border/40 text-center">
                    <div className="text-2xl font-bold font-display text-foreground">{onlineSummary.totalAttended}</div>
                    <div className="text-xs text-muted-foreground">KSW Special-Code Checked In</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-zinc-900/80 border border-border/40 text-center">
                    <div className="text-2xl font-bold font-display text-sky-400">{unifiedAudience.totalNativeLiveViewers}</div>
                    <div className="text-xs text-muted-foreground">Native Platform Viewers (API/Studio)</div>
                  </div>
                </div>
              </Card>

              {(liveParticipantsError || onlineRegistrantsError) && (
                <p role="alert" className="text-destructive">Attendance records could not be loaded. Totals may be incomplete.</p>
              )}
              {/* Cross-Platform Audience Tracking Card */}
              <Card className="bg-card/80 backdrop-blur-xl border border-border/60 rounded-3xl p-6 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-bold text-lg text-foreground flex items-center gap-2">
                      <Wifi className="w-4 h-4 text-gold" /> Live Audience Across All Platforms ({unifiedAudience.totalWatchingLiveNow} live · {onlineSummary.totalStreamParticipants} recorded)
                    </h3>
                    <p className="text-xs text-muted-foreground font-body">
                      Auto-tracks viewers opening tracked links (?platform=youtube, facebook, instagram, tiktok, telegram) + YouTube/Facebook API live concurrent counts.
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <Badge variant="outline" className={liveAudienceReport?.integrations?.youtubeApiConfigured ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10 text-[10px]" : "border-amber-500/40 text-amber-300 bg-amber-500/10 text-[10px]"}>
                        {liveAudienceReport?.integrations?.youtubeApiConfigured ? "YouTube API Auto-Sync Active" : "YouTube Native API: Set YOUTUBE_API_KEY"}
                      </Badge>
                      <Badge variant="outline" className={liveAudienceReport?.integrations?.facebookApiConfigured ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10 text-[10px]" : "border-border/60 text-muted-foreground text-[10px]"}>
                        {liveAudienceReport?.integrations?.facebookApiConfigured ? "Facebook Live API Active" : "Facebook API Optional (FACEBOOK_ACCESS_TOKEN)"}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={syncingLiveAudience}
                      onClick={handleSyncLiveAudience}
                      className="rounded-xl border-border/60 text-xs gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingLiveAudience ? "animate-spin" : ""}`} /> Sync Now
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setActiveTab("online-attendance")}
                      className="rounded-xl border-border/60 text-xs"
                    >
                      Open Online Attendance
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => setIsRecordingPlatformParticipant(true)}
                      className="bg-gradient-gold text-navy font-bold rounded-xl text-xs gap-1.5"
                    >
                      <PlusCircle className="w-3.5 h-3.5" /> Record Participant
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7 gap-3">
                  {unifiedAudience.platforms.map((item) => {
                    const liveTotal = item.linkActiveNow + item.nativeLiveViewers;
                    const isEditing = editingNativePlatform === item.platform;
                    return (
                      <div key={item.platform} className="rounded-2xl bg-zinc-900/80 border border-border/40 p-3 flex flex-col justify-between space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-foreground truncate">{item.platform}</span>
                          <Badge variant="outline" className="border-gold/40 text-gold bg-gold/5 font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
                            {liveTotal} live
                          </Badge>
                        </div>
                        <div className="text-[11px] text-muted-foreground space-y-0.5 tabular-nums">
                          <div>Link active: <span className="text-foreground font-semibold">{item.linkActiveNow}</span></div>
                          <div>Native live: <span className="text-sky-400 font-semibold">{item.nativeLiveViewers}</span></div>
                          <div>Recorded: <span className="text-emerald-400 font-semibold">{item.recordedParticipants}</span></div>
                        </div>

                        {isEditing ? (
                          <div className="flex items-center gap-1 pt-1">
                            <Input
                              type="number"
                              min={0}
                              value={nativeViewerInput}
                              onChange={(e) => setNativeViewerInput(e.target.value)}
                              className="h-7 text-xs bg-zinc-950 border-border/60 px-2"
                            />
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleSaveNativePlatformCount(item.platform)}
                              className="h-7 px-2 text-[10px] bg-gradient-gold text-navy font-bold rounded-lg"
                            >
                              Save
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 pt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleCopyPlatformLink(item.platform)}
                              className="flex-1 h-7 rounded-lg border-border/60 text-[10px] gap-1 px-2"
                            >
                              <Copy className="w-3 h-3" /> Link
                            </Button>
                            {item.platform !== "Website" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                title={`Update native live viewer count for ${item.platform}`}
                                onClick={() => {
                                  setEditingNativePlatform(item.platform);
                                  setNativeViewerInput(String(item.nativeLiveViewers));
                                }}
                                className="h-7 w-7 p-0 rounded-lg text-muted-foreground hover:text-gold"
                              >
                                <Pencil className="w-3 h-3" />
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>

              {/* Chat Moderation Panel */}
              <Card className="bg-card/80 backdrop-blur-xl border border-border/60 rounded-3xl p-6 shadow-xl space-y-4">
                <h3 className="font-display font-bold text-lg text-foreground">Live Chat Moderation Feed</h3>
                <div className="max-h-[300px] overflow-y-auto space-y-2 pr-2 custom-scrollbar">
                  {liveChats.map((c) => (
                    <div key={c.id} className="p-3 rounded-2xl bg-zinc-900/80 border border-border/40 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-gold font-semibold mr-2">{c.username || "Anonymous"}:</strong>
                        <span className="text-zinc-200">{c.message}</span>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => handleDeleteChat(c.id)} className="hover:text-red-400">
                        <Trash2 className="w-3.5 h-3.5 text-red-400" />
                      </Button>
                    </div>
                  ))}
                  {liveChats.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-6">No chat messages posted yet.</p>
                  )}
                </div>
              </Card>
            </div>
          )}

          {/* TAB 8: PRAYER POINTS */}
          {activeTab === "prayer-points" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-xl text-foreground flex items-center gap-2">
                    <ShieldAlert className="w-5 h-5 text-gold" /> Private Pastoral Prayer Requests
                  </h3>
                  <p className="text-xs text-muted-foreground font-body">Confidential prayer submissions sent by members</p>
                </div>
                <Button variant="outline" onClick={() => exportCSV(prayerPoints as any, "prayer-points")} className="rounded-2xl border-border/60 gap-2">
                  <Download className="h-4 w-4" /> Export CSV
                </Button>
              </div>

              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                      <TableRow>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Author / Name</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Prayer Details & Burden</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Date Received</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Status</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedPrayerPoints.map((pp: any) => (
                        <TableRow key={pp.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                          <TableCell className="font-semibold text-foreground text-sm">{pp.name || "Anonymous"}</TableCell>
                          <TableCell className="text-xs text-zinc-300 max-w-md whitespace-pre-line leading-relaxed">{pp.request}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{new Date(pp.created_at).toLocaleDateString()}</TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className={pp.status === "prayed_for" ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10" : "border-amber-500/40 text-amber-400 bg-amber-500/10"}>
                              {pp.status === "prayed_for" ? "Prayed For" : "Pending"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleTogglePrayerPointStatus(pp.id, pp.status || "pending")}
                                className="rounded-xl text-xs"
                              >
                                {pp.status === "prayed_for" ? "Mark Pending" : "Mark Prayed For"}
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => handleDeletePrayerPoint(pp.id)} className="hover:text-red-400 rounded-lg">
                                <Trash2 className="h-4 w-4 text-red-400" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}

                      {prayerPoints.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                            No confidential prayer requests received yet.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>

                {prayerPointTotalPages > 1 && (
                  <div className="p-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Page <strong>{prayerPointPage}</strong> of <strong>{prayerPointTotalPages}</strong> ({prayerPoints.length} total)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" disabled={prayerPointPage === 1} onClick={() => setPrayerPointPage(p => Math.max(1, p - 1))} className="rounded-xl border-border/60">
                        <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                      </Button>
                      <Button variant="outline" size="sm" disabled={prayerPointPage >= prayerPointTotalPages} onClick={() => setPrayerPointPage(p => Math.min(prayerPointTotalPages, p + 1))} className="rounded-xl border-border/60">
                        Next <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 9: TESTIMONIALS */}
          {activeTab === "testimonials" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-display font-bold text-xl text-foreground">Testimonial Moderation & Reviews</h3>
                  <p className="text-xs text-muted-foreground font-body">Approve or hide testimonies before public display</p>
                </div>
                <Button onClick={() => setIsAddingTestimonial(true)} className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold hover:shadow-gold/80 h-11 px-5">
                  <PlusCircle className="h-4 w-4" /> Add Testimonial
                </Button>
              </div>

              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                      <TableRow>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Author</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Church / Zone</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Testimony Content</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Status</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedTestimonials.map((t: any) => (
                        <TableRow key={t.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                          <TableCell className="font-semibold text-foreground text-sm">{t.author_name}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{t.church_name || "—"}</TableCell>
                          <TableCell className="text-xs text-zinc-300 max-w-md italic">"{t.content}"</TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className={t.is_approved ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10" : "border-amber-500/40 text-amber-400 bg-amber-500/10"}>
                              {t.is_approved ? "Approved" : "Pending Review"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <Button
                                size="sm"
                                variant={t.is_approved ? "outline" : "default"}
                                onClick={() => handleToggleTestimonialApproved(t.id, t.is_approved)}
                                className={!t.is_approved ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs px-3" : "rounded-xl text-xs"}
                              >
                                {t.is_approved ? "Hide" : "Approve"}
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => handleDeleteTestimonial(t.id)} className="hover:text-red-400 rounded-lg">
                                <Trash2 className="h-4 w-4 text-red-400" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}

                      {testimonials.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                            No testimonies found. Click Add Testimonial to publish one.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>

                {testimonialTotalPages > 1 && (
                  <div className="p-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Page <strong>{testimonialPage}</strong> of <strong>{testimonialTotalPages}</strong> ({testimonials.length} total)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" disabled={testimonialPage === 1} onClick={() => setTestimonialPage(p => Math.max(1, p - 1))} className="rounded-xl border-border/60">
                        <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                      </Button>
                      <Button variant="outline" size="sm" disabled={testimonialPage >= testimonialTotalPages} onClick={() => setTestimonialPage(p => Math.min(testimonialTotalPages, p + 1))} className="rounded-xl border-border/60">
                        Next <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 10: RESOURCES */}
          {activeTab === "resources" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="relative w-full md:w-72">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder="Search resources..."
                      value={resourceSearch}
                      onChange={(e) => setResourceSearch(e.target.value)}
                      className="pl-10 bg-zinc-900 border-border/60 rounded-2xl h-11 text-sm"
                    />
                  </div>
                  <Select value={resourceCategoryFilter} onValueChange={setResourceCategoryFilter}>
                    <SelectTrigger className="w-[170px] bg-zinc-900 border-border/60 rounded-2xl h-11 text-xs">
                      <SelectValue placeholder="All Categories" />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30">
                      <SelectItem value="all">All Categories</SelectItem>
                      <SelectItem value="Prayer Guide">Prayer Guide</SelectItem>
                      <SelectItem value="Devotional">Devotional</SelectItem>
                      <SelectItem value="Study Material">Study Material</SelectItem>
                      <SelectItem value="Song Sheet">Song Sheet</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <Button onClick={() => setIsAddingResource(true)} className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold hover:shadow-gold/80 h-11 px-5">
                  <PlusCircle className="h-4 w-4" /> Upload Resource
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredResources.map((res: any) => (
                  <Card key={res.id} className="bg-card/80 backdrop-blur-xl border border-border/60 rounded-3xl p-6 shadow-xl flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between">
                        <Badge variant="outline" className="border-gold/40 text-gold bg-gold/5 text-[10px]">
                          {res.category}
                        </Badge>
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteResource(res)} className="hover:text-red-400">
                          <Trash2 className="w-4 h-4 text-red-400" />
                        </Button>
                      </div>
                      <h4 className="font-display font-bold text-lg text-foreground leading-snug">{res.title}</h4>
                      {res.description && (
                        <p className="text-xs text-muted-foreground font-body line-clamp-3 leading-relaxed">{res.description}</p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-border/40 flex items-center justify-between text-xs text-muted-foreground">
                      <span>{(res.file_type || "PDF").toUpperCase()}</span>
                      <span>{res.download_count || 0} downloads</span>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* TAB 11: ADMINS */}
          {activeTab === "admins" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-xl text-foreground">Authorized System Administrators</h3>
                  <p className="text-xs text-muted-foreground font-body">Manage admin profiles and permissions</p>
                </div>
              </div>

              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                      <TableRow>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Full Name</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Email</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Assigned Church</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">System Roles</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {admins.map((adm: any) => {
                        const isSelf = !!currentAdminUserId && adm.user_id === currentAdminUserId;
                        const adminLabel = adm.full_name || adm.email || "Administrator";
                        return (
                          <TableRow key={adm.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                            <TableCell className="font-semibold text-foreground text-sm">
                              {adm.full_name || "Admin"}
                              {isSelf && (
                                <Badge variant="outline" className="ml-2 border-gold/40 text-gold text-[10px] py-0">
                                  You
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">{adm.email}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{(adm.churches as any)?.name || "Not assigned"}</TableCell>
                            <TableCell className="text-center">
                              <div className="flex items-center justify-center gap-1">
                                {(adm.roles || []).map((r: any) => (
                                  <Badge key={r.role} className={r.role === "super_admin" ? "bg-gradient-gold text-navy font-bold border-0" : "bg-zinc-800 text-zinc-300 border-0"}>
                                    {r.role.replace("_", " ")}
                                  </Badge>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-2">
                                {!(adm.roles || []).some((r: any) => r.role === "church_admin") && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={assigningRoleUserId === adm.user_id}
                                    aria-label={`Assign church admin role to ${adminLabel}`}
                                    onClick={() => handleAssignChurchAdminRole(adm)}
                                  >
                                    <Shield className="h-4 w-4 mr-1.5" />
                                    {assigningRoleUserId === adm.user_id ? "Assigning..." : "Assign Church Admin"}
                                  </Button>
                                )}
                                <Button variant="outline" size="sm" aria-label={`Assign church to ${adminLabel}`} onClick={() => {
                                  setAdminChurchError("");
                                  setEditingAdmin({ ...adm });
                                }}>
                                  <Church className="h-4 w-4 mr-2" />
                                  {adm.church_id ? "Change Church" : "Assign Church"}
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  disabled={isSelf}
                                  title={isSelf ? "You cannot delete your own active account" : `Delete ${adminLabel}`}
                                  aria-label={`Delete admin ${adminLabel}`}
                                  onClick={() => {
                                    setDeleteAdminError("");
                                    setDeletingAdmin(adm);
                                  }}
                                >
                                  <Trash2 className="h-4 w-4 mr-1.5" />
                                  Delete
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 12: AUDIT LOGS */}
          {activeTab === "audit-logs" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-xl text-foreground">Security Audit Trail</h3>
                  <p className="text-xs text-muted-foreground font-body">Track system actions and admin modifications</p>
                </div>
              </div>

              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                      <TableRow>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Action</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Entity</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Performed By</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Timestamp</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedAudit.map((log: any) => (
                        <TableRow key={log.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                          <TableCell className="font-semibold text-xs text-gold uppercase">{log.action}</TableCell>
                          <TableCell className="text-xs text-foreground font-mono">{log.entity_type} {log.entity_id ? `#${log.entity_id.slice(0, 6)}` : ""}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{(log.profiles as any)?.full_name || log.user_id || "System"}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{new Date(log.created_at).toLocaleString()}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>

                {auditTotalPages > 1 && (
                  <div className="p-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Page <strong>{auditPage}</strong> of <strong>{auditTotalPages}</strong> ({auditLogs.length} logs)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" disabled={auditPage === 1} onClick={() => setAuditPage(p => Math.max(1, p - 1))} className="rounded-xl border-border/60">
                        <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                      </Button>
                      <Button variant="outline" size="sm" disabled={auditPage >= auditTotalPages} onClick={() => setAuditPage(p => Math.min(auditTotalPages, p + 1))} className="rounded-xl border-border/60">
                        Next <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB: SHOP & ORDERS */}
          {activeTab === "shop" && (
            <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading Shop &amp; Orders...</div>}>
              <SuperAdminShopSection />
            </Suspense>
          )}

          {/* TAB 13: EXPORT CENTER */}
          {activeTab === "export" && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-fade-up">
              {[
                { label: "Export Full Attendees CSV", desc: "Download full unmasked attendee contact list with church center & privacy status", onClick: () => exportAttendeeCSV(programAttendees, "all-attendees-follow-up") },
                { label: "Export External Churches CSV", desc: "Download external church attendees ready for call-center follow-up", onClick: () => exportAttendeeCSV(filterExternalChurchAttendees(programAttendees), "external-churches-follow-up") },
                { label: "Export Online Registrants CSV", desc: "Download online registrants with KSW access codes, handles, coordinates, and live check-in state", onClick: () => exportCSV(prepareOnlineRegistrantsExportRows(programOnlineRegistrants), "online-attendance-registrants") },
                { label: "Export Platform Participants CSV", desc: "Download cross-platform live participants across Website, YouTube, Instagram, TikTok, and Telegram", onClick: () => exportCSV(preparePlatformParticipantsExportRows(typedLiveParticipants), "stream-platform-participants") },
                { label: "Export Church Statistics", desc: "Download church centers breakdown, targets, and confirmation rates", onClick: () => exportCSV(churchLeaderboard as any, "church-stats") },
                { label: "Export Inviters Roster", desc: "Download full list of registered inviters and invitation counts", onClick: () => exportCSV(enrichInvitersWithLiveCounts(inviters as any, liveInviterCounts) as any, "inviters-list") },
              ].map((item) => (
                <Card
                  key={item.label}
                  className="bg-card/80 backdrop-blur-xl border border-border/60 hover:border-gold/40 hover:shadow-gold/15 transition-all duration-300 rounded-3xl p-8 cursor-pointer text-center space-y-4 group"
                  onClick={item.onClick}
                >
                  <div className="w-14 h-14 rounded-2xl bg-gold/10 border border-gold/30 flex items-center justify-center text-gold mx-auto group-hover:scale-110 transition-transform">
                    <Download className="h-7 w-7" />
                  </div>
                  <h3 className="font-display font-bold text-xl text-foreground group-hover:text-gold transition-colors">{item.label}</h3>
                  <p className="text-sm text-muted-foreground font-body leading-relaxed">{item.desc}</p>
                </Card>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* MODAL 1: Add Church */}
      <Dialog open={!!editingAdmin} onOpenChange={open => {
        if (!open && !savingAdminChurch) setEditingAdmin(null);
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Administrator's Church</DialogTitle>
            <DialogDescription>{editingAdmin?.full_name || "Administrator"} · {editingAdmin?.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label htmlFor="admin-church">Church</Label>
            <Select value={editingAdmin?.church_id || ""} disabled={savingAdminChurch || churchesLoading || churchesError} onValueChange={church_id => {
              setEditingAdmin((current: any) => current ? { ...current, church_id } : null);
              setAdminChurchError("");
            }}>
              <SelectTrigger id="admin-church"><SelectValue placeholder={churchesLoading ? "Loading churches…" : "Select a church"} /></SelectTrigger>
              <SelectContent>
                {churches.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {churchesError && <p role="alert" className="text-sm text-destructive">Churches could not be loaded. Please try again.</p>}
            {!churchesLoading && !churchesError && churches.length === 0 && <p className="text-sm text-muted-foreground">No churches available.</p>}
            {adminChurchError && <p role="alert" className="text-sm text-destructive break-words">{adminChurchError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={savingAdminChurch} onClick={() => setEditingAdmin(null)}>Cancel</Button>
            <Button disabled={savingAdminChurch || churchesLoading || churchesError || !editingAdmin?.church_id || churches.length === 0} onClick={handleSaveAdminChurch}>
              <Check className="mr-2 h-4 w-4" />{savingAdminChurch ? "Saving…" : "Save Church"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: Confirm Delete Administrator */}
      <Dialog
        open={!!deletingAdmin}
        onOpenChange={(open) => {
          if (!open && !isDeletingAdmin) {
            setDeletingAdmin(null);
            setDeleteAdminError("");
          }
        }}
      >
        <DialogContent className="bg-zinc-950 border-red-500/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-bold text-red-400">Delete Administrator</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Permanently remove this administrator account, its roles, and dashboard access from the system. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {deletingAdmin && (
            <div className="space-y-3 py-2">
              <div className="rounded-2xl border border-border/60 bg-zinc-900/70 p-3.5 text-sm space-y-1.5">
                <p className="font-semibold text-foreground">{deletingAdmin.full_name || "Admin"}</p>
                <p className="text-xs text-muted-foreground break-all">{deletingAdmin.email}</p>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {(deletingAdmin.roles || []).length > 0 ? (
                    (deletingAdmin.roles || []).map((r: any) => (
                      <Badge key={r.role} className="bg-zinc-800 text-zinc-200 border-0 text-[11px]">
                        {r.role.replace("_", " ")}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">No assigned roles</span>
                  )}
                </div>
              </div>
              {deleteAdminError && (
                <p role="alert" className="text-xs text-red-400 break-words">
                  {deleteAdminError}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={isDeletingAdmin}
              onClick={() => {
                setDeletingAdmin(null);
                setDeleteAdminError("");
              }}
              className="rounded-xl"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={isDeletingAdmin}
              onClick={handleDeleteAdmin}
              className="rounded-xl"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              {isDeletingAdmin ? "Deleting..." : "Confirm Delete Admin"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isAddingChurch} onOpenChange={setIsAddingChurch}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Add New Church Center</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5"><Label className="text-xs">Church Name *</Label><Input value={newChurch.name} onChange={e => setNewChurch(p => ({ ...p, name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Target Mobilization Goal</Label><Input type="number" value={newChurch.target} onChange={e => setNewChurch(p => ({ ...p, target: parseInt(e.target.value) || 100 }))} className="bg-zinc-900 border-border/60" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddingChurch(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreateChurch} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Create Church</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: Edit Church */}
      <Dialog open={!!editingChurch} onOpenChange={open => !open && setEditingChurch(null)}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Edit Church Center</DialogTitle>
          </DialogHeader>
          {editingChurch && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5"><Label className="text-xs">Church Name</Label><Input value={editingChurch.name} onChange={e => setEditingChurch((p: any) => ({ ...p, name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Target Goal</Label><Input type="number" value={editingChurch.target} onChange={e => setEditingChurch((p: any) => ({ ...p, target: parseInt(e.target.value) || 100 }))} className="bg-zinc-900 border-border/60" /></div>
              {editingChurch.is_external && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Call-Center Follow-Up Privacy Mode</Label>
                  <Select
                    value={normalizePrivacyMode(editingChurch.privacy_mode)}
                    onValueChange={(val) => setEditingChurch((p: any) => ({ ...p, privacy_mode: val }))}
                  >
                    <SelectTrigger className="bg-zinc-900 border-border/60">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30">
                      <SelectItem value="masked">Masked (Confidential Indicator)</SelectItem>
                      <SelectItem value="open">Open (Call-Center Follow-Up Ready)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingChurch(null)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleSaveChurch} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2B: View Attendee Follow-up Details */}
      <Dialog open={!!viewingAttendee} onOpenChange={open => !open && setViewingAttendee(null)}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold flex items-center gap-2">
              <Users className="w-5 h-5 text-gold" /> Attendee Call-Center Details
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Full back-end record for pastoral and call-center follow-up.
            </DialogDescription>
          </DialogHeader>
          {viewingAttendee && (
            <div className="space-y-4 py-2 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-zinc-900/80 border border-border/50">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground block">Full Name</span>
                  <span className="font-semibold text-foreground">{viewingAttendee.full_name}</span>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground block">Phone</span>
                  {viewingAttendee.phone ? (
                    <a href={`tel:${viewingAttendee.phone}`} className="font-mono font-semibold text-gold hover:underline inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5" /> {viewingAttendee.phone}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground block">Email</span>
                  <span className="text-foreground break-all">{viewingAttendee.email || "—"}</span>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground block">Birthday (MM-DD)</span>
                  <span className="text-foreground">{formatBirthdayDisplay(viewingAttendee.date_of_birth) || "—"}</span>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground block">Occupation</span>
                  <span className="text-foreground">{viewingAttendee.occupation || "—"}</span>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground block">Location</span>
                  <span className="text-foreground">{viewingAttendee.location || "—"}</span>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground block">Church Center</span>
                  <span className="text-foreground">
                    {(viewingAttendee.churches as any)?.name || "Direct Self-Registration"}
                    {(viewingAttendee.churches as any)?.is_external && (
                      <span className="ml-1.5 text-xs text-emerald-400">
                        ({normalizePrivacyMode((viewingAttendee.churches as any)?.privacy_mode) === "open" ? "Open" : "Masked"})
                      </span>
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground block">Invited By</span>
                  <span className="text-foreground">{formatInvitedByLabel((viewingAttendee.inviters as any)?.full_name)}</span>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                <span>Registered: {new Date(viewingAttendee.created_at).toLocaleString()}</span>
                <Badge variant="outline" className={viewingAttendee.confirmed ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10" : "border-amber-500/40 text-amber-400 bg-amber-500/10"}>
                  {viewingAttendee.confirmed ? "Confirmed" : "Pending"}
                </Badge>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            {viewingAttendee && (
              <Button
                variant="outline"
                onClick={() => {
                  const target = viewingAttendee;
                  setViewingAttendee(null);
                  setAttendeeEditError("");
                  setEditingAttendee({
                    ...target,
                    church_id: target.church_id || "",
                    inviter_id: target.inviter_id || "none",
                  });
                }}
                className="rounded-xl"
              >
                <Pencil className="w-3.5 h-3.5 mr-1.5" /> Edit
              </Button>
            )}
            <Button onClick={() => setViewingAttendee(null)} className="bg-gradient-gold text-navy font-bold rounded-xl">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: Add Program */}
      <Dialog open={isAddingProgram} onOpenChange={setIsAddingProgram}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Create Program Season</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5"><Label className="text-xs">Program Title *</Label><Input value={newProgram.name} onChange={e => setNewProgram(p => ({ ...p, name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Location Name *</Label><Input value={newProgram.location_name} onChange={e => setNewProgram(p => ({ ...p, location_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Map Embed Iframe URL</Label><Input value={newProgram.map_iframe_url} onChange={e => setNewProgram(p => ({ ...p, map_iframe_url: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Start Date</Label><Input type="date" value={newProgram.start_date} onChange={e => setNewProgram(p => ({ ...p, start_date: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddingProgram(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreateProgram} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Create Program</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: Edit Program */}
      <Dialog open={!!editingProgram} onOpenChange={open => !open && setEditingProgram(null)}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Edit Program Season</DialogTitle>
          </DialogHeader>
          {editingProgram && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5"><Label className="text-xs">Program Title</Label><Input value={editingProgram.name} onChange={e => setEditingProgram((p: any) => ({ ...p, name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Location Name</Label><Input value={editingProgram.location_name} onChange={e => setEditingProgram((p: any) => ({ ...p, location_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Map Embed URL</Label><Input value={editingProgram.map_iframe_url} onChange={e => setEditingProgram((p: any) => ({ ...p, map_iframe_url: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Start Date</Label><Input type="date" value={editingProgram.start_date || ""} onChange={e => setEditingProgram((p: any) => ({ ...p, start_date: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingProgram(null)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleSaveProgram} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 5: Add Bus Route */}
      <Dialog open={isAddingBusPoint} onOpenChange={setIsAddingBusPoint}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Add Bus Pickup Route</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5"><Label className="text-xs">Route / Bus Name *</Label><Input value={newBusPoint.name} onChange={e => setNewBusPoint(p => ({ ...p, name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Pickup Location Address *</Label><Input value={newBusPoint.location} onChange={e => setNewBusPoint(p => ({ ...p, location: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Departure Time</Label><Input value={newBusPoint.departure_time} onChange={e => setNewBusPoint(p => ({ ...p, departure_time: e.target.value }))} placeholder="e.g. 4:30 PM" className="bg-zinc-900 border-border/60" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddingBusPoint(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreateBusPoint} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Add Route</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 6: Add Testimonial */}
      <Dialog open={isAddingTestimonial} onOpenChange={setIsAddingTestimonial}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Add Testimonial</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5"><Label className="text-xs">Author Name</Label><Input value={newTestimonial.author_name} onChange={e => setNewTestimonial(p => ({ ...p, author_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Church / Zone</Label><Input value={newTestimonial.church_name} onChange={e => setNewTestimonial(p => ({ ...p, church_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Testimony Content *</Label><Textarea value={newTestimonial.content} onChange={e => setNewTestimonial(p => ({ ...p, content: e.target.value }))} rows={4} className="bg-zinc-900 border-border/60" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddingTestimonial(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreateTestimonial} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Publish Testimonial</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* MODAL 2C: Edit Attendee & Assign Church / Inviter */}
      <Dialog
        open={!!editingAttendee}
        onOpenChange={(open) => {
          if (!open && !savingAttendee) {
            setEditingAttendee(null);
            setAttendeeEditError("");
          }
        }}
      >
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Edit Attendee Details</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Update attendee details or assign them to a church center and an inviter in that church.
            </DialogDescription>
          </DialogHeader>
          {editingAttendee && (() => {
            const churchInviters = filterChurchInviters(inviters, editingAttendee.church_id);
            return (
              <div className="space-y-4 py-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-attendee-name" className="text-xs">Full Name *</Label>
                    <Input
                      id="edit-attendee-name"
                      value={editingAttendee.full_name || ""}
                      onChange={(e) => {
                        setAttendeeEditError("");
                        setEditingAttendee((p: any) => p ? { ...p, full_name: e.target.value } : null);
                      }}
                      className="bg-zinc-900 border-border/60"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-attendee-phone" className="text-xs">Phone *</Label>
                    <Input
                      id="edit-attendee-phone"
                      value={editingAttendee.phone || ""}
                      onChange={(e) => {
                        setAttendeeEditError("");
                        setEditingAttendee((p: any) => p ? { ...p, phone: e.target.value } : null);
                      }}
                      className="bg-zinc-900 border-border/60"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-attendee-email" className="text-xs">Email</Label>
                    <Input
                      id="edit-attendee-email"
                      value={editingAttendee.email || ""}
                      onChange={(e) => setEditingAttendee((p: any) => p ? { ...p, email: e.target.value } : null)}
                      className="bg-zinc-900 border-border/60"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-attendee-dob" className="text-xs">Date of Birth</Label>
                    <Input
                      id="edit-attendee-dob"
                      type="date"
                      value={editingAttendee.date_of_birth || ""}
                      onChange={(e) => {
                        setAttendeeEditError("");
                        setEditingAttendee((p: any) => p ? { ...p, date_of_birth: e.target.value } : null);
                      }}
                      className="bg-zinc-900 border-border/60"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-attendee-occupation" className="text-xs">Occupation</Label>
                    <Input
                      id="edit-attendee-occupation"
                      value={editingAttendee.occupation || ""}
                      onChange={(e) => setEditingAttendee((p: any) => p ? { ...p, occupation: e.target.value } : null)}
                      className="bg-zinc-900 border-border/60"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-attendee-location" className="text-xs">Location</Label>
                    <Input
                      id="edit-attendee-location"
                      value={editingAttendee.location || ""}
                      onChange={(e) => setEditingAttendee((p: any) => p ? { ...p, location: e.target.value } : null)}
                      className="bg-zinc-900 border-border/60"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-attendee-church" className="text-xs">Church Center *</Label>
                  <Select
                    value={editingAttendee.church_id || ""}
                    disabled={savingAttendee}
                    onValueChange={(nextChurchId) => {
                      setAttendeeEditError("");
                      setEditingAttendee((p: any) =>
                        p ? resolveAttendeeChurchChange(p, nextChurchId, inviters) : null,
                      );
                    }}
                  >
                    <SelectTrigger id="edit-attendee-church" className="bg-zinc-900 border-border/60">
                      <SelectValue placeholder="Select church center" />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30 max-h-60">
                      {churches.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-attendee-inviter" className="text-xs">Invited By (Church Inviters)</Label>
                  <Select
                    value={editingAttendee.inviter_id || "none"}
                    disabled={savingAttendee || !editingAttendee.church_id}
                    onValueChange={(val) => {
                      setAttendeeEditError("");
                      setEditingAttendee((p: any) => p ? { ...p, inviter_id: val } : null);
                    }}
                  >
                    <SelectTrigger id="edit-attendee-inviter" className="bg-zinc-900 border-border/60">
                      <SelectValue placeholder="Select inviter" />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30 max-h-60">
                      <SelectItem value="none">Self-Invite (No Inviter)</SelectItem>
                      {churchInviters.map((inv) => (
                        <SelectItem key={inv.id} value={inv.id}>
                          {inv.full_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    {!editingAttendee.church_id
                      ? "Select a church first to view its inviters."
                      : churchInviters.length === 0
                        ? "No inviters registered in this church yet (will save as Self-Invite)."
                        : `Showing ${churchInviters.length} inviter${churchInviters.length === 1 ? "" : "s"} in the selected church.`}
                  </p>
                </div>

                {attendeeEditError && (
                  <p role="alert" className="text-sm text-destructive break-words">
                    {attendeeEditError}
                  </p>
                )}
              </div>
            );
          })()}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={savingAttendee}
              onClick={() => {
                setEditingAttendee(null);
                setAttendeeEditError("");
              }}
              className="rounded-xl"
            >
              Cancel
            </Button>
            <Button
              disabled={savingAttendee || !editingAttendee?.church_id}
              onClick={handleSaveAttendee}
              className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold"
            >
              {savingAttendee ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2D: Add Attendee */}
      <Dialog open={isAddingAttendee} onOpenChange={setIsAddingAttendee}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Add New Attendee</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Register an attendee directly and assign them to a church and inviter.
            </DialogDescription>
          </DialogHeader>
          {(() => {
            const newChurchInviters = filterChurchInviters(inviters, newAttendee.church_id);
            return (
              <div className="space-y-4 py-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Full Name *</Label>
                    <Input value={newAttendee.full_name} onChange={e => setNewAttendee((p: any) => ({ ...p, full_name: e.target.value }))} className="bg-zinc-900 border-border/60" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Phone *</Label>
                    <Input value={newAttendee.phone} onChange={e => setNewAttendee((p: any) => ({ ...p, phone: e.target.value }))} className="bg-zinc-900 border-border/60" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Email</Label>
                    <Input value={newAttendee.email} onChange={e => setNewAttendee((p: any) => ({ ...p, email: e.target.value }))} className="bg-zinc-900 border-border/60" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Date of Birth</Label>
                    <Input type="date" value={newAttendee.date_of_birth} onChange={e => setNewAttendee((p: any) => ({ ...p, date_of_birth: e.target.value }))} className="bg-zinc-900 border-border/60" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Occupation</Label>
                    <Input value={newAttendee.occupation} onChange={e => setNewAttendee((p: any) => ({ ...p, occupation: e.target.value }))} className="bg-zinc-900 border-border/60" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Location</Label>
                    <Input value={newAttendee.location} onChange={e => setNewAttendee((p: any) => ({ ...p, location: e.target.value }))} className="bg-zinc-900 border-border/60" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Church Center *</Label>
                  <Select
                    value={newAttendee.church_id}
                    onValueChange={(nextChurchId) =>
                      setNewAttendee((p: any) => resolveAttendeeChurchChange(p, nextChurchId, inviters))
                    }
                  >
                    <SelectTrigger className="bg-zinc-900 border-border/60">
                      <SelectValue placeholder="Select church center" />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30 max-h-60">
                      {churches.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Invited By</Label>
                  <Select
                    value={newAttendee.inviter_id || "none"}
                    disabled={!newAttendee.church_id}
                    onValueChange={(val) => setNewAttendee((p: any) => ({ ...p, inviter_id: val }))}
                  >
                    <SelectTrigger className="bg-zinc-900 border-border/60">
                      <SelectValue placeholder="Select inviter" />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30 max-h-60">
                      <SelectItem value="none">Self-Invite (No Inviter)</SelectItem>
                      {newChurchInviters.map((inv) => (
                        <SelectItem key={inv.id} value={inv.id}>{inv.full_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            );
          })()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddingAttendee(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreateAttendee} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Add Attendee</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2E: Edit Inviter */}
      <Dialog open={!!editingInviter} onOpenChange={open => !open && setEditingInviter(null)}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Edit Inviter Details</DialogTitle>
          </DialogHeader>
          {editingInviter && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5"><Label className="text-xs">Full Name *</Label><Input value={editingInviter.full_name || ""} onChange={e => setEditingInviter((p: any) => ({ ...p, full_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Phone *</Label><Input value={editingInviter.phone || ""} onChange={e => setEditingInviter((p: any) => ({ ...p, phone: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Email *</Label><Input value={editingInviter.email || ""} onChange={e => setEditingInviter((p: any) => ({ ...p, email: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5">
                <Label className="text-xs">Church Center *</Label>
                <Select value={editingInviter.church_id || ""} onValueChange={val => setEditingInviter((p: any) => ({ ...p, church_id: val }))}>
                  <SelectTrigger className="bg-zinc-900 border-border/60"><SelectValue placeholder="Select church center" /></SelectTrigger>
                  <SelectContent className="bg-zinc-950 border-gold/30 max-h-60">
                    {churches.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingInviter(null)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleSaveInviter} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2F: Add Inviter */}
      <Dialog open={isAddingInviter} onOpenChange={setIsAddingInviter}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Add New Inviter</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5"><Label className="text-xs">Full Name *</Label><Input value={newInviter.full_name} onChange={e => setNewInviter((p: any) => ({ ...p, full_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Phone *</Label><Input value={newInviter.phone} onChange={e => setNewInviter((p: any) => ({ ...p, phone: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Email *</Label><Input value={newInviter.email} onChange={e => setNewInviter((p: any) => ({ ...p, email: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5">
              <Label className="text-xs">Church Center *</Label>
              <Select value={newInviter.church_id} onValueChange={val => setNewInviter((p: any) => ({ ...p, church_id: val }))}>
                <SelectTrigger className="bg-zinc-900 border-border/60"><SelectValue placeholder="Select church center" /></SelectTrigger>
                <SelectContent className="bg-zinc-950 border-gold/30 max-h-60">
                  {churches.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddingInviter(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreateInviter} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Add Inviter</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DuplicateAttendeesDialog
        open={duplicateDialogOpen}
        onOpenChange={setDuplicateDialogOpen}
        groups={duplicateGroups}
        deleting={deletingDuplicates}
        onDeleteDuplicates={handleDeleteDuplicates}
        showChurchName
      />

      {/* MODAL: View Online Registrant Details */}
      <Dialog open={!!viewingOnlineRegistrant} onOpenChange={(open) => !open && setViewingOnlineRegistrant(null)}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold flex items-center gap-2">
              <Globe className="w-5 h-5 text-gold" /> Online Registrant Details
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Full registration record, access code, and Google Maps pin coordinates.
            </DialogDescription>
          </DialogHeader>
          {viewingOnlineRegistrant && (
            <div className="space-y-4 py-2 text-xs">
              <div className="p-4 rounded-2xl bg-zinc-900/90 border border-gold/30 flex items-center justify-between">
                <div>
                  <div className="text-muted-foreground">Access Code</div>
                  <div className="text-2xl font-display font-bold text-gold tracking-widest tabular-nums">
                    {viewingOnlineRegistrant.access_code}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30">Confirmed</Badge>
                  <Badge variant="outline" className={viewingOnlineRegistrant.attended ? "border-emerald-500/40 text-emerald-400" : "border-gold/40 text-gold"}>
                    {viewingOnlineRegistrant.attended ? "Attended Live" : "Awaiting Check-In"}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-border/50">
                  <div className="text-muted-foreground mb-0.5">Full Name</div>
                  <div className="font-semibold text-foreground">{viewingOnlineRegistrant.full_name}</div>
                </div>
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-border/50">
                  <div className="text-muted-foreground mb-0.5">Contact Phone</div>
                  <div className="font-mono text-foreground">{viewingOnlineRegistrant.phone}</div>
                </div>
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-border/50">
                  <div className="text-muted-foreground mb-0.5">Email Address</div>
                  <div className="text-foreground break-all">{viewingOnlineRegistrant.email}</div>
                </div>
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-border/50">
                  <div className="text-muted-foreground mb-0.5">Social Account</div>
                  <div className="text-foreground">
                    {viewingOnlineRegistrant.social_platform} · <span className="font-mono text-gold">{viewingOnlineRegistrant.social_handle}</span>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-900/60 border border-border/50 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Residential Address</span>
                  {buildGoogleMapsPinUrl(viewingOnlineRegistrant.latitude, viewingOnlineRegistrant.longitude, viewingOnlineRegistrant.residential_address) && (
                    <a
                      href={buildGoogleMapsPinUrl(viewingOnlineRegistrant.latitude, viewingOnlineRegistrant.longitude, viewingOnlineRegistrant.residential_address)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-gold hover:underline font-semibold"
                    >
                      Open in Google Maps <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <div className="text-foreground">{viewingOnlineRegistrant.residential_address}</div>
                {formatCoordinatesLabel(viewingOnlineRegistrant.latitude, viewingOnlineRegistrant.longitude) && (
                  <div className="text-[11px] font-mono text-muted-foreground">
                    Coordinates: {formatCoordinatesLabel(viewingOnlineRegistrant.latitude, viewingOnlineRegistrant.longitude)}
                  </div>
                )}
              </div>

              {viewingOnlineRegistrant.prayer_expectation && (
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-border/50">
                  <div className="text-muted-foreground mb-1">Prayer Expectation</div>
                  <div className="text-zinc-200 whitespace-pre-line">{viewingOnlineRegistrant.prayer_expectation}</div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            {viewingOnlineRegistrant && (
              <Button
                variant="outline"
                onClick={() => handleToggleOnlineAttended(viewingOnlineRegistrant)}
                className="rounded-xl border-gold/40 text-gold"
              >
                {viewingOnlineRegistrant.attended ? "Mark Awaiting" : "Mark Attended Live"}
              </Button>
            )}
            <Button onClick={() => setViewingOnlineRegistrant(null)} className="bg-gradient-gold text-navy font-bold rounded-xl">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: Record Cross-Platform Stream Participant */}
      <Dialog open={isRecordingPlatformParticipant} onOpenChange={(open) => !savingPlatformParticipant && setIsRecordingPlatformParticipant(open)}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold flex items-center gap-2">
              <Wifi className="w-5 h-5 text-gold" /> Record Platform Participant
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Log viewers connected via YouTube, Instagram, TikTok, Telegram, Facebook, or Website links.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3.5 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Participant Name / Viewer *</Label>
              <Input
                value={newPlatformParticipant.name}
                onChange={(e) => setNewPlatformParticipant((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Kwame Boateng"
                className="bg-zinc-900 border-border/60"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Streaming Platform *</Label>
                <Select
                  value={newPlatformParticipant.platform}
                  onValueChange={(val) => setNewPlatformParticipant((p) => ({ ...p, platform: val }))}
                >
                  <SelectTrigger className="bg-zinc-900 border-border/60">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-950 border-gold/30">
                    {STREAM_PLATFORMS.map((plat) => (
                      <SelectItem key={plat} value={plat}>{plat}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Social Handle</Label>
                <Input
                  value={newPlatformParticipant.social_handle}
                  onChange={(e) => setNewPlatformParticipant((p) => ({ ...p, social_handle: e.target.value }))}
                  placeholder="@handle"
                  className="bg-zinc-900 border-border/60"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Contact (Phone / Email)</Label>
                <Input
                  value={newPlatformParticipant.contact}
                  onChange={(e) => setNewPlatformParticipant((p) => ({ ...p, contact: e.target.value }))}
                  placeholder="Optional"
                  className="bg-zinc-900 border-border/60"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">City / Location</Label>
                <Input
                  value={newPlatformParticipant.location}
                  onChange={(e) => setNewPlatformParticipant((p) => ({ ...p, location: e.target.value }))}
                  placeholder="e.g. Accra"
                  className="bg-zinc-900 border-border/60"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Notes</Label>
              <Textarea
                rows={2}
                value={newPlatformParticipant.notes}
                onChange={(e) => setNewPlatformParticipant((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Optional note (e.g. joined via YouTube stream link)"
                className="bg-zinc-900 border-border/60"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={savingPlatformParticipant}
              onClick={() => setIsRecordingPlatformParticipant(false)}
              className="rounded-xl"
            >
              Cancel
            </Button>
            <Button
              disabled={savingPlatformParticipant}
              onClick={handleRecordPlatformParticipant}
              className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold"
            >
              {savingPlatformParticipant ? "Recording..." : "Record Participant"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: Confirm Delete Online Record */}
      <Dialog open={!!deletingOnlineTarget} onOpenChange={(open) => !open && setDeletingOnlineTarget(null)}>
        <DialogContent className="bg-zinc-950 border-red-500/40 text-foreground rounded-3xl max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-bold">Confirm Deletion</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Remove <span className="font-semibold text-foreground">{deletingOnlineTarget?.label}</span> from online records? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingOnlineTarget(null)} className="rounded-xl">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDeleteOnlineTarget}
              className="rounded-xl"
            >
              Delete Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: Automated BMS SMS Broadcast */}
      <SmsBroadcastDialog
        open={isSmsBroadcastOpen}
        onOpenChange={setIsSmsBroadcastOpen}
        scope="super_admin"
        attendees={programAttendees}
        filteredAttendees={filteredAttendees}
        selectedAttendeeIds={Array.from(selectedAttendees)}
        selectedChurchId={attendeeChurchFilter}
        selectedChurchName={
          attendeeChurchFilter !== "all"
            ? churches.find((c) => c.id === attendeeChurchFilter)?.name || null
            : null
        }
        defaultStreamUrl={(liveStreamSettings as any)?.stream_url || (liveStreamSettings as any)?.url || ""}
      />

      {/* MODAL: Migrate Attendee(s) to Online List + Send KSW2026 Access Code SMS */}
      <MigrateToOnlineDialog
        open={migrateOnlineOpen}
        onOpenChange={(nextOpen) => {
          setMigrateOnlineOpen(nextOpen);
          if (!nextOpen) setMigrateTargets([]);
        }}
        attendees={migrateTargets}
        defaultStreamUrl={(liveStreamSettings as any)?.stream_url || (liveStreamSettings as any)?.url || ""}
        onMigrated={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["all-attendees"] }),
            queryClient.invalidateQueries({ queryKey: ["online-registrants"] }),
            queryClient.invalidateQueries({ queryKey: ["churches"] }),
          ]);
          setSelectedAttendees(new Set());
        }}
      />
    </div>
  );
};

export default SuperAdminDashboard;
