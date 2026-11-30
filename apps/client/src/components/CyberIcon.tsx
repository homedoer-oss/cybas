import type { CSSProperties } from "react";

export type CyberIconName =
  | "base"
  | "arena"
  | "clan"
  | "top"
  | "energy"
  | "core"
  | "gem"
  | "cbb"
  | "wallet"
  | "settings"
  | "map"
  | "storage"
  | "reactor"
  | "shield"
  | "weapon"
  | "armor"
  | "coil"
  | "ammo"
  | "ai"
  | "flame"
  | "timer"
  | "lock"
  | "unlock"
  | "star"
  | "close"
  | "globe"
  | "soundOn"
  | "soundOff"
  | "construct"
  | "check";

interface CyberIconProps {
  name: CyberIconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}

export function CyberIcon({ name, size = 16, className = "", style }: CyberIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`cyber-icon cyber-icon-${name} ${className}`.trim()}
      style={style}
      aria-hidden="true"
    >
      {renderPaths(name)}
    </svg>
  );
}

function renderPaths(name: CyberIconName) {
  switch (name) {
    case "base":
      return (
        <>
          <path
            d="M4 20V11L8 9V20M16 20V9L20 11V20M8 20V6L12 3L16 6V20"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M2.5 20H21.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          <path d="M12 8V15M10 11.5H14" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </>
      );

    case "arena":
      return (
        <>
          <path
            d="M4 4L9 5L19 15L15 19L5 9L4 4Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M20 4L15 5L5 15L9 19L19 9L20 4Z"
            fill="currentColor"
            fillOpacity="0.12"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M16 16L20 20M8 16L4 20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </>
      );

    case "clan":
      return (
        <>
          <path
            d="M12 2.5L20 6V12.2C20 16.9 16.6 20.3 12 21.8C7.4 20.3 4 16.9 4 12.2V6L12 2.5Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M12 6.8L16 8.8V12.4C16 14.9 14.3 16.8 12 17.7C9.7 16.8 8 14.9 8 12.4V8.8L12 6.8Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        </>
      );

    case "top":
      return (
        <>
          <path
            d="M7 4H17V10C17 12.8 14.8 15 12 15C9.2 15 7 12.8 7 10V4Z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M7 6H4V8.5C4 10.2 5.3 11.5 7 11.5M17 6H20V8.5C20 10.2 18.7 11.5 17 11.5"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M12 15V19M8.5 20H15.5L14.5 18.5H9.5L8.5 20Z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
        </>
      );

    case "energy":
      return (
        <path
          d="M13.5 2.5L5.5 13H11.5L10.5 21.5L18.5 11H12.5L13.5 2.5Z"
          fill="currentColor"
          fillOpacity="0.24"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      );

    case "core":
      return (
        <>
          <path
            d="M12 2.5L20 7.2V16.8L12 21.5L4 16.8V7.2L12 2.5Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M12 7L16 9.5V14.5L12 17L8 14.5V9.5L12 7Z"
            fill="currentColor"
            fillOpacity="0.45"
            stroke="currentColor"
            strokeWidth="1.3"
          />
        </>
      );

    case "gem":
      return (
        <>
          <path
            d="M7 4H17L21 9.5L12 20.5L3 9.5L7 4Z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M3 9.5H21M12 20.5L8.5 9.5L12 4L15.5 9.5L12 20.5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        </>
      );

    case "cbb":
      return (
        <>
          <path
            d="M12 2.5L19.8 7V17L12 21.5L4.2 17V7L12 2.5Z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M14.5 9.2C13.8 8.6 13 8.3 12 8.3C9.9 8.3 8.5 9.8 8.5 12C8.5 14.2 9.9 15.7 12 15.7C13 15.7 13.8 15.4 14.5 14.8"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </>
      );

    case "wallet":
      return (
        <>
          <path
            d="M3.5 7.5L6 5H19.5V8.5M3.5 7.5V18L5.5 19.5H19.5V15.5M3.5 7.5H20.5V15.5H15.5C14.1 15.5 13 14.4 13 13C13 11.6 14.1 10.5 15.5 10.5H20.5"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="13" r="1.2" fill="currentColor" />
        </>
      );

    case "settings":
      return (
        <>
          <path
            d="M10.2 3H13.8L14.5 5.4C15.1 5.6 15.7 6 16.2 6.4L18.6 5.7L20.4 8.8L18.6 10.6C18.7 11.1 18.8 11.5 18.8 12C18.8 12.5 18.7 12.9 18.6 13.4L20.4 15.2L18.6 18.3L16.2 17.6C15.7 18 15.1 18.4 14.5 18.6L13.8 21H10.2L9.5 18.6C8.9 18.4 8.3 18 7.8 17.6L5.4 18.3L3.6 15.2L5.4 13.4C5.3 12.9 5.2 12.5 5.2 12C5.2 11.5 5.3 11.1 5.4 10.6L3.6 8.8L5.4 5.7L7.8 6.4C8.3 6 8.9 5.6 9.5 5.4L10.2 3Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.8" stroke="currentColor" strokeWidth="1.7" />
        </>
      );

    case "map":
      return (
        <>
          <path
            d="M3.5 6.5L9 4.5L15 6.5L20.5 4.5V17.5L15 19.5L9 17.5L3.5 19.5V6.5Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M9 4.5V17.5M15 6.5V19.5" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
        </>
      );

    case "storage":
      return (
        <>
          <path
            d="M4 7.5L12 3.5L20 7.5V16.5L12 20.5L4 16.5V7.5Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M4 7.5L12 11.5L20 7.5M12 11.5V20.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </>
      );

    case "reactor":
      return (
        <>
          <circle cx="12" cy="12" r="3.2" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M12 3V6M12 18V21M3 12H6M18 12H21M5.6 5.6L7.8 7.8M16.2 16.2L18.4 18.4M18.4 5.6L16.2 7.8M7.8 16.2L5.6 18.4"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </>
      );

    case "shield":
      return (
        <>
          <path
            d="M12 3L19.5 6.2V12C19.5 16.5 16.3 19.8 12 21.2C7.7 19.8 4.5 16.5 4.5 12V6.2L12 3Z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M12 7V16.5M8 10.5H16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </>
      );

    case "weapon":
      return (
        <>
          <path
            d="M4 15L14.5 4.5L19.5 4.5L19.5 9.5L9 20L4 15Z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M11 8L16 13M4 20L7 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </>
      );

    case "armor":
      return (
        <>
          <path
            d="M8 4L12 6L16 4L20 7L18 11.5L16.5 10.5V19.5H7.5V10.5L6 11.5L4 7L8 4Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M12 6V19.5" stroke="currentColor" strokeWidth="1.4" />
        </>
      );

    case "coil":
      return (
        <>
          <path
            d="M12 3V21M7.5 7.5C7.5 6.5 16.5 6.5 16.5 7.5C16.5 8.8 7.5 9.2 7.5 10.5C7.5 11.8 16.5 12.2 16.5 13.5C16.5 14.8 7.5 15.2 7.5 16.5C7.5 17.5 16.5 17.5 16.5 16.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <circle cx="12" cy="4" r="1.8" fill="currentColor" />
        </>
      );

    case "ammo":
      return (
        <>
          <path
            d="M12 3C14.5 5.5 15.5 8.5 15.5 12V17.5H8.5V12C8.5 8.5 9.5 5.5 12 3Z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M8.5 14L5.5 17.5H8.5M15.5 14L18.5 17.5H15.5M10 20.5H14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case "ai":
      return (
        <>
          <rect
            x="4.5"
            y="7"
            width="15"
            height="12"
            rx="3"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <path d="M12 3.5V7M8 12.5H10.2M13.8 12.5H16M9.5 16H14.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="3.2" r="1.2" fill="currentColor" />
        </>
      );

    case "flame":
      return (
        <path
          d="M12.5 2.5C13 6 17.5 8 17.5 13.2C17.5 17.2 14.9 20.5 12 20.5C8.5 20.5 6.5 17.5 6.5 13.8C6.5 11.2 8 9 9.5 7.5C9.5 9.8 10.8 10.5 11.5 10.5C10.8 7.5 11.5 4.8 12.5 2.5Z"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      );

    case "timer":
      return (
        <>
          <path
            d="M7 3.5H17M7 20.5H17M8 3.5V7L12 11.5L16 7V3.5M8 20.5V17L12 12.5L16 17V20.5"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case "lock":
      return (
        <>
          <rect
            x="5"
            y="10.5"
            width="14"
            height="10"
            rx="2.2"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <path d="M8.5 10.5V7.5C8.5 5.6 10.1 4 12 4C13.9 4 15.5 5.6 15.5 7.5V10.5" stroke="currentColor" strokeWidth="1.75" />
          <circle cx="12" cy="15.5" r="1.3" fill="currentColor" />
        </>
      );

    case "unlock":
      return (
        <>
          <rect
            x="5"
            y="10.5"
            width="14"
            height="10"
            rx="2.2"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <path d="M8.5 10.5V7.5C8.5 5.6 10.1 4 12 4C13.6 4 14.9 5 15.3 6.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          <circle cx="12" cy="15.5" r="1.3" fill="currentColor" />
        </>
      );

    case "star":
      return (
        <path
          d="M12 2.8L14.8 8.5L21 9.4L16.5 13.8L17.6 20L12 17L6.4 20L7.5 13.8L3 9.4L9.2 8.5L12 2.8Z"
          fill="currentColor"
          fillOpacity="0.25"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      );

    case "close":
      return (
        <path
          d="M6 6L18 18M18 6L6 18"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      );

    case "globe":
      return (
        <>
          <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.7" />
          <ellipse cx="12" cy="12" rx="4" ry="8.5" stroke="currentColor" strokeWidth="1.45" />
          <path d="M3.8 9.5H20.2M3.8 14.5H20.2" stroke="currentColor" strokeWidth="1.45" />
        </>
      );

    case "soundOn":
      return (
        <>
          <path
            d="M4.5 9.5H8.5L13.5 5.5V18.5L8.5 14.5H4.5V9.5Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M16.5 9C17.8 10.3 17.8 13.7 16.5 15M19 6.8C21.2 9.4 21.2 14.6 19 17.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </>
      );

    case "soundOff":
      return (
        <>
          <path
            d="M4.5 9.5H8.5L13.5 5.5V18.5L8.5 14.5H4.5V9.5Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M16.5 9.5L21 14M21 9.5L16.5 14" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" />
        </>
      );

    case "construct":
      return (
        <path
          d="M14.7 6.3A4.5 4.5 0 0 0 8.5 12.5L4 17L7 20L11.5 15.5A4.5 4.5 0 0 0 17.7 9.3L15.2 11.8L12.2 8.8L14.7 6.3Z"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      );

    case "check":
      return (
        <path
          d="M4.5 12.5L9.5 17.5L19.5 7"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
  }
}
