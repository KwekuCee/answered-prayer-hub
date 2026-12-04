import { Home, Radio, ShoppingBag, BookOpen, UserPlus } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";

const items = [
  { to: "/", label: "Home", icon: Home },
  { to: "/live", label: "Live", icon: Radio },
  { to: "/register", label: "Register", icon: UserPlus },
  { to: "/resources", label: "Library", icon: BookOpen },
  { to: "/shop", label: "Shop", icon: ShoppingBag },
];

export default function MobileAppNav() {
  const { pathname } = useLocation();
  if (["/church-admin", "/super-admin", "/admin/scanner"].includes(pathname)) return null;
  return (
    <nav aria-label="App navigation" className="mobile-app-nav lg:hidden">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) =>
          `flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${isActive ? "text-gold" : "text-muted-foreground"}`}>
          <Icon className="h-5 w-5" /><span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
