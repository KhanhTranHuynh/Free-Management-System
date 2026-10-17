import { useLayoutEffect, useRef } from 'react'

const fmt = (n: number) => (n ? new Intl.NumberFormat('vi-VN').format(n) : '')

/** Ô nhập tiền: tự thêm dấu chấm ngăn cách hàng nghìn, giữ nguyên vị trí con trỏ. Giá trị trả về là số. */
export function MoneyInput({
  value, onChange, placeholder = '0', className = '', disabled, label,
}: {
  value: number
  onChange: (n: number) => void
  placeholder?: string
  className?: string
  disabled?: boolean
  label?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  const cursor = useRef<number | null>(null)

  useLayoutEffect(() => {
    if (cursor.current !== null && ref.current) {
      ref.current.setSelectionRange(cursor.current, cursor.current)
      cursor.current = null
    }
  })

  return (
    <input
      ref={ref}
      className={`money ${className}`}
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      disabled={disabled}
      placeholder={placeholder}
      value={fmt(value)}
      onChange={(e) => {
        const el = e.target
        const pos = el.selectionStart ?? el.value.length
        const digitsBefore = el.value.slice(0, pos).replace(/\D/g, '').length
        const digits = el.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12)
        const n = digits ? parseInt(digits, 10) : 0
        const formatted = fmt(n)
        let c = formatted.length
        if (digitsBefore === 0) c = 0
        else {
          let seen = 0
          for (let i = 0; i < formatted.length; i++) {
            if (/\d/.test(formatted[i])) {
              seen++
              if (seen === digitsBefore) { c = i + 1; break }
            }
          }
        }
        cursor.current = c
        onChange(n)
      }}
    />
  )
}

/** Ô nhập số lượng: chỉ nhận chữ số, bỏ số 0 đầu, rời ô mà để trống thì về 1. */
export function QtyInput({
  value, onChange, className = '',
}: {
  value: number
  onChange: (n: number) => void
  className?: string
}) {
  return (
    <input
      className={`qty ${className}`}
      inputMode="numeric"
      autoComplete="off"
      aria-label="Số lượng"
      value={value ? String(value) : ''}
      onChange={(e) => {
        const d = e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 4)
        onChange(d ? parseInt(d, 10) : 0)
      }}
      onBlur={() => { if (!value) onChange(1) }}
    />
  )
}

const sanitizePercent = (raw: string) => {
  let v = raw.replace(/,/g, '.').replace(/[^\d.]/g, '')
  const dot = v.indexOf('.')
  if (dot !== -1) v = v.slice(0, dot) + '.' + v.slice(dot + 1).replace(/\./g, '').slice(0, 2)
  if (v.startsWith('.')) v = '0' + v
  v = v.replace(/^0+(?=\d)/, '')
  if (Number(v) > 100) v = '100'
  return v
}

/** Ô nhập phần trăm (0-100, tối đa 2 số lẻ). Giá trị là chuỗi để gõ được "2." */
export function PercentInput({
  value, onChange,
}: {
  value: string
  onChange: (s: string) => void
}) {
  return (
    <div className="suffix">
      <input
        inputMode="decimal"
        autoComplete="off"
        aria-label="Phần trăm giảm"
        placeholder="0"
        value={value}
        onChange={(e) => onChange(sanitizePercent(e.target.value))}
        onBlur={() => onChange(value.endsWith('.') ? value.slice(0, -1) : value)}
      />
      <span>%</span>
    </div>
  )
}