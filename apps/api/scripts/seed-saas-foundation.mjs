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
  const subscriptions = await connection.query(
    `INSERT INTO Subscription
      (id, tenantId, plan, status, trialEndsAt, createdAt, updatedAt)
     SELECT UUID(), tenant.id, 'BASIC', 'TRIALING',
            DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 30 DAY),
            UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
     FROM Tenant tenant
     WHERE NOT EXISTS (
       SELECT 1 FROM Subscription subscription
       WHERE subscription.tenantId = tenant.id
     )`,
  );

  const roleDefinitions = [
    [
      "Manager",
      ["masters.manage", "stock.manage", "reports.view", "users.view"],
    ],
    ["Operator", ["masters.view", "stock.manage", "reports.view"]],
    ["Viewer", ["masters.view", "stock.view", "reports.view"]],
  ];

  let rolesAdded = 0;
  for (const [name, permissions] of roleDefinitions) {
    const result = await connection.query(
      `INSERT INTO Role
        (id, tenantId, name, permissions, createdAt, updatedAt)
       SELECT UUID(), tenant.id, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
       FROM Tenant tenant
       WHERE NOT EXISTS (
         SELECT 1 FROM Role role
         WHERE role.tenantId = tenant.id AND role.name = ?
       )`,
      [name, JSON.stringify(permissions), name],
    );
    rolesAdded += Number(result.affectedRows);
  }

  console.log(
    `Subscriptions added: ${subscriptions.affectedRows}; roles added: ${rolesAdded}`,
  );
} finally {
  await connection.end();
}
