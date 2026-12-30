import type { NextFunction, Request, Response } from "express";
import { type ZodSchema } from "zod";
export declare function validateBody<T>(schema: ZodSchema<T>): (req: Request, _res: Response, next: NextFunction) => void;
export declare function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void;
export declare function notFoundHandler(_req: Request, res: Response): void;
//# sourceMappingURL=error.d.ts.map