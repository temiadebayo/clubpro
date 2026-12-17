import Image from 'next/image';

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'h-5 w-auto',
  sm: 'h-6 w-auto',
  md: 'h-8 w-auto',
  lg: 'h-11 w-auto',
};

const SURFACE_CLASSES: Record<'auto' | 'badge' | 'dark', string> = {
  auto: 'inline-flex shrink-0 items-center justify-center rounded-md dark:bg-white dark:px-1.5 dark:py-0.5',
  badge:
    'inline-flex shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white px-1.5 py-1 dark:border-neutral-700 dark:bg-white',
  dark: 'inline-flex shrink-0 items-center justify-center rounded-lg bg-white px-2 py-1',
};

export function BrandLogo({
  size = 'sm',
  surface = 'auto',
  className = '',
  alt = 'Club Pro',
}: {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  surface?: 'auto' | 'badge' | 'dark';
  className?: string;
  alt?: string;
}) {
  return (
    <span className={`${SURFACE_CLASSES[surface]} ${className}`}>
      <Image
        src="/logo.png"
        alt={alt}
        width={1024}
        height={660}
        priority
        className={`${SIZE_CLASSES[size]} object-contain select-none`}
      />
    </span>
  );
}
