import {
  type LucideIcon,
  Bell,
  BookImage,
  Download,
  MessageSquarePlus,
  Sparkles,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  favorite_update: Sparkles,
  manga_update: BookImage,
  movie_request: MessageSquarePlus,
  request_fulfilled: MessageSquarePlus,
  anime_subscription_update: Download,
};

export const noticeIcon = (type: string) => ICONS[type] ?? Bell;
