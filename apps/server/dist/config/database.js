import mongoose from "mongoose";
import { env } from "./env.js";
mongoose.set("strictQuery", true);
export async function connectDatabase() {
    await mongoose.connect(env.MONGODB_URI, {
        autoIndex: env.NODE_ENV !== "production",
        serverSelectionTimeoutMS: 5000
    });
}
export async function disconnectDatabase() {
    await mongoose.disconnect();
}
export function getDatabaseStatus() {
    switch (mongoose.connection.readyState) {
        case 1:
            return "connected";
        case 2:
            return "connecting";
        case 3:
            return "disconnecting";
        default:
            return "disconnected";
    }
}
//# sourceMappingURL=database.js.map