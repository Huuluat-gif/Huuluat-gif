import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: {'/huong-dan.html':['./lib/admin/owner-guide.html'],'/api/reader/translate':['./lib/reader/data/IPA-DICT-LICENSE.txt','./lib/reader/data/CMUDICT-IPA-LICENSE.txt','./lib/reader/data/README.md']},
  async rewrites() { return [{source:'/',destination:'/lowf.html'}]; },
  async headers() { return [
    {source:'/:path*',headers:[
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
      {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'}
    ]},
    {source:'/lowf.html',headers:[
      {key:'Cache-Control',value:'public, max-age=0, s-maxage=30, must-revalidate'}
    ]},
    {source:'/sw.js',headers:[
      {key:'Cache-Control',value:'no-cache, no-store, must-revalidate'},
      {key:'Service-Worker-Allowed',value:'/'}
    ]},
    {source:'/manifest.webmanifest',headers:[
      {key:'Content-Type',value:'application/manifest+json; charset=utf-8'},
      {key:'Cache-Control',value:'public, max-age=300'}
    ]},
    {source:'/:file(lowf\\.css|lowf\\.js|christmas-3d\\.js|media\\.js|icons\\.js|reader-tools\\.css|reader-tools\\.js|reader-speech\\.js|favicon\\.svg|icon-192\\.png|icon-512\\.png|apple-touch-icon\\.png)',headers:[
      {key:'Cache-Control',value:'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'}
    ]}
  ]; }
};
export default nextConfig;
