/**
 * Icônes géométriques (aucun emoji) : traits fins, formes simples.
 */
import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { readonly size?: number };

function Icon({ size = 22, children, ...props }: IconProps & { readonly children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" aria-hidden {...props}>
      {children}
    </svg>
  );
}

export const IconStatus = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 2.5 20.5 7.25v9.5L12 21.5 3.5 16.75v-9.5Z" />
    <path d="m12 8 4 4-4 4-4-4Z" />
  </Icon>
);

export const IconSession = (p: IconProps) => (
  <Icon {...p}>
    <path d="m5 14 7-7 7 7" />
    <path d="m5 20 7-7 7 7" />
  </Icon>
);

export const IconHistory = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3.5 3.5h17v17h-17Z" />
    <path d="m6.5 16 4-5 3 3 4-6" />
  </Icon>
);

export const IconLibrary = (p: IconProps) => (
  <Icon {...p}>
    <path d="m7.5 3 4 4-4 4-4-4Z" />
    <path d="m16.5 3 4 4-4 4-4-4Z" />
    <path d="m7.5 13 4 4-4 4-4-4Z" />
    <path d="m16.5 13 4 4-4 4-4-4Z" />
  </Icon>
);

export const IconSettings = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3Z" />
    <path d="m12 10 2 2-2 2-2-2Z" />
  </Icon>
);

export const IconSeal = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 2.5 14.6 9.4 21.5 12l-6.9 2.6L12 21.5l-2.6-6.9L2.5 12l6.9-2.6Z" />
  </Icon>
);

export const IconTrial = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 20h16" />
    <path d="M7 20V9h10v11" />
    <path d="m9.5 9 2.5-5 2.5 5" />
  </Icon>
);

export const IconQuest = (p: IconProps) => (
  <Icon {...p}>
    <path d="m12 2.5 9.5 9.5-9.5 9.5L2.5 12Z" />
    <path d="m8.5 12 2.5 2.5 4.5-5" />
  </Icon>
);

export const IconCheck = (p: IconProps) => (
  <Icon {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

export const IconRift = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 2.5 8 9l3 2.5-4 10" />
    <path d="M12 2.5 16 9l-3 2.5 4 10" />
  </Icon>
);

export const IconLock = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 11h12v9.5H6Z" />
    <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
  </Icon>
);
