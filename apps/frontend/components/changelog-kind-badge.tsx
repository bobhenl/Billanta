import { CHANGELOG_KIND_TONE, type ChangelogKind } from '@/lib/changelog';
import { cn } from '@/lib/utils';

/** "New" / "Improved" / "Fixed" pill; the label comes translated from the caller (server or client). */
export function ChangelogKindBadge({ kind, label, className }: { kind: ChangelogKind; label: string; className?: string }) {
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide', CHANGELOG_KIND_TONE[kind] ?? CHANGELOG_KIND_TONE.new, className)}>
      {label}
    </span>
  );
}
