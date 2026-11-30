import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Bus, MapPin, Clock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import ErrorBoundary from "./ErrorBoundary";
import { Suspense, useEffect, useRef, useState } from "react";
import { lazyWithRetry } from "@/utils/lazyWithRetry";
import WorshipLoader from "./WorshipLoader";
const BusMap = lazyWithRetry(() => import("./BusMap"), "BusMap");

export const BusPointsSection = () => {
    const [shouldLoadMap, setShouldLoadMap] = useState(false);
    const mapContainerRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (shouldLoadMap || !mapContainerRef.current) return;
        if (typeof IntersectionObserver === "undefined") {
            setShouldLoadMap(true);
            return;
        }

        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                setShouldLoadMap(true);
                observer.disconnect();
            }
        }, { rootMargin: "600px 0px" });

        observer.observe(mapContainerRef.current);
        return () => observer.disconnect();
    }, [shouldLoadMap]);

    const { data: activeProgram } = useQuery({
        queryKey: ["active-program"],
        queryFn: async () => {
            try {
                const { data } = await supabase
                    .from("programs")
                    .select("id")
                    .eq("is_active", true)
                    .maybeSingle();
                return data || null;
            } catch {
                return null;
            }
        },
    });

    const { data: busPoints, isLoading } = useQuery({
        queryKey: ["busPoints", activeProgram?.id],
        enabled: !!activeProgram?.id, // Only fetch if we have an active program
        queryFn: async () => {
            try {
                const { data, error } = await supabase
                    .from("bus_points")
                    .select("*")
                    .eq("program_id", activeProgram!.id)
                    .order("name");

                if (error) {
                    console.warn("Could not fetch bus points:", error);
                    return [];
                }
                return data || [];
            } catch {
                return [];
            }
        },
    });

    return (
        <section id="bus" className="py-24 px-4 bg-muted/20 border-t border-border/30 relative">
            <div className="max-w-6xl mx-auto">
                <div className="text-center mb-14 animate-fade-up">
                    <h2 className="text-3xl md:text-5xl font-display font-bold text-foreground mb-4">
                        Free <span className="bg-gradient-gold bg-clip-text text-transparent">Bus Services</span>
                    </h2>
                    <p className="text-lg text-muted-foreground font-body max-w-2xl mx-auto">
                        Find the nearest pickup location to join us for the upcoming camp meetings.
                    </p>
                </div>

                {(isLoading && !!activeProgram) ? (
                    <div className="flex justify-center py-12">
                        <WorshipLoader size="md" srLabel="Loading bus pickup points" />
                    </div>
                ) : busPoints && busPoints.length > 0 ? (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                        {/* Map View */}
                        <div ref={mapContainerRef} className="bg-card/80 backdrop-blur-sm border border-border/50 rounded-3xl p-4 shadow-xl h-[500px] overflow-hidden sticky top-24 z-10">
                            {shouldLoadMap ? (
                                <ErrorBoundary>
                                    <Suspense fallback={<div className="w-full h-full flex items-center justify-center"><WorshipLoader size="sm" label="Loading Map..." /></div>}>
                                        <BusMap busPoints={busPoints || []} />
                                    </Suspense>
                                </ErrorBoundary>
                            ) : (
                                <div className="w-full h-full flex items-center justify-center text-sm text-muted-foreground" role="status">
                                    Map loads as you approach
                                </div>
                            )}
                        </div>

                        {/* List View */}
                        <div id="bus-list" className="space-y-4 max-h-[500px] lg:overflow-y-auto pr-2 custom-scrollbar">
                            {busPoints.map((bp: any) => (
                                <Card key={bp.id} className="bg-card/80 backdrop-blur-sm border-border/50 hover:shadow-gold/20 hover:border-gold/50 transition-all duration-300 transform hover:-translate-y-1">
                                    <CardHeader className="py-4">
                                        <CardTitle className="font-display text-xl flex items-center justify-between">
                                            <div className="flex items-center gap-2">
                                                <div className="w-8 h-8 rounded-full bg-gold/20 flex items-center justify-center">
                                                    <Bus className="w-4 h-4 text-gold" />
                                                </div>
                                                {bp.name}
                                            </div>
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent className="space-y-3 pb-4">
                                        <div className="flex items-start gap-3">
                                            <MapPin className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                                            <p className="text-sm font-body text-foreground leading-relaxed">{bp.location}</p>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <Clock className="w-4 h-4 text-muted-foreground shrink-0" />
                                            <p className="text-sm font-body font-semibold text-foreground">{bp.departure_time || "TBD"}</p>
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="text-center py-16 bg-card/40 rounded-3xl border border-dashed border-border/50">
                        <Bus className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
                        <h3 className="text-xl font-display font-semibold text-foreground mb-2">No active bus routes</h3>
                        <p className="text-muted-foreground font-body">
                            Bus schedules for this program are currently being updated. Please check back later.
                        </p>
                    </div>
                )}
            </div>
        </section>
    );
};

export default BusPointsSection;
