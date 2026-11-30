export const ADMIN_REGISTER_AUTH_CODE = "KSW2026";
export const INVITER_DEFAULT_AUTH_CODE = "100PRAYER";

export function validateAdminRegisterAuthCode(code: string): boolean {
  return String(code ?? "").trim() === ADMIN_REGISTER_AUTH_CODE;
}
