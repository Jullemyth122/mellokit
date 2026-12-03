import React from "react";

export function MellokitLogo({
  size = 32,
  idSuffix = "mk",
}: {
  size?: number;
  idSuffix?: string;
}) {
  const gradId = `mellokit-bg-${idSuffix}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="4"
          y1="4"
          x2="60"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#4338CA" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${gradId})`} />
      <g transform="rotate(-22 18 24)">
        <rect
          x="12"
          y="13"
          width="7"
          height="20"
          rx="2"
          fill="#FDE047"
          stroke="#1E1B4B"
          strokeWidth="2"
        />
        <polygon
          points="12,13 15.5,7 19,13"
          fill="#FEF3C7"
          stroke="#1E1B4B"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="15.5" cy="9" r="1.2" fill="#1E1B4B" />
      </g>
      <g transform="rotate(20 46 24)">
        <rect
          x="44"
          y="12"
          width="8"
          height="22"
          rx="2.5"
          fill="#6EE7B7"
          stroke="#1E1B4B"
          strokeWidth="2"
        />
        <line
          x1="45"
          y1="17"
          x2="48.5"
          y2="17"
          stroke="#1E1B4B"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <line
          x1="45"
          y1="21"
          x2="49.5"
          y2="21"
          stroke="#1E1B4B"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </g>
      <rect
        x="18"
        y="13"
        width="28"
        height="28"
        rx="10"
        fill="#FFFDF9"
        stroke="#1E1B4B"
        strokeWidth="2.4"
      />
      <path
        d="M24 18.5C27 17 37 17 40 18.5"
        stroke="#EDE9FE"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="26.5" cy="25.5" r="2.2" fill="#1E1B4B" />
      <circle cx="37.5" cy="25.5" r="2.2" fill="#1E1B4B" />
      <ellipse cx="23" cy="28.5" rx="2.2" ry="1.3" fill="#FDA4AF" />
      <ellipse cx="41" cy="28.5" rx="2.2" ry="1.3" fill="#FDA4AF" />
      <path
        d="M29.2 28.2C30.2 30.2 33.8 30.2 34.8 28.2"
        stroke="#1E1B4B"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <rect
        x="11"
        y="34"
        width="42"
        height="20"
        rx="6"
        fill="#FB923C"
        stroke="#1E1B4B"
        strokeWidth="2.4"
      />
      <rect
        x="11"
        y="34"
        width="42"
        height="6"
        rx="3"
        fill="#FDBA74"
        stroke="#1E1B4B"
        strokeWidth="2.2"
      />
      <rect
        x="27"
        y="37"
        width="10"
        height="7"
        rx="2.5"
        fill="#FEF08A"
        stroke="#1E1B4B"
        strokeWidth="2"
      />
      <path
        d="M53 10L54.2 12.8L57 14L54.2 15.2L53 18L51.8 15.2L49 14L51.8 12.8L53 10Z"
        fill="#FEF08A"
      />
    </svg>
  );
}
