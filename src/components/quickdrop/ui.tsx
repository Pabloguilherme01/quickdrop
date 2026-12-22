import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";

type Variant = "primary" | "quiet" | "danger";

export function Button({
  variant = "quiet",
  className = "",
  type,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const variantClass =
    variant === "primary"
      ? "border-transparent bg-accent text-accent-ink"
      : variant === "danger"
        ? "border-line bg-transparent text-danger"
        : "border-line bg-elevated text-ink";
  return (
    <button
      type={type ?? "button"}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition-opacity duration-150 ease-out enabled:hover:opacity-90 enabled:active:opacity-80 disabled:cursor-not-allowed disabled:opacity-50 ${variantClass} ${className}`}
      {...props}
    />
  );
}

export function Chip({
  pressed,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { pressed: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={`min-h-11 shrink-0 rounded-md px-3 text-sm font-medium disabled:opacity-50 ${pressed ? "bg-accent text-accent-ink" : "bg-elevated text-muted"} ${className}`}
      {...props}
    />
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`h-11 w-full rounded-md border border-line bg-canvas px-3 text-base text-ink ${props.className ?? ""}`}
    />
  );
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function TextArea(props, ref) {
    return (
      <textarea
        {...props}
        ref={ref}
        className={`w-full resize-none rounded-md border border-line bg-canvas px-3 py-3 text-base text-ink ${props.className ?? ""}`}
      />
    );
  },
);

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-2 text-sm font-medium text-muted">
      {label}
      {children}
    </label>
  );
}

export function Banner({ tone, text }: { tone: "ok" | "bad"; text: string }) {
  return (
    <p role={tone === "bad" ? "alert" : "status"} className={`text-sm ${tone === "bad" ? "text-danger" : "text-muted"}`}>
      {text}
    </p>
  );
}
