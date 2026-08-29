import { hash } from "bcryptjs";
import { Router, type Request } from "express";
import { z, type ZodType } from "zod";

import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/authorize.js";

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^\+?[0-9]{6,15}$/),
  email: z.union([z.email(), z.literal("")]).optional(),
  password: z.string().min(8).max(72),
  roleId: z.string().min(1),
});

const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    status: z.enum(["ACTIVE", "DISABLED"]).optional(),
    roleId: z.string().min(1).optional(),
    password: z.string().min(8).max(72).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "No changes provided");

const businessSchema = z.object({
  name: z.string().trim().min(2).max(160),
  piecesPerGanda: z.coerce.number().int().positive().max(100),
  gandaPerToda: z.coerce.number().int().positive().max(1000),
  factoryGandaPerToda: z.coerce.number().int().positive().max(1000),
});

const planSchema = z.object({
  plan: z.enum(["BASIC", "STANDARD", "BUSINESS"]),
});

const planDetails = {
  BASIC: { name: "Basic", monthlyPrice: 299, maxUsers: 2 },
  STANDARD: { name: "Standard", monthlyPrice: 499, maxUsers: 5 },
  BUSINESS: { name: "Business", monthlyPrice: 799, maxUsers: 15 },
} as const;

export const accountRouter = Router();
accountRouter.use(authenticate);

accountRouter.get("/", async (request, response) => {
  const auth = getAuth(request);
  const tenant = await prisma.tenant.findUnique({
    where: { id: auth.tenantId },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      piecesPerGanda: true,
      gandaPerToda: true,
      factoryGandaPerToda: true,
      createdAt: true,
      subscription: true,
      _count: { select: { users: true } },
    },
  });

  if (!tenant) {
    throw new HttpError(404, "TENANT_NOT_FOUND", "Business was not found");
  }

  response.json({
    tenant,
    plans: planDetails,
  });
});

accountRouter.get(
  "/users",
  requirePermission("users.view"),
  async (request, response) => {
    const auth = getAuth(request);
    const [users, roles] = await Promise.all([
      prisma.user.findMany({
        where: { tenantId: auth.tenantId },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          status: true,
          createdAt: true,
          roles: {
            select: {
              role: {
                select: { id: true, name: true, permissions: true },
              },
            },
          },
        },
        orderBy: [{ status: "asc" }, { name: "asc" }],
      }),
      prisma.role.findMany({
        where: { tenantId: auth.tenantId },
        select: { id: true, name: true, permissions: true },
        orderBy: { name: "asc" },
      }),
    ]);
    response.json({ users, roles });
  },
);

accountRouter.post(
  "/users",
  requirePermission("users.manage"),
  async (request, response) => {
    const auth = getAuth(request);
    const input = parse(createUserSchema, request.body);
    const [role, subscription, userCount] = await Promise.all([
      getRole(auth.tenantId, input.roleId),
      getSubscription(auth.tenantId),
      prisma.user.count({ where: { tenantId: auth.tenantId } }),
    ]);

    const limit = planDetails[subscription.plan].maxUsers;
    if (userCount >= limit) {
      throw new HttpError(
        403,
        "USER_LIMIT_REACHED",
        `${planDetails[subscription.plan].name} plan allows ${limit} users`,
      );
    }

    const passwordHash = await hash(input.password, 12);
    const user = await prisma.$transaction(async (transaction) => {
      const created = await transaction.user.create({
        data: {
          tenantId: auth.tenantId,
          name: input.name,
          phone: input.phone,
          email: input.email || null,
          passwordHash,
        },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          status: true,
        },
      });
      await transaction.userRole.create({
        data: { userId: created.id, roleId: role.id },
      });
      await transaction.auditLog.create({
        data: {
          tenantId: auth.tenantId,
          userId: auth.userId,
          action: "USER_CREATED",
          entityType: "User",
          entityId: created.id,
          after: { name: created.name, phone: created.phone, role: role.name },
          ipAddress: request.ip ?? null,
        },
      });
      return created;
    });

    response.status(201).json({ user });
  },
);

accountRouter.patch(
  "/users/:id",
  requirePermission("users.manage"),
  async (request, response) => {
    const auth = getAuth(request);
    const userId = request.params.id;
    if (typeof userId !== "string" || !userId) {
      throw new HttpError(400, "VALIDATION_ERROR", "User id is required");
    }
    const input = parse(updateUserSchema, request.body);

    if (userId === auth.userId && input.status === "DISABLED") {
      throw new HttpError(
        400,
        "CANNOT_DISABLE_SELF",
        "You cannot disable your own account",
      );
    }

    const existing = await prisma.user.findFirst({
      where: { id: userId, tenantId: auth.tenantId },
      select: { id: true, name: true, status: true },
    });
    if (!existing) {
      throw new HttpError(404, "USER_NOT_FOUND", "User was not found");
    }

    const role = input.roleId
      ? await getRole(auth.tenantId, input.roleId)
      : null;
    const passwordHash = input.password
      ? await hash(input.password, 12)
      : undefined;

    await prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: userId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(passwordHash !== undefined ? { passwordHash } : {}),
        },
      });

      if (role) {
        await transaction.userRole.deleteMany({ where: { userId } });
        await transaction.userRole.create({
          data: { userId, roleId: role.id },
        });
      }

      await transaction.auditLog.create({
        data: {
          tenantId: auth.tenantId,
          userId: auth.userId,
          action: "USER_UPDATED",
          entityType: "User",
          entityId: userId,
          before: existing,
          after: {
            ...(input.name ? { name: input.name } : {}),
            ...(input.status ? { status: input.status } : {}),
            ...(role ? { role: role.name } : {}),
            ...(input.password ? { passwordChanged: true } : {}),
          },
          ipAddress: request.ip ?? null,
        },
      });
    });

    response.json({ success: true });
  },
);

accountRouter.patch(
  "/business",
  requirePermission("business.manage"),
  async (request, response) => {
    const auth = getAuth(request);
    const input = parse(businessSchema, request.body);
    const before = await prisma.tenant.findUniqueOrThrow({
      where: { id: auth.tenantId },
      select: { name: true, piecesPerGanda: true, gandaPerToda: true, factoryGandaPerToda: true },
    });
    const tenant = await prisma.$transaction(async (transaction) => {
      const updated = await transaction.tenant.update({
        where: { id: auth.tenantId },
        data: input,
        select: { name: true, piecesPerGanda: true, gandaPerToda: true, factoryGandaPerToda: true },
      });
      await transaction.auditLog.create({
        data: {
          tenantId: auth.tenantId,
          userId: auth.userId,
          action: "BUSINESS_UPDATED",
          entityType: "Tenant",
          entityId: auth.tenantId,
          before,
          after: updated,
          ipAddress: request.ip ?? null,
        },
      });
      return updated;
    });
    response.json({ tenant });
  },
);

accountRouter.patch(
  "/subscription",
  requirePermission("billing.manage"),
  async (request, response) => {
    const auth = getAuth(request);
    const input = parse(planSchema, request.body);
    const subscription = await getSubscription(auth.tenantId);
    const currentUsers = await prisma.user.count({
      where: { tenantId: auth.tenantId, status: "ACTIVE" },
    });
    const limit = planDetails[input.plan].maxUsers;
    if (currentUsers > limit) {
      throw new HttpError(
        400,
        "PLAN_USER_LIMIT",
        `Disable users before switching to a ${limit}-user plan`,
      );
    }

    const updated = await prisma.$transaction(async (transaction) => {
      const result = await transaction.subscription.update({
        where: { tenantId: auth.tenantId },
        data: { plan: input.plan },
      });
      await transaction.auditLog.create({
        data: {
          tenantId: auth.tenantId,
          userId: auth.userId,
          action: "PLAN_CHANGED",
          entityType: "Subscription",
          entityId: subscription.id,
          before: { plan: subscription.plan },
          after: { plan: result.plan },
          ipAddress: request.ip ?? null,
        },
      });
      return result;
    });
    response.json({ subscription: updated });
  },
);

accountRouter.get(
  "/audit",
  requirePermission("audit.view"),
  async (request, response) => {
    const auth = getAuth(request);
    const logs = await prisma.auditLog.findMany({
      where: { tenantId: auth.tenantId },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    response.json({ logs });
  },
);

async function getRole(tenantId: string, roleId: string) {
  const role = await prisma.role.findFirst({
    where: { id: roleId, tenantId },
    select: { id: true, name: true },
  });
  if (!role) {
    throw new HttpError(400, "INVALID_ROLE", "Role was not found");
  }
  return role;
}

async function getSubscription(tenantId: string) {
  const subscription = await prisma.subscription.findUnique({
    where: { tenantId },
  });
  if (!subscription) {
    throw new HttpError(
      404,
      "SUBSCRIPTION_NOT_FOUND",
      "Subscription was not found",
    );
  }
  return subscription;
}

function parse<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message ?? "Invalid account data",
    );
  }
  return result.data;
}

function getAuth(request: Request) {
  if (!request.auth) {
    throw new HttpError(401, "AUTH_REQUIRED", "Authentication is required");
  }
  return request.auth;
}
