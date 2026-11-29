import React, { useState } from "react";
import { Download } from "lucide-react";
import { usePWAInstall } from "@/hooks/usePWAInstall";

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        data-testid="pwa-install-btn"
        aria-label="Install KSW 2026 App"
        className={`inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-gold/10 text-gold hover:bg-gold hover:text-navy font-bold font-body transition-all whitespace-nowrap ${
          compact ? "px-3 py-1.5 text-[11px]" : "px-3.5 py-2 text-xs"
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          data-testid="pwa-install-ios-btn"
          aria-label="Install KSW 2026 on iOS"
          className={`inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-gold/10 text-gold hover:bg-gold hover:text-navy font-bold font-body transition-all whitespace-nowrap ${
            compact ? "px-3 py-1.5 text-[11px]" : "px-3.5 py-2 text-xs"
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl border border-gold/30 bg-zinc-950 p-6 shadow-2xl space-y-3 text-left">
              <h3 className="text-lg font-display font-bold text-foreground">
                Install on iPhone / iPad
              </h3>
              <p className="text-sm font-body text-muted-foreground leading-relaxed">
                1. Tap the <strong className="text-foreground">Share</strong>{" "}
                button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap{" "}
                <strong className="text-foreground">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-gradient-gold text-navy py-2.5 text-xs font-bold shadow-gold"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export default PWAInstallButton;
