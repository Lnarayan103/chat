import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { runMaintenanceCycle } from "../modules/privacy/cleanup.service.js";
async function main() {
    await connectDatabase();
    try {
        const result = await runMaintenanceCycle();
        console.log(JSON.stringify({ status: "ok", ...result }, null, 2));
    }
    finally {
        await disconnectDatabase();
    }
}
void main().catch((err) => {
    console.error("Maintenance cycle failed:", err);
    process.exit(1);
});
//# sourceMappingURL=runMaintenance.js.map