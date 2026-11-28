import clsx from "clsx";
import type { ReactNode } from "react";

type RowProps = {
  label: string;
  description?: string;
  children: ReactNode;
};

export function Row({ label, description, children }: RowProps) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-body">{label}</p>
        {description && <p className="mt-0.5 text-sm text-light2">{description}</p>}
      </div>
      {children}
    </div>
  );
}

type SegmentedProps<T extends string> = {
  label: string;
  name: string;
  value: T;
  options: { value: T; label: string; className?: string }[];
  onChange: (value: T) => void;
};

export function Segmented<T extends string>({ label, name, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-8 rounded-sm bg-highlight p-0.5">
      {options.map((option) => (
        <label
          key={option.value}
          className={clsx(
            "flex cursor-pointer items-center rounded-sm px-2.5 has-focus-visible:ring-2 has-focus-visible:ring-primary",
            value === option.value ? "bg-primary text-body" : "text-light2 hover:text-body",
            option.className,
          )}
        >
          <input
            className="sr-only"
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

type StepperProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (value: number) => void;
};

export function Stepper({ label, value, min, max, unit, onChange }: StepperProps) {
  const button =
    "h-full w-8 text-primary hover:bg-light disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-primary";
  return (
    <div className="flex h-8 items-center overflow-hidden rounded-sm bg-highlight">
      <button
        className={button}
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <output className="w-14 text-center text-body tabular-nums">
        {value} {unit}
      </output>
      <button
        className={button}
        type="button"
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

type SliderProps = {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  valueLabel: string;
  onChange: (value: number) => void;
};

export function Slider({ label, min, max, step, value, valueLabel, onChange }: SliderProps) {
  return (
    <div className="flex items-center gap-3">
      <input
        className="w-48 cursor-pointer accent-brand"
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
      <output className="min-w-10 text-right text-body tabular-nums">{valueLabel}</output>
    </div>
  );
}

type ToggleProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

export function Toggle({ label, checked, onChange }: ToggleProps) {
  return (
    <input
      className="size-4 cursor-pointer accent-brand"
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={(event) => onChange(event.currentTarget.checked)}
    />
  );
}
