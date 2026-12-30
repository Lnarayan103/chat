export interface AccessTokenPayload {
    sub: string;
    did: string;
    deviceId: string;
    sid: string;
    typ: "access";
}
export declare function hashPassword(password: string): Promise<string>;
export declare function verifyPassword(hash: string, password: string): Promise<boolean>;
export declare function signAccessToken(payload: Omit<AccessTokenPayload, "typ">): string;
export declare function verifyAccessToken(token: string): AccessTokenPayload;
export declare function generateOpaqueRefreshToken(): {
    token: string;
    tokenHash: string;
    expiresAt: Date;
};
export declare function hashRefreshToken(token: string): string;
//# sourceMappingURL=crypto.d.ts.map