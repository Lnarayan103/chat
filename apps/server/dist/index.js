import { createServer } from "node:http";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { closeSocketServer, initSocketServer } from "./sockets/index.js";
import { startMaintenanceScheduler, stopMaintenanceScheduler } from "./modules/privacy/cleanup.service.js";
async function bootstrap() {
    await connectDatabase();
    const app = createApp();
    const httpServer = createServer(app);
    await initSocketServer(httpServer);
    httpServer.listen(env.PORT, () => {
        startMaintenanceScheduler();
        console.log(`Narayan Chat API running on port ${env.PORT} (${env.NODE_ENV})`);
    });
    const shutdown = (signal) => {
        console.log(`Received ${signal}, shutting down gracefully...`);
        stopMaintenanceScheduler();
        void (async () => {
            await closeSocketServer();
            httpServer.close(async () => {
                await disconnectDatabase();
                process.exit(0);
            });
        })();
        setTimeout(() => {
            console.error("Forced shutdown after timeout");
            process.exit(1);
        }, 10_000).unref();
    };
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("unhandledRejection", (reason) => {
        console.error("Unhandled promise rejection:", reason);
    });
    process.on("uncaughtException", (err) => {
        console.error("Uncaught exception, shutting down:", err);
        shutdown("uncaughtException");
    });
}
bootstrap().catch((err) => {
    console.error("Failed to start Narayan Chat server:", err);
    process.exit(1);
});
//# sourceMappingURL=index.js.map