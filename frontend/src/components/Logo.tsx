import React from 'react'

/** Trace mark: a digital signal trace (square pulse + spike) on an accent tile. */
export const Logo: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="var(--accent)" />
    <path
      d="M5 18h4v-7h5v7h3l2.5-8 3 12 2.5-4H27"
      stroke="#fff"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)
