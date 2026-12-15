import React, { useState, useEffect } from 'react';

/**
 * Official Lambang Daerah Kabupaten Banjarnegara / Lambang Daerah Standar KOP Surat
 * Rendered using vector SVG to look crisp and authentic in both screen and print.
 */
export function BanjarnegaraEmblem({ className = "w-16 h-20" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 120"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Lambang Daerah Kabupaten Banjarnegara"
    >
      {/* Outer shield outline with gold and green accents */}
      <path
        d="M50 4 C76 4, 94 18, 94 48 C94 82, 68 108, 50 116 C32 108, 6 82, 6 48 C6 18, 24 4, 50 4 Z"
        fill="#1e3a2b"
        stroke="#d4af37"
        strokeWidth="3.5"
      />
      <path
        d="M50 8 C73 8, 90 20, 90 48 C90 79, 66 103, 50 111 C34 103, 10 79, 10 48 C10 20, 27 8, 50 8 Z"
        fill="#14532d"
        stroke="#ffffff"
        strokeWidth="1.2"
      />

      {/* Inner field (Sky blue background) */}
      <path
        d="M50 12 C70 12, 86 23, 86 48 C86 76, 64 98, 50 106 C36 98, 14 76, 14 48 C14 23, 30 12, 50 12 Z"
        fill="#38bdf8"
      />

      {/* Mountain shape (Gunung Slamet / Perbukitan Banjarnegara) */}
      <polygon points="50,42 22,86 78,86" fill="#047857" />
      <polygon points="50,42 36,86 64,86" fill="#065f46" />

      {/* Candi Arjuna / Candi Dieng silhouette */}
      <rect x="44" y="60" width="12" height="18" fill="#facc15" stroke="#78350f" strokeWidth="0.8" />
      <polygon points="50,50 41,60 59,60" fill="#f59e0b" stroke="#78350f" strokeWidth="0.8" />
      <polygon points="50,45 46,50 54,50" fill="#d97706" />
      <rect x="48" y="66" width="4" height="12" fill="#78350f" />

      {/* Rice (Padi) left side - 17 grains */}
      <path
        d="M26 82 C20 70 20 48 32 30"
        stroke="#eab308"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="23" cy="74" r="2.2" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      <circle cx="21" cy="65" r="2.2" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      <circle cx="20" cy="56" r="2.2" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      <circle cx="22" cy="47" r="2.2" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      <circle cx="26" cy="38" r="2.2" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />
      <circle cx="31" cy="31" r="2.2" fill="#facc15" stroke="#ca8a04" strokeWidth="0.5" />

      {/* Cotton (Kapas) right side - 8 flowers */}
      <path
        d="M74 82 C80 70 80 48 68 30"
        stroke="#15803d"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="77" cy="72" r="3.2" fill="#ffffff" stroke="#15803d" strokeWidth="0.8" />
      <circle cx="79" cy="58" r="3.2" fill="#ffffff" stroke="#15803d" strokeWidth="0.8" />
      <circle cx="76" cy="45" r="3.2" fill="#ffffff" stroke="#15803d" strokeWidth="0.8" />
      <circle cx="69" cy="33" r="3.2" fill="#ffffff" stroke="#15803d" strokeWidth="0.8" />

      {/* Bintang Emas di atas (Golden Star at top) */}
      <polygon
        points="50,16 53,24 61,24 55,29 57,37 50,32 43,37 45,29 39,24 47,24"
        fill="#facc15"
        stroke="#ca8a04"
        strokeWidth="0.6"
      />

      {/* Ribbon at bottom */}
      <path
        d="M20 94 C34 90, 66 90, 80 94 L84 103 L78 100 C64 97, 36 97, 22 100 L16 103 Z"
        fill="#ffffff"
        stroke="#b91c1c"
        strokeWidth="1.2"
      />
      <text
        x="50"
        y="99"
        textAnchor="middle"
        fontSize="5"
        fontWeight="bold"
        fill="#b91c1c"
        fontFamily="sans-serif"
        letterSpacing="0.5"
      >
        BANJARNEGARA
      </text>
    </svg>
  );
}

export function SuratKopLogo({
  logoUrl,
  className = "w-20 h-24",
  alt = "Logo KOP Surat"
}: {
  logoUrl?: string;
  className?: string;
  alt?: string;
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [logoUrl]);

  if (logoUrl && logoUrl.trim() !== '' && !imgError) {
    return (
      <img
        src={logoUrl}
        alt={alt}
        className={`${className} object-contain`}
        onError={() => setImgError(true)}
      />
    );
  }

  return <BanjarnegaraEmblem className={className} />;
}
