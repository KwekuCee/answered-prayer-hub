import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Trash2, CheckCircle2, AlertTriangle } from "lucide-react";
import type { AttendeeDuplicateCandidate, DuplicateAttendeeGroup } from "@/utils/attendeeDuplicates";
import { formatInvitedByLabel } from "@/utils/registration";

interface DuplicateAttendeesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: DuplicateAttendeeGroup<AttendeeDuplicateCandidate>[];
  deleting: boolean;
  onDeleteDuplicates: (duplicateIds: string[]) => Promise<void>;
  showChurchName?: boolean;
}

export function DuplicateAttendeesDialog({
  open,
  onOpenChange,
  groups,
  deleting,
  onDeleteDuplicates,
  showChurchName = false,
}: DuplicateAttendeesDialogProps) {
  const duplicateIds = groups.flatMap((g) => g.duplicates.map((d) => d.id));

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!deleting) onOpenChange(next); }}>
      <DialogContent className="bg-zinc-950 border-gold/40 text-foreground rounded-3xl max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-400" />
            Duplicate Attendees Check
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {duplicateIds.length > 0
              ? `Identified ${duplicateIds.length} duplicate record${duplicateIds.length === 1 ? "" : "s"} across ${groups.length} group${groups.length === 1 ? "" : "s"} by name and contact. Review below before permanently deleting duplicates from the database.`
              : "No duplicate attendees were found by name or contact."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-3 py-2 pr-1">
          {groups.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
              <p className="text-sm font-medium text-foreground">Your attendee list is clean</p>
              <p className="text-xs text-muted-foreground">No duplicate names or phone contacts were detected.</p>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.key} className="rounded-2xl border border-border/60 bg-zinc-900/70 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="border-amber-500/40 text-amber-300 bg-amber-500/10 text-[11px]">
                    Duplicate Match: {group.reason}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">
                    Keeping 1 · Removing {group.duplicates.length}
                  </span>
                </div>

                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">Keep</p>
                    <p className="text-sm font-semibold text-foreground truncate">{group.keep.full_name}</p>
                    <p className="text-xs text-muted-foreground font-mono">
                      {group.keep.phone || "No phone"}
                      {showChurchName && group.keep.churches?.name ? ` · ${group.keep.churches.name}` : ""}
                      {` · ${formatInvitedByLabel(group.keep.inviters?.full_name)}`}
                    </p>
                  </div>
                  <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 bg-emerald-500/10 text-[11px] shrink-0">
                    {group.keep.confirmed ? "Confirmed" : "Unconfirmed"}
                  </Badge>
                </div>

                <div className="space-y-1.5">
                  {group.duplicates.map((dup) => (
                    <div
                      key={dup.id}
                      className="rounded-xl border border-red-500/30 bg-red-500/5 px-3 py-2 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-red-400 uppercase tracking-wider">Delete Duplicate</p>
                        <p className="text-sm font-medium text-foreground truncate">{dup.full_name}</p>
                        <p className="text-xs text-muted-foreground font-mono">
                          {dup.phone || "No phone"}
                          {showChurchName && dup.churches?.name ? ` · ${dup.churches.name}` : ""}
                          {` · ${formatInvitedByLabel(dup.inviters?.full_name)}`}
                        </p>
                      </div>
                      <Badge variant="outline" className="border-red-500/40 text-red-400 bg-red-500/10 text-[11px] shrink-0">
                        {dup.confirmed ? "Confirmed" : "Unconfirmed"}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={deleting} onClick={() => onOpenChange(false)} className="rounded-xl">
            {duplicateIds.length > 0 ? "Cancel" : "Close"}
          </Button>
          {duplicateIds.length > 0 && (
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={() => onDeleteDuplicates(duplicateIds)}
              className="rounded-xl gap-1.5"
            >
              <Trash2 className="h-4 w-4" />
              {deleting ? "Deleting Duplicates..." : `Delete ${duplicateIds.length} Duplicate${duplicateIds.length === 1 ? "" : "s"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
