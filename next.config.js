/** @type {import('next').NextConfig} */

// These headers are defined here for reference but applied via netlify.toml and public/_headers
// because async headers() is IGNORED by Next.js when output: 'export' is set
const securityHeaders = [
  {
    key: 'X-Frame-Options',
    value: 'SAMEORIGIN',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'X-XSS-Protection',
    value: '1; mode=block',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(self)',
  },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com https://cdn.jsdelivr.net https://accounts.google.com https://apis.google.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https://innvera.online wss://innvera.online https://*.firebaseio.com https://*.googleapis.com https://api.razorpay.com https://accounts.google.com",
      "frame-src https://api.razorpay.com https://checkout.razorpay.com https://accounts.google.com",
      "frame-ancestors 'self' https://accounts.google.com",
      "worker-src 'self'",
    ].join('; '),
  },
];

const nextConfig = {
  output: 'export',
  // NOTE: async headers() does NOT work with output: 'export' — Next.js ignores it completely.
  // All headers above are applied through netlify.toml and public/_headers instead.
};

const withPWA = require('next-pwa')({
  dest: 'public',
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === 'development',
});

module.exports = withPWA(nextConfig);