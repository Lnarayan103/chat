import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
export async function attachRedisAdapter(io, redisUrl) {
    const pubClient = new Redis(redisUrl, {
        maxRetriesPerRequest: 3,
        lazyConnect: true
    });
    const subClient = pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    return {
        async close() {
            await Promise.allSettled([pubClient.quit(), subClient.quit()]);
        }
    };
}
//# sourceMappingURL=redisAdapter.js.map