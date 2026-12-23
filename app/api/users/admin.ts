import type { NextRequest } from "next/server";
import { getUser, type Principal } from "@/lib/server/auth";
import { traced, type Trace } from "@/lib/server/route";

export type { Trace };

/** Admin-only route body, traced under `action` (ok, or failed with the error code). */
export const admin = (req: NextRequest, action: string, run: (p: Principal, trace: Trace) => Promise<Response> | Response) => traced(req, "admin", action, run);

export const idOf = async (params: Promise<{ id: string }>) => Number((await params).id);

/** Audit target of an account, by name (still readable after the account is deleted). */
export const userTarget = (id: number) => `user:${getUser(id)?.username ?? `#${id}`}`;
