import { NextResponse } from "next/server";
import { z } from "zod";

import { DomainError } from "@/domain/errors";
import { env } from "@/lib/env";
import { handleApiError } from "@/lib/api";
import { isValidManageToken } from "@/lib/tokens";
import { cancelBooking, rescheduleBooking } from "@/server/booking-service";

export const dynamic = "force-dynamic";

const patchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), reason: z.string().max(300).optional() }),
  z.object({
    action: z.literal("reschedule"),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^\d{2}:\d{2}$/),
    barberId: z.string().uuid().nullable().optional(),
  }),
]);

/**
 * PATCH /api/appointments/:token
 * Cancelar ou remarcar sem login. O token assinado é a credencial.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;

    // Rejeita link adulterado antes de tocar no banco.
    if (!isValidManageToken(token, env().BOOKING_TOKEN_SECRET)) {
      throw new DomainError("APPOINTMENT_NOT_FOUND");
    }

    const body = patchSchema.parse(await request.json());

    if (body.action === "cancel") {
      await cancelBooking({ manageToken: token, reason: body.reason ?? null, by: "client" });
    } else {
      await rescheduleBooking({
        manageToken: token,
        date: body.date,
        time: body.time,
        barberId: body.barberId ?? null,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
