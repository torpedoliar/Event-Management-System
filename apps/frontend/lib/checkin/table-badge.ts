export interface TableAccent {
  key: 'vvip' | 'vip' | 'panitia' | 'media' | 'sponsor' | 'speaker' | 'regular';
  badge: string | null;
  color: string;
  bg: string;
  border: string;
}

const ACCENTS: Record<TableAccent['key'], TableAccent> = {
  vvip: {
    key: 'vvip',
    badge: 'VVIP',
    color: '#fde047',
    bg: 'rgba(234, 179, 8, 0.18)',
    border: 'rgba(250, 204, 21, 0.55)',
  },
  vip: {
    key: 'vip',
    badge: 'VIP',
    color: '#fbbf24',
    bg: 'rgba(245, 158, 11, 0.16)',
    border: 'rgba(251, 191, 36, 0.5)',
  },
  panitia: {
    key: 'panitia',
    badge: 'PANITIA',
    color: '#38bdf8',
    bg: 'rgba(14, 165, 233, 0.16)',
    border: 'rgba(56, 189, 248, 0.5)',
  },
  media: {
    key: 'media',
    badge: 'MEDIA',
    color: '#c084fc',
    bg: 'rgba(168, 85, 247, 0.16)',
    border: 'rgba(192, 132, 252, 0.5)',
  },
  sponsor: {
    key: 'sponsor',
    badge: 'SPONSOR',
    color: '#34d399',
    bg: 'rgba(16, 185, 129, 0.16)',
    border: 'rgba(52, 211, 153, 0.5)',
  },
  speaker: {
    key: 'speaker',
    badge: 'SPEAKER',
    color: '#fb7185',
    bg: 'rgba(244, 63, 94, 0.16)',
    border: 'rgba(251, 113, 133, 0.5)',
  },
  regular: {
    key: 'regular',
    badge: null,
    color: '#22d3ee',
    bg: 'rgba(6, 182, 212, 0.14)',
    border: 'rgba(34, 211, 238, 0.45)',
  },
};

/**
 * Menentukan kombinasi warna aksen kotak meja pada popup check-in
 * berdasarkan nama meja terlebih dahulu, lalu kategori tamu sebagai fallback.
 */
export function getTableAccent(
  tableLocation?: string | null,
  category?: string | null,
): TableAccent {
  const table = (tableLocation || '').trim();
  const cat = (category || '').trim().toUpperCase();

  if (/(?:^|[^a-z])vvip(?:[^a-z]|$)/i.test(table)) return ACCENTS.vvip;
  if (/(?:^|[^a-z])vip(?:[^a-z]|$)/i.test(table)) return ACCENTS.vip;
  if (/(?:^|[^a-z])(panitia|organizer|crew|staff|komite|committee)(?:[^a-z]|$)/i.test(table)) return ACCENTS.panitia;
  if (/(?:^|[^a-z])(media|press|pers)(?:[^a-z]|$)/i.test(table)) return ACCENTS.media;
  if (/(?:^|[^a-z])(sponsor|partner|mitra)(?:[^a-z]|$)/i.test(table)) return ACCENTS.sponsor;
  if (/(?:^|[^a-z])(speaker|pembicara|narasumber|panelis)(?:[^a-z]|$)/i.test(table)) return ACCENTS.speaker;

  if (cat === 'VVIP') return ACCENTS.vvip;
  if (cat === 'VIP') return ACCENTS.vip;
  if (cat === 'ORGANIZER') return ACCENTS.panitia;
  if (cat === 'MEDIA') return ACCENTS.media;
  if (cat === 'SPONSOR') return ACCENTS.sponsor;
  if (cat === 'SPEAKER') return ACCENTS.speaker;

  return ACCENTS.regular;
}
