import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "./auth";

export const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
} as const;

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
}

export function jsonError(err: unknown) {
  if (err instanceof AuthError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: err.issues[0]?.message || "Invalid input.",
        code: "VALIDATION_ERROR",
        issues: err.issues,
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
  const msg = err instanceof Error ? err.message : "Unexpected server error.";
  return NextResponse.json(
    { error: msg, code: "INTERNAL_ERROR" },
    { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
  );
}
