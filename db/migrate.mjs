import { migrate } from "./migrations.mjs";

const target = process.argv[2];
if (process.argv.length !== 3 || !["test", "dev"].includes(target)) {
  console.error("Usage: npm run db:migrate -- test|dev");
  process.exit(1);
}

try {
  const applied = await migrate(target);
  console.log(target, applied.length ? applied.join(", ") : "History verified. Nothing pending.");
} catch (error) {
  // Avoid printing driver errors with connection details.
  console.error("Migration failed:", error.code ?? error.message);
  process.exitCode = 1;
}
