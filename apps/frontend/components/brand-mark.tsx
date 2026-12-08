import { cn } from '@/lib/utils';

/**
 * The Billanta mark: the document "B" from the logo (public/brand/logo.png),
 * same picture as app/icon.png. A plain <img> rather than next/image: it is a
 * few dozen pixels, always the same file, and the image optimizer would only
 * add a request. Identical in light and dark; the wordmark next to it is text.
 * The 64 px copy, not the 512 px mark.png (~100 KB): enough for 28 px at 2x.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/mark-64.png" alt="" aria-hidden="true" width={28} height={28} className={cn('h-7 w-7 shrink-0', className)} />
  );
}
