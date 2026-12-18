"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Select, type SelectOption } from "./Select";

type ChangeEventLike = { target: { value: string } };

const MONTHS: SelectOption[] = [
  { value: "01", label: "Jan" },
  { value: "02", label: "Feb" },
  { value: "03", label: "Mar" },
  { value: "04", label: "Apr" },
  { value: "05", label: "May" },
  { value: "06", label: "Jun" },
  { value: "07", label: "Jul" },
  { value: "08", label: "Aug" },
  { value: "09", label: "Sep" },
  { value: "10", label: "Oct" },
  { value: "11", label: "Nov" },
  { value: "12", label: "Dec" },
];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function parseValue(value?: string) {
  if (!value) return null;
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  return {
    year: m[1],
    month: m[2],
    day: m[3],
    hour: m[4],
    minute: m[5],
  };
}

function toValue(
  year: string,
  month: string,
  day: string,
  hour: string,
  minute: string,
) {
  const y = Number(year);
  const mo = Number(month);
  const maxDay = daysInMonth(y, mo);
  const d = Math.min(Number(day) || 1, maxDay);
  return `${year}-${month}-${pad(d)}T${hour}:${minute}`;
}

function formatDisplay(parts: NonNullable<ReturnType<typeof parseValue>>) {
  const dt = new Date(
    `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00`,
  );
  if (Number.isNaN(+dt)) return "Pick date & time";
  return dt.toLocaleString(undefined, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function defaultParts() {
  const now = new Date();
  now.setMinutes(Math.ceil(now.getMinutes() / 5) * 5, 0, 0);
  return {
    year: String(now.getFullYear()),
    month: pad(now.getMonth() + 1),
    day: pad(now.getDate()),
    hour: pad(now.getHours()),
    minute: pad(now.getMinutes()),
  };
}

export function DateField({
  label,
  hint,
  error,
  className = "",
  value = "",
  onChange,
  required,
  disabled,
}: {
  label?: ReactNode;
  hint?: string;
  error?: string;
  className?: string;
  value?: string;
  onChange?: (event: ChangeEventLike) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  const parts = parseValue(value);
  const active = parts || defaultParts();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (value || !onChangeRef.current) return;
    const d = defaultParts();
    onChangeRef.current({
      target: {
        value: toValue(d.year, d.month, d.day, d.hour, d.minute),
      },
    });
  }, [value]);

  const yearOptions = useMemo(() => {
    const y = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, i) => {
      const year = String(y + i);
      return { value: year, label: year };
    });
  }, []);

  const dayOptions = useMemo(() => {
    const max = daysInMonth(Number(active.year), Number(active.month));
    return Array.from({ length: max }, (_, i) => {
      const d = pad(i + 1);
      return { value: d, label: d };
    });
  }, [active.year, active.month]);

  const hourOptions = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => {
        const h = pad(i);
        return { value: h, label: h };
      }),
    [],
  );

  const minuteOptions = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const m = pad(i * 5);
        return { value: m, label: m };
      }),
    [],
  );

  function emit(
    next: Partial<{
      year: string;
      month: string;
      day: string;
      hour: string;
      minute: string;
    }>,
  ) {
    const merged = { ...active, ...next };
    // Snap minute to nearest 5 if custom
    const minuteNum = Number(merged.minute);
    if (minuteNum % 5 !== 0) {
      merged.minute = pad((Math.round(minuteNum / 5) * 5) % 60);
    }
    const maxDay = daysInMonth(Number(merged.year), Number(merged.month));
    if (Number(merged.day) > maxDay) merged.day = pad(maxDay);
    onChange?.({
      target: {
        value: toValue(
          merged.year,
          merged.month,
          merged.day,
          merged.hour,
          merged.minute,
        ),
      },
    });
  }

  // Ensure controlled empty value still shows selects; seed on first interaction
  function ensureValue(
    patch: Partial<{
      year: string;
      month: string;
      day: string;
      hour: string;
      minute: string;
    }>,
  ) {
    emit(patch);
  }

  return (
    <div className={`date-field block min-w-0 ${className}`}>
      {label && (
        <span className="field-label">
          {label}
          {required ? " *" : ""}
        </span>
      )}

      <div className={`date-field-shell ${error ? "is-error" : ""} ${disabled ? "is-disabled" : ""}`}>
        <div className="date-field-summary">
          <span className="date-field-icon" aria-hidden>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <rect
                x="2"
                y="3"
                width="12"
                height="11"
                rx="0"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path d="M2 6.5h12" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M5 2v2.5M11 2v2.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className={parts ? "date-field-when" : "date-field-when is-empty"}>
            {parts ? formatDisplay(parts) : "Pick date & time"}
          </span>
        </div>

        <div className="date-field-grid">
          <Select
            size="sm"
            label="Day"
            value={active.day}
            options={dayOptions}
            disabled={disabled}
            onChange={(e) => ensureValue({ day: e.target.value })}
          />
          <Select
            size="sm"
            label="Month"
            value={active.month}
            options={MONTHS}
            disabled={disabled}
            onChange={(e) => ensureValue({ month: e.target.value })}
          />
          <Select
            size="sm"
            label="Year"
            value={active.year}
            options={yearOptions}
            disabled={disabled}
            onChange={(e) => ensureValue({ year: e.target.value })}
          />
          <Select
            size="sm"
            label="Hour"
            value={active.hour}
            options={hourOptions}
            disabled={disabled}
            onChange={(e) => ensureValue({ hour: e.target.value })}
          />
          <Select
            size="sm"
            label="Min"
            value={
              minuteOptions.some((o) => o.value === active.minute)
                ? active.minute
                : pad((Math.round(Number(active.minute) / 5) * 5) % 60)
            }
            options={minuteOptions}
            disabled={disabled}
            onChange={(e) => ensureValue({ minute: e.target.value })}
          />
        </div>
      </div>

      {/* Keep a native value for forms that check validity */}
      <input type="hidden" value={value || ""} required={required} readOnly />

      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
