import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

function dispatchMapsQuotaFailure() {
  window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
}

window.gm_authFailure = dispatchMapsQuotaFailure;

const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const joined = args.map((item) => String(item ?? "")).join(" ");
  if (/OverQuotaMapError|QuotaExceededError/i.test(joined)) {
    dispatchMapsQuotaFailure();
  }
  originalConsoleError.apply(console, args);
};

createRoot(document.getElementById("root")!).render(<App />);
