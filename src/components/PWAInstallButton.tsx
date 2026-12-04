import { Download } from "lucide-react";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { Button } from "@/components/ui/button";

export default function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  if (isInstalled) return null;
  if (isInstallable) return <Button variant="outline" size={compact ? "icon" : "sm"} onClick={install} aria-label="Install KSW 2026 App" title="Install app"><Download className="h-4 w-4" />{!compact && "Install"}</Button>;
  if (isIOS) return <details className="max-w-36 text-xs text-muted-foreground"><summary className="cursor-pointer flex items-center gap-1 min-h-11 text-gold"><Download className="h-4 w-4" />Install</summary><p>In Safari, tap Share, then Add to Home Screen.</p></details>;
  return null;
}
