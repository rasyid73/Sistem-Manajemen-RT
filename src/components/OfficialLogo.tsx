import React, { useState, useEffect } from 'react';

export const DEFAULT_LOGO_URL = '/assets/aistudio/logo_baru_bna_3d34c31c.png';

/**
 * Logo Standar/Default Daerah Kabupaten Banjarnegara.
 * Menggunakan file PNG asli yang diunggah langsung pada elemen <img>
 * dengan object-fit: contain agar rasio aspek aslinya tetap terjaga.
 */
export function BanjarnegaraEmblem({
  className = 'w-16 h-20',
  alt = 'Lambang Daerah Kabupaten Banjarnegara',
}: {
  className?: string;
  alt?: string;
}) {
  return (
    <img
      src={DEFAULT_LOGO_URL}
      alt={alt}
      className={`${className} object-contain`}
    />
  );
}

export function SuratKopLogo({
  logoUrl,
  className = 'w-20 h-24',
  alt = 'Logo KOP Surat',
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

  return <BanjarnegaraEmblem className={className} alt={alt} />;
}
