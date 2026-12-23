import type { SelectHTMLAttributes } from "react";
import React, { useState } from "react";
import clsx from "clsx";
import { SelectFieldSpinner } from "./select-field-spinner";

export type SelectValue = string | number | readonly string[];

export type SelectOptionType = {
  label: React.ReactNode;
  value: SelectValue;
};

type SelectFieldProps = {
  options: SelectOptionType[];
  defaultValue?: string;
  placeholder?: string;
  onChange?: (value: string) => void;
} & Partial<Omit<SelectHTMLAttributes<HTMLSelectElement>, "onChange">>;

export const SelectField = React.forwardRef<HTMLSelectElement, SelectFieldProps>(
  ({ className, options, onChange, ...props }, ref) => {
    const [value, setValue] = useState(props.value ?? props.defaultValue ?? options[0]?.value ?? "");
    const choose = (next: SelectValue) => {
      setValue(next);
      onChange?.(String(next));
    };
    return (
      <div className="flex items-center justify-center hover:cursor-pointer">
        <select
          value={value}
          ref={ref}
          className={clsx(
            "block h-full w-full rounded-sm px-5 py-1 text-md",
            "border border-primary",
            "bg-light text-center text-secondary",
            "disabled:cursor-not-allowed disabled:opacity-70",
            "appearance-none focus:outline-hidden",
            className,
          )}
          {...props}
          onChange={(event) => choose(event.target.value)}
        >
          {options.map(({ label, value: optionValue }) => (
            <option key={String(optionValue)} value={optionValue} className="text-md">
              {label}
            </option>
          ))}
        </select>
        <SelectFieldSpinner
          disabled={props.disabled ?? false}
          currentValue={value}
          options={options}
          onChange={choose}
        />
      </div>
    );
  },
);
SelectField.displayName = "Select-field";
