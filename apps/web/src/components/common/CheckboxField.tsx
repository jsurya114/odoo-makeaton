// Shared labelled checkbox for an on/off choice, such as "only idle machines" above a list.

/** Props for a controlled checkbox with its label. */
type CheckboxFieldProps = { label: string; checked: boolean; onChange: (checked: boolean) => void };

export function CheckboxField({ label, checked, onChange }: CheckboxFieldProps) {
  return (
    <label className="inline-flex min-h-11 items-center gap-2 text-sm font-medium">
      <input
        type="checkbox"
        className="size-5 accent-brand-600"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
