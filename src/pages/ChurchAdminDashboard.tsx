import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  LayoutDashboard, Users, UserCheck, Download, LogOut, Menu, X,
  CheckCircle2, XCircle, Clock, Target, Pencil, Trash2, Search, PlusCircle,
  ChevronLeft, ChevronRight, Building2, Trophy, ArrowUpRight, ArrowLeft, Lock, LockOpen, MessageSquare, Globe, ArrowRightCircle
} from "lucide-react";
import logo from "@/assets/logo.webp";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { NotificationsMenu } from "@/components/NotificationsMenu";
import { DuplicateAttendeesDialog } from "@/components/admin/DuplicateAttendeesDialog";
import { SmsBroadcastDialog } from "@/components/admin/SmsBroadcastDialog";
import { MigrateToOnlineDialog } from "@/components/admin/MigrateToOnlineDialog";
import { invertAttendeeSelection, type SmsAttendeeCandidate } from "@/utils/smsBroadcast";
import { Checkbox } from "@/components/ui/checkbox";
import { buildCsvContent, prepareAttendeeExportRows } from "@/utils/attendeeExport";
import { findDuplicateAttendees, hasDuplicateAttendeeContact } from "@/utils/attendeeDuplicates";
import { normalizePrivacyMode } from "@/utils/externalChurchAuth";
import { formatInvitedByLabel } from "@/utils/registration";
import { assignOwnChurch } from "@/lib/admin-church";
import {
  dispatchVercelAttendeeWelcomeEmail,
  dispatchVercelChurchAttendeeAlert,
} from "@/lib/vercel-alerts";
import {
  buildLiveInviterCounts,
  enrichInvitersWithLiveCounts,
  filterIdsToConfirm,
  filterIdsToUnconfirm,
  partitionAttendeeIdsByConfirmation,
} from "@/utils/churchAdminFilters";
import { createSupabaseDirectoryCaller, fetchPublicChurchesWithCache } from "@/utils/publicDirectoryCache";
import { chunkArray, fetchAllPaginated } from "@/utils/supabasePagination";
import type { Tables } from "@/integrations/supabase/types";
import WorshipLoader from "@/components/WorshipLoader";

type AttendeeFilter = "all" | "confirmed" | "unconfirmed";

const ChurchAdminDashboard = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState("overview");
  const [dashboardProgramId, setDashboardProgramId] = useState<string>("all");
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 1024);
  const [searchTerm, setSearchTerm] = useState("");
  const [inviterSearchTerm, setInviterSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<AttendeeFilter>("all");
  const [inviterFilter, setInviterFilter] = useState<string>("all");
  const [selectedInviter, setSelectedInviter] = useState<any | null>(null);
  const [inviterAttendeeSearch, setInviterAttendeeSearch] = useState("");
  const [selectedInviterAttendeeIds, setSelectedInviterAttendeeIds] = useState<string[]>([]);
  const [selectedAttendeeIds, setSelectedAttendeeIds] = useState<string[]>([]);
  const [confirmingSelected, setConfirmingSelected] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [deletingDuplicates, setDeletingDuplicates] = useState(false);

  // Pagination states
  const [attendeePage, setAttendeePage] = useState(1);
  const attendeesPerPage = 10;

  const [inviterPage, setInviterPage] = useState(1);
  const invitersPerPage = 10;

  const [churchId, setChurchId] = useState<string | null>(null);
  const [churchName, setChurchName] = useState("");
  const [authLoading, setAuthLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  const [selectedChurchId, setSelectedChurchId] = useState("");
  const [assigningChurch, setAssigningChurch] = useState(false);

  const [editingAttendee, setEditingAttendee] = useState<any>(null);
  const [editingInviter, setEditingInviter] = useState<any>(null);

  const [isAddingAttendee, setIsAddingAttendee] = useState(false);
  const [newAttendee, setNewAttendee] = useState<any>({ full_name: "", phone: "", email: "", occupation: "", location: "", date_of_birth: "", inviter_id: "none" });

  const [isAddingInviter, setIsAddingInviter] = useState(false);
  const [newInviter, setNewInviter] = useState<any>({ full_name: "", phone: "", email: "" });
  const [updatingPrivacy, setUpdatingPrivacy] = useState(false);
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

        setUserId(user.id);

        let { data: roles, error: roleError } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id);

        if (roleError) throw roleError;


        if (roles?.some(r => r.role === "super_admin")) {
          navigate("/super-admin");
          return;
        }

        if (!roles?.some(r => r.role === "church_admin")) {
          navigate("/admin");
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("church_id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;

        if (profile?.church_id) {
          setChurchId(profile.church_id);
        }
      } catch (error: any) {
        toast.error(error.message || "Failed to load dashboard");
        navigate("/admin");
      } finally {
        setAuthLoading(false);
      }
    };

    checkAuth();
  }, [navigate]);

  const { data: churches = [] } = useQuery({
    queryKey: ["church-admin-church-options"],
    queryFn: async () => {
      try {
        const directRows = await fetchAllPaginated<{ id: string; name: string }>(
          async (from, to) =>
            await supabase
              .from("churches")
              .select("id, name", { count: "exact" })
              .order("name")
              .range(from, to),
          { pageSize: 1000 },
        );
        if (directRows.length > 0) return directRows;
        return await fetchPublicChurchesWithCache(createSupabaseDirectoryCaller(supabase as any));
      } catch {
        return await fetchPublicChurchesWithCache(createSupabaseDirectoryCaller(supabase as any));
      }
    },
  });

  const { data: programs = [] } = useQuery({
    queryKey: ["all-programs"],
    queryFn: async () => {
      try {
        return await fetchAllPaginated<Tables<"programs">>(
          async (from, to) =>
            await supabase
              .from("programs")
              .select("*", { count: "exact" })
              .order("start_date", { ascending: false })
              .range(from, to),
          { pageSize: 1000 },
        );
      } catch {
        return [];
      }
    },
  });

  const { data: attendees = [] } = useQuery({
    queryKey: ["attendees", churchId],
    queryFn: async () => {
      if (!churchId) return [];
      try {
        return await fetchAllPaginated<Tables<"members"> & { program_id?: string | null; inviters: { full_name: string } | null }>(
          async (from, to) =>
            await supabase
              .from("members")
              .select("*, inviters(full_name)", { count: "exact" })
              .eq("church_id", churchId)
              .order("created_at", { ascending: false })
              .range(from, to),
          { pageSize: 1000 },
        );
      } catch (err) {
        console.error("Failed to load church attendees:", err);
        return [];
      }
    },
    enabled: !!churchId,
  });

  const { data: inviters = [] } = useQuery({
    queryKey: ["inviters", churchId],
    queryFn: async () => {
      if (!churchId) return [];
      try {
        return await fetchAllPaginated<Tables<"inviters">>(
          async (from, to) =>
            await supabase
              .from("inviters")
              .select("*", { count: "exact" })
              .eq("church_id", churchId)
              .order("full_name")
              .range(from, to),
          { pageSize: 1000 },
        );
      } catch (err) {
        console.error("Failed to load church inviters:", err);
        return [];
      }
    },
    enabled: !!churchId,
  });

  const { data: church } = useQuery({
    queryKey: ["church", churchId],
    queryFn: async () => {
      if (!churchId) return null;
      try {
        const { data } = await supabase
          .from("churches")
          .select("id, name, target, confirmed, is_external, pastor_name, pastor_email, pastor_phone, location, privacy_mode, delegation_notes, created_at")
          .eq("id", churchId)
          .maybeSingle();
        return data || null;
      } catch {
        return null;
      }
    },
    enabled: !!churchId,
  });

  const { data: auditLogs = [] } = useQuery({
    queryKey: ["church-admin-audit-logs", userId],
    enabled: !!userId,
    queryFn: async () => {
      try {
        const { data } = await supabase
          .from("audit_logs")
          .select("*, profiles(*)")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50);
        return data || [];
      } catch {
        return [];
      }
    },
  });

  const { data: liveStreamSettings } = useQuery({
    queryKey: ["church-admin-live-stream-settings"],
    queryFn: async () => {
      try {
        const { data } = await supabase
          .from("live_stream_settings")
          .select("*")
          .order("updated_at", { ascending: false })
          .limit(1);
        return data && data.length > 0 ? data[0] : null;
      } catch {
        return null;
      }
    },
  });

  useEffect(() => {
    if (church?.name) setChurchName(church.name);
  }, [church]);

  const programAttendees = useMemo(() => {
    if (dashboardProgramId === "all") return attendees;
    return attendees.filter(a => a.program_id === dashboardProgramId);
  }, [attendees, dashboardProgramId]);

  const todayStr = new Date().toISOString().split("T")[0];
  const todayRegs = programAttendees.filter(m => m.created_at.startsWith(todayStr)).length;
  const confirmedCount = programAttendees.filter(m => m.confirmed).length;
  const pendingCount = programAttendees.filter(m => !m.confirmed).length;
  const target = church?.target || 100;
  const progress = Math.round((confirmedCount / target) * 100);

  const liveInviterCounts = useMemo(
    () => buildLiveInviterCounts(inviters, programAttendees),
    [inviters, programAttendees],
  );

  const inviterLeaderboard = useMemo(() => {
    return inviters
      .map(inv => {
        const counts = liveInviterCounts.get(inv.id);
        return {
          name: inv.full_name,
          invites: counts?.total ?? 0,
          confirmed: counts?.confirmed ?? 0,
        };
      })
      .sort((a, b) => b.confirmed - a.confirmed)
      .slice(0, 5);
  }, [inviters, liveInviterCounts]);

  const filteredAttendees = useMemo(() => {
    return programAttendees.filter((m) => {
      const matchesSearch =
        m.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        formatInvitedByLabel((m.inviters as any)?.full_name).toLowerCase().includes(searchTerm.toLowerCase()) ||
        (m.phone || "").includes(searchTerm);

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "confirmed" && m.confirmed) ||
        (statusFilter === "unconfirmed" && !m.confirmed);

      const matchesInviter =
        inviterFilter === "all" ||
        (inviterFilter === "self" && !m.inviter_id) ||
        m.inviter_id === inviterFilter;

      return matchesSearch && matchesStatus && matchesInviter;
    });
  }, [programAttendees, searchTerm, statusFilter, inviterFilter]);

  const inviterAttendees = useMemo(() => {
    if (!selectedInviter) return [];
    const q = inviterAttendeeSearch.trim().toLowerCase();
    return programAttendees.filter((m) => {
      if (m.inviter_id !== selectedInviter.id) return false;
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        (m.phone || "").toLowerCase().includes(q) ||
        (m.email || "").toLowerCase().includes(q)
      );
    });
  }, [programAttendees, selectedInviter, inviterAttendeeSearch]);

  // Paginated Attendees
  const paginatedAttendees = useMemo(() => {
    const start = (attendeePage - 1) * attendeesPerPage;
    return filteredAttendees.slice(start, start + attendeesPerPage);
  }, [filteredAttendees, attendeePage]);

  const attendeeTotalPages = Math.ceil(filteredAttendees.length / attendeesPerPage);

  const smsAttendees = useMemo(
    () =>
      programAttendees.map((a) => ({
        ...a,
        churches: churchName
          ? { name: churchName, is_external: Boolean(church?.is_external) }
          : null,
      })),
    [programAttendees, churchName, church?.is_external],
  );

  const smsFilteredAttendees = useMemo(
    () =>
      filteredAttendees.map((a) => ({
        ...a,
        churches: churchName
          ? { name: churchName, is_external: Boolean(church?.is_external) }
          : null,
      })),
    [filteredAttendees, churchName, church?.is_external],
  );

  // Paginated Inviters
  const filteredInviters = useMemo(() => {
    return inviters.filter((inv) =>
      inv.full_name.toLowerCase().includes(inviterSearchTerm.toLowerCase()) ||
      (inv.email || "").toLowerCase().includes(inviterSearchTerm.toLowerCase()) ||
      (inv.phone || "").includes(inviterSearchTerm)
    );
  }, [inviters, inviterSearchTerm]);

  const paginatedInviters = useMemo(() => {
    const start = (inviterPage - 1) * invitersPerPage;
    return filteredInviters.slice(start, start + invitersPerPage);
  }, [filteredInviters, inviterPage]);

  const inviterTotalPages = Math.ceil(filteredInviters.length / invitersPerPage);

  const handleAssignChurch = async () => {
    if (!userId || !selectedChurchId) return;
    setAssigningChurch(true);
    try {
      const saved = await assignOwnChurch(selectedChurchId);

      setChurchId(saved.church_id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["church", saved.church_id] }),
        queryClient.invalidateQueries({ queryKey: ["attendees", saved.church_id] }),
        queryClient.invalidateQueries({ queryKey: ["inviters", saved.church_id] }),
      ]);
      toast.success("Church linked successfully. Dashboard is now active.");
    } catch (error: any) {
      toast.error(error.message || "Failed to link church");
    } finally {
      setAssigningChurch(false);
    }
  };

  const invalidateConfirmationQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["attendees", churchId] }),
      queryClient.invalidateQueries({ queryKey: ["inviters", churchId] }),
      queryClient.invalidateQueries({ queryKey: ["church", churchId] }),
    ]);
  };

  const handleConfirm = async (attendeeId: string, currentStatus: boolean) => {
    const nextConfirmed = !currentStatus;
    const { error } = await supabase
      .from("members")
      .update({ confirmed: nextConfirmed })
      .eq("id", attendeeId);
    if (error) {
      toast.error("Failed to update status.");
      return;
    }

    toast.success(nextConfirmed ? "Attendee confirmed!" : "Attendee unconfirmed.");
    await invalidateConfirmationQueries();
  };

  const handleBatchConfirmStatus = async (ids: string[], nextConfirmed: boolean) => {
    if (!churchId || ids.length === 0) return;
    setConfirmingSelected(true);
    try {
      for (const idChunk of chunkArray(ids, 100)) {
        const { error } = await supabase
          .from("members")
          .update({ confirmed: nextConfirmed })
          .eq("church_id", churchId)
          .in("id", idChunk);

        if (error) {
          toast.error(
            nextConfirmed
              ? "Failed to confirm selected attendees."
              : "Failed to unconfirm selected attendees."
          );
          return;
        }
      }

      toast.success(
        `${ids.length} attendee${ids.length === 1 ? "" : "s"} ${
          nextConfirmed ? "confirmed!" : "unconfirmed."
        }`
      );
      setSelectedInviterAttendeeIds((prev) => prev.filter((id) => !ids.includes(id)));
      setSelectedAttendeeIds((prev) => prev.filter((id) => !ids.includes(id)));
      await invalidateConfirmationQueries();
    } finally {
      setConfirmingSelected(false);
    }
  };

  const handleConfirmAllPending = async () => {
    const pendingIds = filterIdsToConfirm(programAttendees);
    if (!churchId || pendingIds.length === 0) return;
    await handleBatchConfirmStatus(pendingIds, true);
  };

  const handleUnconfirmAllConfirmed = async () => {
    const confirmedIds = filterIdsToUnconfirm(programAttendees);
    if (!churchId || confirmedIds.length === 0) return;
    await handleBatchConfirmStatus(confirmedIds, false);
  };

  const handleDeleteInviter = async (inviterId: string) => {
    const shouldDelete = window.confirm("Delete this inviter? This action cannot be undone.");
    if (!shouldDelete) return;

    const { error } = await supabase.from("inviters").delete().eq("id", inviterId);

    if (error) {
      toast.error(error.message || "Failed to delete inviter.");
      return;
    }

    toast.success("Inviter deleted successfully.");
    queryClient.invalidateQueries({ queryKey: ["inviters", churchId] });
  };

  const handleDeleteAttendee = async (attendeeId: string) => {
    const shouldDelete = window.confirm("Delete this attendee? This action cannot be undone.");
    if (!shouldDelete) return;

    const { error } = await supabase.from("members").delete().eq("id", attendeeId);

    if (error) {
      toast.error(error.message || "Failed to delete attendee.");
      return;
    }

    toast.success("Attendee record removed.");
    queryClient.invalidateQueries({ queryKey: ["attendees", churchId] });
    queryClient.invalidateQueries({ queryKey: ["inviters", churchId] });
  };

  const handleSaveAttendee = async () => {
    if (!editingAttendee) return;

    const { error } = await supabase.from("members").update({
      full_name: editingAttendee.full_name,
      phone: editingAttendee.phone,
      email: editingAttendee.email,
      occupation: editingAttendee.occupation,
      location: editingAttendee.location,
      date_of_birth: editingAttendee.date_of_birth || null,
      inviter_id: editingAttendee.inviter_id === "none" ? null : editingAttendee.inviter_id,
    }).eq("id", editingAttendee.id);

    if (error) {
      toast.error("Failed to save changes.");
      return;
    }

    toast.success("Attendee details updated!");
    setEditingAttendee(null);
    queryClient.invalidateQueries({ queryKey: ["attendees", churchId] });
  };

  const duplicateGroups = useMemo(
    () => findDuplicateAttendees(programAttendees),
    [programAttendees]
  );

  const handleDeleteDuplicates = async (duplicateIds: string[]) => {
    if (!churchId || duplicateIds.length === 0) return;
    setDeletingDuplicates(true);
    try {
      for (const idChunk of chunkArray(duplicateIds, 100)) {
        const { error } = await supabase
          .from("members")
          .delete()
          .eq("church_id", churchId)
          .in("id", idChunk);

        if (error) {
          toast.error(error.message || "Failed to delete duplicate attendees.");
          return;
        }
      }

      toast.success(`Removed ${duplicateIds.length} duplicate attendee${duplicateIds.length === 1 ? "" : "s"} from the database.`);
      setDuplicateDialogOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["attendees", churchId] }),
        queryClient.invalidateQueries({ queryKey: ["inviters", churchId] }),
      ]);
    } finally {
      setDeletingDuplicates(false);
    }
  };

  const handleCreateAttendee = async () => {
    if (!churchId || !newAttendee.full_name || !newAttendee.phone) {
      toast.error("Full Name and Phone number are required.");
      return;
    }

    if (hasDuplicateAttendeeContact(programAttendees, newAttendee.phone)) {
      toast.error("An attendee with this phone contact is already registered.");
      return;
    }

    const { data: insertedMember, error } = await supabase.from("members").insert({
      church_id: churchId,
      full_name: newAttendee.full_name,
      phone: newAttendee.phone,
      email: newAttendee.email || null,
      occupation: newAttendee.occupation || null,
      location: newAttendee.location || null,
      date_of_birth: newAttendee.date_of_birth || null,
      inviter_id: newAttendee.inviter_id === "none" ? null : newAttendee.inviter_id,
      program_id: dashboardProgramId === "all" ? (programs.find((p: any) => p.is_active)?.id || null) : dashboardProgramId,
      confirmed: true, // Auto-confirm when added manually by admin
    }).select("id").single();

    if (error) {
      toast.error("Failed to add attendee.");
      return;
    }

    if (insertedMember?.id) {
      const selectedChurchName =
        church?.name ||
        churches.find((c: any) => c.id === churchId)?.name ||
        "Registered Church";
      const inviterDisplayName =
        newAttendee.inviter_id === "none"
          ? "Self-Invite"
          : inviters.find((i: any) => i.id === newAttendee.inviter_id)?.full_name ||
            "Church Admin";

      void supabase.functions.invoke("send-inviter-email", {
        body: { memberId: insertedMember.id },
      });

      void dispatchVercelChurchAttendeeAlert({
        churchId,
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

    toast.success("Attendee registered successfully!");
    setIsAddingAttendee(false);
    setNewAttendee({ full_name: "", phone: "", email: "", occupation: "", location: "", date_of_birth: "", inviter_id: "none" });
    queryClient.invalidateQueries({ queryKey: ["attendees", churchId] });
  };

  const handleSaveInviter = async () => {
    if (!editingInviter) return;

    const { error } = await supabase.from("inviters").update({
      full_name: editingInviter.full_name,
      phone: editingInviter.phone,
      email: editingInviter.email,
    }).eq("id", editingInviter.id);

    if (error) {
      toast.error("Failed to save changes.");
      return;
    }

    toast.success("Inviter details updated!");
    setEditingInviter(null);
    queryClient.invalidateQueries({ queryKey: ["inviters", churchId] });
  };

  const handleCreateInviter = async () => {
    if (!churchId || !newInviter.full_name || !newInviter.phone || !newInviter.email) {
      toast.error("Name, Email, and Phone are required.");
      return;
    }

    const { error } = await supabase.from("inviters").insert({
      church_id: churchId,
      full_name: newInviter.full_name,
      phone: newInviter.phone,
      email: newInviter.email,
    });

    if (error) {
      toast.error("Failed to create inviter.");
      return;
    }

    toast.success("Inviter registered!");
    setIsAddingInviter(false);
    setNewInviter({ full_name: "", phone: "", email: "" });
    queryClient.invalidateQueries({ queryKey: ["inviters", churchId] });
  };

  const handleTogglePrivacyMode = async () => {
    if (!churchId || !church?.is_external) return;
    const nextMode = normalizePrivacyMode(church.privacy_mode) === "masked" ? "open" : "masked";
    setUpdatingPrivacy(true);
    try {
      const { error } = await (supabase as any).rpc("set_church_privacy_mode", {
        p_church_id: churchId,
        p_privacy_mode: nextMode,
      });
      if (error) throw error;
      toast.success(
        nextMode === "open"
          ? "Roster switched to Open for call-center follow-up."
          : "Roster switched to Masked mode."
      );
      queryClient.invalidateQueries({ queryKey: ["church", churchId] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to update privacy mode.");
    } finally {
      setUpdatingPrivacy(false);
    }
  };

  const exportCSV = (data: Record<string, any>[], filename: string) => {
    if (!data.length) {
      toast.error("No data available to export.");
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

    toast.success(`${filename}.csv exported successfully!`);
  };

  const exportAttendeeCSV = (list: any[], filename: string) => {
    if (!list.length) {
      toast.error("No attendee data available to export.");
      return;
    }
    const enriched = list.map((m) => ({
      ...m,
      churches: church
        ? {
            id: church.id,
            name: church.name,
            is_external: church.is_external,
            privacy_mode: church.privacy_mode,
          }
        : null,
    }));
    exportCSV(prepareAttendeeExportRows(enriched), filename);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/admin");
  };

  const navItems = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "inviters", label: "Manage Inviters", icon: UserCheck },
    { id: "attendees", label: "Manage Attendees", icon: Users },
    { id: "export", label: "Data Export", icon: Download },
  ];

  const ActiveTabIcon = navItems.find((item) => item.id === activeTab)?.icon ?? LayoutDashboard;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4 selection:bg-gold/30 selection:text-gold">
        <Card className="w-full max-w-md border-gold/30 bg-card/80 backdrop-blur-xl shadow-2xl rounded-3xl p-8 text-center space-y-4">
          <WorshipLoader size="lg" className="mx-auto" srLabel="Loading Dashboard" />
          <h2 className="font-display text-2xl font-bold text-foreground">Loading Dashboard</h2>
          <p className="text-sm text-muted-foreground font-body">Verifying your church administration credentials...</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex selection:bg-gold/30 selection:text-gold text-foreground">
      {/* First-login Church Assignment Pop-up */}
      <Dialog open={!churchId} onOpenChange={() => {}}>
        <DialogContent
          className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-lg [&>button]:hidden"
          onPointerDownOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <DialogHeader className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-gold/10 border border-gold/30 flex items-center justify-center mx-auto text-gold mb-1">
              <Building2 className="w-8 h-8" />
            </div>
            <DialogTitle className="font-display text-2xl font-bold text-foreground text-center">
              Assign Your Church
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground font-body text-center leading-relaxed">
              Your church admin account is active, but no church is linked yet. Select your church below to unlock your dashboard and view attendees registered under your church.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label className="text-xs font-semibold text-zinc-300">Choose Your Church</Label>
            <Select value={selectedChurchId} onValueChange={setSelectedChurchId}>
              <SelectTrigger className="bg-zinc-900 border-border/60 h-11 text-foreground">
                <SelectValue placeholder="Select church from list" />
              </SelectTrigger>
              <SelectContent className="bg-zinc-950 border-gold/30 text-foreground">
                {churches.map((churchOption) => (
                  <SelectItem key={churchOption.id} value={churchOption.id}>
                    {churchOption.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter className="flex items-center gap-3 sm:justify-between pt-2">
            <Button variant="outline" onClick={handleLogout} className="border-border/60 rounded-2xl h-11">
              Logout
            </Button>
            <Button
              onClick={handleAssignChurch}
              disabled={!selectedChurchId || assigningChurch}
              className="flex-1 bg-gradient-gold text-navy font-bold h-11 rounded-2xl shadow-gold hover:shadow-gold/80"
            >
              {assigningChurch ? "Linking Church..." : "Link Church & Activate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Sidebar Navigation */}
      <aside className={`${sidebarOpen ? "w-64" : "w-0 overflow-hidden"} bg-zinc-950 border-r border-border/50 transition-all duration-300 flex flex-col relative lg:fixed lg:inset-y-0 left-0 z-40 shrink-0`}>
        <div className="p-6 border-b border-border/50 space-y-3">
          <img src={logo} alt="Korle Bu Stands in Worship" loading="lazy" decoding="async" className="w-36 drop-shadow" />
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gold/10 border border-gold/30 text-gold text-xs font-semibold">
            <Building2 className="w-3.5 h-3.5 shrink-0 text-gold" />
            <span className="truncate">{churchName || "Church Admin"}</span>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setSelectedInviter(null);
                  if (window.innerWidth < 1024) setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-2xl font-body text-sm font-semibold transition-all duration-200 ${
                  isActive
                    ? "bg-gradient-gold text-navy shadow-gold font-bold"
                    : "text-muted-foreground hover:text-foreground hover:bg-zinc-900/80"
                }`}
              >
                <item.icon className={`h-4 w-4 ${isActive ? "text-navy" : "text-gold"}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border/50">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl font-body text-sm text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors font-semibold"
          >
            <LogOut className="h-4 w-4" /> Logout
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
              <div className="flex items-center gap-2">
                <h1 className="font-display font-bold text-xl capitalize text-foreground flex items-center gap-2">
                  <ActiveTabIcon className="w-5 h-5 text-gold" />
                  {activeTab.replace("-", " ")}
                </h1>
                {church?.is_external && (
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className={
                        normalizePrivacyMode(church.privacy_mode) === "open"
                          ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10 text-xs font-semibold"
                          : "border-amber-500/40 text-amber-300 bg-amber-500/10 text-xs font-semibold"
                      }
                    >
                      External · {normalizePrivacyMode(church.privacy_mode) === "open" ? "Open (Call-Center)" : "Masked"}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={updatingPrivacy}
                      onClick={handleTogglePrivacyMode}
                      className="h-7 px-2.5 rounded-lg border-border/60 text-[11px] gap-1"
                    >
                      {normalizePrivacyMode(church.privacy_mode) === "masked" ? (
                        <>
                          <LockOpen className="w-3 h-3 text-emerald-400" /> Switch to Open
                        </>
                      ) : (
                        <>
                          <Lock className="w-3 h-3 text-amber-400" /> Switch to Masked
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </div>
              <p className="text-xs text-muted-foreground font-body">Management dashboard for {churchName}</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {programs.length > 0 && (
              <Select value={dashboardProgramId} onValueChange={setDashboardProgramId}>
                <SelectTrigger className="w-[160px] sm:w-[200px] bg-card border-gold/30 rounded-xl text-xs text-foreground">
                  <SelectValue placeholder="Select Program" />
                </SelectTrigger>
                <SelectContent className="bg-zinc-950 border-gold/30 text-foreground">
                  <SelectItem value="all">Global DB (All Programs)</SelectItem>
                  {programs.map((p: any) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <NotificationsMenu logs={auditLogs} isLoading={!auditLogs.length && authLoading} />
          </div>
        </header>

        {/* Tab Content */}
        <div className="p-6 md:p-8 max-w-7xl w-full mx-auto space-y-8 flex-1">
          {/* TAB 1: OVERVIEW */}
          {activeTab === "overview" && (
            <div className="space-y-8 animate-fade-up">
              {/* Metrics Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {[
                  { label: "Total Attendees", value: programAttendees.length, icon: Users, sub: "Registered under church" },
                  { label: "Total Inviters", value: inviters.length, icon: UserCheck, sub: "Active soul winners" },
                  { label: "Today's Registrations", value: todayRegs, icon: Clock, sub: "New entries today" },
                  { label: "Pending Confirmations", value: pendingCount, icon: CheckCircle2, sub: "Awaiting verification" },
                ].map((stat) => (
                  <Card key={stat.label} className="bg-card/80 backdrop-blur-xl border-border/60 hover:border-gold/40 hover:shadow-gold/10 transition-all rounded-3xl p-6 group">
                    <CardContent className="p-0 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground font-body uppercase font-bold tracking-wider">{stat.label}</span>
                        <div className="w-10 h-10 rounded-2xl bg-gold/10 border border-gold/20 flex items-center justify-center text-gold group-hover:scale-110 transition-transform">
                          <stat.icon className="h-5 w-5" />
                        </div>
                      </div>
                      <p className="text-3xl md:text-4xl font-display font-bold text-foreground">{stat.value}</p>
                      <p className="text-xs text-muted-foreground font-body">{stat.sub}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Progress & Target Section */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <Card className="lg:col-span-7 bg-card/80 backdrop-blur-xl border-gold/30 rounded-3xl overflow-hidden shadow-xl">
                  <CardHeader className="bg-gradient-gold p-6">
                    <CardTitle className="font-display text-xl flex items-center gap-2.5 text-navy font-bold">
                      <Target className="h-6 w-6" /> Church Mobilization Target
                    </CardTitle>
                    <CardDescription className="text-navy/80 font-body text-xs">
                      Tracking verified attendance toward our goal of {target} members
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="p-8 space-y-6">
                    <div className="flex items-end justify-between font-body">
                      <div>
                        <div className="text-4xl md:text-5xl font-display font-bold text-foreground">
                          {confirmedCount} <span className="text-lg text-muted-foreground font-normal">/ {target}</span>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1">Confirmed Attendees</p>
                      </div>
                      <div className="text-right">
                        <div className={`text-4xl font-display font-bold ${progress >= 100 ? "text-emerald-400" : progress >= 50 ? "text-gold" : "text-amber-400"}`}>
                          {progress}%
                        </div>
                        <p className="text-xs text-muted-foreground font-medium mt-1">
                          {progress >= 100 ? "🎉 Target Surpassed!" : progress >= 50 ? "Over 50% Goal Reached!" : "Mobilization Ongoing"}
                        </p>
                      </div>
                    </div>

                    <Progress value={Math.min(progress, 100)} className="h-4 bg-zinc-900 [&>div]:bg-gradient-gold rounded-full" />

                    <div className="flex justify-between text-xs text-muted-foreground font-body font-semibold border-t border-border/40 pt-4">
                      <span>0 Start</span>
                      <span>{Math.round(target / 2)} Midpoint</span>
                      <span>{target} Target Goal</span>
                    </div>
                  </CardContent>
                </Card>

                {/* Top Inviters Leaderboard */}
                <Card className="lg:col-span-5 bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl p-6 shadow-xl flex flex-col justify-between">
                  <CardHeader className="p-0 pb-4">
                    <CardTitle className="font-display text-lg flex items-center gap-2 text-foreground">
                      <Trophy className="h-5 w-5 text-gold" /> Top Soul Winners & Inviters
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 space-y-3 flex-1">
                    {inviterLeaderboard.map((inv, idx) => (
                      <div key={inv.name} className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-zinc-900/80 border border-border/40">
                        <span className={`w-8 h-8 rounded-xl flex items-center justify-center font-display font-bold text-xs ${
                          idx === 0 ? "bg-gradient-gold text-navy shadow-gold" :
                          idx === 1 ? "bg-gold/20 text-gold border border-gold/30" :
                          "bg-zinc-800 text-muted-foreground"
                        }`}>
                          {idx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm truncate text-foreground">{inv.name}</p>
                          <p className="text-xs text-muted-foreground">{inv.invites} total invites</p>
                        </div>
                        <Badge variant="outline" className="border-emerald-500/30 text-emerald-400 bg-emerald-500/10 text-xs">
                          {inv.confirmed} confirmed
                        </Badge>
                      </div>
                    ))}

                    {inviterLeaderboard.length === 0 && (
                      <div className="text-center py-8 text-muted-foreground text-sm font-body">
                        No active inviter stats yet.
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* TAB 2: INVITERS */}
          {activeTab === "inviters" && !selectedInviter && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="relative w-full md:w-80">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Search inviters..."
                    value={inviterSearchTerm}
                    onChange={(e) => { setInviterSearchTerm(e.target.value); setInviterPage(1); }}
                    className="pl-10 bg-zinc-900 border-border/60 rounded-2xl h-11 text-sm"
                  />
                </div>

                <div className="flex items-center gap-3">
                  <Button onClick={() => setIsAddingInviter(true)} className="bg-gradient-gold text-navy font-bold rounded-2xl gap-2 shadow-gold hover:shadow-gold/80 h-11 px-5">
                    <PlusCircle className="h-4 w-4" /> Add Inviter
                  </Button>
                  <Button variant="outline" onClick={() => exportCSV(enrichInvitersWithLiveCounts(inviters as any, liveInviterCounts) as any, "inviters")} className="border-border/60 rounded-2xl gap-2 h-11">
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
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Email</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Phone</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Invites</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Confirmed</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedInviters.map((inv) => {
                        const liveCounts = liveInviterCounts.get(inv.id);
                        return (
                        <TableRow
                          key={inv.id}
                          onClick={() => {
                            setSelectedInviter(inv);
                            setSelectedInviterAttendeeIds([]);
                            setInviterAttendeeSearch("");
                          }}
                          className="hover:bg-zinc-900/50 border-b border-border/40 cursor-pointer transition-colors"
                        >
                          <TableCell className="font-semibold text-foreground text-sm">
                            <span className="inline-flex items-center gap-1.5 hover:text-gold transition-colors">
                              {inv.full_name}
                              <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                            </span>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm">{inv.email || "—"}</TableCell>
                          <TableCell className="text-sm text-foreground">{inv.phone || "—"}</TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className="border-gold/40 text-gold bg-gold/5">
                              {liveCounts?.total ?? inv.invite_count ?? 0}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 bg-emerald-500/10">
                              {liveCounts?.confirmed ?? inv.confirmed_count ?? 0}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-center gap-1">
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

                {/* Inviter Pagination Controls */}
                {inviterTotalPages > 1 && (
                  <div className="p-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Showing Page <strong>{inviterPage}</strong> of <strong>{inviterTotalPages}</strong> ({filteredInviters.length} total)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={inviterPage === 1}
                        onClick={() => setInviterPage(p => Math.max(1, p - 1))}
                        className="rounded-xl border-border/60"
                      >
                        <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={inviterPage >= inviterTotalPages}
                        onClick={() => setInviterPage(p => Math.min(inviterTotalPages, p + 1))}
                        className="rounded-xl border-border/60"
                      >
                        Next <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 2B: SELECTED INVITER'S ATTENDEES */}
          {activeTab === "inviters" && selectedInviter && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSelectedInviter(null);
                      setSelectedInviterAttendeeIds([]);
                      setInviterAttendeeSearch("");
                    }}
                    className="px-0 text-gold hover:text-gold/80 hover:bg-transparent gap-1.5 text-xs font-semibold"
                  >
                    <ArrowLeft className="h-4 w-4" /> Back to Manage Inviters
                  </Button>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-display text-2xl font-bold text-foreground">{selectedInviter.full_name}'s Attendees</h2>
                    <Badge variant="outline" className="border-gold/40 text-gold bg-gold/5">
                      {inviterAttendees.length} Invited
                    </Badge>
                    <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 bg-emerald-500/10">
                      {inviterAttendees.filter((m) => m.confirmed).length} Confirmed
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground font-body">
                    {[selectedInviter.email, selectedInviter.phone].filter(Boolean).join(" · ") || "No contact details on file"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const { confirmableIds, unconfirmableIds } = partitionAttendeeIdsByConfirmation(
                      inviterAttendees,
                      selectedInviterAttendeeIds
                    );
                    const allUnconfirmedIds = filterIdsToConfirm(inviterAttendees);
                    const allConfirmedIds = filterIdsToUnconfirm(inviterAttendees);
                    return (
                      <>
                        {confirmableIds.length > 0 && (
                          <Button
                            size="sm"
                            disabled={confirmingSelected}
                            onClick={() => handleBatchConfirmStatus(confirmableIds, true)}
                            className="bg-gradient-gold text-navy font-bold rounded-xl gap-1.5 text-xs shadow-gold"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {confirmingSelected
                              ? "Updating..."
                              : `Confirm Selected (${confirmableIds.length})`}
                          </Button>
                        )}
                        {unconfirmableIds.length > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={confirmingSelected}
                            onClick={() => handleBatchConfirmStatus(unconfirmableIds, false)}
                            className="rounded-xl gap-1.5 text-xs border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                          >
                            <XCircle className="h-4 w-4" />
                            {confirmingSelected
                              ? "Updating..."
                              : `Unconfirm Selected (${unconfirmableIds.length})`}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={confirmingSelected || allUnconfirmedIds.length === 0}
                          onClick={() => handleBatchConfirmStatus(allUnconfirmedIds, true)}
                          className="rounded-xl text-xs"
                        >
                          Confirm All Unconfirmed
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={confirmingSelected || allConfirmedIds.length === 0}
                          onClick={() => handleBatchConfirmStatus(allConfirmedIds, false)}
                          className="rounded-xl text-xs border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                        >
                          Unconfirm All Confirmed
                        </Button>
                      </>
                    );
                  })()}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      exportAttendeeCSV(
                        inviterAttendees,
                        `${selectedInviter.full_name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-attendees`
                      )
                    }
                    className="rounded-xl gap-1.5 text-xs"
                  >
                    <Download className="h-4 w-4" /> Export CSV
                  </Button>
                </div>
              </div>

              <div className="relative w-full md:w-80">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search this inviter's attendees..."
                  value={inviterAttendeeSearch}
                  onChange={(e) => setInviterAttendeeSearch(e.target.value)}
                  className="pl-10 bg-zinc-900 border-border/60 rounded-2xl h-11 text-sm"
                />
              </div>

              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                      <TableRow>
                        <TableHead className="w-10 text-center">
                          <Checkbox
                            aria-label="Select all attendees"
                            checked={
                              inviterAttendees.length > 0 &&
                              inviterAttendees.every((m) => selectedInviterAttendeeIds.includes(m.id))
                            }
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setSelectedInviterAttendeeIds(inviterAttendees.map((m) => m.id));
                              } else {
                                setSelectedInviterAttendeeIds([]);
                              }
                            }}
                          />
                        </TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Attendee Name</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Phone</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Email</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Date</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Status</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {inviterAttendees.map((m) => (
                        <TableRow key={m.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                          <TableCell className="text-center">
                            <Checkbox
                              aria-label={`Select ${m.full_name}`}
                              checked={selectedInviterAttendeeIds.includes(m.id)}
                              onCheckedChange={(checked) => {
                                setSelectedInviterAttendeeIds((prev) =>
                                  checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                                );
                              }}
                            />
                          </TableCell>
                          <TableCell className="font-semibold text-foreground text-sm">{m.full_name}</TableCell>
                          <TableCell className="text-sm text-foreground font-mono">{m.phone || "—"}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{m.email || "—"}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{m.created_at.split("T")[0]}</TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className={m.confirmed ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10" : "border-amber-500/40 text-amber-400 bg-amber-500/10"}>
                              {m.confirmed ? "Confirmed" : "Unconfirmed"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center">
                            <Button
                              size="sm"
                              variant={m.confirmed ? "outline" : "default"}
                              aria-label={m.confirmed ? `Unconfirm ${m.full_name}` : `Confirm ${m.full_name}`}
                              onClick={() => handleConfirm(m.id, m.confirmed)}
                              className={
                                !m.confirmed
                                  ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs px-3"
                                  : "rounded-xl text-xs border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                              }
                            >
                              {m.confirmed ? "Unconfirm" : "Confirm"}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}

                      {inviterAttendees.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                            No attendees found for this inviter.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 3: ATTENDEES */}
          {activeTab === "attendees" && (
            <div className="space-y-6 animate-fade-up">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="relative w-full md:w-80">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Search attendee name or inviter..."
                    value={searchTerm}
                    onChange={(e) => { setSearchTerm(e.target.value); setAttendeePage(1); }}
                    className="pl-10 bg-zinc-900 border-border/60 rounded-2xl h-11 text-sm"
                  />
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
                    {selectedAttendeeIds.length > 0
                      ? `SMS Broadcast (${selectedAttendeeIds.length})`
                      : "SMS Broadcast"}
                  </Button>
                  {selectedAttendeeIds.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const targets = smsAttendees.filter((a) => selectedAttendeeIds.includes(a.id));
                        if (targets.length === 0) return;
                        setMigrateTargets(targets);
                        setMigrateOnlineOpen(true);
                      }}
                      className="rounded-xl gap-1.5 text-xs h-10 border-sky-500/40 text-sky-300 hover:bg-sky-500/10 hover:text-sky-200 font-semibold"
                    >
                      <ArrowRightCircle className="h-4 w-4" />
                      Migrate to Online ({selectedAttendeeIds.length})
                    </Button>
                  )}
                  {(() => {
                    const { confirmableIds, unconfirmableIds } = partitionAttendeeIdsByConfirmation(
                      programAttendees,
                      selectedAttendeeIds
                    );
                    return (
                      <>
                        {confirmableIds.length > 0 && (
                          <Button
                            size="sm"
                            disabled={confirmingSelected}
                            onClick={() => handleBatchConfirmStatus(confirmableIds, true)}
                            className="bg-gradient-gold text-navy font-bold rounded-xl gap-1.5 text-xs h-10 shadow-gold"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {confirmingSelected
                              ? "Updating..."
                              : `Confirm Selected (${confirmableIds.length})`}
                          </Button>
                        )}
                        {unconfirmableIds.length > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={confirmingSelected}
                            onClick={() => handleBatchConfirmStatus(unconfirmableIds, false)}
                            className="rounded-xl gap-1.5 text-xs h-10 border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                          >
                            <XCircle className="h-4 w-4" />
                            {confirmingSelected
                              ? "Updating..."
                              : `Unconfirm Selected (${unconfirmableIds.length})`}
                          </Button>
                        )}
                      </>
                    );
                  })()}
                  <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v as AttendeeFilter); setAttendeePage(1); }}>
                    <SelectTrigger aria-label="Filter by confirmation status" className="w-[155px] bg-zinc-900 border-border/60 rounded-xl h-10 text-xs text-foreground">
                      <SelectValue placeholder="Status Filter" />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30 text-foreground">
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="confirmed">Confirmed</SelectItem>
                      <SelectItem value="unconfirmed">Unconfirmed</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={inviterFilter} onValueChange={(v) => { setInviterFilter(v); setAttendeePage(1); }}>
                    <SelectTrigger aria-label="Filter by inviter" className="w-[180px] bg-zinc-900 border-border/60 rounded-xl h-10 text-xs text-foreground">
                      <SelectValue placeholder="Filter by Inviter" />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-950 border-gold/30 text-foreground">
                      <SelectItem value="all">All Inviters</SelectItem>
                      <SelectItem value="self">Self-Invite</SelectItem>
                      {inviters.map((inv) => (
                        <SelectItem key={inv.id} value={inv.id}>{inv.full_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleConfirmAllPending}
                    disabled={pendingCount === 0 || confirmingSelected}
                    className="rounded-xl text-xs h-10"
                  >
                    Confirm All Pending
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleUnconfirmAllConfirmed}
                    disabled={confirmedCount === 0 || confirmingSelected}
                    className="rounded-xl text-xs h-10 border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                  >
                    Unconfirm All Confirmed
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDuplicateDialogOpen(true)}
                    className="rounded-xl gap-1.5 text-xs h-10 border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                    Remove Duplicates
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => exportAttendeeCSV(filteredAttendees, "attendees-follow-up")} className="rounded-xl gap-1.5 text-xs h-10">
                    <Download className="h-4 w-4" /> CSV
                  </Button>
                </div>
              </div>

              {/* Selection Bar for Batch & SMS Dispatch */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-900/70 border border-border/50 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
                    Selection:
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const pageIds = paginatedAttendees.map((m) => m.id);
                      setSelectedAttendeeIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                    }}
                    disabled={paginatedAttendees.length === 0}
                    className="h-7 rounded-lg text-[11px] border-border/60"
                  >
                    Select Page ({paginatedAttendees.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const filteredIds = filteredAttendees.map((m) => m.id);
                      setSelectedAttendeeIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
                    }}
                    disabled={filteredAttendees.length === 0}
                    className="h-7 rounded-lg text-[11px] border-border/60"
                  >
                    Select All Filtered ({filteredAttendees.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setSelectedAttendeeIds((prev) =>
                        invertAttendeeSelection(
                          filteredAttendees.map((m) => m.id),
                          prev,
                        ),
                      )
                    }
                    disabled={filteredAttendees.length === 0}
                    className="h-7 rounded-lg text-[11px] border-border/60"
                  >
                    Invert Selection
                  </Button>
                  {selectedAttendeeIds.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedAttendeeIds([])}
                      className="h-7 rounded-lg text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Clear ({selectedAttendeeIds.length})
                    </Button>
                  )}
                </div>
              </div>

              <Card className="bg-card/80 backdrop-blur-xl border-border/60 rounded-3xl shadow-2xl overflow-hidden">
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-zinc-900/90 border-b border-border/60">
                      <TableRow>
                        <TableHead className="w-10 text-center">
                          <Checkbox
                            aria-label="Select all attendees on page"
                            checked={
                              paginatedAttendees.length > 0 &&
                              paginatedAttendees.every((m) => selectedAttendeeIds.includes(m.id))
                            }
                            onCheckedChange={(checked) => {
                              const pageIds = paginatedAttendees.map((m) => m.id);
                              if (checked) {
                                setSelectedAttendeeIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                              } else {
                                setSelectedAttendeeIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                              }
                            }}
                          />
                        </TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Attendee Name</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Phone</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Invited By</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Date</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Status</TableHead>
                        <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedAttendees.map((m) => (
                        <TableRow key={m.id} className="hover:bg-zinc-900/50 border-b border-border/40">
                          <TableCell className="text-center">
                            <Checkbox
                              aria-label={`Select ${m.full_name}`}
                              checked={selectedAttendeeIds.includes(m.id)}
                              onCheckedChange={(checked) => {
                                setSelectedAttendeeIds((prev) =>
                                  checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                                );
                              }}
                            />
                          </TableCell>
                          <TableCell className="font-semibold text-foreground text-sm">{m.full_name}</TableCell>
                          <TableCell className="text-sm text-foreground font-mono">{m.phone || "—"}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatInvitedByLabel((m.inviters as any)?.full_name)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{m.created_at.split("T")[0]}</TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className={m.confirmed ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10" : "border-amber-500/40 text-amber-400 bg-amber-500/10"}>
                              {m.confirmed ? "Confirmed" : "Pending"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <Button size="sm" variant="ghost" aria-label={`Edit ${m.full_name}`} onClick={() => setEditingAttendee({ ...m, inviter_id: m.inviter_id || "none" })} className="hover:text-gold rounded-lg">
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
                                  const candidate = smsAttendees.find((a) => a.id === m.id) || {
                                    ...m,
                                    churches: churchName
                                      ? { name: churchName, is_external: Boolean(church?.is_external) }
                                      : null,
                                  };
                                  setMigrateTargets([candidate]);
                                  setMigrateOnlineOpen(true);
                                }}
                                className="text-sky-400 hover:text-sky-300 hover:bg-sky-500/10 rounded-lg"
                              >
                                <Globe className="h-4 w-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant={m.confirmed ? "outline" : "default"}
                                aria-label={m.confirmed ? `Unconfirm ${m.full_name}` : `Confirm ${m.full_name}`}
                                onClick={() => handleConfirm(m.id, m.confirmed)}
                                className={
                                  !m.confirmed
                                    ? "bg-gradient-gold text-navy font-bold rounded-xl text-xs px-3"
                                    : "rounded-xl text-xs border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                                }
                              >
                                {m.confirmed ? "Unconfirm" : "Confirm"}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}

                      {filteredAttendees.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                            No attendee records match your query.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>

                {/* Attendee Pagination Controls */}
                {attendeeTotalPages > 1 && (
                  <div className="p-4 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Page <strong>{attendeePage}</strong> of <strong>{attendeeTotalPages}</strong> ({filteredAttendees.length} records)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={attendeePage === 1}
                        onClick={() => setAttendeePage(p => Math.max(1, p - 1))}
                        className="rounded-xl border-border/60"
                      >
                        <ChevronLeft className="w-4 h-4 mr-1" /> Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={attendeePage >= attendeeTotalPages}
                        onClick={() => setAttendeePage(p => Math.min(attendeeTotalPages, p + 1))}
                        className="rounded-xl border-border/60"
                      >
                        Next <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 4: EXPORT */}
          {activeTab === "export" && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-fade-up">
              {[
                { label: "Export All Attendees", desc: "Download full database of registered attendees for your church", onClick: () => exportAttendeeCSV(programAttendees, "attendees-follow-up") },
                { label: "Export Pending Only", desc: "Download records awaiting verification and follow-up", onClick: () => exportAttendeeCSV(programAttendees.filter(m => !m.confirmed), "pending-attendees-follow-up") },
                { label: "Export Inviter Roster", desc: "Download all inviter profiles and mobilization stats", onClick: () => exportCSV(enrichInvitersWithLiveCounts(inviters as any, liveInviterCounts) as any, "inviters") },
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

      {/* DIALOG 1: Edit Attendee */}
      <Dialog open={!!editingAttendee} onOpenChange={open => !open && setEditingAttendee(null)}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Edit Attendee Details</DialogTitle>
          </DialogHeader>
          {editingAttendee && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5"><Label className="text-xs">Full Name</Label><Input value={editingAttendee.full_name} onChange={e => setEditingAttendee((p: any) => ({ ...p, full_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Phone</Label><Input value={editingAttendee.phone} onChange={e => setEditingAttendee((p: any) => ({ ...p, phone: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Email</Label><Input value={editingAttendee.email || ""} onChange={e => setEditingAttendee((p: any) => ({ ...p, email: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Occupation</Label><Input value={editingAttendee.occupation || ""} onChange={e => setEditingAttendee((p: any) => ({ ...p, occupation: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Location</Label><Input value={editingAttendee.location || ""} onChange={e => setEditingAttendee((p: any) => ({ ...p, location: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Date of Birth</Label><Input type="date" value={editingAttendee.date_of_birth || ""} onChange={e => setEditingAttendee((p: any) => ({ ...p, date_of_birth: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5">
                <Label className="text-xs">Invited By</Label>
                <Select value={editingAttendee.inviter_id} onValueChange={(val) => setEditingAttendee((p: any) => ({ ...p, inviter_id: val }))}>
                  <SelectTrigger className="bg-zinc-900 border-border/60"><SelectValue placeholder="Select inviter" /></SelectTrigger>
                  <SelectContent className="bg-zinc-950 border-gold/30">
                    <SelectItem value="none">Self-Invite</SelectItem>
                    {inviters.map(inv => (
                      <SelectItem key={inv.id} value={inv.id}>{inv.full_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingAttendee(null)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleSaveAttendee} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 2: Edit Inviter */}
      <Dialog open={!!editingInviter} onOpenChange={open => !open && setEditingInviter(null)}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Edit Inviter Details</DialogTitle>
          </DialogHeader>
          {editingInviter && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5"><Label className="text-xs">Full Name</Label><Input value={editingInviter.full_name} onChange={e => setEditingInviter((p: any) => ({ ...p, full_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Phone</Label><Input value={editingInviter.phone} onChange={e => setEditingInviter((p: any) => ({ ...p, phone: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
              <div className="space-y-1.5"><Label className="text-xs">Email</Label><Input value={editingInviter.email} onChange={e => setEditingInviter((p: any) => ({ ...p, email: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingInviter(null)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleSaveInviter} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 3: Add Attendee */}
      <Dialog open={isAddingAttendee} onOpenChange={setIsAddingAttendee}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Add New Attendee</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Register an attendee directly under your church profile</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5"><Label className="text-xs">Full Name *</Label><Input value={newAttendee.full_name} onChange={e => setNewAttendee((p: any) => ({ ...p, full_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Phone *</Label><Input value={newAttendee.phone} onChange={e => setNewAttendee((p: any) => ({ ...p, phone: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Email</Label><Input value={newAttendee.email} onChange={e => setNewAttendee((p: any) => ({ ...p, email: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Occupation</Label><Input value={newAttendee.occupation} onChange={e => setNewAttendee((p: any) => ({ ...p, occupation: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Location</Label><Input value={newAttendee.location} onChange={e => setNewAttendee((p: any) => ({ ...p, location: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Date of Birth</Label><Input type="date" value={newAttendee.date_of_birth} onChange={e => setNewAttendee((p: any) => ({ ...p, date_of_birth: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5">
              <Label className="text-xs">Invited By</Label>
              <Select value={newAttendee.inviter_id} onValueChange={(val) => setNewAttendee((p: any) => ({ ...p, inviter_id: val }))}>
                <SelectTrigger className="bg-zinc-900 border-border/60"><SelectValue placeholder="Select inviter" /></SelectTrigger>
                <SelectContent className="bg-zinc-950 border-gold/30">
                  <SelectItem value="none">Self-Invite</SelectItem>
                  {inviters.map(inv => (
                    <SelectItem key={inv.id} value={inv.id}>{inv.full_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddingAttendee(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreateAttendee} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Add Attendee</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 4: Add Inviter */}
      <Dialog open={isAddingInviter} onOpenChange={setIsAddingInviter}>
        <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">Add New Inviter</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Register an inviter to track their member invitations</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5"><Label className="text-xs">Full Name *</Label><Input value={newInviter.full_name} onChange={e => setNewInviter((p: any) => ({ ...p, full_name: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Phone *</Label><Input value={newInviter.phone} onChange={e => setNewInviter((p: any) => ({ ...p, phone: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
            <div className="space-y-1.5"><Label className="text-xs">Email *</Label><Input value={newInviter.email} onChange={e => setNewInviter((p: any) => ({ ...p, email: e.target.value }))} className="bg-zinc-900 border-border/60" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddingInviter(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreateInviter} className="bg-gradient-gold text-navy font-bold rounded-xl shadow-gold">Add Inviter</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* DIALOG 5: Duplicate Attendees */}
      <DuplicateAttendeesDialog
        open={duplicateDialogOpen}
        onOpenChange={setDuplicateDialogOpen}
        groups={duplicateGroups}
        deleting={deletingDuplicates}
        onDeleteDuplicates={handleDeleteDuplicates}
      />

      {/* DIALOG 6: Automated BMS SMS Broadcast */}
      <SmsBroadcastDialog
        open={isSmsBroadcastOpen}
        onOpenChange={setIsSmsBroadcastOpen}
        scope="church_admin"
        attendees={smsAttendees}
        filteredAttendees={smsFilteredAttendees}
        selectedAttendeeIds={selectedAttendeeIds}
        selectedChurchId={churchId}
        selectedChurchName={churchName || null}
        defaultStreamUrl={(liveStreamSettings as any)?.stream_url || (liveStreamSettings as any)?.url || ""}
      />

      {/* DIALOG 7: Migrate Attendee(s) to Online List + Send KSW2026 Access Code SMS */}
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
            queryClient.invalidateQueries({ queryKey: ["attendees", churchId] }),
            queryClient.invalidateQueries({ queryKey: ["church", churchId] }),
            queryClient.invalidateQueries({ queryKey: ["inviters", churchId] }),
          ]);
          setSelectedAttendeeIds([]);
        }}
      />
    </div>
  );
};

export default ChurchAdminDashboard;
