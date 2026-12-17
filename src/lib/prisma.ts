import { currentTenantContext } from "./tenant-context";
import { scopeTenantQuery } from "./tenant-query";
import type { PrismaClient } from "@prisma/client";
import { loadPrismaRuntime } from "./prisma-runtime";

const { Prisma, PrismaClient: CurrentPrismaClient } = loadPrismaRuntime();

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaSchemaKey: string | undefined;
};

// Fast Refresh preserves globals after `prisma generate`. A client created with
// the previous schema does not have newly generated model delegates or fields.
const schemaKey = JSON.stringify(Prisma.dmmf.datamodel);
const cachedExtensions = globalForPrisma.prisma
  ? Reflect.get(globalForPrisma.prisma, "_extensions") as { isEmpty?: () => boolean } | undefined
  : undefined;
const cachedClientIsExtended = cachedExtensions?.isEmpty?.() === false;
if (globalForPrisma.prisma && (cachedClientIsExtended || globalForPrisma.prismaSchemaKey !== schemaKey ||
    (Prisma.dmmf.datamodel.models.some(model => model.name === "DataFolder") && !globalForPrisma.prisma.dataFolder) ||
    (Prisma.dmmf.datamodel.models.some(model => model.name === "WhatsAppConnection") && !globalForPrisma.prisma.whatsAppConnection) ||
    (Prisma.dmmf.datamodel.models.some(model => model.name === "FeatureLaunch") && !globalForPrisma.prisma.featureLaunch) ||
    (Prisma.dmmf.datamodel.models.some(model => model.name === "FinanceTransaction") && !globalForPrisma.prisma.financeTransaction) ||
    !globalForPrisma.prisma.organization)) {
  // Existing background workers may still hold the previous instance. Do not
  // disconnect it while their requests are in flight.
  globalForPrisma.prisma = undefined;
}

const basePrisma =
  globalForPrisma.prisma ??
  new CurrentPrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = basePrisma;
  globalForPrisma.prismaSchemaKey = schemaKey;
}

// Authentication uses the base client to resolve a verified user's organization.
export const systemPrisma = basePrisma;
const scopedClient = basePrisma.$extends({ query: { $allModels: {
  async $allOperations({ model, operation, args, query }) {
    const context = currentTenantContext();
    if (context?.organizationId === null) return query(args);
    const organizationId = context?.organizationId ?? await requestOrganizationId();
    if (!organizationId) throw new Error("CRM_ORGANIZATION_REQUIRED");
    return query(scopeTenantQuery(model, operation, args, organizationId) as typeof args);
  },
} } });
// Preserve generated delegate signatures, including Prisma transaction overloads.
export const prisma = scopedClient as unknown as PrismaClient;

const requestTenants = new WeakMap<object, Promise<string | null>>();
async function requestOrganizationId(): Promise<string | null> {
  const { cookies } = await import("next/headers");
  const store = await cookies();
  let pending = requestTenants.get(store);
  if (!pending) {
    pending = (async () => {
      const { getSession } = await import("./auth");
      const session = await getSession();
      if (!session) return null;
      const user = await basePrisma.user.findUnique({ where: { id: session.sub, organization: { isSuspended: false } }, select: { organizationId: true, isActive: true } });
      return user?.isActive ? user.organizationId : null;
    })();
    requestTenants.set(store, pending);
  }
  return pending;
}
