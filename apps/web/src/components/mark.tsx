"use client";

import { useId } from "react";

/**
 * Logo: a glossy agent peeking out of a pocket. The pocket follows the text
 * colour; gradient ids are unique per instance because a gradient defined in a
 * hidden copy (e.g. the mobile-only header) would not render elsewhere.
 */
export function Mark({
  className = "h-6 w-6",
  animated = false,
}: {
  className?: string;
  /** Bob out of the pocket and blink: used while the agent is working. */
  animated?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const head = "M5 15.8C5 8.6 9.9 3.6 16 3.6S27 8.6 27 15.8V21H5Z";
  return (
    <svg viewBox="0 0 32 32" fill="none" className={animated ? `${className} mark-anim` : className} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}h`} cx="0.34" cy="0.22" r="0.95">
          <stop offset="0" stopColor="#dfe3ff" />
          <stop offset="0.28" stopColor="#8f97fb" />
          <stop offset="0.62" stopColor="#5b55ee" />
          <stop offset="1" stopColor="#3b2fc9" />
        </radialGradient>
        <linearGradient id={`${id}r`} x1="1" y1="1" x2="0.3" y2="0.2">
          <stop offset="0" stopColor="#22d3ee" stopOpacity="0.75" />
          <stop offset="0.5" stopColor="#22d3ee" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="mark-head">
        <path d={head} fill={`url(#${id}h)`} />
        <path d={head} fill={`url(#${id}r)`} />
        <rect className="mark-eye" x="11.3" y="9.6" width="2.6" height="5.2" rx="1.3" fill="#fff" />
        <rect className="mark-eye" x="18.1" y="9.6" width="2.6" height="5.2" rx="1.3" fill="#fff" />
      </g>
      <path d="M3 16.2Q16 21.4 29 16.2v5.3a8 8 0 0 1-8 8H11a8 8 0 0 1-8-8z" fill="currentColor" />
    </svg>
  );
}
