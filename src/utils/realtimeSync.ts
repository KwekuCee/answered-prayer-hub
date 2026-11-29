export const REALTIME_TABLE_QUERY_KEYS: Record<string, readonly string[][]> = {
  members: [["all-attendees"], ["attendees"], ["all-churches"]],
  inviters: [["inviters"], ["all-inviters"], ["all-churches"]],
  churches: [["churches-list"], ["all-churches"], ["church"], ["church-admin-church-options"]],
  testimonials: [["live-testimonials"], ["live-testimonies-grid"]],
  prayer_points: [["all-prayer-points"]],
  prayer_wall: [["prayer-wall-requests"]],
  resources: [["resources"], ["all-resources"]],
  programs: [["active-program"], ["all-programs"]],
  bus_points: [["busPoints"], ["all-bus-points"]],
  live_stream_settings: [["live-stream"], ["live-stream-settings"]],
  live_participants: [["live-participants"]],
  shop_products: [["shop-products-public"], ["admin-shop-products"]],
  shop_settings: [["shop-settings-public"], ["admin-shop-settings"]],
  shop_orders: [["admin-shop-orders"], ["shop-products-public"], ["admin-shop-products"]],
  special_choirs: [["all-churches"], ["audit-logs"]],
  dignitaries: [["all-attendees"], ["audit-logs"]],
  audit_logs: [["audit-logs"], ["church-admin-audit-logs"]],
};

export const FORM_TYPE_QUERY_KEYS: Record<string, readonly string[][]> = {
  testimony: [["live-testimonials"], ["live-testimonies-grid"]],
  member_registration: [["all-attendees"], ["attendees"], ["inviters"], ["all-inviters"], ["all-churches"]],
  choir_registration: [["all-churches"], ["audit-logs"]],
  dignitary_registration: [["all-attendees"], ["audit-logs"]],
  prayer_point: [["all-prayer-points"]],
  prayer_wall: [["prayer-wall-requests"]],
  prayer_wall_pray: [["prayer-wall-requests"]],
  live_participant: [["live-participants"]],
  shop_order: [["admin-shop-orders"], ["shop-products-public"], ["admin-shop-products"]],
};

export function getQueryKeysForTable(table: string): string[][] {
  const keys = REALTIME_TABLE_QUERY_KEYS[table];
  return keys ? keys.map((k) => [...k]) : [];
}

export function getQueryKeysForSyncedFormTypes(formTypes: string[]): string[][] {
  const seen = new Set<string>();
  const merged: string[][] = [];
  for (const formType of formTypes) {
    const keys = FORM_TYPE_QUERY_KEYS[formType] || [];
    for (const key of keys) {
      const sig = key.join(":");
      if (!seen.has(sig)) {
        seen.add(sig);
        merged.push([...key]);
      }
    }
  }
  return merged;
}

export const REALTIME_WATCHED_TABLES = Object.keys(REALTIME_TABLE_QUERY_KEYS);
