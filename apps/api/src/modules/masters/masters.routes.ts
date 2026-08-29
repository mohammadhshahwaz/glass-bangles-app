import { Router } from "express";
import { z, type ZodType } from "zod";

import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/authorize.js";
import { requireActiveSubscription } from "../../middleware/subscription.js";

const optionalText = (max: number) =>
  z.union([z.string().trim().max(max), z.literal("")]).optional();

const categorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: optionalText(30),
});

const designSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().min(1).max(40),
  colorIds: z.array(z.string().min(1)).max(200).optional(),
});

const sizeSchema = z.object({
  name: z.string().trim().min(1).max(20),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

const colorSchema = z.object({
  name: z.string().trim().min(1).max(60),
  code: optionalText(30),
  hex: z
    .union([
      z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a valid hex color"),
      z.literal(""),
    ])
    .optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

const packingTypeSchema = z.object({
  name: z.string().trim().min(1).max(80),
  piecesPerGanda: z.coerce.number().int().positive().default(4),
  gandaPerToda: z.coerce.number().int().positive(),
});

const workerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: optionalText(20),
  address: optionalText(255),
});

const stageSchema = z.object({
  name: z.string().trim().min(1).max(100),
  sequence: z.coerce.number().int().min(0).default(0),
});

const customerSchema = z.object({
  name: z.string().trim().min(1).max(160),
  phone: optionalText(20),
  address: optionalText(255),
});

const resourceSchema = z.enum([
  "categories",
  "designs",
  "sizes",
  "colors",
  "packing-types",
  "workers",
  "stages",
  "customers",
]);

type MasterResource = z.infer<typeof resourceSchema>;

export const mastersRouter = Router();
mastersRouter.use(authenticate);
mastersRouter.use(requireActiveSubscription);
mastersRouter.use((request, response, next) =>
  requirePermission(
    request.method === "GET" ? "masters.view" : "masters.manage",
  )(request, response, next),
);

mastersRouter.get("/", async (request, response) => {
  const tenantId = getTenantId(request);

  const [
    categories,
    designs,
    sizes,
    colors,
    packingTypes,
    workers,
    stages,
    customers,
  ] = await prisma.$transaction([
    prisma.category.findMany({
      where: { tenantId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    }),
    prisma.design.findMany({
      where: { tenantId },
      include: {
        category: { select: { id: true, name: true } },
        designColors: { select: { colorId: true } },
      },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    }),
    prisma.size.findMany({
      where: { tenantId },
      orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.color.findMany({
      where: { tenantId },
      orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.packingType.findMany({
      where: { tenantId },
      orderBy: [{ isActive: "desc" }, { gandaPerToda: "desc" }],
    }),
    prisma.worker.findMany({
      where: { tenantId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    }),
    prisma.productionStage.findMany({
      where: { tenantId },
      orderBy: [{ isActive: "desc" }, { sequence: "asc" }, { name: "asc" }],
    }),
    prisma.customer.findMany({
      where: { tenantId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    }),
  ]);

  response.json({
    categories,
    designs: designs.map(({ designColors, ...design }) => ({
      ...design,
      colorIds: designColors.map((entry) => entry.colorId),
    })),
    sizes,
    colors,
    packingTypes,
    workers,
    stages,
    customers,
  });
});

mastersRouter.post("/:resource", async (request, response) => {
  const tenantId = getTenantId(request);
  const resource = parseResource(request.params.resource);
  const created = await createMaster(tenantId, resource, request.body);
  response.status(201).json({ item: created });
});

mastersRouter.patch("/:resource/:id", async (request, response) => {
  const tenantId = getTenantId(request);
  const resource = parseResource(request.params.resource);
  await updateMaster(tenantId, resource, request.params.id, request.body);
  response.json({ success: true });
});

mastersRouter.delete("/:resource/:id", async (request, response) => {
  const tenantId = getTenantId(request);
  const resource = parseResource(request.params.resource);
  await setMasterActive(tenantId, resource, request.params.id, false);
  response.status(204).send();
});

async function createMaster(
  tenantId: string,
  resource: MasterResource,
  body: unknown,
) {
  switch (resource) {
    case "categories": {
      const data = parse(categorySchema, body);
      return prisma.category.create({
        data: { tenantId, name: data.name, code: data.code || null },
      });
    }
    case "designs": {
      const data = parse(designSchema, body);
      await assertCategory(tenantId, data.categoryId);
      const colorIds = await assertColors(tenantId, data.colorIds ?? []);
      return prisma.design.create({
        data: {
          tenantId,
          categoryId: data.categoryId,
          name: data.name,
          code: data.code,
          designColors: {
            create: colorIds.map((colorId) => ({ colorId })),
          },
        },
      });
    }
    case "sizes": {
      const data = parse(sizeSchema, body);
      return prisma.size.create({ data: { tenantId, ...data } });
    }
    case "colors": {
      const data = parse(colorSchema, body);
      return prisma.color.create({
        data: {
          tenantId,
          name: data.name,
          code: data.code || null,
          hex: data.hex || null,
          sortOrder: data.sortOrder,
        },
      });
    }
    case "packing-types": {
      const data = parse(packingTypeSchema, body);
      return prisma.packingType.create({ data: { tenantId, ...data } });
    }
    case "workers": {
      const data = parse(workerSchema, body);
      return prisma.worker.create({
        data: {
          tenantId,
          name: data.name,
          phone: data.phone || null,
          address: data.address || null,
        },
      });
    }
    case "stages": {
      const data = parse(stageSchema, body);
      return prisma.productionStage.create({ data: { tenantId, ...data } });
    }
    case "customers": {
      const data = parse(customerSchema, body);
      return prisma.customer.create({
        data: {
          tenantId,
          name: data.name,
          phone: data.phone || null,
          address: data.address || null,
        },
      });
    }
  }
}

async function updateMaster(
  tenantId: string,
  resource: MasterResource,
  id: string,
  body: unknown,
) {
  const activeSchema = z.object({ isActive: z.boolean().optional() });

  switch (resource) {
    case "categories": {
      const data = parse(categorySchema.partial().merge(activeSchema), body);
      return ensureUpdated(
        prisma.category.updateMany({
          where: { id, tenantId },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.isActive !== undefined
              ? { isActive: data.isActive }
              : {}),
            ...(data.code !== undefined ? { code: data.code || null } : {}),
          },
        }),
      );
    }
    case "designs": {
      const data = parse(designSchema.partial().merge(activeSchema), body);
      if (data.categoryId) await assertCategory(tenantId, data.categoryId);
      const colorIds =
        data.colorIds !== undefined
          ? await assertColors(tenantId, data.colorIds)
          : undefined;
      return prisma.$transaction(async (transaction) => {
        await ensureUpdated(
          transaction.design.updateMany({
            where: { id, tenantId },
            data: {
              ...(data.categoryId !== undefined
                ? { categoryId: data.categoryId }
                : {}),
              ...(data.name !== undefined ? { name: data.name } : {}),
              ...(data.code !== undefined ? { code: data.code } : {}),
              ...(data.isActive !== undefined
                ? { isActive: data.isActive }
                : {}),
            },
          }),
        );

        if (colorIds !== undefined) {
          await transaction.designColor.deleteMany({ where: { designId: id } });
          await transaction.designColor.createMany({
            data: colorIds.map((colorId) => ({ designId: id, colorId })),
          });
        }
      });
    }
    case "sizes": {
      const data = parse(sizeSchema.partial().merge(activeSchema), body);
      return ensureUpdated(
        prisma.size.updateMany({
          where: { id, tenantId },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.sortOrder !== undefined
              ? { sortOrder: data.sortOrder }
              : {}),
            ...(data.isActive !== undefined
              ? { isActive: data.isActive }
              : {}),
          },
        }),
      );
    }
    case "colors": {
      const data = parse(colorSchema.partial().merge(activeSchema), body);
      return ensureUpdated(
        prisma.color.updateMany({
          where: { id, tenantId },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.sortOrder !== undefined
              ? { sortOrder: data.sortOrder }
              : {}),
            ...(data.isActive !== undefined
              ? { isActive: data.isActive }
              : {}),
            ...(data.code !== undefined ? { code: data.code || null } : {}),
            ...(data.hex !== undefined ? { hex: data.hex || null } : {}),
          },
        }),
      );
    }
    case "packing-types": {
      const data = parse(packingTypeSchema.partial().merge(activeSchema), body);
      return ensureUpdated(
        prisma.packingType.updateMany({
          where: { id, tenantId },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.piecesPerGanda !== undefined
              ? { piecesPerGanda: data.piecesPerGanda }
              : {}),
            ...(data.gandaPerToda !== undefined
              ? { gandaPerToda: data.gandaPerToda }
              : {}),
            ...(data.isActive !== undefined
              ? { isActive: data.isActive }
              : {}),
          },
        }),
      );
    }
    case "workers": {
      const data = parse(workerSchema.partial().merge(activeSchema), body);
      return ensureUpdated(
        prisma.worker.updateMany({
          where: { id, tenantId },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.isActive !== undefined
              ? { isActive: data.isActive }
              : {}),
            ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
            ...(data.address !== undefined
              ? { address: data.address || null }
              : {}),
          },
        }),
      );
    }
    case "stages": {
      const data = parse(stageSchema.partial().merge(activeSchema), body);
      return ensureUpdated(
        prisma.productionStage.updateMany({
          where: { id, tenantId },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.sequence !== undefined
              ? { sequence: data.sequence }
              : {}),
            ...(data.isActive !== undefined
              ? { isActive: data.isActive }
              : {}),
          },
        }),
      );
    }
    case "customers": {
      const data = parse(customerSchema.partial().merge(activeSchema), body);
      return ensureUpdated(
        prisma.customer.updateMany({
          where: { id, tenantId },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.isActive !== undefined
              ? { isActive: data.isActive }
              : {}),
            ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
            ...(data.address !== undefined
              ? { address: data.address || null }
              : {}),
          },
        }),
      );
    }
  }
}

async function setMasterActive(
  tenantId: string,
  resource: MasterResource,
  id: string,
  isActive: boolean,
) {
  switch (resource) {
    case "categories":
      return ensureUpdated(
        prisma.category.updateMany({ where: { id, tenantId }, data: { isActive } }),
      );
    case "designs":
      return ensureUpdated(
        prisma.design.updateMany({ where: { id, tenantId }, data: { isActive } }),
      );
    case "sizes":
      return ensureUpdated(
        prisma.size.updateMany({ where: { id, tenantId }, data: { isActive } }),
      );
    case "colors":
      return ensureUpdated(
        prisma.color.updateMany({ where: { id, tenantId }, data: { isActive } }),
      );
    case "packing-types":
      return ensureUpdated(
        prisma.packingType.updateMany({
          where: { id, tenantId },
          data: { isActive },
        }),
      );
    case "workers":
      return ensureUpdated(
        prisma.worker.updateMany({ where: { id, tenantId }, data: { isActive } }),
      );
    case "stages":
      return ensureUpdated(
        prisma.productionStage.updateMany({
          where: { id, tenantId },
          data: { isActive },
        }),
      );
    case "customers":
      return ensureUpdated(
        prisma.customer.updateMany({
          where: { id, tenantId },
          data: { isActive },
        }),
      );
  }
}

async function assertColors(tenantId: string, colorIds: string[]) {
  const uniqueIds = [...new Set(colorIds)];
  if (uniqueIds.length === 0) return uniqueIds;

  const found = await prisma.color.count({
    where: { tenantId, id: { in: uniqueIds } },
  });
  if (found !== uniqueIds.length) {
    throw new HttpError(400, "INVALID_COLOR", "One or more colors were not found");
  }
  return uniqueIds;
}

async function assertCategory(tenantId: string, categoryId: string) {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, tenantId },
    select: { id: true },
  });

  if (!category) {
    throw new HttpError(400, "INVALID_CATEGORY", "Category was not found");
  }
}

async function ensureUpdated(result: Promise<{ count: number }>) {
  const { count } = await result;
  if (count === 0) {
    throw new HttpError(404, "MASTER_NOT_FOUND", "Master record was not found");
  }
}

function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      result.error.issues[0]?.message ?? "Invalid master data",
    );
  }
  return result.data;
}

function parseResource(resource: string | undefined) {
  const result = resourceSchema.safeParse(resource);
  if (!result.success) {
    throw new HttpError(404, "MASTER_NOT_FOUND", "Unknown master resource");
  }
  return result.data;
}

function getTenantId(request: { auth?: { tenantId: string } }) {
  if (!request.auth) {
    throw new HttpError(401, "AUTH_REQUIRED", "Authentication is required");
  }
  return request.auth.tenantId;
}
