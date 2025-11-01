// Service Worker for Pa Gerry's Point of Sale System
const CACHE_NAME = 'pagerrys-pos-v2';
const urlsToCache = [
    '/',
    '/index.html',
    'https://www.gstatic.com/firebasejs/9.22.1/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/9.22.1/firebase-auth-compat.js',
    'https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore-compat.js',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css'
];

// Install Service Worker
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                console.log('Service Worker: Caching files');
                return cache.addAll(urlsToCache);
            })
            .then(() => {
                console.log('Service Worker: Installation complete');
                return self.skipWaiting();
            })
            .catch(error => {
                console.error('Service Worker: Installation failed', error);
            })
    );
});

// Activate Service Worker
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cacheName => {
                    if (cacheName !== CACHE_NAME) {
                        console.log('Service Worker: Deleting old cache', cacheName);
                        return caches.delete(cacheName);
                    }
                })
            );
        }).then(() => {
            console.log('Service Worker: Activation complete');
            return self.clients.claim();
        })
    );
});

// Fetch Event - Handle Network Requests
self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);

    // IMPORTANT: Don't cache Firebase requests to prevent serving stale data
    if (isFirebaseRequest(request)) {
        // Firebase requests - always try network first, don't cache
        event.respondWith(fetch(request));
        return;
    }
    
    // Handle other requests
    if (isStaticAsset(request)) {
        // Static assets - serve from cache, update in background
        event.respondWith(handleStaticAsset(request));
    } else {
        // Other requests - network first with cache fallback
        event.respondWith(handleFetchRequest(request));
    }
});

// Handle Static Assets
function handleStaticAsset(request) {
    return caches.match(request)
        .then(cachedResponse => {
            if (cachedResponse) {
                // Serve from cache immediately
                fetch(request).then(response => {
                    // Update cache in background
                    if (response.ok) {
                        caches.open(CACHE_NAME).then(cache => {
                            cache.put(request, response);
                        });
                    }
                });
                return cachedResponse;
            }
            
            // If not in cache, fetch from network
            return fetch(request);
        });
}

// Handle General Fetch Requests
function handleFetchRequest(request) {
    return fetch(request)
        .then(response => {
            // Cache successful responses
            if (response.ok) {
                const responseClone = response.clone();
                caches.open(CACHE_NAME).then(cache => {
                    cache.put(request, responseClone);
                });
            }
            return response;
        })
        .catch(() => {
            // Fallback to cache if network fails
            return caches.match(request)
                .then(cachedResponse => {
                    if (cachedResponse) {
                        console.log('Service Worker: Serving request from cache');
                        return cachedResponse;
                    }
                    return new Response('Offline - No cached content available', {
                        status: 503,
                        statusText: 'Service Unavailable'
                    });
                });
        });
}

// Check if request is for Firebase
function isFirebaseRequest(request) {
    const url = new URL(request.url);
    return url.hostname.includes('firebaseio.com') || 
           url.hostname.includes('firebase.com') ||
           url.hostname.includes('googleapis.com') ||
           url.hostname.includes('google.com');
}

// Check if request is for static asset
function isStaticAsset(request) {
    const url = new URL(request.url);
    return request.url.includes('firebasejs') ||
           request.url.includes('font-awesome') ||
           request.method === 'GET';
}

// Network Status Monitoring
self.addEventListener('online', event => {
    console.log('Service Worker: App is now online');
    
    // Notify the app that it's online so it can process its sync queue
    self.clients.matchAll().then(clients => {
        clients.forEach(client => {
            client.postMessage({
                type: 'NETWORK_STATUS_CHANGE',
                isOnline: true
            });
        });
    });
});

self.addEventListener('offline', event => {
    console.log('Service Worker: App is now offline');
    
    // Notify the app that it's offline
    self.clients.matchAll().then(clients => {
        clients.forEach(client => {
            client.postMessage({
                type: 'NETWORK_STATUS_CHANGE',
                isOnline: false
            });
        });
    });
});

// Message Handling from Main App
self.addEventListener('message', event => {
    console.log('Service Worker: Message received from app', event.data);
    
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    } else if (event.data && event.data.eventType === 'ping') {
        // Respond to ping messages
        event.ports[0].postMessage({
            eventType: 'pong',
            eventId: event.data.eventId
        });
    } else if (event.data && event.data.eventType === 'keyChanged') {
        // Handle key change events if needed
        console.log('Service Worker: Key changed', event.data.data);
    } else if (event.data && event.data.type === 'CLEAR_CACHE') {
        // Clear cache on demand
        caches.delete(CACHE_NAME).then(() => {
            console.log('Service Worker: Cache cleared');
        });
    }
});

// Push Notifications (Optional - for future use)
self.addEventListener('push', event => {
    console.log('Service Worker: Push message received', event);
    
    const options = {
        body: event.data ? event.data.text() : 'You have a new notification',
        icon: '/favicon.ico',
        badge: '/favicon.ico',
        vibrate: [100, 50, 100],
        data: {
            dateOfArrival: Date.now(),
            primaryKey: 1
        },
        actions: [
            {
                action: 'explore',
                title: 'View Details',
                icon: '/images/checkmark.png'
            },
            {
                action: 'close',
                title: 'Close',
                icon: '/images/xmark.png'
            }
        ]
    };
    
    event.waitUntil(
        self.registration.showNotification('Pa Gerry\'s POS', options)
    );
});

// Handle Notification Click
self.addEventListener('notificationclick', event => {
    console.log('Service Worker: Notification click received');
    
    event.notification.close();
    
    if (event.action === 'explore') {
        // Open the app to specific page
        event.waitUntil(
            clients.openWindow('/')
        );
    } else if (event.action === 'close') {
        // Just close the notification
        event.notification.close();
    } else {
        // Open the app when notification is clicked
        event.waitUntil(
            clients.openWindow('/')
        );
    }
});

// Background Sync (Optional - for future use)
if ('periodicSync' in self.registration) {
    self.addEventListener('periodicSync', event => {
        console.log('Service Worker: Periodic sync triggered', event.tag);
        
        if (event.tag === 'periodic-sync-data') {
            event.waitUntil(syncPeriodicData());
        }
    });
}

// Periodic Data Sync (Optional - for future use)
function syncPeriodicData() {
    console.log('Service Worker: Running periodic data sync');
    
    // This can be implemented in the future if needed
    // For now, we let the app handle its own sync queue
    return Promise.resolve();
}

// Cache Cleanup on Activate
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cacheName => {
                    // Keep only the current cache
                    if (cacheName !== CACHE_NAME) {
                        console.log('Service Worker: Deleting old cache', cacheName);
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
});

// Error Handling
self.addEventListener('error', event => {
    console.error('Service Worker: Error occurred', event.error);
});

self.addEventListener('unhandledrejection', event => {
    console.error('Service Worker: Unhandled promise rejection', event.reason);
});