import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown, LogIn } from "lucide-react";
import HeroCountdown from "./HeroCountdown";

/** Cinematic full-screen hero: venue background with countdown and call-to-action buttons. */
const HeroSection = () => {
  return (
    <section className="relative min-h-[calc(100svh-7.5rem)] lg:min-h-[calc(100svh-4rem)] flex items-end justify-center overflow-hidden bg-background">
      {/* Background scaled edge-to-edge down to the scroll cue */}
      <div className="absolute inset-0 hero-bg" aria-hidden="true" />
      {/* Vignette: black background fading smoothly into the hero artwork */}
      <div className="absolute inset-0 pointer-events-none hero-vignette" aria-hidden="true" />

      <div className="relative z-10 w-full px-4 sm:px-6 pt-6 pb-14 sm:pb-16 flex flex-col items-center justify-center gap-3.5 sm:gap-4">
        <HeroCountdown />

        <div className="flex flex-row items-center justify-center gap-3 sm:gap-4 flex-wrap">
          <Link
            to="/register"
            className="group inline-flex items-center gap-2 px-5 sm:px-8 py-3 sm:py-3.5 rounded-full bg-gradient-gold text-navy font-bold font-body tracking-wide shadow-gold hover:-translate-y-0.5  transition-all whitespace-nowrap"
          >
            Register Now
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
          </Link>
          <Link
            to="/admin"
            className="inline-flex items-center gap-2 px-5 sm:px-8 py-3 sm:py-3.5 rounded-full border border-gold bg-background text-foreground font-bold font-body tracking-wide hover:border-gold hover:text-gold transition-all whitespace-nowrap"
          >
            <LogIn className="w-4 h-4" />
            Login
          </Link>
        </div>
      </div>

      <a
        href="#about"
        aria-label="Scroll down"
        className="absolute bottom-3.5 md:bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-0.5 text-foreground/60 hover:text-gold text-[10px] uppercase tracking-[0.35em] transition-colors"
      >
        Scroll
        <ChevronDown className="w-4 h-4 animate-bounce" />
      </a>
    </section>
  );
};

export default HeroSection;
