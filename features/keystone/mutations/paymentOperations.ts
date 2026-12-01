import { createHash } from 'node:crypto'
import type { Context } from '.keystone/types'
import { permissions } from '../access'
import { createPayment, refundPayment } from '../utils/paymentProviderAdapter'
import { loadAndAssertCartAccess } from './lib/cartAccess'
import { requireTenantMembership } from './lib/authorization'
import { recordAudit } from './lib/evidence'
import { withDomainTransaction } from './lib/transaction'
import { DomainError } from './lib/errors'
import { isFullyRefunded } from './lib/fulfillment-cancel'

const OPEN_FULFILLMENTS = ['pending', 'preparing', 'ready', 'out_for_delivery']

/**
 * A full refund ends the order: an open fulfillment is cancelled (nothing is restocked, as with a cancel after refund)
 * and the checkout session is marked refunded, so staff are not offered "ready" and the customer sees the refund.
 */
export async function closeOrderAfterRefund(transactionContext: Context, orderId: string, actorId?: string | null) {
  const sudo = transactionContext.sudo()
  const order = await sudo.query.Order.findOne({ where: { id: orderId }, query: 'id status organization { id } location { id } patient { id } fulfillment { id status } payments { id status session { id status } }' })
  if (!order) return
  for (const payment of order.payments || []) {
    if (payment.status === 'refunded' && payment.session?.id && payment.session.status === 'captured') {
      await sudo.query.PaymentSession.updateOne({ where: { id: payment.session.id }, data: { status: 'refunded', reconciliationStatus: 'refunded', lastReconciledAt: new Date().toISOString() } })
    }
  }
  if (!isFullyRefunded(order.payments || [])) return
  // A handed-off order stays completed; only an order still being worked on is closed.
  if (['completed', 'cancelled'].includes(order.status) || order.fulfillment?.status === 'handed_off') return
  if (order.fulfillment && OPEN_FULFILLMENTS.includes(order.fulfillment.status)) await sudo.query.Fulfillment.updateOne({ where: { id: order.fulfillment.id }, data: { status: 'cancelled' } })
  await sudo.query.Order.updateOne({ where: { id: order.id }, data: { status: 'cancelled' } })
  await recordAudit(transactionContext, {
    eventKey: `order.refunded:${order.id}`,
    organizationId: order.organization.id,
    locationId: order.location?.id,
    actorId: actorId || undefined,
    patientId: order.patient?.id,
    eventType: 'order.refunded',
    resourceType: 'Order',
    resourceId: order.id,
    metadata: { previousStatus: order.status, fulfillmentStatus: order.fulfillment?.status || null },
  })
}

export const PAYMENT_PROVIDER_ADAPTER_FIELDS = 'id code isInstalled createPaymentFunction capturePaymentFunction refundPaymentFunction getPaymentStatusFunction generatePaymentLinkFunction handleWebhookFunction'

export function isManualPaymentProvider(provider: { createPaymentFunction?: string | null }) {
  return provider.createPaymentFunction === 'manual'
}

function paymentProviderOption(provider: any) {
  return { code: provider.code, name: provider.name, payAtPickup: isManualPaymentProvider(provider) }
}

/**
 * The contact and pickup details the customer entered, kept on the card session so the server can finish the
 * order if the customer pays and closes the tab before the browser does (there is no Stripe webhook slot).
 */
function checkoutDetails(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const text = (key: string, max: number) => (typeof raw[key] === 'string' ? (raw[key] as string).trim().slice(0, max) : '')
  const fulfillmentMethod = raw.fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup'
  const address = raw.shippingAddress && typeof raw.shippingAddress === 'object' ? raw.shippingAddress : null
  if (!text('email', 320) || !text('customerName', 120) || raw.privacyConsentAccepted !== true) return null
  return {
    email: text('email', 320),
    phone: text('phone', 40),
    customerName: text('customerName', 120),
    fulfillmentMethod,
    shippingAddress: fulfillmentMethod === 'delivery' ? address : null,
    // The pickup time chosen at checkout, so an order finished by the card sweep keeps it.
    ...(fulfillmentMethod === 'pickup' && typeof raw.pickupAt === 'string' && !Number.isNaN(new Date(raw.pickupAt).getTime()) ? { pickupAt: new Date(raw.pickupAt).toISOString() } : {}),
    privacyConsentAccepted: true,
    policyVersion: text('policyVersion', 40),
    statementKey: text('statementKey', 120),
  }
}

function paymentSessionResult(session: any) {
  return {
    id: session.id,
    amount: session.amount,
    currencyCode: session.currencyCode,
    status: session.status,
    providerCode: session.provider?.code || '',
    providerName: session.provider?.name || 'Payment provider',
    clientSecret: typeof session.data?.clientSecret === 'string' ? session.data.clientSecret : null,
  }
}

function normalizeStatus(status?: string) {
  if (['succeeded', 'captured'].includes(status || '')) return 'captured'
  if (['requires_action', 'requires_payment_method', 'requires_confirmation'].includes(status || '')) return 'requires_action'
  if (status === 'failed') return 'failed'
  return 'pending'
}

export async function activePharmacyPaymentProviders(_root: unknown, args: { locationId: string }, context: Context) {
  const location = await context.sudo().query.PharmacyLocation.findOne({ where: { id: args.locationId }, query: 'id organization { id } onlineOrderingEnabled' })
  if (!location) return []
  if (!location.onlineOrderingEnabled) {
    if (!permissions.canManageOrders({ session: context.session as any })) return []
    await requireTenantMembership(context, { organizationId: location.organization.id, locationId: location.id })
  }
  const providers = await context.sudo().query.PaymentProvider.findMany({
    where: { organization: { id: { equals: location.organization.id } }, isInstalled: { equals: true } },
    query: 'name code createPaymentFunction',
  })
  return providers.map(paymentProviderOption)
}

export async function refundPharmacyPayment(
  _root: unknown,
  args: { paymentId: string; reason: string; attested: boolean },
  context: Context,
) {
  if (!permissions.canManagePayments({ session: context.session as any })) throw new DomainError('Permission required: canManagePayments')
  if (!args.attested || args.reason.trim().length < 3) throw new DomainError('A refund reason and human confirmation are required')
  const prepared = await withDomainTransaction(context, [`payment:${args.paymentId}`], async (transactionContext) => {
    const sudo = transactionContext.sudo()
    const payment = await sudo.query.Payment.findOne({
      where: { id: args.paymentId },
      query: `id status amount currencyCode externalPaymentId data order { id orderNumber organization { id } location { id } } provider { ${PAYMENT_PROVIDER_ADAPTER_FIELDS} }`,
    })
    if (!payment?.order || !payment.provider) throw new DomainError('Payment not found')
    const { userId } = await requireTenantMembership(transactionContext, { organizationId: payment.order.organization.id, locationId: payment.order.location.id })
    if (payment.status === 'refunded') return { reused: true, payment, userId }
    if (!['captured', 'refund_pending'].includes(payment.status) || !payment.externalPaymentId) throw new DomainError('Only captured payments can be refunded')
    if (payment.status === 'captured') {
      await sudo.query.Payment.updateOne({ where: { id: payment.id }, data: { status: 'refund_pending', data: { ...(payment.data || {}), refundReason: args.reason.trim() } } })
    }
    return { reused: false, payment, userId }
  })
  if (prepared.reused) return { success: true, reused: true, paymentId: prepared.payment.id, status: 'refunded', amount: prepared.payment.amount }

  const providerResult = await refundPayment({
    provider: prepared.payment.provider,
    paymentId: prepared.payment.externalPaymentId,
    amount: prepared.payment.amount,
    currency: prepared.payment.currencyCode,
    idempotencyKey: `refund:${prepared.payment.id}`,
  })
  if (!['refunded', 'succeeded'].includes(providerResult.status)) throw new DomainError(`Refund remains pending: ${providerResult.status || 'unknown'}`)

  return withDomainTransaction(context, [`payment:${args.paymentId}`], async (transactionContext) => {
    const sudo = transactionContext.sudo()
    const current = await sudo.query.Payment.findOne({ where: { id: args.paymentId }, query: 'id status amount order { id organization { id } location { id } }' })
    if (!current?.order) throw new DomainError('Payment not found')
    if (current.status === 'refunded') return { success: true, reused: true, paymentId: current.id, status: current.status, amount: current.amount }
    await sudo.query.Payment.updateOne({ where: { id: current.id }, data: { status: 'refunded', data: { refund: providerResult, reason: args.reason.trim() } } })
    await recordAudit(transactionContext, {
      eventKey: `payment.refunded:${current.id}`,
      organizationId: current.order.organization.id,
      locationId: current.order.location.id,
      actorId: prepared.userId,
      eventType: 'payment.refunded',
      resourceType: 'Payment',
      resourceId: current.id,
      metadata: { orderId: current.order.id, amount: current.amount, reason: args.reason.trim() },
    })
    await closeOrderAfterRefund(transactionContext, current.order.id, prepared.userId)
    return { success: true, reused: false, paymentId: current.id, status: 'refunded', amount: current.amount }
  })
}

/** Payment session states whose money was returned or is being returned. */
export const SPENT_PAYMENT_SESSION_STATUSES = ['compensated', 'compensation_pending', 'refunded']

export async function initiatePharmacyPaymentSession(
  _root: unknown,
  args: { cartId: string; providerCode: string; guestToken?: string | null; checkout?: unknown },
  context: Context,
) {
  const cart = await loadAndAssertCartAccess(context, args.cartId, args.guestToken)
  const checkout = checkoutDetails(args.checkout)
  if (!cart.items.length || cart.totalAmount < 1) throw new DomainError('Cart is empty')
  const provider = (await context.sudo().query.PaymentProvider.findMany({
    where: { code: { equals: args.providerCode }, organization: { id: { equals: cart.organization.id } } },
    take: 1,
    query: `${PAYMENT_PROVIDER_ADAPTER_FIELDS} organization { id }`,
  }))[0]
  if (!provider?.isInstalled) throw new DomainError('Payment provider is not available for this cart')
  const idempotencyKey = createHash('sha256').update(`${cart.id}:${provider.id}:${cart.totalAmount}`).digest('hex')

  const prepared = await withDomainTransaction(context, [`cart:${cart.id}`, `payment-session:${idempotencyKey}`], async (transactionContext) => {
    const sudo = transactionContext.sudo()
    const existing = await sudo.query.PaymentSession.findOne({ where: { idempotencyKey }, query: 'id amount currencyCode status externalPaymentId data provider { code name }' })
    // A refunded or compensated payment can never pay for an order again.
    if (existing && SPENT_PAYMENT_SESSION_STATUSES.includes(existing.status)) throw new DomainError('This payment was refunded. Change your cart to pay again.')
    const current = await loadAndAssertCartAccess(transactionContext, cart.id, args.guestToken)
    // The session handed back is always the selected one, including a reused session that already has a provider payment.
    for (const session of current.paymentSessions.filter((entry: any) => entry.isSelected && entry.id !== existing?.id)) {
      await sudo.query.PaymentSession.updateOne({ where: { id: session.id }, data: { isSelected: false } })
    }
    if (existing) {
      await sudo.query.PaymentSession.updateOne({ where: { id: existing.id }, data: { isSelected: true } })
      return existing
    }
    return sudo.query.PaymentSession.createOne({
      data: {
        amount: current.totalAmount,
        currencyCode: current.items[0]?.product?.currencyCode || 'USD',
        status: 'pending',
        reconciliationStatus: 'pending',
        isSelected: true,
        idempotencyKey,
        organization: { connect: { id: current.organization.id } },
        location: { connect: { id: current.location.id } },
        cart: { connect: { id: current.id } },
        provider: { connect: { id: provider.id } },
      },
      query: 'id amount currencyCode status externalPaymentId data provider { code name }',
    })
  })
  if (prepared.externalPaymentId) {
    if (!checkout) return paymentSessionResult(prepared)
    const updated = await context.sudo().query.PaymentSession.updateOne({ where: { id: prepared.id }, data: { data: { ...(prepared.data || {}), checkout } }, query: 'id amount currencyCode status externalPaymentId data provider { code name }' })
    return paymentSessionResult(updated)
  }

  let providerData: any
  try {
    providerData = await createPayment({ provider, cart: { id: cart.id }, amount: prepared.amount, currency: prepared.currencyCode })
  } catch (error) {
    await withDomainTransaction(context, [`payment-session:${prepared.id}`], async (transactionContext) => {
      await transactionContext.sudo().query.PaymentSession.updateOne({
        where: { id: prepared.id },
        data: { status: 'failed', reconciliationStatus: 'manual_review', failureReason: error instanceof Error ? error.message.slice(0, 1000) : 'Provider initiation failed' },
      })
    })
    throw error
  }
  const externalPaymentId = providerData?.paymentIntentId || providerData?.orderId || (isManualPaymentProvider(provider) ? `manual:${prepared.id}` : null)
  if (!externalPaymentId) throw new DomainError('Payment provider did not return a payment reference')
  // Keep the card sweep (lib/cardSweep.ts) running for the next 30 minutes. Set on globalThis there; no import, to avoid a cycle.
  ;(globalThis as { __pharmacyCardSweepArm?: () => void }).__pharmacyCardSweepArm?.()

  return withDomainTransaction(context, [`payment-session:${prepared.id}`], async (transactionContext) => {
    const session = await transactionContext.sudo().query.PaymentSession.updateOne({
      where: { id: prepared.id },
      data: {
        status: normalizeStatus(providerData.status),
        externalPaymentId,
        data: checkout ? { ...providerData, checkout } : providerData,
        reconciliationStatus: 'pending',
        lastReconciledAt: new Date().toISOString(),
      },
      query: 'id amount currencyCode status externalPaymentId data provider { code name }',
    })
    return paymentSessionResult(session)
  })
}
