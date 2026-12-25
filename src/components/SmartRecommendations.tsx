'use client';

import { RotateCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  getRecommendationCache,
  recommendationCacheKeys,
  setRecommendationCache,
} from '@/lib/recommendations/cache';
import { useEnableComments } from '@/hooks/useEnableComments';
import { useRecommendationDataSource } from '@/hooks/useRecommendationDataSource';

import { Btn, Note, Rail, Sec, Skel } from '@/components/ui';
import VideoCard from '@/components/VideoCard';

interface Recommendation {
  doubanId?: string;
  tmdbId?: number;
  title: string;
  poster: string;
  rating: string;
  mediaType?: 'movie' | 'tv';
}

interface SmartRecommendationsProps {
  title?: string;
  doubanId?: number;
  videoTitle: string;
}

export default function SmartRecommendations({
  title = '相似的片',
  doubanId,
  videoTitle,
}: SmartRecommendationsProps) {
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const enableComments = useEnableComments();
  const recommendationDataSource = useRecommendationDataSource();

  // 是否允许在豆瓣数据为空/失败时回退到 TMDB（仅混合模式）
  const allowTmdbFallback = useCallback(() => {
    const dataSource = recommendationDataSource || 'Mixed';
    // 纯 TMDB / 纯豆瓣模式不回退；Mixed 及未知模式回退 TMDB
    return dataSource !== 'TMDB' && dataSource !== 'Douban';
  }, [recommendationDataSource]);

  // 决定使用哪个数据源
  const getDataSource = useCallback(() => {
    // 如果没有配置，默认使用混合模式
    const dataSource = recommendationDataSource || 'Mixed';

    switch (dataSource) {
      case 'TMDB':
        return 'tmdb';
      case 'Douban':
        // 豆瓣类型需要检查开关和豆瓣ID
        return enableComments && doubanId ? 'douban' : null;
      case 'Mixed':
        // 混合模式：优先豆瓣，无豆瓣ID或关闭评论开关时使用TMDB
        if (!enableComments || !doubanId) {
          return 'tmdb';
        }
        return 'douban';
      default:
        return doubanId && enableComments ? 'douban' : 'tmdb';
    }
  }, [recommendationDataSource, enableComments, doubanId]);

  const fetchTMDBRecommendations = useCallback(async () => {
    if (!videoTitle) return;

    try {
      setLoading(true);
      setFailed(false);

      const mappingCacheKey =
        recommendationCacheKeys.tmdbTitleMapping(videoTitle);
      const cachedId = getRecommendationCache<string>(mappingCacheKey);

      if (cachedId) {
        const recommendationsCacheKey =
          recommendationCacheKeys.tmdbRecommendations(cachedId);
        const recommendationsCache = getRecommendationCache<Recommendation[]>(
          recommendationsCacheKey
        );

        if (recommendationsCache && recommendationsCache.length > 0) {
          setRecommendations(recommendationsCache);
          setLoading(false);
          return;
        }
      }

      // 构建请求URL
      const url = cachedId
        ? `/api/tmdb-recommendations?cachedId=${encodeURIComponent(cachedId)}`
        : `/api/tmdb-recommendations?title=${encodeURIComponent(videoTitle)}`;

      const response = await fetch(url);

      if (!response.ok) {
        const { error } = await response.json().catch(() => ({ error: '' }));
        // 站長沒有設定 TMDB，不是壞掉
        if (String(error).includes('未配置')) return;
        throw new Error('获取TMDB推荐失败');
      }

      const result = await response.json();
      const recommendationsData = result.recommendations || [];

      // 仅在拿到数据时替换列表；空结果保留已有列表，避免"一闪隐藏"
      if (recommendationsData.length > 0) {
        setRecommendations(recommendationsData);

        // 保存title到tmdbId的映射到localStorage（1个月）
        if (result.tmdbId) {
          try {
            setRecommendationCache(mappingCacheKey, String(result.tmdbId));

            const recommendationsCacheKey =
              recommendationCacheKeys.tmdbRecommendations(result.tmdbId);
            setRecommendationCache(
              recommendationsCacheKey,
              recommendationsData
            );
          } catch {
            // 瀏覽器存滿了，下次再抓就好
          }
        }
      }
    } catch {
      // 失败时保留已有列表，不整块卸载
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [videoTitle]);

  const fetchDoubanRecommendations = useCallback(async () => {
    if (!doubanId) return;

    try {
      setLoading(true);
      setFailed(false);

      const cacheKey = recommendationCacheKeys.doubanRecommendations(doubanId);
      const cached = getRecommendationCache<Recommendation[]>(cacheKey);

      if (cached && cached.length > 0) {
        setRecommendations(cached);
        setLoading(false);
        return;
      }

      const response = await fetch(
        `/api/douban-recommendations?id=${doubanId}`
      );

      if (!response.ok) {
        throw new Error('获取豆瓣推荐失败');
      }

      const result = await response.json();
      const recommendationsData = result.recommendations || [];

      if (recommendationsData.length > 0) {
        setRecommendations(recommendationsData);
        setRecommendationCache(cacheKey, recommendationsData);
      } else if (allowTmdbFallback()) {
        // 豆瓣无推荐结果，混合模式下回退 TMDB
        await fetchTMDBRecommendations();
      }
    } catch {
      // 混合模式：豆瓣失败回退 TMDB；回退也失败时（内部已兜底）保留已有列表
      if (allowTmdbFallback()) {
        await fetchTMDBRecommendations();
      } else {
        setFailed(true);
      }
    } finally {
      setLoading(false);
    }
  }, [doubanId, allowTmdbFallback, fetchTMDBRecommendations]);

  useEffect(() => {
    const dataSource = getDataSource();

    if (!dataSource) {
      // 不显示推荐
      setRecommendations([]);
      return;
    }

    if (dataSource === 'douban') {
      fetchDoubanRecommendations();
    } else if (dataSource === 'tmdb') {
      fetchTMDBRecommendations();
    }
  }, [getDataSource, fetchDoubanRecommendations, fetchTMDBRecommendations]);

  // 如果不应该显示推荐，返回null
  const dataSource = getDataSource();
  if (!dataSource) {
    return null;
  }

  // 仅在首次加载（尚无任何数据）时展示加载动画；
  // 刷新/回退时保留已有内容，避免"一闪隐藏"
  if (loading && recommendations.length === 0) {
    return (
      <Sec title={title}>
        <Skel rail count={8} />
      </Sec>
    );
  }

  if (failed && recommendations.length === 0) {
    return (
      <Sec title={title}>
        <Note
          kind='bad'
          title='拿不到相似的片'
          acts={
            <Btn
              sm
              icon={RotateCw}
              onClick={
                dataSource === 'douban'
                  ? fetchDoubanRecommendations
                  : fetchTMDBRecommendations
              }
            >
              再試一次
            </Btn>
          }
        >
          資料站現在連不上，過一下再試。
        </Note>
      </Sec>
    );
  }

  // 没有任何推荐数据时不渲染
  if (recommendations.length === 0) {
    return null;
  }

  return (
    <Sec title={title}>
      <Rail>
        {recommendations.map((rec, index) => (
          <VideoCard
            key={rec.doubanId || rec.tmdbId || index}
            title={rec.title}
            poster={rec.poster}
            rate={rec.rating}
            douban_id={rec.doubanId ? parseInt(rec.doubanId) : undefined}
            tmdb_id={rec.tmdbId}
            type={rec.mediaType}
            from={rec.doubanId ? 'douban' : 'tmdb'}
          />
        ))}
      </Rail>
    </Sec>
  );
}
