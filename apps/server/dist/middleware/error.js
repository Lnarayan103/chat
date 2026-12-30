import { ZodError } from "zod";
import { AppError } from "../utils/errors.js";
export function validateBody(schema) {
    return (req, _res, next) => {
        const result = schema.safeParse(req.body);
        if (!result.success) {
            next(new AppError(400, "VALIDATION_ERROR", "Invalid request body", result.error.flatten().fieldErrors));
            return;
        }
        req.body = result.data;
        next();
    };
}
export function errorHandler(err, _req, res, _next) {
    if (err instanceof AppError) {
        res.status(err.statusCode).json({
            error: {
                code: err.code,
                message: err.message,
                ...(err.details !== undefined ? { details: err.details } : {})
            }
        });
        return;
    }
    if (err instanceof ZodError) {
        res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Validation failed",
                details: err.flatten().fieldErrors
            }
        });
        return;
    }
    if (typeof err === "object" &&
        err !== null &&
        "code" in err &&
        err.code === 11000) {
        res.status(409).json({
            error: {
                code: "DUPLICATE_RESOURCE",
                message: "A record with that unique value already exists"
            }
        });
        return;
    }
    console.error("Unhandled server error:", err);
    res.status(500).json({
        error: {
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred"
        }
    });
}
export function notFoundHandler(_req, res) {
    res.status(404).json({
        error: {
            code: "NOT_FOUND",
            message: "Route not found"
        }
    });
}
//# sourceMappingURL=error.js.map