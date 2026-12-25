/** TMDB 的一季。第 0 季是特別篇 */
export interface Season {
  season_number: number;
  name: string;
  episode_count?: number;
  poster_path?: string | null;
  air_date?: string | null;
  overview?: string;
}

/** 第幾季，知道幾集的話接在後面 */
export const seasonText = ({ season_number: no, name, ...rest }: Season) => {
  const plain = no && /^第\s*\S+\s*季$|^season/i.test(name);
  return [
    plain ? `第 ${no} 季` : name || '特別篇',
    rest.episode_count && `${rest.episode_count} 集`,
  ]
    .filter(Boolean)
    .join('　');
};
