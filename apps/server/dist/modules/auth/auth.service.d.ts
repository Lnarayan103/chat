import type { AuthSessionResponse, LoginInput, RegisterInput } from "@narayan-chat/shared";
interface RequestMeta {
    userAgent?: string | null;
    ipAddress?: string | null;
}
export declare function registerUser(input: RegisterInput, meta: RequestMeta): Promise<AuthSessionResponse>;
export declare function loginUser(input: LoginInput, meta: RequestMeta): Promise<AuthSessionResponse>;
export declare function rotateRefreshToken(refreshToken: string, meta: RequestMeta): Promise<AuthSessionResponse>;
export declare function logoutSession(userId: string, sessionId: string, refreshToken?: string): Promise<void>;
export {};
//# sourceMappingURL=auth.service.d.ts.map