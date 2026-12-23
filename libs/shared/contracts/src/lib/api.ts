/** Global route prefix of the API (`/api/...`). */
export const API_PREFIX = 'api';

/** Default URI version for business endpoints (`/api/v1/...`). */
export const API_DEFAULT_VERSION = '1';

/** Unversioned operational endpoints. */
export const HEALTH_ROUTES = {
  /** The process is up. Does not touch dependencies. */
  live: `/${API_PREFIX}/health/live`,
  /** The process can serve traffic: dependencies such as the database are reachable. */
  ready: `/${API_PREFIX}/health/ready`,
} as const;
