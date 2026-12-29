import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import type { Server } from "socket.io";

export interface RedisAdapterHandle {
  close(): Promise<void>;
}

export async function attachRedisAdapter(
  io: Server,
  redisUrl: string
): Promise<RedisAdapterHandle> {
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
