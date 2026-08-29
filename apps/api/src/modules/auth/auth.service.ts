import { randomUUID } from "node:crypto";
import { compare, hash } from "bcryptjs";

import { LocationType } from "../../generated/prisma/enums.js";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import {
  createAccessToken,
  createRefreshToken,
  getRefreshExpiry,
  hashToken,
  verifyRefreshToken,
} from "../../lib/tokens.js";
import type { LoginInput, RegisterInput } from "./auth.schemas.js";

type RequestMetadata = {
  ipAddress: string | undefined;
  userAgent: string | undefined;
};

const userInclude = {
  tenant: {
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      piecesPerGanda: true,
      gandaPerToda: true,
      factoryGandaPerToda: true,
    },
  },
  roles: {
    select: {
      role: {
        select: {
          name: true,
          permissions: true,
        },
      },
    },
  },
} as const;

export async function registerTenant(
  input: RegisterInput,
  metadata: RequestMetadata,
) {
  const tenantId = randomUUID();
  const ownerRoleId = randomUUID();
  const userId = randomUUID();
  const sessionId = randomUUID();
  const slug = createTenantSlug(input.businessName);
  const passwordHash = await hash(input.password, 12);
  const refreshToken = createRefreshToken({ tenantId, userId, sessionId });
  const trialEndsAt = new Date();
  trialEndsAt.setDate(trialEndsAt.getDate() + 30);

  const existingTenant = await prisma.tenant.findUnique({ where: { slug } });
  if (existingTenant) {
    throw new HttpError(
      409,
      "BUSINESS_ALREADY_EXISTS",
      "A business with this name already exists",
    );
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.tenant.create({
      data: {
        id: tenantId,
        name: input.businessName,
        slug,
      },
    });

    await transaction.subscription.create({
      data: { tenantId, trialEndsAt },
    });

    await transaction.role.create({
      data: {
        id: ownerRoleId,
        tenantId,
        name: "Owner",
        permissions: ["*"],
      },
    });

    await transaction.role.createMany({
      data: [
        {
          tenantId,
          name: "Manager",
          permissions: [
            "masters.manage",
            "stock.manage",
            "reports.view",
            "users.view",
            "wages.view",
            "wages.manage",
            "wages.pay",
          ],
        },
        {
          tenantId,
          name: "Operator",
          permissions: [
            "masters.view",
            "stock.manage",
            "reports.view",
            "wages.view",
          ],
        },
        {
          tenantId,
          name: "Viewer",
          permissions: ["masters.view", "stock.view", "reports.view"],
        },
      ],
    });

    await transaction.user.create({
      data: {
        id: userId,
        tenantId,
        name: input.ownerName,
        phone: input.phone,
        email: input.email || null,
        passwordHash,
      },
    });

    await transaction.userRole.create({
      data: {
        userId,
        roleId: ownerRoleId,
      },
    });

    await transaction.stockLocation.createMany({
      data: [
        {
          tenantId,
          name: "Opening Control",
          type: LocationType.CONTROL,
        },
        {
          tenantId,
          name: "Factory Stock",
          type: LocationType.FACTORY,
        },
        {
          tenantId,
          name: "Main Warehouse",
          type: LocationType.WAREHOUSE,
        },
        {
          tenantId,
          name: "Rejected Stock",
          type: LocationType.REJECT,
        },
        {
          tenantId,
          name: "Process Allowance",
          type: LocationType.PROCESS_LOSS,
        },
        {
          tenantId,
          name: "Dispatch",
          type: LocationType.DISPATCH,
        },
      ],
    });

    await transaction.size.createMany({
      data: ["2", "2.2", "2.4", "2.6", "2.8", "3"].map(
        (name, sortOrder) => ({ tenantId, name, sortOrder }),
      ),
    });

    await transaction.packingType.createMany({
      data: [78, 72, 62, 50, 40].map((gandaPerToda) => ({
        tenantId,
        name: `${gandaPerToda} Ganda Toda`,
        piecesPerGanda: 4,
        gandaPerToda,
      })),
    });

    await transaction.productionStage.createMany({
      data: ["Sadai", "Judai", "Chhatai", "Chaklai"].map((name, sequence) => ({
        tenantId,
        name,
        sequence: sequence + 1,
      })),
    });

    await transaction.refreshSession.create({
      data: {
        id: sessionId,
        tenantId,
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: getRefreshExpiry(),
        ipAddress: metadata.ipAddress ?? null,
        userAgent: metadata.userAgent ?? null,
      },
    });
  });

  const user = await getActiveUser(userId, tenantId);

  return createAuthResult(user, refreshToken);
}

export async function login(input: LoginInput, metadata: RequestMetadata) {
  const user = await prisma.user.findFirst({
    where: {
      phone: input.phone,
      tenant: {
        slug: input.businessSlug,
      },
    },
    include: userInclude,
  });

  if (!user || !(await compare(input.password, user.passwordHash))) {
    throw new HttpError(
      401,
      "INVALID_CREDENTIALS",
      "Business code, phone number or password is incorrect",
    );
  }

  assertAccountIsActive(user);

  const sessionId = randomUUID();
  const refreshToken = createRefreshToken({
    tenantId: user.tenantId,
    userId: user.id,
    sessionId,
  });

  await prisma.refreshSession.create({
    data: {
      id: sessionId,
      tenantId: user.tenantId,
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: getRefreshExpiry(),
      ipAddress: metadata.ipAddress ?? null,
      userAgent: metadata.userAgent ?? null,
    },
  });

  return createAuthResult(user, refreshToken);
}

export async function refreshSession(
  currentRefreshToken: string,
  metadata: RequestMetadata,
) {
  const claims = verifyRefreshToken(currentRefreshToken);
  const session = await prisma.refreshSession.findUnique({
    where: { id: claims.sessionId },
    include: {
      user: {
        include: userInclude,
      },
    },
  });

  if (
    !session ||
    session.userId !== claims.userId ||
    session.tenantId !== claims.tenantId ||
    session.revokedAt ||
    session.expiresAt <= new Date()
  ) {
    throw new HttpError(401, "SESSION_EXPIRED", "Session has expired");
  }

  if (session.tokenHash !== hashToken(currentRefreshToken)) {
    await prisma.refreshSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    throw new HttpError(401, "SESSION_REUSED", "Session is no longer valid");
  }

  assertAccountIsActive(session.user);

  const nextRefreshToken = createRefreshToken({
    tenantId: session.tenantId,
    userId: session.userId,
    sessionId: session.id,
  });

  await prisma.refreshSession.update({
    where: { id: session.id },
    data: {
      tokenHash: hashToken(nextRefreshToken),
      expiresAt: getRefreshExpiry(),
      lastUsedAt: new Date(),
      ipAddress: metadata.ipAddress ?? null,
      userAgent: metadata.userAgent ?? null,
    },
  });

  return createAuthResult(session.user, nextRefreshToken);
}

export async function revokeSession(refreshToken: string | undefined) {
  if (!refreshToken) return;

  try {
    const claims = verifyRefreshToken(refreshToken);
    await prisma.refreshSession.updateMany({
      where: {
        id: claims.sessionId,
        userId: claims.userId,
        tenantId: claims.tenantId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  } catch {
    // Logout remains idempotent even if the cookie has expired.
  }
}

export async function getCurrentUser(userId: string, tenantId: string) {
  const user = await getActiveUser(userId, tenantId);
  return serializeUser(user);
}

async function getActiveUser(userId: string, tenantId: string) {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      tenantId,
    },
    include: userInclude,
  });

  if (!user) {
    throw new HttpError(401, "USER_NOT_FOUND", "User account was not found");
  }

  assertAccountIsActive(user);
  return user;
}

function assertAccountIsActive(user: {
  status: string;
  tenant: { status: string };
}) {
  if (user.status !== "ACTIVE") {
    throw new HttpError(403, "USER_DISABLED", "User account is disabled");
  }

  if (!["TRIAL", "ACTIVE"].includes(user.tenant.status)) {
    throw new HttpError(403, "TENANT_SUSPENDED", "Business account is suspended");
  }
}

function createAuthResult(
  user: Awaited<ReturnType<typeof getActiveUser>>,
  refreshToken: string,
) {
  return {
    accessToken: createAccessToken({
      tenantId: user.tenantId,
      userId: user.id,
    }),
    refreshToken,
    user: serializeUser(user),
  };
}

function serializeUser(user: Awaited<ReturnType<typeof getActiveUser>>) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email,
    roles: user.roles.map(({ role }) => role.name),
    tenant: user.tenant,
  };
}

function createTenantSlug(name: string) {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 55);

  return `${base || "business"}-${randomUUID().slice(0, 6)}`;
}
