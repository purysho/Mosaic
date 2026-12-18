import type { ReactNode, SVGProps } from 'react';

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  size?: number;
}

function Base({ size = 18, children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const IconPlus = (p: IconProps) => (
  <Base {...p}><path d="M12 5v14M5 12h14" /></Base>
);
export const IconSearch = (p: IconProps) => (
  <Base {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Base>
);
export const IconEdit = (p: IconProps) => (
  <Base {...p}><path d="M4 20h4l11-11-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></Base>
);
export const IconTrash = (p: IconProps) => (
  <Base {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></Base>
);
export const IconLock = (p: IconProps) => (
  <Base {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Base>
);
export const IconUnlock = (p: IconProps) => (
  <Base {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 7-2.6" /></Base>
);
export const IconUndo = (p: IconProps) => (
  <Base {...p}><path d="M9 7 4 12l5 5" /><path d="M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -6)" /></Base>
);
export const IconRedo = (p: IconProps) => (
  <Base {...p}><path d="m15 7 5 5-5 5" /><path d="M20 12H10a6 6 0 0 0 0 12" transform="translate(0 -6)" /></Base>
);
export const IconPlay = (p: IconProps) => (
  <Base {...p}><path d="M7 4.5v15l12-7.5-12-7.5Z" /></Base>
);
export const IconDownload = (p: IconProps) => (
  <Base {...p}><path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16" /></Base>
);
export const IconUpload = (p: IconProps) => (
  <Base {...p}><path d="M12 16V4m0 0 5 5m-5-5L7 9M4 20h16" /></Base>
);
export const IconPrint = (p: IconProps) => (
  <Base {...p}><path d="M7 9V3h10v6M7 18H4v-8h16v8h-3" /><rect x="7" y="14" width="10" height="7" rx="1" /></Base>
);
export const IconCopy = (p: IconProps) => (
  <Base {...p}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></Base>
);
export const IconCheck = (p: IconProps) => (
  <Base {...p}><path d="m5 12 4.5 4.5L19 7" /></Base>
);
export const IconX = (p: IconProps) => (
  <Base {...p}><path d="M6 6l12 12M18 6 6 18" /></Base>
);
export const IconGlobe = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" /></Base>
);
export const IconSettings = (p: IconProps) => (
  <Base {...p}><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3H9.8l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4.4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z" /></Base>
);
export const IconChevronLeft = (p: IconProps) => (
  <Base {...p}><path d="m15 5-7 7 7 7" /></Base>
);
export const IconChevronRight = (p: IconProps) => (
  <Base {...p}><path d="m9 5 7 7-7 7" /></Base>
);
export const IconArrowRight = (p: IconProps) => (
  <Base {...p}><path d="M4 12h16m0 0-6-6m6 6-6 6" /></Base>
);
export const IconSpark = (p: IconProps) => (
  <Base {...p}><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" /></Base>
);
export const IconUsers = (p: IconProps) => (
  <Base {...p}><circle cx="9" cy="8" r="3.2" /><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5.2a3.2 3.2 0 0 1 0 5.6M18 14a5 5 0 0 1 3 4.6V20" /></Base>
);
