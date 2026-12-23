import { ConfigService } from '@nestjs/config';
import type { Params } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { HEALTH_ROUTES } from '@kyndex-pos/shared-contracts';
import type { Env } from './env';

const REQUEST_ID_HEADER = 'x-request-id';
const healthPaths: string[] = Object.values(HEALTH_ROUTES);

export function createLoggerConfig(config: ConfigService<Env, true>): Params {
  const isProduction = config.get('NODE_ENV', { infer: true }) === 'production';

  return {
    pinoHttp: {
      level: config.get('LOG_LEVEL', { infer: true }),
      // JSON logs in production (for the log collector), readable lines locally.
      transport: isProduction
        ? undefined
        : {
            target: 'pino-pretty',
            options: {
              singleLine: true,
              translateTime: 'SYS:HH:MM:ss.l',
              ignore: 'pid,hostname,req.headers,res.headers',
            },
          },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
        ],
        censor: '[REDACTED]',
      },
      // Reuse an upstream request id (load balancer, web app) or create one, and echo it back.
      genReqId: (req, res) => {
        const incoming = req.headers[REQUEST_ID_HEADER];
        const id =
          typeof incoming === 'string' &&
          incoming.length > 0 &&
          incoming.length <= 128
            ? incoming
            : randomUUID();
        res.setHeader(REQUEST_ID_HEADER, id);
        return id;
      },
      // Probes hit these every few seconds. Logging them only adds noise.
      autoLogging: {
        ignore: (req) => healthPaths.includes(req.url?.split('?')[0] ?? ''),
      },
    },
  };
}
