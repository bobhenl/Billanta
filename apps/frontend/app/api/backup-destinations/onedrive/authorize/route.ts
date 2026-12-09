import type { NextRequest } from 'next/server';
import { startCloudAuthorize } from '../../cloud-authorize';

export function GET(request: NextRequest) {
  return startCloudAuthorize(request, 'onedrive');
}
