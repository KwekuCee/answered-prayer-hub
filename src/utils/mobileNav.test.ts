import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MOBILE_NAV_ITEMS,
  isMobileNavItemActive,
  shouldShowMobileAppNav,
} from "./mobileNav.ts";

describe("mobileNav helpers", () => {
  it("hides mobile bottom nav on admin portals and shows on public routes", () => {
    assert.equal(shouldShowMobileAppNav("/"), true);
    assert.equal(shouldShowMobileAppNav("/register"), true);
    assert.equal(shouldShowMobileAppNav("/shop"), true);
    assert.equal(shouldShowMobileAppNav("/resources"), true);
    assert.equal(shouldShowMobileAppNav("/live"), true);
    assert.equal(shouldShowMobileAppNav("/share-testimony"), true);

    assert.equal(shouldShowMobileAppNav("/admin"), false);
    assert.equal(shouldShowMobileAppNav("/admin/scanner"), false);
    assert.equal(shouldShowMobileAppNav("/church-admin"), false);
    assert.equal(shouldShowMobileAppNav("/super-admin"), false);
  });

  it("matches active mobile navigation tab strictly by route", () => {
    assert.equal(isMobileNavItemActive("/", "/"), true);
    assert.equal(isMobileNavItemActive("/register", "/"), false);
    assert.equal(isMobileNavItemActive("/register", "/register"), true);
    assert.equal(isMobileNavItemActive("/shop/items", "/shop"), true);
    assert.equal(MOBILE_NAV_ITEMS.length, 5);
    assert.equal(
      MOBILE_NAV_ITEMS.some((item) => item.to === "/share-testimony"),
      false,
    );
  });
});
