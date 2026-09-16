# PWA (Progressive Web App) Configuration Guide

> **Status (September 2026):** JetControl ships a web manifest and icons so it can be *installed* from the browser, but the `@ducanh2912/next-pwa` service worker described below is **not** enabled (no offline mode). The steps below document how to enable it if needed; nothing in `next.config.ts` refers to it today.

## Overview

JetControl can be installed like a native application through its web manifest; offline capabilities require enabling the service worker described in this guide.

## What is a PWA?

A Progressive Web App provides:
- **Installable**: Add to home screen on mobile/desktop
- **Offline Support**: Works without internet connection
- **Fast Loading**: Service worker caching
- **App-like Experience**: Full-screen, standalone mode
- **Push Notifications**: (Can be added in future)
- **Auto-updates**: Seamless updates in background

## Configuration Files

### 1. `next.config.ts`

PWA configuration using `@ducanh2912/next-pwa`:

```typescript
import withPWA from '@ducanh2912/next-pwa';

export default withPWA({
  dest: 'public',                    // Service worker destination
  disable: process.env.NODE_ENV === 'development',  // Disable in dev
  register: true,                    // Auto-register service worker
  skipWaiting: true,                 // Activate new service worker immediately
  reloadOnOnline: true,              // Reload when connection restored
  swcMinify: true,                   // Minify service worker
  workboxOptions: {
    disableDevLogs: true,            // Disable dev logs
  },
})(nextConfig);
```

### 2. `public/manifest.json`

Web app manifest defining PWA behavior:

```json
{
  "name": "JetControl - Invoice Management System",
  "short_name": "JetControl",
  "description": "Invoice and Payment Management System",
  "start_url": "/",
  "display": "standalone",           // Full-screen mode
  "background_color": "#ffffff",
  "theme_color": "#2563eb",         // Blue theme
  "orientation": "portrait-primary",
  "icons": [...],                    // App icons
  "shortcuts": [...]                 // Quick actions
}
```

### 3. `src/app/layout.tsx`

Enhanced metadata for PWA support:

```typescript
export const metadata: Metadata = {
  manifest: '/manifest.json',
  themeColor: '#2563eb',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'JetControl',
  },
  icons: {
    icon: '/icons/icon-192x192.png',
    apple: '/icons/icon-192x192.png',
  },
};
```

## Installation

### Development Setup

1. **Install Dependencies**:
   ```bash
   cd frontend
   npm install
   ```

   This installs `@ducanh2912/next-pwa` package.

2. **Generate Icons** (Required):
   ```bash
   # Windows
   generate-icons.bat
   
   # Linux/Mac
   ./generate-icons.sh
   ```
   
   See `PWA_ICONS_GUIDE.md` for detailed instructions.

3. **Build Application**:
   ```bash
   npm run build
   ```

4. **Start Production Server**:
   ```bash
   npm start
   ```

### Production Deployment

PWA is automatically enabled in production builds.

**Requirements**:
- HTTPS connection (or localhost for testing)
- All icon files in `public/icons/`
- Valid `manifest.json`

## Testing PWA

### Chrome DevTools

1. **Open DevTools** (F12)

2. **Go to Application Tab**:
   - **Manifest**: Verify manifest loads correctly
   - **Service Workers**: Check service worker status
   - **Storage**: View cached resources

3. **Lighthouse Audit**:
   - Go to "Lighthouse" tab
   - Select "Progressive Web App"
   - Click "Generate report"
   - Should score 90+ for production

### Browser Testing

**Desktop (Chrome/Edge)**:
1. Open application in browser
2. Look for install icon in address bar
3. Click to install
4. App opens in standalone window

**Mobile (iOS)**:
1. Open in Safari
2. Tap Share button
3. Select "Add to Home Screen"
4. App appears on home screen

**Mobile (Android)**:
1. Open in Chrome
2. Tap menu (three dots)
3. Select "Install app" or "Add to Home Screen"
4. App appears in app drawer

## Features

### Offline Support

The service worker caches:
- Static assets (JS, CSS, images)
- API responses (configurable)
- Pages for offline viewing

**Test Offline**:
1. Open application
2. Navigate through pages
3. Open DevTools > Network
4. Set to "Offline"
5. Reload page - should still work

### App Shortcuts

Quick actions from home screen icon:

1. **New Invoice**: Jump directly to invoice creation
2. **Suppliers**: Quick access to suppliers list

**Access Shortcuts**:
- **Desktop**: Right-click app icon
- **Android**: Long-press app icon
- **iOS**: Not supported currently

### Install Prompt

Custom install prompt can be added:

```typescript
// Example: Custom install button
const [deferredPrompt, setDeferredPrompt] = useState(null);

useEffect(() => {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    setDeferredPrompt(e);
  });
}, []);

const handleInstall = async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const result = await deferredPrompt.userChoice;
    if (result.outcome === 'accepted') {
      console.log('PWA installed');
    }
    setDeferredPrompt(null);
  }
};
```

## Configuration Options

### Service Worker Customization

Edit `next.config.ts` to customize service worker:

```typescript
workboxOptions: {
  runtimeCaching: [
    {
      urlPattern: /^https:\/\/api\.example\.com\/.*/i,
      handler: 'NetworkFirst',
      options: {
        cacheName: 'api-cache',
        expiration: {
          maxEntries: 50,
          maxAgeSeconds: 300, // 5 minutes
        },
      },
    },
  ],
}
```

### Caching Strategies

Available strategies:

1. **NetworkFirst**: Try network, fall back to cache
2. **CacheFirst**: Try cache, fall back to network
3. **NetworkOnly**: Always use network
4. **CacheOnly**: Always use cache
5. **StaleWhileRevalidate**: Use cache, update in background

### Update Behavior

**Auto-update**:
- Service worker checks for updates on page load
- New version downloads in background
- Activates on next page load

**Force Update**:
```typescript
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(registrations => {
    registrations.forEach(registration => {
      registration.update();
    });
  });
}
```

## Manifest Configuration

### Display Modes

```json
"display": "standalone"
```

Options:
- `standalone`: Full-screen, looks like native app
- `fullscreen`: Full-screen, no browser UI
- `minimal-ui`: Minimal browser UI
- `browser`: Regular browser experience

### Theme Customization

```json
"theme_color": "#2563eb",
"background_color": "#ffffff"
```

- **theme_color**: Browser chrome/status bar color
- **background_color**: Splash screen background

### Orientation Lock

```json
"orientation": "portrait-primary"
```

Options:
- `portrait-primary`: Lock to portrait
- `landscape-primary`: Lock to landscape
- `any`: Allow rotation

## Troubleshooting

### PWA Not Installing

**Check**:
1. Application served over HTTPS (or localhost)
2. Valid `manifest.json` accessible at `/manifest.json`
3. Service worker registered successfully
4. All required icons exist in `public/icons/`
5. Manifest meets minimum requirements

**Debug**:
```javascript
// Check service worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(console.log);
}

// Check manifest
fetch('/manifest.json').then(r => r.json()).then(console.log);
```

### Service Worker Not Updating

**Solutions**:
1. Hard refresh: `Ctrl+Shift+R` (Windows) or `Cmd+Shift+R` (Mac)
2. Clear cache in DevTools > Application > Storage
3. Unregister service worker and reload
4. Check `skipWaiting: true` in config

### Icons Not Loading

**Verify**:
1. Icons exist in `public/icons/` directory
2. File names match manifest exactly
3. Images are valid PNG files
4. Correct sizes (72, 96, 128, 144, 152, 192, 384, 512)

**Test**:
```bash
# Check if icons exist
ls public/icons/
```

### Offline Mode Issues

**Check**:
1. Service worker is active
2. Resources are being cached
3. Network-first strategy for dynamic content

**Debug**:
- Open DevTools > Application > Cache Storage
- Verify cached resources

## Production Checklist

Before deploying PWA:

- [ ] All icons generated and in `public/icons/`
- [ ] `manifest.json` configured correctly
- [ ] HTTPS enabled (SSL certificates installed)
- [ ] Service worker builds successfully
- [ ] Lighthouse PWA score 90+
- [ ] Tested installation on desktop
- [ ] Tested installation on iOS
- [ ] Tested installation on Android
- [ ] Tested offline functionality
- [ ] App shortcuts work correctly
- [ ] Theme colors match brand
- [ ] App name and description updated

## HTTPS Requirement

**Important**: PWA requires HTTPS in production.

JetControl deployment includes nginx with SSL support:

1. **Obtain SSL Certificate**:
   - Let's Encrypt (free)
   - Commercial certificate
   - See `deployment-guide.md` for instructions

2. **Enable HTTPS in nginx**:
   - Uncomment HTTPS block in `nginx/default.conf`
   - Add SSL certificates to `ssl/` folder
   - Restart nginx

3. **Update Environment Variables**:
   ```bash
   CORS_ALLOWED_ORIGINS=https://yourdomain.com
   ```

## Benefits for JetControl

### For Users

1. **Quick Access**: Install on home screen
2. **Offline Work**: View invoices offline
3. **Fast Loading**: Cached resources
4. **Native Feel**: Full-screen app experience
5. **Auto-updates**: Always latest version

### For Business

1. **Increased Engagement**: App-like experience
2. **Better Performance**: Service worker caching
3. **Lower Costs**: No app store fees
4. **Cross-platform**: Works on all devices
5. **Easy Updates**: No app store approval

## Advanced Features

### Background Sync (Future)

Sync data when connection restored:

```typescript
// Register sync
if ('sync' in registration) {
  await registration.sync.register('sync-invoices');
}

// Handle sync event
self.addEventListener('sync', event => {
  if (event.tag === 'sync-invoices') {
    event.waitUntil(syncInvoices());
  }
});
```

### Push Notifications (Future)

Send notifications to users:

```typescript
// Request permission
const permission = await Notification.requestPermission();

// Subscribe to push
const subscription = await registration.pushManager.subscribe({
  userVisibleOnly: true,
  applicationServerKey: VAPID_PUBLIC_KEY
});
```

## Resources

- **Next.js PWA Plugin**: https://github.com/DuCanhGH/next-pwa
- **PWA Builder**: https://www.pwabuilder.com/
- **Workbox Documentation**: https://developers.google.com/web/tools/workbox
- **Web App Manifest**: https://web.dev/add-manifest/
- **Service Workers**: https://developers.google.com/web/fundamentals/primers/service-workers

## Support

For PWA-related issues:
- Check DevTools Console for errors
- Review Application tab in DevTools
- Run Lighthouse audit
- Consult `PWA_ICONS_GUIDE.md` for icon issues
- Review `deployment-guide.md` for HTTPS setup

---

**JetControl PWA Configuration** | Version 1.0 | January 2026
