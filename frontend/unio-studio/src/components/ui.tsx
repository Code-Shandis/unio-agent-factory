// shadcn/ui-style primitives: Radix behaviour, variant classes, local source.
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { create } from "zustand";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const button = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-md border font-medium whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
  {
    variants: {
      variant: {
        default: "border-line bg-raised hover:border-line-strong",
        primary: "border-accent bg-accent text-accent-ink hover:brightness-110",
        ghost: "border-transparent hover:bg-raised",
        danger: "border-line text-bad hover:border-bad",
      },
      size: { default: "h-[30px] px-3", sm: "h-6 px-2 text-xs" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export const Button = ({ variant, size, className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>) => (
  <button type={type} className={cn(button({ variant, size }), className)} {...props} />
);

export const ErrorText = ({ error }: { error: unknown }) =>
  error ? <p role="alert" className="text-bad my-1">{(error as Error).message}</p> : null;

export const Card = ({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string }) => (
  <section className={cn("rounded-lg border border-line bg-panel p-4", className)}>
    {(title || actions) && (
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <div className="flex gap-2">{actions}</div>
      </div>
    )}
    {children}
  </section>
);

export const Page = ({ title, hint, actions, children }: { title: string; hint?: string; actions?: ReactNode; children: ReactNode }) => (
  <div className="mx-auto max-w-5xl p-6 space-y-4">
    <header className="flex items-end justify-between gap-4">
      <div><h1 className="text-xl font-semibold">{title}</h1>{hint && <p className="muted">{hint}</p>}</div>
      <div className="flex gap-2">{actions}</div>
    </header>
    {children}
  </div>
);

export const Empty = ({ children }: { children: ReactNode }) => <p className="muted py-2">{children}</p>;

const tones: Record<string, string> = {
  succeeded: "text-ok", published: "text-ok", approved: "text-ok", ready: "text-ok", connected: "text-ok",
  failed: "text-bad", error: "text-bad", changes_requested: "text-bad", unreachable: "text-bad",
  awaiting_approval: "text-warn", paused: "text-warn", warning: "text-warn", pending: "text-warn", running: "text-accent", queued: "text-accent",
};
export const Status = ({ value }: { value: string }) => <span className={cn("font-medium", tones[value] ?? "muted")}>{value.replaceAll("_", " ")}</span>;

export const Field = ({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) => (
  <label className={cn("block mb-2.5", className)}>
    <span className="block mb-1 text-muted">{label}</span>
    {children}
    {hint && <span className="block mt-1 text-xs muted">{hint}</span>}
  </label>
);

export const Tabs = TabsPrimitive.Root;
export const TabsContent = TabsPrimitive.Content;
export const TabsList = ({ children, label, className }: { children: ReactNode; label: string; className?: string }) => (
  <TabsPrimitive.List aria-label={label} className={cn("flex gap-1 border-b border-line", className)}>{children}</TabsPrimitive.List>
);
export const Tab = ({ value, children }: { value: string; children: ReactNode }) => (
  <TabsPrimitive.Trigger value={value}
    className="cursor-pointer border-b-2 border-transparent px-3 py-1.5 -mb-px text-muted data-[state=active]:border-accent data-[state=active]:text-ink">
    {children}
  </TabsPrimitive.Trigger>
);

// ---- Dialogs: awaitable replacements for window.prompt and window.confirm.
export interface Ask {
  title: string;
  detail?: string;
  fields?: { name: string; label: string; value?: string; options?: string[]; optional?: boolean; type?: string }[];
  confirm?: string;
  danger?: boolean;
}
type Answers = Record<string, string>;
const useDialog = create<{ open: (Ask & { resolve: (a: Answers | null) => void }) | null }>(() => ({ open: null }));

/** Resolves with the field values, or null when the person backs out. */
export const ask = (options: Ask) => new Promise<Answers | null>((resolve) => useDialog.setState({ open: { ...options, resolve } }));

export function Dialogs() {
  const open = useDialog((s) => s.open);
  const [values, setValues] = useState<Answers>({});
  useEffect(() => setValues(Object.fromEntries((open?.fields ?? []).map((f) => [f.name, f.value ?? f.options?.[0] ?? ""]))), [open]);
  const finish = (answer: Answers | null) => { open?.resolve(answer); useDialog.setState({ open: null }); };

  return (
    <DialogPrimitive.Root open={!!open} onOpenChange={(o) => !o && finish(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/55" />
        <DialogPrimitive.Content aria-describedby={undefined}
          className="fixed left-1/2 top-[22%] z-50 w-[26rem] max-w-[92vw] -translate-x-1/2 rounded-lg border border-line-strong bg-panel p-4 shadow-2xl">
          <DialogPrimitive.Title className="text-sm font-semibold mb-2">{open?.title}</DialogPrimitive.Title>
          {open?.detail && <p className="muted mb-3">{open.detail}</p>}
          <form onSubmit={(e) => { e.preventDefault(); finish(values); }}>
            {open?.fields?.map((f, i) => (
              <Field key={f.name} label={f.label}>
                {f.options
                  ? <select className="field" value={values[f.name] ?? ""} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
                  : <input className="field" autoFocus={i === 0} type={f.type ?? "text"} required={!f.optional} value={values[f.name] ?? ""} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} />}
              </Field>
            ))}
            <div className="mt-3 flex justify-end gap-2">
              <Button onClick={() => finish(null)}>Cancel</Button>
              <Button type="submit" variant={open?.danger ? "danger" : "primary"}>{open?.confirm ?? "OK"}</Button>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
