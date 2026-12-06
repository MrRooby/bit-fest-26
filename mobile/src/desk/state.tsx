/**
 * Stan widoku PC wspólny dla ekranów (jak `state` w atrapie): skąd liczymy odległości,
 * promień i okres wykresów, widok lista / kafelki / mapa. Trzymany w pamięci sesji.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export const CITIES: Record<string, [number, number]> = {
  'Kraków': [50.0614, 19.9366],
  'Katowice': [50.2649, 19.0238],
  'Warszawa': [52.2297, 21.0122],
  'Wrocław': [51.1079, 17.0385],
  'Poznań': [52.4064, 16.9252],
  'Łódź': [51.7592, 19.456],
  'Gdańsk': [54.352, 18.6466],
  'Szczecin': [53.4285, 14.5528],
  'Lublin': [51.2465, 22.5684],
  'Rzeszów': [50.0412, 21.9991],
};

export type ViewMode = 'list' | 'tiles' | 'map';
export const RADII = [10, 25, 50, 100, 250, 600] as const;
export type Period = '7' | '30' | '90' | '365' | 'all';

type DeskState = {
  where: string;
  setWhere: (city: string) => void;
  radius: number;
  setRadius: (km: number) => void;
  period: Period;
  setPeriod: (p: Period) => void;
  views: Record<string, ViewMode>;
  setView: (screen: string, mode: ViewMode) => void;
};

const Ctx = createContext<DeskState | null>(null);

export function DeskStateProvider({ children }: { children: ReactNode }) {
  const [where, setWhere] = useState('Kraków');
  const [radius, setRadius] = useState(100);
  const [period, setPeriod] = useState<Period>('90');
  const [views, setViews] = useState<Record<string, ViewMode>>({ market: 'list', catalog: 'tiles' });
  const value = useMemo(
    () => ({ where, setWhere, radius, setRadius, period, setPeriod, views, setView: (k: string, m: ViewMode) => setViews((v) => ({ ...v, [k]: m })) }),
    [where, radius, period, views],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDeskState(): DeskState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDeskState poza DeskStateProvider');
  return v;
}
