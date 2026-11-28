import { platformRequest } from '@/features/platform/lib/request'
import type { PharmacyRecallQueueProjection } from '@/features/pharmacy/contracts'
import { WorkflowQueuePage, type WorkflowPriority } from '@/features/platform/components/WorkflowQueuePage'
import { reportedAge, strongestPriority } from '@/features/platform/components/workflowQueue'

function recallDecision(recall: PharmacyRecallQueueProjection) {
  if (!recall.approvalRecorded) return { label: 'Confirm the recall notice', hint: 'Check the notice against its source and record who approved it.' }
  if (recall.status === 'active') return { label: 'Quarantine affected lots', hint: 'Pull the affected lots off the shelf and mark them quarantined.' }
  if (recall.quarantinedLotCount < recall.affectedLotCount) return { label: 'Quarantine remaining lots', hint: 'Some affected lots are not quarantined yet.' }
  if (recall.unresolvedExposureCount > 0) return { label: 'Contact affected patients', hint: 'Record each patient you reached and what was agreed.' }
  if (recall.status === 'quarantined') return { label: 'Record what happened to each lot', hint: 'Returned, destroyed or released: record it for each lot before closing.' }
  if (recall.status === 'resolved') return { label: 'Close the recall', hint: 'Every lot and patient is accounted for. Review and close.' }
  return { label: 'Review recall', hint: 'Open the recall to see its lots, patients and history.' }
}

export async function RecallQueuePage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams
  const after = typeof params?.after === 'string' ? params.after : null
  const response = await platformRequest<{ pharmacyRecallWorklist: { items: PharmacyRecallQueueProjection[]; totalCount: number; hasMore: boolean; nextCursor?: string | null } }>(`query RecallWorklist($first: Int, $after: String) { pharmacyRecallWorklist(first: $first, after: $after) { items { id recallNumber classification status reason source initiatedAt locationName affectedLotCount quarantinedLotCount unresolvedExposureCount approvalRecorded approvedAt approvedBy } totalCount hasMore nextCursor } }`, { first: 50, after })
  const worklist = response.success ? response.data.pharmacyRecallWorklist : null
  const items = worklist ? worklist.items.map((recall) => {
    const exceptions = [
      !recall.approvalRecorded ? 'Approval not recorded' : '',
      recall.quarantinedLotCount < recall.affectedLotCount ? `${recall.affectedLotCount - recall.quarantinedLotCount} affected lot(s) not reported quarantined` : '',
      recall.unresolvedExposureCount > 0 ? `${recall.unresolvedExposureCount} dispensed exposure(s) require recorded outreach` : '',
      !recall.source ? 'Recall source missing' : '',
    ].filter(Boolean)
    const isClosed = ['closed', 'resolved'].includes(recall.status)
    const isClassOne = recall.classification === 'class_i'
    const classificationPriority: WorkflowPriority = !isClosed && isClassOne ? 'critical' : !isClosed ? 'attention' : 'routine'
    const statePriority: WorkflowPriority = isClosed ? 'routine' : 'attention'
    const priority = strongestPriority(classificationPriority, statePriority, exceptions.length ? 'attention' : 'routine')
    const decision = recallDecision(recall)
    return {
      id: recall.id,
      href: `/dashboard/platform/recalls/${recall.id}`,
      title: recall.recallNumber,
      subtitle: recall.reason,
      state: recall.status,
      priority,
      priorityLabel: priority === 'critical' ? 'Highest recall priority' : recall.status === 'closed' ? 'Closed' : 'Active recall',
      ageLabel: reportedAge(recall.initiatedAt),
      sortValue: new Date(recall.initiatedAt).getTime(),
      location: recall.locationName || 'Organization-wide',
      exceptions,
      context: [
        { label: 'Classification', value: recall.classification },
        { label: 'Lots', value: `${recall.affectedLotCount} affected · ${recall.quarantinedLotCount} quarantined` },
        { label: 'Exposure outreach', value: recall.unresolvedExposureCount ? `${recall.unresolvedExposureCount} unresolved` : 'No unresolved exposure reported' },
        { label: 'Source', value: recall.source || 'Not reported' },
        { label: 'Approval', value: recall.approvedBy || (recall.approvalRecorded ? 'Recorded' : 'Not recorded') },
      ],
      nextDecision: decision.label,
      decisionHint: decision.hint,
    }
  }) : []
  const nextPageHref = worklist?.hasMore && worklist.nextCursor ? `/dashboard/platform/recalls?after=${encodeURIComponent(worklist.nextCursor)}` : undefined
  return <WorkflowQueuePage title="Recalls" description="Track recalls, quarantined lots, and patient outreach." items={items} totalCount={worklist?.totalCount} previousPageHref={after ? '/dashboard/platform/recalls' : undefined} nextPageHref={nextPageHref} emptyMessage="No recalls yet" error={response.success ? undefined : response.error} primaryAction={{ href: '/dashboard/platform/recalls/open', label: 'Open recall' }} />
}
