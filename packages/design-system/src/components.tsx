import { useId } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  LoaderCircle,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import type { ThemePreference } from '@lexion/contracts';

// eslint-disable-next-line react-refresh/only-export-components -- shared class-name helper exported alongside UI primitives
export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

/* ------------------------------- Form styles ------------------------------ */

export const labelClass = 'block text-xs font-bold uppercase tracking-[0.08em] text-ink-soft';
export const helperClass = 'text-xs leading-relaxed text-muted';
export const controlClass =
  'w-full min-w-0 rounded-lg border border-line-strong bg-elevated px-3 py-2 text-sm text-ink placeholder:text-muted transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60';
export const selectClass = `${controlClass} appearance-none pr-8`;
export const textareaClass = `${controlClass} min-h-24 resize-y leading-relaxed`;

/* -------------------------------- Brand mark ------------------------------ */

export interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  showTagline?: boolean;
  className?: string;
}

const BRAND_SIZES = {
  sm: { mark: 26, word: 'text-base', tagline: 'text-[11px]' },
  md: { mark: 34, word: 'text-xl', tagline: 'text-xs' },
  lg: { mark: 46, word: 'text-3xl', tagline: 'text-sm' },
} as const;

export function BrandMark({
  size = 'md',
  showWordmark = true,
  showTagline = false,
  className,
}: BrandMarkProps) {
  const gradientId = useId();
  const dimensions = BRAND_SIZES[size];
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg
        width={dimensions.mark}
        height={dimensions.mark}
        viewBox="0 0 40 40"
        role="img"
        aria-label="LEXION"
        className="shrink-0"
      >
        <defs>
          <linearGradient
            id={gradientId}
            x1="4"
            y1="2"
            x2="36"
            y2="38"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="var(--lx-accent)" />
            <stop offset="100%" stopColor="var(--lx-accent-secondary)" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="36" height="36" rx="10" fill={`url(#${gradientId})`} />
        <path
          d="M9.5 13.2c3.3-.8 6.3-.2 8.7 1.9v12.1c-2.4-1.9-5.4-2.4-8.7-1.6V13.2Z"
          fill="var(--lx-accent-ink)"
          fillOpacity="0.94"
        />
        <path
          d="M30.5 13.2c-3.3-.8-6.3-.2-8.7 1.9v12.1c2.4-1.9 5.4-2.4 8.7-1.6V13.2Z"
          fill="var(--lx-accent-ink)"
          fillOpacity="0.72"
        />
        <circle cx="31.2" cy="9.4" r="2.4" fill="var(--lx-accent-ink)" />
      </svg>
      {showWordmark ? (
        <span className="flex min-w-0 flex-col leading-none">
          <span
            className={cn(
              'font-display font-extrabold tracking-[0.18em] text-ink',
              dimensions.word,
            )}
          >
            LEXION
          </span>
          {showTagline ? (
            <span className={cn('mt-1 font-medium tracking-wide text-muted', dimensions.tagline)}>
              Intelligence beyond the page.
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

/* --------------------------------- Button --------------------------------- */

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
  iconPosition?: 'start' | 'end';
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'border border-accent bg-accent text-accent-ink shadow-sm hover:border-accent-hover hover:bg-accent-hover active:bg-accent-hover disabled:border-accent/60 disabled:bg-accent/60',
  secondary:
    'border border-line-strong/80 bg-elevated text-ink hover:border-line-strong hover:bg-surface disabled:opacity-60',
  outline:
    'border border-line-strong/80 bg-transparent text-ink hover:border-accent/60 hover:bg-surface disabled:opacity-60',
  ghost: 'border border-transparent bg-transparent text-ink hover:bg-surface disabled:opacity-60',
  danger: 'border border-danger bg-danger text-bg hover:opacity-90 disabled:opacity-60',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 py-1.5 text-xs gap-1.5 rounded-lg',
  md: 'min-h-11 px-4 py-2.5 text-sm gap-2 rounded-lg',
  lg: 'min-h-12 px-5 py-3 text-sm gap-2 rounded-lg',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  iconPosition = 'start',
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  const iconSize = size === 'sm' ? 14 : 16;
  const leading = loading ? (
    <LoaderCircle size={iconSize} className="animate-spin" aria-hidden="true" />
  ) : Icon && iconPosition === 'start' ? (
    <Icon size={iconSize} aria-hidden="true" />
  ) : null;
  return (
    <button
      type={type}
      className={cn(
        'inline-flex max-w-full items-center justify-center font-semibold tracking-[0.005em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {leading ? (
        <span className="shrink-0" aria-hidden="true">
          {leading}
        </span>
      ) : null}
      <span className="min-w-0 break-words">{children}</span>
      {!loading && Icon && iconPosition === 'end' ? (
        <Icon size={iconSize} aria-hidden="true" />
      ) : null}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  icon: LucideIcon;
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function IconButton({
  label,
  icon: Icon,
  variant = 'ghost',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const dimension = size === 'sm' ? 'h-9 w-9' : 'h-11 w-11';
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50',
        BUTTON_VARIANTS[variant],
        dimension,
        className,
      )}
      {...rest}
    >
      <Icon size={size === 'sm' ? 15 : 18} aria-hidden="true" />
    </button>
  );
}

/* ---------------------------------- Card ---------------------------------- */

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padded?: boolean;
  tone?: 'default' | 'surface' | 'accent';
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

export function Card({ padded = true, tone = 'default', className, children, ...rest }: CardProps) {
  const toneClass =
    tone === 'surface'
      ? 'border-line bg-surface/75 text-ink'
      : tone === 'accent'
        ? 'border-accent/35 bg-accent-soft text-accent-soft-ink'
        : 'border-line bg-elevated/95 text-ink';
  return (
    <div
      className={cn(
        'relative min-w-0 rounded-lx-lg border shadow-card',
        toneClass,
        padded && 'p-4 sm:p-5',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

/* ---------------------------------- Badge --------------------------------- */

export type BadgeTone = 'neutral' | 'accent' | 'peach' | 'warning' | 'danger' | 'success';

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: 'border-line bg-bg-tint/70 text-ink-soft',
  accent: 'border-accent/30 bg-accent-soft text-accent-soft-ink',
  peach: 'border-peach/40 bg-peach-soft text-peach-soft-ink',
  warning: 'border-warning/30 bg-warning-soft text-warning',
  danger: 'border-danger/30 bg-danger-soft text-danger',
  success: 'border-success/30 bg-success-soft text-success',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  icon?: LucideIcon;
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

export function Badge({ tone = 'neutral', icon: Icon, className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-5 tracking-[0.01em]',
        BADGE_TONES[tone],
        className,
      )}
      {...rest}
    >
      {Icon ? <Icon size={12} aria-hidden="true" className="shrink-0" /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

/* ------------------------------- Status pill ------------------------------ */

export type StatusKind = 'ok' | 'warning' | 'error' | 'info' | 'neutral';

const STATUS_STYLES: Record<StatusKind, { tone: BadgeTone; icon: LucideIcon }> = {
  ok: { tone: 'success', icon: CheckCircle2 },
  warning: { tone: 'warning', icon: AlertTriangle },
  error: { tone: 'danger', icon: XCircle },
  info: { tone: 'accent', icon: Info },
  neutral: { tone: 'neutral', icon: Info },
};

export interface StatusPillProps extends HTMLAttributes<HTMLSpanElement> {
  status: StatusKind;
}

/** Status is always conveyed by an icon plus text, never by colour alone. */
export function StatusPill({ status, className, children, ...rest }: StatusPillProps) {
  const config = STATUS_STYLES[status];
  return (
    <Badge tone={config.tone} icon={config.icon} className={className} {...rest}>
      {children}
    </Badge>
  );
}

/* ---------------------------------- Alert --------------------------------- */

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

const ALERT_STYLES: Record<
  NonNullable<AlertProps['tone']>,
  { wrapper: string; icon: LucideIcon }
> = {
  info: { wrapper: 'border-accent/30 bg-accent-soft text-accent-soft-ink', icon: Info },
  success: { wrapper: 'border-success/30 bg-success-soft text-success', icon: CheckCircle2 },
  warning: { wrapper: 'border-warning/30 bg-warning-soft text-warning', icon: AlertTriangle },
  danger: { wrapper: 'border-danger/30 bg-danger-soft text-danger', icon: XCircle },
};

export function Alert({ tone = 'info', title, className, children, ...rest }: AlertProps) {
  const config = ALERT_STYLES[tone];
  const Icon = config.icon;
  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-lg border border-l-[3px] px-3.5 py-3 text-sm shadow-sm',
        config.wrapper,
        className,
      )}
      {...rest}
    >
      <Icon size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        {title ? <p className="font-semibold leading-snug">{title}</p> : null}
        <div className="leading-relaxed break-words">{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------- Empty/Error ------------------------------ */

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon = Info,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-lx-lg border border-dashed border-line-strong/60 bg-elevated/55 px-5 py-9 text-center',
        className,
      )}
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-bg-tint/80 text-accent-soft-ink">
        <Icon size={20} aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <p className="font-display text-base font-extrabold tracking-tight text-ink">{title}</p>
        {description ? (
          <div className="mx-auto max-w-sm text-sm leading-relaxed text-muted">{description}</div>
        ) : null}
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
  className,
}: ErrorStateProps) {
  return (
    <Alert tone="danger" title={title} className={className}>
      <p>{message}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" icon={RefreshCw} onClick={onRetry} className="mt-2">
          {retryLabel}
        </Button>
      ) : null}
    </Alert>
  );
}

/* ------------------------------- Progress bar ----------------------------- */

export interface ProgressBarProps {
  value: number;
  max?: number;
  label: string;
  showValue?: boolean;
  className?: string;
  size?: 'sm' | 'md';
  tone?: 'accent' | 'success' | 'warning';
}

export function ProgressBar({
  value,
  max = 100,
  label,
  showValue = false,
  className,
  size = 'sm',
  tone = 'accent',
}: ProgressBarProps) {
  const safeMax = Math.max(1, max);
  const clamped = Math.max(0, Math.min(safeMax, value));
  const percent = Math.round((clamped / safeMax) * 100);
  const fillClass =
    tone === 'success' ? 'bg-success' : tone === 'warning' ? 'bg-warning' : 'bg-accent';
  const height = size === 'sm' ? 'h-1.5' : 'h-2.5';
  return (
    <div className={cn('space-y-1', className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        aria-valuetext={`${clamped} of ${safeMax}`}
        className={cn('w-full overflow-hidden rounded-full bg-surface-strong', height)}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-300', fillClass)}
          style={{ width: `${percent}%` } satisfies CSSProperties}
        />
      </div>
      {showValue ? (
        <p className="text-xs font-medium text-muted">
          {clamped} / {safeMax}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------ Segmented control ------------------------- */

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

export interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<SegmentedOption<T>>;
  onChange: (value: T) => void;
  className?: string;
  size?: 'sm' | 'md';
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
  size = 'md',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'inline-flex max-w-full flex-wrap rounded-lg border border-line bg-surface p-1',
        className,
      )}
    >
      {options.map((option) => {
        const Icon = option.icon;
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-md font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus',
              size === 'sm' ? 'min-h-9 px-2.5 py-1 text-xs' : 'min-h-10 px-3 py-1.5 text-sm',
              active
                ? 'bg-elevated text-ink shadow-sm ring-1 ring-line-strong/40'
                : 'text-ink-soft hover:bg-elevated/60 hover:text-ink',
            )}
          >
            {Icon ? <Icon size={14} aria-hidden="true" /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------- Theme switch ----------------------------- */

// eslint-disable-next-line react-refresh/only-export-components -- shared option list consumed by the theme switcher
export const THEME_OPTIONS: ReadonlyArray<SegmentedOption<ThemePreference>> = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

export interface ThemeSwitcherProps {
  value: ThemePreference;
  onChange: (value: ThemePreference) => void;
  className?: string;
  size?: 'sm' | 'md';
}

export function ThemeSwitcher({ value, onChange, className, size = 'sm' }: ThemeSwitcherProps) {
  return (
    <SegmentedControl
      label="Colour theme"
      value={value}
      options={THEME_OPTIONS}
      onChange={onChange}
      className={className}
      size={size}
    />
  );
}

/* --------------------------------- Spinner -------------------------------- */

export function Spinner({ label = 'Loading', className }: { label?: string; className?: string }) {
  return (
    <span
      role="status"
      className={cn('inline-flex items-center gap-2 text-sm text-muted', className)}
    >
      <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

/* --------------------------------- Stat tiles ----------------------------- */

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-bg-tint/55 px-3 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="font-display text-xl font-extrabold leading-tight tracking-tight text-ink">
        {value}
      </p>
      {hint ? <p className="text-[11px] leading-snug text-muted">{hint}</p> : null}
    </div>
  );
}

export function StatGrid({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn('grid grid-cols-2 gap-2 sm:grid-cols-4', className)}>{children}</div>;
}

/* ------------------------------ Shared headings --------------------------- */

export function SectionHeading({
  title,
  eyebrow,
  description,
  actions,
  as: Heading = 'h2',
  className,
}: {
  title: string;
  eyebrow?: string;
  description?: ReactNode;
  actions?: ReactNode;
  as?: 'h1' | 'h2' | 'h3';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b border-line pb-3',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        {eyebrow ? (
          <p className="lx-kicker flex items-center gap-2">
            <span aria-hidden="true" className="inline-block h-px w-5 bg-accent" />
            {eyebrow}
          </p>
        ) : null}
        <Heading
          className={cn(
            'font-display font-extrabold tracking-tight text-ink',
            Heading === 'h1'
              ? 'text-2xl sm:text-3xl'
              : Heading === 'h2'
                ? 'text-xl sm:text-2xl'
                : 'text-base sm:text-lg',
          )}
        >
          {title}
        </Heading>
        {description ? (
          <div className="max-w-2xl text-sm leading-relaxed text-muted">{description}</div>
        ) : null}
      </div>
      {actions ? (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
