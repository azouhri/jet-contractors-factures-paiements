/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */

  // Configure rewrites to proxy API requests only
  rewrites: async () => {
    return [
      {
        // Forward API requests to Django backend
        source: '/api/:path*',
        destination: 'http://localhost:8000/api/:path*',
      },
    ];
  },
};

module.exports = nextConfig;
