export interface MobileNavItem {
  id: "home" | "register" | "resources" | "shop" | "live";
  label: string;
  to: string;
}

export const MOBILE_NAV_ITEMS: readonly MobileNavItem[] = [
  { id: "home", label: "Home", to: "/" },
  { id: "register", label: "Register", to: "/register" },
  { id: "resources", label: "Resources", to: "/resources" },
  { id: "shop", label: "Shop", to: "/shop" },
  { id: "live", label: "Live", to: "/live" },
] as const;

const ADMIN_PATH_PREFIXES = ["/admin", "/church-admin", "/super-admin"];

export function shouldShowMobileAppNav(pathname: string): boolean {
  const cleanPath = String(pathname || "/").split("?")[0].split("#")[0].toLowerCase();
  return !ADMIN_PATH_PREFIXES.some(
    (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`),
  );
}

export function isMobileNavItemActive(pathname: string, itemPath: string): boolean {
  const cleanPath = String(pathname || "/").split("?")[0].split("#")[0].toLowerCase();
  const cleanTarget = itemPath.toLowerCase();
  if (cleanTarget === "/") {
    return cleanPath === "/";
  }
  return cleanPath === cleanTarget || cleanPath.startsWith(`${cleanTarget}/`);
}
