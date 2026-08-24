import { prisma } from "@/lib/prisma";

/**
 * Trilha de auditoria. Nunca lança: uma falha ao registrar log não pode
 * derrubar a operação de negócio que já aconteceu.
 */
export async function recordAudit(entry: {
  organizationId: string;
  actorType: string;
  actorId?: string | null;
  action: string;
  entity: string;
  entityId: string;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: entry.organizationId,
        actorType: entry.actorType,
        actorId: entry.actorId ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        metadata: (entry.metadata ?? undefined) as never,
        ip: entry.ip ?? null,
      },
    });
  } catch (error) {
    console.error("[audit] falha ao registrar", entry.action, error);
  }
}
