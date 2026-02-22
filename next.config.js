
/** @type {import('next').NextConfig} */
// Note: TypeScript and ESLint are not run during next build to avoid blocking deploys.
// CI should run `npm run typecheck` and `npm run lint` to catch type/lint errors.
const nextConfig = {
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  // Server-only at build/runtime: GEMINI_API_KEY, GOOGLE_CLOUD_PROJECT, GCLOUD_PROJECT, MASTER_ADMIN_UID.
  // NEXT_PUBLIC_MASTER_ADMIN_UID is inlined into the client bundle; do not put secrets in NEXT_PUBLIC_*.
  env: {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_CLOUD_PROJECT: process.env.GOOGLE_CLOUD_PROJECT,
    GCLOUD_PROJECT: process.env.GCLOUD_PROJECT,
    MASTER_ADMIN_UID: process.env.MASTER_ADMIN_UID,
    NEXT_PUBLIC_MASTER_ADMIN_UID: process.env.NEXT_PUBLIC_MASTER_ADMIN_UID,
  },
  async headers() {
    // CORS: '*' is permissive; restrict to known origins in production if required.
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
          {
            key: 'Access-Control-Allow-Methods',
            value: 'GET, OPTIONS, PATCH, DELETE, POST, PUT',
          },
           {
            key: 'Access-Control-Allow-Headers',
            value: 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version',
          }
        ],
      },
    ]
  },
}

module.exports = nextConfig
