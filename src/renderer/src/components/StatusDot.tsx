interface Props {
  ok: boolean | null
}

export default function StatusDot({ ok }: Props): JSX.Element {
  const color =
    ok === null
      ? '#6A6055'
      : ok
        ? '#C88A0C'
        : '#C41C1C'

  const label =
    ok === null ? 'NETLINK: LINKING…' : ok ? 'NETLINK: ACTIVE' : 'NETLINK: SEVERED'

  return (
    <span
      className="font-mono text-[8px] tracking-wide"
      style={{ color }}
      title={label}
      aria-label={label}
    >
      {label}
    </span>
  )
}
