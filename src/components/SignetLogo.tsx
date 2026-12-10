import React from 'react';

interface SignetLogoProps {
  size?: number;
  className?: string;
}

/**
 * Bespoke Signet Brand Mark — Octagonal Cryptographic Wax Seal
 * framing a precision geometric "S" trust lock in Obsidian & Cryptographic Teal.
 */
export const SignetLogo: React.FC<SignetLogoProps> = ({ size = 32, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="signet-seal-bg" x1="4" y1="3" x2="36" y2="37" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#09192B" />
          <stop offset="55%" stopColor="#0F4C5C" />
          <stop offset="100%" stopColor="#0D9488" />
        </linearGradient>
        <linearGradient id="signet-seal-ring" x1="6" y1="6" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5EEAD4" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.45" />
        </linearGradient>
      </defs>

      {/* Outer Octagonal Cryptographic Seal */}
      <path
        d="M13.2 3H26.8L37 13.2V26.8L26.8 37H13.2L3 26.8V13.2L13.2 3Z"
        fill="url(#signet-seal-bg)"
      />
      {/* Precision Inner Seal Facet */}
      <path
        d="M14.3 5.8H25.7L34.2 14.3V25.7L25.7 34.2H14.3L5.8 25.7V14.3L14.3 5.8Z"
        stroke="url(#signet-seal-ring)"
        strokeWidth="1.25"
      />
      {/* Interlocked Geometric "S" Monogram / Cryptographic Key-Link */}
      <path
        d="M25.2 14.6C25.2 12.7 23.3 11.4 20.1 11.4C16.9 11.4 15 12.7 15 14.6C15 16.5 16.7 17.5 20.2 18.4L21.1 18.6C24.3 19.4 26 20.9 26 23.3C26 26.1 23.6 28.2 19.8 28.2C16.1 28.2 14 26.4 13.8 24.1"
        stroke="#FFFFFF"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Luminous Verification Seal Node */}
      <circle cx="27.4" cy="12.6" r="2.2" fill="#5EEAD4" />
    </svg>
  );
};
