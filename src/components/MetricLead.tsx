/** 页面主数字：只放最高优先级数据，单位与口径都写清。 */
export default function MetricLead({ value, unit, label, sub, loading = false }: {
  value: string | number
  unit?: string
  label: string
  sub?: string
  loading?: boolean
}) {
  return <div className="metric-lead">
    <div className="metric-lead-value">
      <b>{loading ? '—' : value}</b>
      {unit && <span>{unit}</span>}
    </div>
    <p className="metric-lead-label">{label}</p>
    {sub && <p className="metric-lead-sub">{sub}</p>}
  </div>
}
