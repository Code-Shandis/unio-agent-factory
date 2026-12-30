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
  "inline-flex items-center justify-center gap-1.5 rounded-lg border font-semibold whitespace-nowrap cursor-pointer transition-[background-color,border-color,filter] disabled:opacity-45 disabled:cursor-not-allowed",
  {
    variants: {
      variant: {
        default: "border-line-strong bg-raised enabled:hover:border-muted",
        primary: "border-accent bg-accent text-accent-ink enabled:hover:brightness-110",
        ghost: "border-transparent text-muted enabled:hover:bg-raised enabled:hover:text-ink",
        danger: "border-line text-bad enabled:hover:border-bad",
      },
      size: { default: "h-9 px-3.5", sm: "h-7 px-2.5 text-[12.5px]", icon: "size-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export const Button = ({ variant, size, className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>) => (
  <button type={type} className={cn(button({ variant, size }), className)} {...props} />
);

export const ErrorText = ({ error }: { error: unknown }) =>
  error ? <p role="alert" className="my-2 rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-bad">{(error as Error).message}</p> : null;

export const Card = ({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string }) => (
  <section className={cn("rounded-2xl border border-line bg-panel p-5 shadow-card", className)}>
    {(title || actions) && (
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        <div className="flex gap-2">{actions}</div>
      </div>
    )}
    {children}
  </section>
);

export const Page = ({ title, hint, actions, children }: { title: string; hint?: string; actions?: ReactNode; children: ReactNode }) => (
  <div className="mx-auto max-w-5xl px-8 py-8 space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
      <div className="max-w-2xl">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight">{title}</h1>
        {hint && <p className="muted mt-1">{hint}</p>}
      </div>
      <div className="flex gap-2">{actions}</div>
    </header>
    {children}
  </div>
);

/** An empty state: why there is nothing here, and (as an action) what fills it. */
export const Empty = ({ children, icon, action }: { children: ReactNode; icon?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-6 text-center">
    {icon && <span className="grid size-11 place-items-center rounded-xl bg-accent-soft text-accent">{icon}</span>}
    <p className="muted max-w-md">{children}</p>
    {action}
  </div>
);

const tones: Record<string, string> = {
  succeeded: "text-ok", published: "text-ok", approved: "text-ok", ready: "text-ok", connected: "text-ok",
  failed: "text-bad", error: "text-bad", changes_requested: "text-bad", unreachable: "text-bad",
  awaiting_approval: "text-warn", paused: "text-warn", warning: "text-warn", pending: "text-warn", running: "text-accent", queued: "text-accent",
};
export const Status = ({ value }: { value: string }) => (
  <span className={cn("inline-block rounded-md bg-current/10 px-1.5 text-[12.5px] font-semibold leading-5 whitespace-nowrap", tones[value] ?? "muted")}>{value.replaceAll("_", " ")}</span>
);

export const Field = ({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) => (
  <label className={cn("block mb-3.5", className)}>
    <span className="block mb-1.5 font-medium">{label}</span>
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
    className="flex cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-3 py-2 -mb-px font-medium text-muted hover:text-ink data-[state=active]:border-accent data-[state=active]:text-ink">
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
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <DialogPrimitive.Content aria-describedby={undefined}
          className="fixed left-1/2 top-[22%] z-50 w-[28rem] max-w-[92vw] -translate-x-1/2 rounded-2xl border border-line-strong bg-panel p-5 shadow-2xl">
          <DialogPrimitive.Title className="text-lg font-bold mb-3">{open?.title}</DialogPrimitive.Title>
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
