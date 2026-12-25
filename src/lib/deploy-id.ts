import fs from 'fs';
import path from 'path';

import { CURRENT_VERSION } from './version';

const read = () => {
  try {
    const file = path.join(process.cwd(), '.next/BUILD_ID');
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return CURRENT_VERSION;
  }
};

/** 這次部署的代號，每次建置都不同；沒有這個檔的環境（開發站）用版本號代替 */
export const DEPLOY_ID = read();
