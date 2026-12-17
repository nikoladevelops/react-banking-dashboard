import { useId, type ReactElement, cloneElement } from "react";

interface FieldProps {
  label: string;
  /** Already translated message. */
  error?: string | undefined;
  hint?: string | undefined;
  required?: boolean;
  children: ReactElement<Record<string, unknown>>;
}

/**
 * Label + control + hint/error, wired together with ids so screen readers
 * announce the error with the field.
 */
export function Field({ label, error, hint, required, children }: FieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const control = cloneElement(children, {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error || hint ? messageId : undefined,
  });

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={id}
        className="text-sm font-medium text-gray-700 dark:text-gray-200"
      >
        {label}
        {required && (
          <span className="text-red-500" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      {control}
      {error ? (
        <span
          id={messageId}
          role="alert"
          className="text-xs text-red-600 dark:text-red-400"
        >
          {error}
        </span>
      ) : hint ? (
        <span
          id={messageId}
          className="text-xs text-gray-500 dark:text-gray-400"
        >
          {hint}
        </span>
      ) : null}
    </div>
  );
}
