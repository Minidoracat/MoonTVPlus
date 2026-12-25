import { hideMatcher } from './hide-rules';
import { EpisodeFilterConfig } from './types';

export function normalizeEpisodeFilterConfig(
  config?: EpisodeFilterConfig | null
): EpisodeFilterConfig {
  return {
    rules: config?.rules ?? [],
    reverseMode: config?.reverseMode ?? false,
  };
}

export function isEpisodeHiddenByFilter(
  title: string,
  config?: EpisodeFilterConfig | null
): boolean {
  const normalizedConfig = normalizeEpisodeFilterConfig(config);
  if (normalizedConfig.rules.length === 0) {
    return false;
  }

  const isMatched = hideMatcher(normalizedConfig.rules)(title);
  return normalizedConfig.reverseMode ? !isMatched : isMatched;
}
