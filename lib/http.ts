import "server-only";
import { NextResponse } from "next/server";

// Responses with user data must never be cached by the browser or a proxy.
const NO_STORE = {
    "Cache-Control": "private, no-store",
};

export function jsonOk<T>(data: T, status = 200) {
    return NextResponse.json({ data }, { status, headers: NO_STORE });
}

export function jsonError(status: number, code: string, message: string) {
    return NextResponse.json({ error: { code, message } }, {
        status,
        headers: NO_STORE,
    });
}

// Reject state-changing requests that come from another origin (CSRF protection).
export function isSameOrigin(request: Request): boolean {
    const origin = request.headers.get("origin");
    return origin !== null && origin === new URL(request.url).origin;
}

// True only if the media type is exactly application/json.
export function isJsonContentType(request: Request): boolean {
    const contentType = request.headers.get("content-type") ?? "";
    const mediaType = contentType.split(";")[0].trim().toLowerCase();
    return mediaType === "application/json";
}