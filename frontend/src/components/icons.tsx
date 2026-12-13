import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 18, strokeWidth = 1.7, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...props,
  };
}

export function BotIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4" y="7" width="16" height="12" rx="4" />
      <path d="M12 7V3.5" />
      <circle cx="12" cy="3" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="13" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="15" cy="13" r="1.3" fill="currentColor" stroke="none" />
      <path d="M9.5 16.4h5" />
    </svg>
  );
}

export function ShopIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 9.5h15l-1.2 9a2 2 0 0 1-2 1.7H7.7a2 2 0 0 1-2-1.7l-1.2-9Z" />
      <path d="M8.6 9.5a3.4 3.4 0 0 1 6.8 0" />
      <path d="M9.4 13v2.5M14.6 13v2.5" />
    </svg>
  );
}

export function GiftIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4" y="9" width="16" height="11" rx="2" />
      <path d="M3 9h18M12 9v11" />
      <path d="M12 9C10 9 7.4 8.6 7.4 6.4A2.4 2.4 0 0 1 12 5.6a2.4 2.4 0 0 1 4.6.8C16.6 8.6 14 9 12 9Z" />
    </svg>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="9" cy="8.4" r="3" />
      <path d="M3.8 19.2c.5-3 2.6-4.6 5.2-4.6s4.7 1.6 5.2 4.6" />
      <path d="M16 5.8a3 3 0 0 1 0 5.6M17.4 14.9c1.8.5 3 1.9 3.3 4.1" />
    </svg>
  );
}

export function SparkIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3.2 13.8 9l5.8 1.8-5.8 1.8L12 18.4l-1.8-5.8L4.4 10.8 10.2 9 12 3.2Z" />
      <path d="M18.4 16.6l.7 2.2 2.2.7-2.2.7-.7 2.2-.7-2.2-2.2-.7 2.2-.7.7-2.2Z" />
    </svg>
  );
}

export function CoinIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M9.4 9.2h5.2M9.4 12h5.2M12 9.2V16" />
    </svg>
  );
}

export function StarIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m12 3.6 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8l5.9-.8L12 3.6Z" />
    </svg>
  );
}

export function BoltIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13.2 2.8 5.5 13.4h5.3l-1 7.8 7.7-10.6h-5.2l.9-7.8Z" />
    </svg>
  );
}

export function OilIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3.4c3.1 3.6 5.6 6.6 5.6 9.5a5.6 5.6 0 0 1-11.2 0c0-2.9 2.5-5.9 5.6-9.5Z" />
      <path d="M9.6 13.3a2.5 2.5 0 0 0 2.4 3" />
    </svg>
  );
}

export function WrenchIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M14.6 6.2a4.2 4.2 0 0 1 5.2-1.5l-2.7 2.7 1.5 1.5 2.7-2.7a4.2 4.2 0 0 1-5.4 5.3l-6.5 6.5a2.1 2.1 0 0 1-3-3l6.5-6.5a4.2 4.2 0 0 1 1.7-2.3Z" />
    </svg>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.4V12l3 1.8" />
    </svg>
  );
}

export function FlameIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12.4 3c.4 3-2.1 4.4-2.1 6.6 0 1 .7 1.8 1.6 1.8.9 0 1.5-.7 1.5-1.6 1.6 1.2 2.8 3 2.8 5.2A4.9 4.9 0 0 1 11.3 20a4.9 4.9 0 0 1-4.9-5c0-4.6 4-6.5 6-12Z" />
    </svg>
  );
}

export function TrophyIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8 4.5h8v4.6a4 4 0 0 1-8 0V4.5Z" />
      <path d="M8 6H5.4v1.4A2.6 2.6 0 0 0 8 10M16 6h2.6v1.4A2.6 2.6 0 0 1 16 10" />
      <path d="M12 13.2v3.6M8.6 20h6.8l-.7-2.4H9.3L8.6 20Z" />
    </svg>
  );
}

export function WalletIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.2" y="6.5" width="17.6" height="12.5" rx="2.6" />
      <path d="M3.2 9.4h17.6M15.8 13.2h2.6" />
      <path d="M6.4 6.5 15 3.6l1.4 2.9" />
    </svg>
  );
}

export function TonIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2.8 4 7.4l8 13.8 8-13.8-8-4.6Z" />
      <path d="M4 7.4h16M9 7.4l3 9.6 3-9.6" />
    </svg>
  );
}

export function QrIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2h-2z" />
    </svg>
  );
}

export function ArrowOutIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8 16 16 8M9.5 8H16v6.5" />
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  );
}

export function XIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m6.2 6.2 11.6 11.6M17.8 6.2 6.2 17.8" />
    </svg>
  );
}

export function ChevronIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m9.5 5.8 6.2 6.2-6.2 6.2" />
    </svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="8.6" y="8.6" width="11.2" height="11.2" rx="2.2" />
      <path d="M6 15.4H5a1.8 1.8 0 0 1-1.8-1.8V5A1.8 1.8 0 0 1 5 3.2h8.6A1.8 1.8 0 0 1 15.4 5v1" />
    </svg>
  );
}

export function ShareIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="6.2" cy="12" r="2.4" />
      <circle cx="17.4" cy="5.8" r="2.4" />
      <circle cx="17.4" cy="18.2" r="2.4" />
      <path d="m8.4 10.9 6.8-4M8.4 13.1l6.8 4" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m4.8 12.4 4.6 4.6L19.4 7" />
    </svg>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="5" y="10.4" width="14" height="9.8" rx="2.4" />
      <path d="M8.2 10.4V7.8a3.8 3.8 0 0 1 7.6 0v2.6" />
      <path d="M12 14.4v2.2" />
    </svg>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20 4v4.6h-4.6" />
    </svg>
  );
}

export function RadarIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.4" />
      <circle cx="12" cy="12" r="4.4" />
      <path d="M12 12 18.4 7" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m9 6.6 8 5.4-8 5.4V6.6Z" />
    </svg>
  );
}

export function AwardIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="9" r="5.4" />
      <path d="m8.4 13.6-1.6 7 5.2-2.7 5.2 2.7-1.6-7" />
    </svg>
  );
}

export function ExternalIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M14 4h6v6M20 4l-8.4 8.4" />
      <path d="M19 14.4V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3.6" />
    </svg>
  );
}
