import "dotenv/config";
import { z } from "zod";

const developmentAccessSecret = "development-access-secret-change-me";
const developmentRefreshSecret = "development-refresh-secret-change-me";

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    API_PORT: z.coerce.number().int().positive().default(4100),
    WEB_ORIGIN: z.url().default("http://localhost:5173"),
    DATABASE_URL: z
      .string()
      .startsWith("mysql://")
      .default("mysql://glass_bangles:change-me@localhost:3306/glass_bangles"),
    JWT_ACCESS_SECRET: z.string().min(32).default(developmentAccessSecret),
    JWT_REFRESH_SECRET: z.string().min(32).default(developmentRefreshSecret),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV !== "production") return;

    if (value.JWT_ACCESS_SECRET === developmentAccessSecret) {
      context.addIssue({
        code: "custom",
        path: ["JWT_ACCESS_SECRET"],
        message: "A production access-token secret is required",
      });
    }

    if (value.JWT_REFRESH_SECRET === developmentRefreshSecret) {
      context.addIssue({
        code: "custom",
        path: ["JWT_REFRESH_SECRET"],
        message: "A production refresh-token secret is required",
      });
    }
  });

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid environment configuration", z.treeifyError(result.error));
  process.exit(1);
}

export const env = result.data;
