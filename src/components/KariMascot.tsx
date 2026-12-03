interface KariMascotProps {
  mood?: 'general' | 'rejection' | 'interview' | 'progress';
}

export function KariMascot({ mood = 'general' }: KariMascotProps) {
  const accentColor =
    mood === 'interview'
      ? '#065F46'
      : mood === 'rejection'
      ? '#1E3A8A'
      : '#1E3A8A';

  return (
    <div
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] sm:h-14 sm:w-14"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-10 w-10 sm:h-11 sm:w-11"
      >
        {/* Minimalist paper halo */}
        <circle cx="32" cy="34" r="22" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.5" />

        {/* Kari body (calm editorial owl/bird silhouette) */}
        <path
          d="M20 45C20 33 24 22 32 22C40 22 44 33 44 45C44 49 39 52 32 52C25 52 20 49 20 45Z"
          fill="#FFFFFF"
          stroke="#1F2937"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />

        {/* Little ear tufts */}
        <path
          d="M23 25L20 19L27 23"
          fill="#FFFFFF"
          stroke="#1F2937"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M41 25L44 19L37 23"
          fill="#FFFFFF"
          stroke="#1F2937"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Belly / Apron accent */}
        <path
          d="M25.5 39.5C27.5 38 36.5 38 38.5 39.5C39.5 43.5 37 48.5 32 48.5C27 48.5 24.5 43.5 25.5 39.5Z"
          fill={accentColor}
          fillOpacity="0.1"
          stroke={accentColor}
          strokeWidth="1.25"
        />

        {/* Classic round glasses */}
        <circle cx="27" cy="30" r="4.2" fill="#FFFFFF" stroke={accentColor} strokeWidth="1.6" />
        <circle cx="37" cy="30" r="4.2" fill="#FFFFFF" stroke={accentColor} strokeWidth="1.6" />
        <path d="M31.2 30H32.8" stroke={accentColor} strokeWidth="1.6" strokeLinecap="round" />

        {/* Eyes */}
        {mood === 'interview' ? (
          <>
            <path d="M25.5 30.2C26.2 29.2 27.8 29.2 28.5 30.2" stroke="#1F2937" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M35.5 30.2C36.2 29.2 37.8 29.2 38.5 30.2" stroke="#1F2937" strokeWidth="1.6" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="27" cy="30" r="1.3" fill="#1F2937" />
            <circle cx="37" cy="30" r="1.3" fill="#1F2937" />
          </>
        )}

        {/* Small beak */}
        <path
          d="M30.5 33.5L32 35.5L33.5 33.5"
          stroke="#92400E"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Tiny folded notebook held on side */}
        <rect
          x="41"
          y="37"
          width="9"
          height="11"
          rx="1.5"
          fill="#FFFFFF"
          stroke={accentColor}
          strokeWidth="1.4"
        />
        <path d="M43.5 40.5H47.5M43.5 43.5H46.5" stroke={accentColor} strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    </div>
  );
}
