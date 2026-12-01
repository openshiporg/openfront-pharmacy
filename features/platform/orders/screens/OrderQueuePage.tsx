import { platformRequest } from '@/features/platform/lib/request'
import type { PharmacyOrderWorklistProjection } from '@/features/pharmacy/contracts'
import { WorkflowQueuePage, type WorkflowPriority } from '@/features/platform/components/WorkflowQueuePage'
import { reportedAge, strongestPriority } from '@/features/platform/components/workflowQueue'
import { formatDateTime } from '@/features/platform/lib/dates'
import { getStoreTimeZone } from '@/features/platform/lib/store-time-zone'
import { plural } from '@/features/platform/lib/plural'

const orderStatuses = [
  ['pending', 'Pending'],
  ['review_required', 'Review required'],
  ['approved', 'Approved'],
  ['processing', 'Processing'],
  ['ready', 'Ready'],
  ['out_for_delivery', 'Out for delivery'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
] as const
const fulfillmentMethods = [
  ['pickup', 'Pickup'],
  ['delivery', 'Delivery'],
  ['pos', 'Point of sale'],
] as const

// Same names the customer sees on the storefront for the same order.
const ORDER_STATE_LABELS: Record<string, string> = { pending: 'Pending', review_required: 'Review required', approved: 'Approved', processing: 'Preparing', preparing: 'Preparing', ready: 'Ready for pickup', out_for_delivery: 'Out for delivery', handed_off: 'Completed', completed: 'Completed', cancelled: 'Cancelled' }
const PAYMENT_LABELS: Record<string, string> = { captured: 'Paid', pending: 'Pending', authorized: 'Authorized', refund_pending: 'Refund pending', refunded: 'Refunded', failed: 'Failed', cancelled: 'Cancelled', payment_failed: 'Failed', unpaid: 'Unpaid' }
const stateLabel = (value: string) => ORDER_STATE_LABELS[value] || value.replaceAll('_', ' ')
const paymentLabel = (value: string) => PAYMENT_LABELS[value] || value.replaceAll('_', ' ')

function orderDecision(fulfillmentStatus: string, paymentStatus: string, orderStatus: string) {
  if (orderStatus === 'completed' || fulfillmentStatus === 'handed_off') return { label: 'Completed', hint: '' }
  if (orderStatus === 'cancelled') return { label: 'Cancelled', hint: '' }
  if (paymentStatus === 'payment_failed') return { label: 'Fix payment', hint: 'The payment failed. Sort it out before preparing the order.' }
  if (paymentStatus === 'refunded') return { label: 'Close refunded order', hint: 'The payment was refunded in full; record the cancellation instead of preparing it.' }
  if (paymentStatus === 'refund_pending') return { label: 'Check refund', hint: 'A refund was started and has not finished yet.' }
  if (fulfillmentStatus === 'pending') return { label: 'Start preparing', hint: 'Check the items and any prescriptions on the order, then start preparing.' }
  if (['preparing', 'in_progress'].includes(fulfillmentStatus)) return { label: 'Finish preparing', hint: 'Check every item is packed, then mark the order ready.' }
  if (['ready', 'ready_for_pickup'].includes(fulfillmentStatus)) return { label: 'Hand to customer', hint: 'Ready and waiting. Mark it picked up when the customer collects it.' }
  return { label: 'Review order', hint: 'Open the order to see what it needs.' }
}

export async function OrderQueuePage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const timeZone = await getStoreTimeZone()
  const params = await searchParams
  const after = typeof params?.after === 'string' && params.after ? params.after : null
  const status = typeof params?.status === 'string' && params.status ? params.status : null
  const fulfillmentMethod = typeof params?.fulfillmentMethod === 'string' && params.fulfillmentMethod ? params.fulfillmentMethod : null
  const response = await platformRequest<{ pharmacyOrderQueue: PharmacyOrderWorklistProjection }>(
    `query OrderWorklist($first: Int, $after: String, $status: String, $fulfillmentMethod: String) { pharmacyOrderQueue(first: $first, after: $after, status: $status, fulfillmentMethod: $fulfillmentMethod) { items { id orderNumber status fulfillmentMethod totalAmount currencyCode createdAt pickupAt locationName lineItemCount hasPrescriptionLines fulfillmentId fulfillmentStatus paymentStatus } totalCount hasMore nextCursor } }`,
    { first: 50, after, status, fulfillmentMethod },
  )
  const worklist = response.success ? response.data.pharmacyOrderQueue : null
  const items = worklist ? worklist.items.map((order) => {
    // A closed order (completed or cancelled) needs nothing more from staff.
    const closed = ['completed', 'cancelled'].includes(order.status) || ['handed_off', 'cancelled'].includes(order.fulfillmentStatus)
    const exceptions = closed ? [] : [
      ['payment_failed', 'refund_pending'].includes(order.paymentStatus) ? `Payment: ${paymentLabel(order.paymentStatus).toLowerCase()}` : '',
      order.status === 'exception' ? 'Order exception' : '',
      order.hasPrescriptionLines ? 'Contains prescription items' : '',
      !order.fulfillmentId ? 'No fulfillment record' : '',
    ].filter(Boolean)
    const statePriority: WorkflowPriority = closed ? 'routine' : order.paymentStatus === 'payment_failed' || order.status === 'exception' ? 'critical' : order.paymentStatus === 'refund_pending' || order.hasPrescriptionLines ? 'attention' : 'routine'
    const priority = strongestPriority(statePriority, exceptions.length ? 'attention' : 'routine')
    // Order ahead: an order for a later pickup waits as "Scheduled" until an hour before its time
    // (worked out when the queue is read), so it does not sit in front of orders to prepare now.
    const scheduledLater = !closed && ['pending', 'preparing', 'in_progress'].includes(order.fulfillmentStatus) && !['payment_failed', 'refunded', 'refund_pending'].includes(order.paymentStatus) && Boolean(order.pickupAt) && new Date(order.pickupAt as string).getTime() - Date.now() > 60 * 60_000
    const decision = scheduledLater
      ? { label: 'Scheduled', hint: `The customer picks this up ${formatDateTime(order.pickupAt, timeZone)}. Start preparing closer to that time.` }
      : orderDecision(order.fulfillmentStatus, order.paymentStatus, order.status)
    return {
      id: order.id,
      href: `/dashboard/platform/orders/${order.id}`,
      title: order.orderNumber,
      subtitle: `${plural(order.lineItemCount, 'line item')} · ${order.fulfillmentMethod.replaceAll('_', ' ')}${order.pickupAt && !closed ? ` ${formatDateTime(order.pickupAt, timeZone)}` : ''}`,
      state: stateLabel(order.status),
      priority,
      priorityLabel: closed ? 'Closed' : priority === 'critical' ? 'Exception first' : priority === 'attention' ? 'Needs attention' : scheduledLater ? 'Scheduled pickup' : 'Routine pickup',
      ageLabel: closed ? `Placed ${formatDateTime(order.createdAt, timeZone)}` : reportedAge(order.createdAt),
      sortValue: new Date(order.createdAt).getTime(),
      location: order.locationName,
      exceptions,
      context: [
        { label: 'Fulfillment', value: stateLabel(order.fulfillmentStatus) },
        { label: 'Payment', value: paymentLabel(order.paymentStatus) },
        { label: 'Total', value: new Intl.NumberFormat('en-US', { style: 'currency', currency: order.currencyCode || 'USD' }).format((order.totalAmount || 0) / 100) },
        { label: 'Created', value: formatDateTime(order.createdAt, timeZone) },
      ],
      nextDecision: decision.label,
      decisionHint: decision.hint,
    }
  }) : []
  const filters = new URLSearchParams()
  if (status) filters.set('status', status)
  if (fulfillmentMethod) filters.set('fulfillmentMethod', fulfillmentMethod)
  const filterQuery = filters.toString()
  const baseHref = `/dashboard/platform/orders${filterQuery ? `?${filterQuery}` : ''}`
  const nextPageHref = worklist?.hasMore && worklist.nextCursor
    ? `${baseHref}${filterQuery ? '&' : '?'}after=${encodeURIComponent(worklist.nextCursor)}`
    : undefined
  return <WorkflowQueuePage title="Orders" description="Manage pickup, delivery, and counter orders." items={items} totalCount={worklist?.totalCount} previousPageHref={after ? baseHref : undefined} nextPageHref={nextPageHref} filters={[
    { param: 'status', label: 'Status', allLabel: 'All statuses', value: status, options: orderStatuses },
    { param: 'fulfillmentMethod', label: 'Fulfillment', allLabel: 'All fulfillment', value: fulfillmentMethod, options: fulfillmentMethods },
  ]} emptyMessage="No orders yet" error={response.success ? undefined : response.error} />
}
