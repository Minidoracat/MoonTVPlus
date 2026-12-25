import { getConfig } from '@/lib/config';

import Requests from './Requests';

export default async function MovieRequestPage() {
  const { SiteConfig } = await getConfig();
  return <Requests cooldown={SiteConfig.MovieRequestCooldown ?? 3600} />;
}
