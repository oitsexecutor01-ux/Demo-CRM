import assert from "node:assert/strict";
import { test } from "node:test";
import { systemPrisma as db } from "../src/lib/prisma";
import {
  getProductionAccessForUser,
  requireProductionAccess,
  PRODUCTION_FEATURE_KEY,
  PRODUCTION_AVAILABLE_NOTIFICATION_TITLE,
} from "../src/lib/feature-launch";
import { POST as featureLaunchPost } from "../src/app/api/platform-admin/feature-launch/route";
import { POST as announcementsPost } from "../src/app/api/platform-admin/announcements/route";
import { PLATFORM_COOKIE, signPlatformToken } from "../src/lib/platform-admin-auth";

const founderUser = {
  id: "user-founder-1",
  organizationId: "org-1",
  role: "FOUNDER_ADMIN" as const,
  isOwner: true,
  isActive: true,
};

const salesManagerUser = {
  id: "user-manager-1",
  organizationId: "org-1",
  role: "SALES_MANAGER" as const,
  isOwner: false,
  isActive: true,
};

const salesStaffUser = {
  id: "user-staff-1",
  organizationId: "org-1",
  role: "SALES_STAFF" as const,
  isOwner: false,
  isActive: true,
};

test("Production is gated before launch and enforces role permissions after launch", async (t) => {
  const origFindFeature = db.featureLaunch.findUnique;
  const origFindAccess = db.featureLaunchAccess.findUnique;
  t.after(() => {
    Reflect.set(db.featureLaunch, "findUnique", origFindFeature);
    Reflect.set(db.featureLaunchAccess, "findUnique", origFindAccess);
  });

  // 1. Before launch (no FeatureLaunch row / DISABLED)
  Reflect.set(db.featureLaunch, "findUnique", async () => null);
  Reflect.set(db.featureLaunchAccess, "findUnique", async () => null);

  const beforeFounder = await getProductionAccessForUser(founderUser);
  assert.equal(beforeFounder.launchedForUser, false);
  assert.equal(beforeFounder.canAccess, false);
  const blockedBefore = await requireProductionAccess(founderUser);
  assert.equal(blockedBefore.errorResponse?.status, 403);
  const blockedJson = await blockedBefore.errorResponse!.json();
  assert.equal(blockedJson.comingSoon, true);

  // 2. Launch to Selected Users (only salesManagerUser and salesStaffUser selected)
  Reflect.set(db.featureLaunch, "findUnique", async () => ({ mode: "SELECTED_USERS" }));
  Reflect.set(db.featureLaunchAccess, "findUnique", async ({ where }: { where: { featureKey_userId: { userId: string } } }) => {
    const uid = where.featureKey_userId.userId;
    return uid === salesManagerUser.id || uid === salesStaffUser.id ? { id: `grant-${uid}` } : null;
  });

  const selectedManager = await getProductionAccessForUser(salesManagerUser);
  assert.equal(selectedManager.launchedForUser, true);
  assert.equal(selectedManager.hasRolePermission, true);
  assert.equal(selectedManager.canAccess, true);

  const unselectedFounder = await getProductionAccessForUser(founderUser);
  assert.equal(unselectedFounder.launchedForUser, false);
  assert.equal(unselectedFounder.canAccess, false);

  const selectedStaffWithoutRolePerm = await getProductionAccessForUser(salesStaffUser);
  assert.equal(selectedStaffWithoutRolePerm.launchedForUser, true);
  assert.equal(selectedStaffWithoutRolePerm.hasRolePermission, false);
  assert.equal(selectedStaffWithoutRolePerm.canAccess, false);
  const staffDenied = await requireProductionAccess(salesStaffUser);
  assert.equal(staffDenied.errorResponse?.status, 403);

  // 3. Launch All: active users with role permission get access; SALES_STAFF without permission still denied
  Reflect.set(db.featureLaunch, "findUnique", async () => ({ mode: "ALL_USERS" }));
  const allFounder = await getProductionAccessForUser(founderUser);
  assert.equal(allFounder.canAccess, true);
  assert.equal(allFounder.canWrite, true);

  const allStaff = await getProductionAccessForUser(salesStaffUser);
  assert.equal(allStaff.canAccess, false);

  const inactiveManager = await getProductionAccessForUser({ ...salesManagerUser, isActive: false });
  assert.equal(inactiveManager.launchedForUser, false);
  assert.equal(inactiveManager.canAccess, false);
});

test("Platform Admin Launch All notifies only active permitted users with 'Production is now available'", async (t) => {
  const token = await signPlatformToken();
  const origFindUsers = db.user.findMany;
  const origFindNotifs = db.inAppNotification.findMany;
  const origTx = db.$transaction;
  t.after(() => {
    Reflect.set(db.user, "findMany", origFindUsers);
    Reflect.set(db.inAppNotification, "findMany", origFindNotifs);
    Reflect.set(db, "$transaction", origTx);
  });

  Reflect.set(db.user, "findMany", async () => [
    { id: "u1", organizationId: "org-1", role: "FOUNDER_ADMIN", roleTitle: null, isOwner: true, manageTeam: true, permissions: [] },
    { id: "u2", organizationId: "org-1", role: "SALES_STAFF", roleTitle: null, isOwner: false, manageTeam: false, permissions: [] },
    { id: "u3", organizationId: "org-2", role: "DELIVERY_STAFF", roleTitle: null, isOwner: false, manageTeam: false, permissions: [] },
  ]);
  Reflect.set(db.inAppNotification, "findMany", async () => []);

  let createdNotifications: Array<{ userId: string; title: string; featureKey: string; href: string }> = [];
  let launchedMode = "";

  Reflect.set(db, "$transaction", async (fn: (tx: unknown) => Promise<void>) => {
    await fn({
      featureLaunch: {
        upsert: async ({ update }: { update: { mode: string } }) => {
          launchedMode = update.mode;
        },
      },
      inAppNotification: {
        createMany: async ({ data }: { data: typeof createdNotifications }) => {
          createdNotifications = data;
        },
      },
    });
  });

  const req = new Request("http://localhost/api/platform-admin/feature-launch", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: `${PLATFORM_COOKIE}=${token}`,
    },
    body: JSON.stringify({ action: "launch_all" }),
  });

  const res = await featureLaunchPost(req);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(launchedMode, "ALL_USERS");
  assert.equal(body.eligibleCount, 2);
  assert.equal(body.notifiedCount, 2);
  assert.deepEqual(
    createdNotifications.map((n) => n.userId),
    ["u1", "u3"],
  );
  assert.equal(createdNotifications[0].title, PRODUCTION_AVAILABLE_NOTIFICATION_TITLE);
  assert.equal(createdNotifications[0].featureKey, PRODUCTION_FEATURE_KEY);
  assert.equal(createdNotifications[0].href, "/production");
});

test("Platform Admin Announcements publish New Feature / Festival Greeting / General Update without changing feature access", async (t) => {
  const token = await signPlatformToken();
  const origCreateAnnouncement = db.announcement.create;
  const origFindUsers = db.user.findMany;
  const origFeatureUpsert = db.featureLaunch.upsert;
  let featureTouched = false;

  t.after(() => {
    Reflect.set(db.announcement, "create", origCreateAnnouncement);
    Reflect.set(db.user, "findMany", origFindUsers);
    Reflect.set(db.featureLaunch, "upsert", origFeatureUpsert);
  });

  Reflect.set(db.featureLaunch, "upsert", async () => {
    featureTouched = true;
    return {};
  });
  Reflect.set(db.user, "findMany", async () => [{ id: "u1", organizationId: "org-1" }]);
  Reflect.set(db.announcement, "create", async ({ data }: { data: { category: string; title: string; message: string; audience: string; publishedByEmail: string } }) => ({
    id: "ann-1",
    category: data.category,
    title: data.title,
    message: data.message,
    audience: data.audience,
    publishedByEmail: data.publishedByEmail,
    publishedAt: new Date("2026-12-17T10:00:00Z"),
    _count: { recipients: data.audience === "SELECTED_USERS" ? 1 : 0 },
  }));

  const req = new Request("http://localhost/api/platform-admin/announcements", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: `${PLATFORM_COOKIE}=${token}`,
    },
    body: JSON.stringify({
      category: "FESTIVAL_GREETING",
      title: "Happy Pongal!",
      message: "Wishing your team a wonderful Pongal.",
      audience: "SELECTED_USERS",
      userIds: ["u1"],
    }),
  });

  const res = await announcementsPost(req);
  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.announcement.category, "FESTIVAL_GREETING");
  assert.equal(json.announcement.audience, "SELECTED_USERS");
  assert.equal(json.announcement.recipientCount, 1);
  assert.equal(featureTouched, false);
});
