import type { NextRequest } from "next/server";
import { respond } from "@/server/http";
import { buildHistory } from "@/server/views/state";

export const GET = (request: NextRequest) => respond(request, buildHistory);
