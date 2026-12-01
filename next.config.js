/** @type {import('next').NextConfig} */

const withPWA = require('@ducanh2912/next-pwa').default({
    dest: 'public',
    cacheOnFrontEndNav: false,
    aggressiveFrontEndNavCaching: false,
    extendDefaultRuntimeCaching: true,
    reloadOnOnline: true,
    disable: false, // Ensure testing works even locally if needed, but normally we disable in dev
    workboxOptions: {
        disableDevLogs: true,
        runtimeCaching: [
            {
                urlPattern: /\/client\/project\//,
                handler: 'NetworkOnly',
            },
            {
                urlPattern: /\/rest\/v1\/rpc\/(get_shared_project|send_shared_project_message)/,
                handler: 'NetworkOnly',
                method: 'POST',
            },
        ],
    },
});

const nextConfig = {
    async headers() {
        return [{
            source: '/client/project/:token',
            headers: [
                { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
                { key: 'Referrer-Policy', value: 'no-referrer' },
                { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
            ],
        }]
    },
    images: {
        domains: ['avatars.githubusercontent.com', 'lh3.googleusercontent.com'],
    },
}

module.exports = withPWA(nextConfig)
