export function StatusBadge({ status }: { status: 'verified' | 'draft' | string }) {
  const verified = status === 'verified'
  return (
    <span className={`gta-badge ${verified ? 'gta-badge--verified' : 'gta-badge--draft'}`}>
      {verified ? 'Verified' : 'Needs verification'}
    </span>
  )
}
