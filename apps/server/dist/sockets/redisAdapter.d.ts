import type { Server } from "socket.io";
export interface RedisAdapterHandle {
    close(): Promise<void>;
}
export declare function attachRedisAdapter(io: Server, redisUrl: string): Promise<RedisAdapterHandle>;
//# sourceMappingURL=redisAdapter.d.ts.map