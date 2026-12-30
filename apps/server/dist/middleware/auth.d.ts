import type { NextFunction, Request, Response } from "express";
export interface AuthenticatedContext {
    userId: string;
    deviceDocId: string;
    deviceId: string;
    sessionId: string;
}
declare global {
    namespace Express {
        interface Request {
            auth?: AuthenticatedContext;
        }
    }
}
export declare function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void>;
//# sourceMappingURL=auth.d.ts.map