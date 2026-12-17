export type AppThemeId =
  | 'ultraviolet'
  | 'reef'
  | 'sunset'
  | 'lagoon'
  | 'absinthe'
  | 'citrus';

export interface ThemePreset {
  id: AppThemeId;
  studyNumber: string;
  name: string;
  subtitle: string;
  stops: [string, string, string, string];
  primary: string;
  hover: string;
  sidebar: string;
  sidebarGradient: string;
  bannerGradient: string;
}

export const DEFAULT_THEME_ID: AppThemeId = 'reef';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'ultraviolet',
    studyNumber: '01',
    name: 'Ultraviolet',
    subtitle: 'Liquid Gradient · 4 stops',
    stops: ['#1C023E', '#6307AD', '#8327EA', '#E551C2'],
    primary: '#6307AD',
    hover: '#4E0589',
    sidebar: '#1C023E',
    sidebarGradient: 'linear-gradient(180deg, #1C023E 0%, #460582 55%, #6307AD 100%)',
    bannerGradient: 'linear-gradient(90deg, #1C023E 0%, #6307AD 33%, #8327EA 67%, #E551C2 100%)',
  },
  {
    id: 'reef',
    studyNumber: '02',
    name: 'Reef',
    subtitle: 'Liquid Gradient · 4 stops',
    stops: ['#015C88', '#02C4A1', '#91E0F7', '#F0C0FD'],
    primary: '#015C88',
    hover: '#014668',
    sidebar: '#013854',
    sidebarGradient: 'linear-gradient(180deg, #012E46 0%, #015C88 58%, #028F8B 100%)',
    bannerGradient: 'linear-gradient(90deg, #015C88 0%, #02C4A1 33%, #91E0F7 67%, #F0C0FD 100%)',
  },
  {
    id: 'sunset',
    studyNumber: '03',
    name: 'Sunset',
    subtitle: 'Grain Gradient · 4 stops',
    stops: ['#14002E', '#5A189A', '#FF6D00', '#FFD60A'],
    primary: '#C84B00',
    hover: '#9F3A00',
    sidebar: '#14002E',
    sidebarGradient: 'linear-gradient(180deg, #14002E 0%, #3E0F70 55%, #5A189A 100%)',
    bannerGradient: 'linear-gradient(90deg, #14002E 0%, #5A189A 33%, #FF6D00 67%, #FFD60A 100%)',
  },
  {
    id: 'lagoon',
    studyNumber: '04',
    name: 'Lagoon',
    subtitle: 'Marble Gradient · 4 stops',
    stops: ['#03045E', '#0077B6', '#00B4D8', '#CAF0F8'],
    primary: '#0077B6',
    hover: '#005A8A',
    sidebar: '#03045E',
    sidebarGradient: 'linear-gradient(180deg, #03045E 0%, #023E8A 55%, #0077B6 100%)',
    bannerGradient: 'linear-gradient(90deg, #03045E 0%, #0077B6 33%, #00B4D8 67%, #CAF0F8 100%)',
  },
  {
    id: 'absinthe',
    studyNumber: '05',
    name: 'Absinthe',
    subtitle: 'Mesh Gradient · 4 stops',
    stops: ['#024516', '#06D4CB', '#D1E77D', '#F6CCE9'],
    primary: '#025E23',
    hover: '#024516',
    sidebar: '#024516',
    sidebarGradient: 'linear-gradient(180deg, #023210 0%, #024516 56%, #05785B 100%)',
    bannerGradient: 'linear-gradient(90deg, #024516 0%, #06D4CB 33%, #D1E77D 67%, #F6CCE9 100%)',
  },
  {
    id: 'citrus',
    studyNumber: '06',
    name: 'Citrus',
    subtitle: 'Light Leak · 4 stops',
    stops: ['#2B3378', '#0278C2', '#F0FEA6', '#FFED03'],
    primary: '#0278C2',
    hover: '#025B94',
    sidebar: '#2B3378',
    sidebarGradient: 'linear-gradient(180deg, #1E2459 0%, #2B3378 55%, #0278C2 100%)',
    bannerGradient: 'linear-gradient(90deg, #2B3378 0%, #0278C2 33%, #F0FEA6 67%, #FFED03 100%)',
  },
];

const LEGACY_THEME_MAP: Record<string, AppThemeId> = {
  emerald: 'absinthe',
  blue: 'lagoon',
  indigo: 'ultraviolet',
  rose: 'sunset',
  amber: 'sunset',
  slate: 'citrus',
};

export function normalizeThemeId(raw?: string | null): AppThemeId {
  const clean = String(raw || '').trim().toLowerCase();
  if (THEME_PRESETS.some((t) => t.id === clean)) {
    return clean as AppThemeId;
  }
  if (LEGACY_THEME_MAP[clean]) {
    return LEGACY_THEME_MAP[clean];
  }
  return DEFAULT_THEME_ID;
}
