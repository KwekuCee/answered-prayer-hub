import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { rawSupabase, supabase } from "@/integrations/supabase/client";
import { submitWithBackgroundSync } from "@/integrations/supabase/offlineSubmit";
import Navbar from "@/components/Navbar";
import WorshipLoader from "@/components/WorshipLoader";
import { Loader2, Users, Send, MessageCircle, MapPin, X, HelpCircle, BarChart2, KeyRound, CheckCircle2, Globe } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link, useLocation } from "react-router-dom";
import { toast } from "sonner";
import {
  mergeChatMessages,
  removeChatMessage,
  upsertChatMessage,
  type LiveChatMessage,
} from "@/utils/liveChat";
import {
  STREAM_PLATFORMS,
  extractPlatformFromSearch,
  isValidKswAccessCode,
  normalizeKswAccessCode,
} from "@/utils/onlineAttendance";

interface VerifiedOnlineViewer {
  full_name: string;
  access_code?: string;
  social_platform?: string;
  social_handle?: string;
  connected_platform: string;
  residential_address?: string;
}

const LiveStream = () => {
    const routerLocation = useLocation();
    const detectedUrlPlatform = extractPlatformFromSearch(routerLocation.search);
    const { data: liveStreamSettings, isLoading } = useQuery({
        queryKey: ["live-stream-settings"],
        queryFn: async () => {
            try {
                const { data } = await supabase.from("live_stream_settings").select("*").order("updated_at", { ascending: false }).limit(1);
                return data?.[0] || null;
            } catch {
                return null;
            }
        },
        refetchOnWindowFocus: true,
        staleTime: 0,
    });

    useEffect(() => {
        console.debug('liveStreamSettings:', liveStreamSettings);
    }, [liveStreamSettings]);
    // Local UI state
    const [iframeLoaded, setIframeLoaded] = useState(false);
    const [iframeError, setIframeError] = useState(false);
    // persist user-play intent so refresh keeps attempting autoplay
    const [userPlayed, setUserPlayed] = useState<boolean>(() => {
        const v = localStorage.getItem('userPlayed');
        return v === null ? true : v === '1';
    });
    const [viewers, setViewers] = useState(0);
    const sessionIdRef = useRef<string>('');

    if (!sessionIdRef.current) {
        let sid = localStorage.getItem('viewer_session_id');
        if (!sid) {
            sid = crypto.randomUUID();
            localStorage.setItem('viewer_session_id', sid);
        }
        sessionIdRef.current = sid;
    }

    // Modal state for KSW code verification & platform link attendance check-in
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [accessMode, setAccessMode] = useState<"code" | "platform_link">("code");
    const [accessCodeInput, setAccessCodeInput] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        const codeParam = params.get("code");
        return codeParam ? normalizeKswAccessCode(codeParam) : (localStorage.getItem("liveAccessCode") || "");
    });
    const [streamPlatform, setStreamPlatform] = useState<string>(
        () => detectedUrlPlatform || localStorage.getItem("liveStreamPlatform") || "Website",
    );
    const [platformGuestForm, setPlatformGuestForm] = useState({
        name: localStorage.getItem("chatName") || "",
        handle: "",
        contact: localStorage.getItem("chatContact") || "",
    });
    const [verifiedViewer, setVerifiedViewer] = useState<VerifiedOnlineViewer | null>(() => {
        try {
            const raw = localStorage.getItem("liveVerifiedParticipant");
            return raw ? (JSON.parse(raw) as VerifiedOnlineViewer) : null;
        } catch {
            return null;
        }
    });
    const [onboardingLoading, setOnboardingLoading] = useState(false);
    const [userIpData, setUserIpData] = useState<{ ip?: string, city?: string, country_name?: string }>({});

    // Check if user is allowed to watch (KSW verified or switched code via ?code=)
    useEffect(() => {
        const params = new URLSearchParams(routerLocation.search);
        const urlCode = params.get("code");
        const isAlreadyJoined = localStorage.getItem("liveStreamJoined") === "true" && localStorage.getItem("liveAccessVerified") === "true";

        if (urlCode) {
            setAccessCodeInput(normalizeKswAccessCode(urlCode));
            setAccessMode("code");
            if (!isAlreadyJoined || localStorage.getItem("liveAccessCode") !== normalizeKswAccessCode(urlCode)) {
                setShowOnboarding(true);
            }
        } else if (!isAlreadyJoined) {
            setShowOnboarding(true);
        }

        if (!isAlreadyJoined || urlCode) {
            fetch('https://ipapi.co/json/')
                .then(res => res.json())
                .then(data => {
                    if (data.ip) setUserIpData(data);
                })
                .catch(err => console.debug("IP fetch failed", err));
        }
    }, [routerLocation.search]);

    const handleVerifyAccessCode = async (e: React.FormEvent) => {
        e.preventDefault();
        const normalizedCode = normalizeKswAccessCode(accessCodeInput);
        if (!isValidKswAccessCode(normalizedCode)) {
            toast.error("Please enter your 4-digit KSW access code (e.g. KSW4829).");
            return;
        }

        setOnboardingLoading(true);
        try {
            const detectedLocation = userIpData.city && userIpData.country_name
                ? `${userIpData.city}, ${userIpData.country_name}`
                : null;

            const { data, error } = await (rawSupabase as any).rpc("verify_online_access_code", {
                p_access_code: normalizedCode,
                p_viewer_key: sessionIdRef.current,
                p_platform: streamPlatform || "Website",
                p_location: detectedLocation,
            });

            if (error) {
                throw new Error(error.message || "Invalid access code. Please check your confirmation email.");
            }

            const result = (data || {}) as VerifiedOnlineViewer;
            const viewerName = (result.full_name || "Online Participant").trim();
            const viewerProfile: VerifiedOnlineViewer = {
                full_name: viewerName,
                access_code: result.access_code || normalizedCode,
                social_platform: result.social_platform,
                social_handle: result.social_handle,
                connected_platform: result.connected_platform || streamPlatform || "Website",
                residential_address: result.residential_address,
            };

            localStorage.setItem("chatName", viewerName);
            localStorage.setItem("liveAccessCode", viewerProfile.access_code || normalizedCode);
            localStorage.setItem("liveStreamPlatform", viewerProfile.connected_platform);
            localStorage.setItem("liveAccessVerified", "true");
            localStorage.setItem("liveStreamJoined", "true");
            localStorage.setItem("liveVerifiedParticipant", JSON.stringify(viewerProfile));

            setVerifiedViewer(viewerProfile);
            setUserName(viewerName);
            setShowOnboarding(false);
            toast.success(`Welcome, ${viewerName}! Your attendance (${viewerProfile.access_code}) is recorded.`);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : "Could not verify access code.";
            toast.error(message);
        } finally {
            setOnboardingLoading(false);
        }
    };

    const handleJoinViaPlatformLink = async (e: React.FormEvent) => {
        e.preventDefault();
        const name = platformGuestForm.name.trim();
        const handle = platformGuestForm.handle.trim();
        const contact = platformGuestForm.contact.trim();

        if (!name) {
            toast.error("Please provide your full name to check in.");
            return;
        }

        setOnboardingLoading(true);
        try {
            const finalLocation = userIpData.city && userIpData.country_name
                ? `${userIpData.city}, ${userIpData.country_name}`
                : null;

            const { error } = await (rawSupabase as any).rpc("record_platform_stream_participant", {
                p_name: name,
                p_platform: streamPlatform || "Website",
                p_contact: contact || null,
                p_social_handle: handle || null,
                p_location: finalLocation,
                p_viewer_key: sessionIdRef.current,
                p_access_code: null,
                p_source_type: "platform_link",
                p_notes: `Checked in via ${streamPlatform} stream link`,
            });

            if (error) {
                throw new Error(error.message || "Failed to check in.");
            }

            const viewerProfile: VerifiedOnlineViewer = {
                full_name: name,
                social_platform: streamPlatform,
                social_handle: handle || undefined,
                connected_platform: streamPlatform || "Website",
            };

            localStorage.setItem("chatName", name);
            if (contact) localStorage.setItem("chatContact", contact);
            localStorage.setItem("liveStreamPlatform", streamPlatform || "Website");
            localStorage.setItem("liveAccessVerified", "true");
            localStorage.setItem("liveStreamJoined", "true");
            localStorage.setItem("liveVerifiedParticipant", JSON.stringify(viewerProfile));

            setVerifiedViewer(viewerProfile);
            setUserName(name);
            setShowOnboarding(false);
            toast.success(`Welcome, ${name}! Connected via ${streamPlatform}.`);
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to join. Please try again.";
            toast.error(msg);
        } finally {
            setOnboardingLoading(false);
        }
    };

    // Track watcher presence
    useEffect(() => {
        const sessionId = sessionIdRef.current;

        const upsertPresence = async () => {
            await supabase.from('live_stream_watchers').upsert(
                { session_id: sessionId, is_active: true, last_seen: new Date().toISOString() },
                { onConflict: 'session_id' }
            );
        };

        const fetchCount = async () => {
            const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
            const { count } = await supabase
                .from('live_stream_watchers')
                .select('*', { count: 'exact', head: true })
                .eq('is_active', true)
                .gte('last_seen', fiveMinAgo);
            setViewers(count ?? 0);
        };

        upsertPresence();
        fetchCount();

        const interval = setInterval(() => {
            upsertPresence();
            fetchCount();
        }, 30000);

        const handleBeforeUnload = () => {
            navigator.sendBeacon && supabase.from('live_stream_watchers').update({ is_active: false }).eq('session_id', sessionId);
        };
        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            clearInterval(interval);
            window.removeEventListener('beforeunload', handleBeforeUnload);
            supabase.from('live_stream_watchers').update({ is_active: false }).eq('session_id', sessionId);
        };
    }, []);

    // Chat state
    const [messages, setMessages] = useState<LiveChatMessage[]>([]);
    const chatRef = useRef<HTMLDivElement | null>(null);
    const [userName, setUserName] = useState<string>(localStorage.getItem("chatName") || "");
    const [newMessage, setNewMessage] = useState<string>("");

    // Simple helper to convert popular watch URLs to embed URLs
    const getEmbedUrl = (url?: string) => {
        if (!url) return "";
        try {
            // Normalize whitespace
            const u = url.trim();
            // YouTube watch URL
            const ytMatch = u.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
            if (ytMatch && ytMatch[1]) return `https://www.youtube.com/embed/${ytMatch[1]}`;
            // If already an embed or absolute URL, return as-is
            if (/^https?:\/\//.test(u)) return u;
            return u;
        } catch (err) {
            console.debug("getEmbedUrl error", err);
            return "";
        }
    };

    // Load recent chat messages, subscribe to realtime changes, and keep in sync
    useEffect(() => {
        let mounted = true;

        const fetchChats = async () => {
            try {
                const { data, error } = await supabase
                    .from("live_chats")
                    .select("*")
                    .eq("is_deleted", false)
                    .order("created_at", { ascending: true })
                    .limit(200);
                if (error) throw error;
                if (mounted && data) {
                    setMessages((prev) => mergeChatMessages(prev, data as LiveChatMessage[]));
                }
            } catch (err) {
                console.debug("Failed to load messages", err);
            }
        };

        fetchChats();

        const chatChannel = supabase
            .channel("live-chats-realtime")
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "live_chats" },
                (payload) => {
                    if (!mounted) return;
                    if (payload.eventType === "DELETE") {
                        const deletedId = (payload.old as { id?: string } | null)?.id;
                        if (deletedId) {
                            setMessages((prev) => removeChatMessage(prev, deletedId));
                        }
                        return;
                    }
                    const row = payload.new as LiveChatMessage | null;
                    if (row?.id) {
                        setMessages((prev) => upsertChatMessage(prev, row));
                    }
                },
            )
            .subscribe();

        const pollInterval = setInterval(fetchChats, 5000);

        return () => {
            mounted = false;
            clearInterval(pollInterval);
            supabase.removeChannel(chatChannel);
        };
    }, []);

    // Auto-scroll chat when messages update
    useEffect(() => {
        if (chatRef.current) {
            chatRef.current.scrollTop = chatRef.current.scrollHeight;
        }
    }, [messages]);

    const handleSendMessage = async (e: React.FormEvent) => {
        e.preventDefault();
        const msgToSend = newMessage.trim();
        if (!msgToSend) return;

        let finalName = userName.trim();
        if (!finalName) {
            finalName = "Anonymous " + Math.floor(Math.random() * 1000);
            setUserName(finalName);
        }
        localStorage.setItem("chatName", finalName);

        const tempId = `temp-${crypto.randomUUID()}`;
        const optimisticMessage: LiveChatMessage = {
            id: tempId,
            user_name: finalName,
            message: msgToSend,
            created_at: new Date().toISOString(),
            optimistic: true,
        };

        setNewMessage("");
        setMessages((prev) => upsertChatMessage(prev, optimisticMessage));

        try {
            const syncResult = await submitWithBackgroundSync<LiveChatMessage[]>({
                formType: "live_chat",
                label: "Live Chat Message",
                operation: "insert",
                target: "live_chats",
                selectReturned: true,
                payload: {
                    user_name: finalName,
                    message: msgToSend,
                },
            });

            if (syncResult.status === "queued") {
                toast.info("Message queued — it will send automatically once reconnected.");
                return;
            }

            const returned = syncResult.data?.[0];
            if (returned) {
                setMessages((prev) => upsertChatMessage(prev, returned, tempId));
            }
        } catch (error) {
            console.error(error);
            setMessages((prev) => removeChatMessage(prev, tempId));
            setNewMessage(msgToSend);
            toast.error("Failed to send message");
        }
    };

    // --- Q&A AND POLLS LOGIC ---
    const [questions, setQuestions] = useState<any[]>([]);
    const [newQuestion, setNewQuestion] = useState("");
    const [polls, setPolls] = useState<any[]>([]);
    const [userVotes, setUserVotes] = useState<Record<string, number>>({});
    const [voteCounts, setVoteCounts] = useState<Record<string, Record<number, number>>>({});

    useEffect(() => {
        let mounted = true;

        const fetchInteractions = async () => {
            try {
                // Fetch questions (UI decides formatting based on approval)
                const { data: qs } = await supabase.from("live_questions").select("*").order("created_at", { ascending: false }).limit(100);
                if (mounted && qs) setQuestions(qs);

                // Fetch active polls
                const { data: ps } = await supabase.from("live_polls").select("*").eq("is_active", true).order("created_at", { ascending: false });
                if (mounted && ps) setPolls(ps);

                // Fetch my votes
                if (sessionIdRef.current) {
                    const { data: vs } = await supabase.from("live_poll_votes").select("poll_id, option_index").eq("viewer_key", sessionIdRef.current);
                    if (mounted && vs) {
                        const voteMap: Record<string, number> = {};
                        vs.forEach(v => { if (v.poll_id) voteMap[v.poll_id] = v.option_index; });
                        setUserVotes(voteMap);
                    }
                }

                // Fetch all votes for tallies
                const { data: allVotes } = await supabase.from("live_poll_votes").select("poll_id, option_index");
                if (mounted && allVotes) {
                    const counts: Record<string, Record<number, number>> = {};
                    allVotes.forEach(v => {
                        if (!v.poll_id) return;
                        if (!counts[v.poll_id]) counts[v.poll_id] = {};
                        counts[v.poll_id][v.option_index] = (counts[v.poll_id][v.option_index] || 0) + 1;
                    });
                    setVoteCounts(counts);
                }
            } catch (err) {
                console.debug("Failed to fetch interactions", err);
            }
        };

        fetchInteractions();

        // Supabase Realtime Subscriptions
        const qSub = supabase.channel('live-questions')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'live_questions' }, fetchInteractions)
            .subscribe();

        const pSub = supabase.channel('live-polls')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'live_polls' }, fetchInteractions)
            .subscribe();

        const vSub = supabase.channel('live-votes')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'live_poll_votes' }, fetchInteractions)
            .subscribe();

        return () => {
            mounted = false;
            supabase.removeChannel(qSub);
            supabase.removeChannel(pSub);
            supabase.removeChannel(vSub);
        };
    }, []);

    const handleSendQuestion = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newQuestion.trim()) return;

        let finalName = userName.trim() || ("Anonymous " + Math.floor(Math.random() * 1000));
        setUserName(finalName);
        localStorage.setItem("chatName", finalName);

        const qToSend = newQuestion.trim();
        setNewQuestion("");

        try {
            const syncResult = await submitWithBackgroundSync({
                formType: "live_question",
                label: "Live Q&A Question",
                operation: "insert",
                target: "live_questions",
                payload: {
                    user_name: finalName,
                    question: qToSend,
                },
            });

            if (syncResult.status === "queued") {
                toast.success("Question saved & queued for background sync!");
            } else {
                toast.success("Question submitted for review!");
            }
        } catch (error) {
            console.error(error);
            setNewQuestion(qToSend);
            toast.error("Failed to submit question");
        }
    };

    const handleVote = async (pollId: string, optionIndex: number) => {
        if (!sessionIdRef.current) return;

        // Optimistic UI update
        setUserVotes(prev => ({ ...prev, [pollId]: optionIndex }));

        const { error } = await supabase.from("live_poll_votes").insert({
            poll_id: pollId,
            viewer_key: sessionIdRef.current,
            option_index: optionIndex
        });

        if (error) {
            // Revert on error
            toast.error("Failed to submit vote. You may have already voted.");
            setUserVotes(prev => { const n = { ...prev }; delete n[pollId]; return n; });
        }
    };

    return (
        <div className="min-h-screen lg:h-dvh lg:overflow-hidden bg-navy text-foreground flex flex-col selection:bg-gold/30 selection:text-gold-light">
            <Navbar />

            <main className="flex-1 min-h-0 flex justify-center w-full pt-28 lg:pt-[118px] pb-24 lg:pb-6 px-3 md:px-4 lg:px-6 relative overflow-hidden">
                <div className="relative z-10 w-full max-w-[1800px] h-full min-h-0 flex flex-col lg:flex-row gap-4 lg:gap-6 items-stretch">

                    {/* Left Column: Video & Details (Only scrollable region on desktop) */}
                    <div
                        data-testid="live-video-scroll-pane"
                        className="flex-1 w-full min-w-0 min-h-0 lg:h-full lg:overflow-y-auto lg:pr-2 flex flex-col gap-4 custom-scrollbar animate-fade-up"
                    >
                        {/* 16:9 Video Player */}
                        <div className="w-full shrink-0 aspect-video rounded-xl md:rounded-2xl overflow-hidden bg-black relative shadow-2xl border border-border/10">
                            {isLoading ? (
                                <div className="absolute inset-0 flex flex-col items-center justify-center">
                                    <WorshipLoader size="lg" label="Loading Stream..." />
                                </div>
                            ) : !liveStreamSettings?.is_active || !liveStreamSettings?.url ? (
                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-muted-foreground">
                                    <div className="w-20 h-20 rounded-full bg-muted/20 flex items-center justify-center">
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-10 h-10 opacity-50">
                                            <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
                                            <line x1="3" y1="3" x2="21" y2="21" strokeLinecap="round" />
                                        </svg>
                                    </div>
                                    <p className="font-display text-xl font-bold">Stream Offline</p>
                                    <p className="text-sm text-muted-foreground/70">The live stream is currently not available. Check back later!</p>
                                </div>
                            ) : (
                                <iframe
                                    key={getEmbedUrl(liveStreamSettings.url)}
                                    src={(() => {
                                        const embed = getEmbedUrl(liveStreamSettings.url);
                                        if (!embed) return liveStreamSettings.url;
                                        const sep = embed.includes('?') ? '&' : '?';
                                        return `${embed}${sep}autoplay=1&mute=1`;
                                    })()}
                                    title="Live Stream"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                    allowFullScreen
                                    onLoad={() => { setIframeLoaded(true); setIframeError(false); }}
                                    onError={() => { setIframeError(true); setIframeLoaded(false); }}
                                    className="absolute inset-0 w-full h-full border-0"
                                />
                            )}
                        </div>

                        {/* Video Details / Description Box */}
                        <div className="w-full shrink-0 bg-card border border-border/30 rounded-xl md:rounded-2xl p-4 md:p-6 shadow-lg">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                                <div>
                                    <h1 className="text-2xl md:text-3xl font-display font-bold text-foreground leading-tight">
                                        Korle Bu Stands in Worship <span className="text-gold">Live Stream</span>
                                    </h1>
                                </div>
                                <div className="flex gap-3 shrink-0">
                                    <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 px-3 py-1.5 rounded-full">
                                        <span className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse"></span>
                                        <span className="font-display font-bold text-sm tracking-widest uppercase text-red-500">LIVE</span>
                                    </div>
                                    <div className="flex items-center gap-2 bg-navy-light/50 px-3 py-1.5 rounded-full border border-border/50">
                                        <Users className="w-4 h-4 text-gold" />
                                        <span className="font-body font-semibold text-sm text-gold-light">{viewers} Watching</span>
                                    </div>
                                </div>
                            </div>
                            <div className="p-4 bg-background/50 rounded-lg border border-border/20 space-y-3">
                                <p className="text-sm md:text-base text-foreground/80 font-body">
                                    Join us in fellowship and prayer from anywhere in the world. Experience the undeniable power of God at work.
                                    Feel free to share your prayer requests below or engage with the community in the live chat!
                                </p>
                                {verifiedViewer && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/30 text-xs">
                                        <div className="flex flex-wrap items-center gap-2 text-emerald-400 font-semibold">
                                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                                            <span>
                                                Attending as <strong className="text-foreground">{verifiedViewer.full_name}</strong>
                                                {verifiedViewer.access_code ? ` (${verifiedViewer.access_code})` : ""}
                                            </span>
                                            <span className="px-2 py-0.5 rounded-full bg-gold/15 border border-gold/30 text-gold font-mono text-[11px]">
                                                {verifiedViewer.connected_platform}
                                            </span>
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => setShowOnboarding(true)}
                                            className="h-7 px-2.5 text-xs text-muted-foreground hover:text-gold"
                                        >
                                            Switch Code / Platform
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Right Column: Fixed-Height Interaction Panel */}
                    <div
                        data-testid="live-chat-panel"
                        className="w-full lg:w-[380px] xl:w-[420px] shrink-0 flex flex-col bg-card border border-border/50 rounded-xl md:rounded-2xl shadow-2xl h-[540px] lg:h-full lg:min-h-0 overflow-hidden"
                    >

                        <Tabs defaultValue="chat" className="flex flex-col flex-1 min-h-0 h-full w-full">
                            <div className="px-4 pt-4 pb-2 border-b border-border/50 bg-muted/20 shrink-0">
                                <TabsList className="grid w-full grid-cols-3 bg-background border border-border/50 h-10">
                                    <TabsTrigger value="chat" className="text-xs sm:text-sm font-semibold data-[state=active]:bg-gradient-gold data-[state=active]:text-foreground"><MessageCircle className="w-3.5 h-3.5 mr-1" />Chat</TabsTrigger>
                                    <TabsTrigger value="qa" className="text-xs sm:text-sm font-semibold data-[state=active]:bg-gradient-gold data-[state=active]:text-foreground"><HelpCircle className="w-3.5 h-3.5 mr-1" />Q&A</TabsTrigger>
                                    <TabsTrigger value="polls" className="text-xs sm:text-sm font-semibold data-[state=active]:bg-gradient-gold data-[state=active]:text-foreground"><BarChart2 className="w-3.5 h-3.5 mr-1" />Polls</TabsTrigger>
                                </TabsList>
                            </div>

                            {/* Chat Tab */}
                            <TabsContent value="chat" className="flex-1 min-h-0 flex flex-col mt-0 overflow-hidden data-[state=inactive]:hidden">

                                {/* Chat Messages */}
                                <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 custom-scrollbar bg-background/30" ref={chatRef}>
                                    {messages.map((msg, i) => (
                                        <div key={msg.id || i} className="group animate-fade-in flex gap-3 items-start">
                                            <div className="w-8 h-8 rounded-full bg-gradient-navy shrink-0 flex items-center justify-center text-xs font-bold text-gold-light border border-gold/20">
                                                {msg.user_name.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-baseline gap-2 mb-0.5">
                                                    <span className="font-bold text-[13px] text-foreground/90 truncate">{msg.user_name}</span>
                                                    <span className="text-[11px] text-muted-foreground shrink-0">
                                                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                    </span>
                                                </div>
                                                <p className="text-sm font-body text-foreground/80 break-words leading-relaxed">{msg.message}</p>
                                            </div>
                                        </div>
                                    ))}
                                    {messages.length === 0 && (
                                        <div className="h-full flex flex-col justify-center items-center text-center opacity-50 space-y-2">
                                            <MessageCircle className="w-8 h-8 mx-auto text-muted-foreground" />
                                            <p className="text-sm font-semibold">Welcome to live chat!</p>
                                        </div>
                                    )}
                                </div>

                                {/* Chat Input */}
                                <form onSubmit={handleSendMessage} className="p-3 border-t border-border/50 bg-card space-y-3 shrink-0">
                                    <div className="flex items-center justify-between px-1">
                                        <span className="text-xs text-muted-foreground">
                                            Chatting as <strong className="text-gold-light">{userName}</strong>
                                        </span>
                                    </div>
                                    <div className="flex gap-2 relative">
                                        <Input
                                            placeholder="Say something..."
                                            className="h-10 border-border bg-background focus-visible:ring-gold pr-10 shadow-inner"
                                            value={newMessage}
                                            onChange={(e) => setNewMessage(e.target.value)}
                                            maxLength={250}
                                        />
                                        <Button type="submit" size="icon" disabled={!newMessage.trim()} className="absolute right-1 top-1 h-8 w-8 bg-transparent text-gold hover:bg-gold/10 hover:text-gold-light shrink-0 transition-colors">
                                            <Send className="w-4 h-4 ml-0.5" />
                                        </Button>
                                    </div>
                                </form>
                            </TabsContent>

                            {/* Q&A Tab */}
                            <TabsContent value="qa" className="flex-1 min-h-0 flex flex-col mt-0 overflow-hidden data-[state=inactive]:hidden p-4">
                                <div className="flex-1 min-h-0 overflow-y-auto space-y-4 custom-scrollbar flex flex-col bg-background/30 rounded-lg border border-border/50 p-4">
                                    {questions.length === 0 ? (
                                        <div className="flex-1 flex flex-col justify-center items-center text-center opacity-50 space-y-2">
                                            <HelpCircle className="w-10 h-10 mx-auto text-muted-foreground" />
                                            <p className="text-sm font-semibold">Ask questions during the service.</p>
                                            <p className="text-xs max-w-[200px]">Approved questions will appear here for everyone to see.</p>
                                        </div>
                                    ) : (
                                        questions.map((q) => (
                                            <div key={q.id} className="bg-card p-3 rounded-lg border border-border/50 shadow-sm animate-fade-in relative flex flex-col shrink-0">
                                                {!q.is_approved && (
                                                    <div className="absolute top-2 right-2 group cursor-help transition-all">
                                                        <span className="flex h-2.5 w-2.5 relative">
                                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-yellow-400 opacity-75"></span>
                                                            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-yellow-500"></span>
                                                        </span>
                                                    </div>
                                                )}
                                                <div className="flex items-baseline gap-2 mb-1">
                                                    <span className="font-bold text-[13px] text-foreground/90 truncate">{q.user_name}</span>
                                                    <span className="text-[10px] text-muted-foreground shrink-0">
                                                        {new Date(q.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                    </span>
                                                </div>
                                                <p className="text-sm font-body text-foreground/80 break-words leading-relaxed">{q.question}</p>

                                                {/* Answer Section Flag */}
                                                {q.is_answered ? (
                                                    <div className="mt-3 pt-2 border-t border-border/30">
                                                        <div className="flex items-center gap-1.5 text-gold mb-1">
                                                            <MessageCircle className="w-3.5 h-3.5 fill-gold" />
                                                            <span className="text-[11px] font-bold uppercase tracking-wider">Answered Live</span>
                                                        </div>
                                                    </div>
                                                ) : !q.is_approved ? (
                                                    <p className="text-[10px] text-yellow-500/80 mt-2 italic border-t border-border/20 pt-1.5">Awaiting moderation</p>
                                                ) : null}
                                            </div>
                                        ))
                                    )}
                                </div>
                                <form className="mt-4 shrink-0 flex gap-2" onSubmit={handleSendQuestion}>
                                    <Input
                                        placeholder="Type your question..."
                                        className="flex-1 bg-background border-border focus-visible:ring-gold"
                                        value={newQuestion}
                                        onChange={(e) => setNewQuestion(e.target.value)}
                                        maxLength={300}
                                    />
                                    <Button type="submit" disabled={!newQuestion.trim()} className="bg-gold hover:bg-gold-light text-navy font-bold">Ask</Button>
                                </form>
                            </TabsContent>

                            {/* Polls Tab */}
                            <TabsContent value="polls" className="flex-1 min-h-0 flex flex-col mt-0 overflow-hidden data-[state=inactive]:hidden p-4">
                                <div className="flex-1 min-h-0 overflow-y-auto space-y-4 custom-scrollbar bg-background/30 border border-border/50 rounded-lg p-3">
                                    {polls.length === 0 ? (
                                        <div className="h-full flex flex-col justify-center items-center text-center opacity-50 space-y-2">
                                            <BarChart2 className="w-10 h-10 mx-auto text-muted-foreground mb-2" />
                                            <p className="text-sm font-semibold">No active polls.</p>
                                            <p className="text-xs max-w-[200px]">When a poll is launched, you can cast your vote here.</p>
                                        </div>
                                    ) : (
                                        polls.map(poll => {
                                            const totalVotesForPoll = Object.values(voteCounts[poll.id] || {}).reduce((a, b) => a + b, 0);
                                            const hasVoted = userVotes[poll.id] !== undefined;

                                            return (
                                                <div key={poll.id} className="bg-card p-4 rounded-xl border border-border/50 shadow-md relative overflow-hidden animate-fade-in group shrink-0">
                                                    <div className="absolute top-0 left-0 w-1 h-full bg-gradient-gold"></div>
                                                    <div className="flex items-center justify-between mb-3 px-1">
                                                        <div className="flex items-center gap-2">
                                                            <span className="flex h-2.5 w-2.5 relative">
                                                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
                                                            </span>
                                                            <h4 className="font-display font-bold text-sm tracking-wide uppercase text-foreground/90 leading-tight">Live Poll</h4>
                                                        </div>
                                                    </div>
                                                    <p className="font-body text-base font-semibold mb-4 px-1">{poll.question}</p>

                                                    <div className="space-y-2.5">
                                                        {Array.isArray(poll.options) && poll.options.map((opt: any, i: number) => {
                                                            const count = voteCounts[poll.id]?.[i] || 0;
                                                            const percent = totalVotesForPoll > 0 ? Math.round((count / totalVotesForPoll) * 100) : 0;
                                                            const isSelected = userVotes[poll.id] === i;

                                                            return (
                                                                <button
                                                                    key={i}
                                                                    disabled={hasVoted}
                                                                    onClick={() => handleVote(poll.id, i)}
                                                                    className={`w-full relative overflow-hidden rounded-lg border text-left flex justify-between items-center z-10 p-3 transition-colors ${isSelected ? 'border-gold bg-gold/5' : 'border-border/50 bg-background/50 hover:bg-muted/30 disabled:opacity-80'}`}
                                                                >
                                                                    {hasVoted && (
                                                                        <div
                                                                            className="absolute left-0 top-0 h-full bg-gold/15 -z-10 transition-all duration-1000 ease-out"
                                                                            style={{ width: `${percent}%` }}
                                                                        />
                                                                    )}
                                                                    <span className={`text-sm z-10 ${isSelected ? 'font-bold text-foreground' : 'text-foreground/90 font-medium'}`}>
                                                                        {opt}
                                                                    </span>
                                                                    {hasVoted && (
                                                                        <span className="text-xs font-bold text-gold z-10 ml-3">{percent}%</span>
                                                                    )}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>

                                                    {hasVoted && (
                                                        <div className="mt-4 pt-3 border-t border-border/30 text-right">
                                                            <span className="text-[11px] text-muted-foreground uppercase tracking-widest font-semibold">{totalVotesForPoll} Total Votes</span>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </TabsContent>
                        </Tabs>
                    </div>
                </div>
            </main>

            {/* Pre-watch KSW Access Code & Platform Link Onboarding Modal */}
            <Dialog open={showOnboarding} onOpenChange={() => { }}>
                <DialogContent className="sm:max-w-[460px] [&>button]:hidden bg-card border-gold/25 shadow-2xl">
                    <Link to="/" className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 z-50 text-foreground hover:bg-muted p-1 border border-border/50">
                        <X className="h-4 w-4" />
                        <span className="sr-only">Close and return to Homepage</span>
                    </Link>
                    <DialogHeader className="text-center pt-3">
                        <div className="mx-auto mb-2 w-12 h-12 rounded-2xl bg-gold/15 border border-gold/30 flex items-center justify-center text-gold">
                            <KeyRound className="w-6 h-6" />
                        </div>
                        <DialogTitle className="font-display text-2xl text-foreground">Live Broadcast Check-In</DialogTitle>
                        <DialogDescription className="text-sm text-foreground/80">
                            Enter your <strong className="text-gold">KSW</strong> access code from your registration email to record your attendance and watch live.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-background/70 p-1 border border-border/60">
                        <button
                            type="button"
                            onClick={() => setAccessMode("code")}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${accessMode === "code" ? "bg-gradient-gold text-navy shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                        >
                            KSW Access Code
                        </button>
                        <button
                            type="button"
                            onClick={() => setAccessMode("platform_link")}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${accessMode === "platform_link" ? "bg-gradient-gold text-navy shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                        >
                            Platform Link Viewer
                        </button>
                    </div>

                    {accessMode === "code" ? (
                        <form onSubmit={handleVerifyAccessCode} className="space-y-4 pt-1">
                            <div className="space-y-2">
                                <Label htmlFor="ksw-access-code" className="text-sm font-semibold text-foreground/90">
                                    KSW 4-Digit Code <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    id="ksw-access-code"
                                    placeholder="e.g. KSW4829"
                                    value={accessCodeInput}
                                    onChange={(e) => setAccessCodeInput(e.target.value.toUpperCase())}
                                    required
                                    maxLength={10}
                                    className="bg-background border-gold/40 h-12 text-center font-mono text-lg tracking-[0.2em] uppercase focus-visible:ring-gold"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="live-stream-platform" className="text-sm font-semibold text-foreground/90 flex items-center gap-1.5">
                                    <Globe className="w-4 h-4 text-gold" /> Watching From Platform
                                </Label>
                                <Select value={streamPlatform} onValueChange={setStreamPlatform}>
                                    <SelectTrigger id="live-stream-platform" className="bg-background border-border h-11">
                                        <SelectValue placeholder="Select platform" />
                                    </SelectTrigger>
                                    <SelectContent className="bg-zinc-950 border-gold/30">
                                        {STREAM_PLATFORMS.map((platform) => (
                                            <SelectItem key={platform} value={platform}>
                                                {platform}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="bg-navy-light/40 border border-gold/15 rounded-lg p-3 flex items-start gap-2.5 text-xs text-muted-foreground">
                                <MapPin className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                                <span>
                                    Your registered name and details are retrieved automatically once your code is verified.
                                    {userIpData.city ? ` Detected region: ${userIpData.city}.` : ""}
                                </span>
                            </div>

                            <DialogFooter className="flex-col sm:flex-col gap-2.5">
                                <Button type="submit" disabled={onboardingLoading} className="w-full bg-gradient-gold text-navy font-bold shadow-gold text-base h-11">
                                    {onboardingLoading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : "Verify Code & Watch Live"}
                                </Button>
                                <p className="text-center text-xs text-muted-foreground">
                                    Need an access code?{" "}
                                    <Link to="/online-attendance" className="text-gold font-semibold hover:underline">
                                        Register for Online Attendance &rarr;
                                    </Link>
                                </p>
                            </DialogFooter>
                        </form>
                    ) : (
                        <form onSubmit={handleJoinViaPlatformLink} className="space-y-4 pt-1">
                            <div className="space-y-2">
                                <Label htmlFor="link-stream-platform" className="text-sm font-semibold text-foreground/90">
                                    Streaming Platform Link <span className="text-red-500">*</span>
                                </Label>
                                <Select value={streamPlatform} onValueChange={setStreamPlatform}>
                                    <SelectTrigger id="link-stream-platform" className="bg-background border-border h-11">
                                        <SelectValue placeholder="Select streaming platform" />
                                    </SelectTrigger>
                                    <SelectContent className="bg-zinc-950 border-gold/30">
                                        {STREAM_PLATFORMS.map((platform) => (
                                            <SelectItem key={platform} value={platform}>
                                                {platform}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="platform-guest-name" className="text-sm font-semibold text-foreground/90">
                                    Full Name <span className="text-red-500">*</span>
                                </Label>
                                <Input
                                    id="platform-guest-name"
                                    placeholder="Enter your full name"
                                    value={platformGuestForm.name}
                                    onChange={(e) => setPlatformGuestForm({ ...platformGuestForm, name: e.target.value })}
                                    required
                                    className="bg-background border-border h-11"
                                />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-2">
                                    <Label htmlFor="platform-guest-handle" className="text-xs font-semibold text-foreground/90">
                                        Social Handle (Optional)
                                    </Label>
                                    <Input
                                        id="platform-guest-handle"
                                        placeholder="@username"
                                        value={platformGuestForm.handle}
                                        onChange={(e) => setPlatformGuestForm({ ...platformGuestForm, handle: e.target.value })}
                                        className="bg-background border-border h-10"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="platform-guest-contact" className="text-xs font-semibold text-foreground/90">
                                        Phone or Email (Optional)
                                    </Label>
                                    <Input
                                        id="platform-guest-contact"
                                        placeholder="+233... or email"
                                        value={platformGuestForm.contact}
                                        onChange={(e) => setPlatformGuestForm({ ...platformGuestForm, contact: e.target.value })}
                                        className="bg-background border-border h-10"
                                    />
                                </div>
                            </div>
                            <DialogFooter className="flex-col sm:flex-col gap-2.5">
                                <Button type="submit" disabled={onboardingLoading} className="w-full bg-gradient-gold text-navy font-bold shadow-gold text-base h-11">
                                    {onboardingLoading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : "Record Connection & Watch"}
                                </Button>
                                <p className="text-center text-xs text-muted-foreground">
                                    Want your official KSW code?{" "}
                                    <Link to="/online-attendance" className="text-gold font-semibold hover:underline">
                                        Register here
                                    </Link>
                                </p>
                            </DialogFooter>
                        </form>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default LiveStream;
