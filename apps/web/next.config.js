//@ts-check
const { join } = require('node:path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Self-contained server output (`.next/standalone`) for container deployments.
  output: 'standalone',
  // Trace files from the monorepo root so workspace libraries end up in the standalone output.
  outputFileTracingRoot: join(__dirname, '../../'),
  // Workspace libraries ship TypeScript source, so Next.js compiles them.
  transpilePackages: ['@kyndex-pos/shared-contracts'],
  // Loaded with require() on the server rather than bundled.
  serverExternalPackages: ['exceljs'],
  experimental: {
    serverActions: {
      // Product import uploads an .xlsx of up to 5 MB (see MAX_UPLOAD_BYTES).
      bodySizeLimit: '6mb',
    },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
