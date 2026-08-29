import "dotenv/config";
import mariadb from "mariadb";

const databaseUrl = new URL(process.env.DATABASE_URL);
const connection = await mariadb.createConnection({
  host: databaseUrl.hostname,
  port: databaseUrl.port ? Number(databaseUrl.port) : 3306,
  user: decodeURIComponent(databaseUrl.username),
  password: decodeURIComponent(databaseUrl.password),
  database: databaseUrl.pathname.replace(/^\//, ""),
});

try {
  const result = await connection.query(
    `INSERT INTO ProductionStage
      (id, tenantId, name, sequence, isActive, createdAt, updatedAt)
     SELECT UUID(), tenant.id, 'Decoration', 4, true, NOW(3), NOW(3)
     FROM Tenant tenant
     WHERE NOT EXISTS (
       SELECT 1
       FROM ProductionStage stage
       WHERE stage.tenantId = tenant.id
         AND stage.name = 'Decoration'
     )`,
  );
  console.log(`Decoration stages added: ${result.affectedRows}`);
} finally {
  await connection.end();
}
