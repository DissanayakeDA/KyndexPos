import { z } from 'zod';
import { paginationQuerySchema } from './pagination';

/** Recorded actions. Use `<area>.<verb>` names and add new ones here. */
export const AUDIT_ACTIONS = [
  'auth.login',
  'auth.logout',
  'auth.password_changed',
  'auth.password_reset_requested',
  'auth.password_reset_completed',
  'user.created',
  'user.updated',
  'user.disabled',
  'user.enabled',
  'user.permissions_changed',
  'user.password_reset',
  'shop.created',
  'shop.updated',
  'shop.suspended',
  'shop.reactivated',
  'shop.receipt_updated',
  'product.created',
  'product.updated',
  'product.imported',
  'category.created',
  'category.updated',
  'category.deleted',
  'stock.received',
  'stock.adjusted',
  'stock.batch_updated',
  'sale.reprinted',
  'sale.voided',
  'sale.refunded',
  'cash.put_in',
  'cash.taken_out',
  'shift.started',
  'shift.ended',
  'approval.denied',
  'approval_pin.set',
  'approval_pin.removed',
  'customer.created',
  'customer.updated',
  'customer.payment_received',
  'supplier.created',
  'supplier.updated',
  'supplier.payment_recorded',
  'goods_receipt.created',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_OUTCOMES = ['success', 'failure'] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

export const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  shopId: z.uuid().optional(),
  actorId: z.uuid().optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  outcome: z.enum(AUDIT_OUTCOMES).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  outcome: AuditOutcome;
  actor: { id: string; fullName: string } | null;
  shop: { id: string; name: string } | null;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
}
