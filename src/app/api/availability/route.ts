import { NextResponse } from "next/server";
import { z } from "zod";

import { handleApiError } from "@/lib/api";
import { findFirstAvailable, findSlotsForRange } from "@/server/availability-service";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  organizationId: z.string().uuid(),
  locationId: z.string().uuid(),
  serviceIds: z.array(z.string().uuid()).min(1),
  barberId: z.string().uuid().nullable().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.coerce.number().int().min(1).max(14).default(7),
});

/**
 * GET /api/availability
 * Devolve a grade de horários realmente reserváveis para os próximos dias.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const params = querySchema.parse({
      organizationId: url.searchParams.get("organizationId"),
      locationId: url.searchParams.get("locationId"),
      serviceIds: url.searchParams.getAll("serviceId"),
      barberId: url.searchParams.get("barberId") || null,
      startDate: url.searchParams.get("startDate"),
      days: url.searchParams.get("days") ?? 7,
    });

    const [days, firstAvailable] = await Promise.all([
      findSlotsForRange(params),
      findFirstAvailable({ ...params }),
    ]);

    return NextResponse.json(
      { days, firstAvailable },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
