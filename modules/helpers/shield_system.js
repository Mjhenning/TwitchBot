// modules/shield_system.js
const WebSocket = require('ws');
const axios = require('axios');
const {Logger} = require('../../services');
const {setOnline, setOffline, getIsOnline} = require('./stream-state');

const DefaultUrl = 'wss://eventsub.wss.twitch.tv/ws';

let shieldWs = null;
let supersededWs = null;
let sessionId = null;
let reconnectUrl = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
let stopped = false;

function debugLog(config, message) {
    if (config?.DEBUG || process.env.DEBUG === 'true') {
        Logger.log(`[ShieldDaemon] ${message}`);
    }
}

function scheduleReconnect(client, config) {
    if (stopped || reconnectTimer) return;

    const delay = Math.min(1000 * 2 ** reconnectAttempts, 60000);
    reconnectAttempts++;
    debugLog(config, `Reconnecting in ${Math.round(delay / 1000)}s (attempt ${reconnectAttempts})`);

    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        startShieldSystem(client, config);
    }, delay);
}

function startShieldSystem(client, config) {
    stopped = false;
    const usingReconnectUrl = Boolean(reconnectUrl);
    const url = reconnectUrl || DefaultUrl;

    const ws = new WebSocket(url);
    shieldWs = ws;

    ws.on('open', async () => {
        debugLog(config, 'Connected');
        if (!usingReconnectUrl) await syncShieldState(config);
    });

    ws.on('message', async (data) => {
        let msg;
        try {
            msg = JSON.parse(data);
        } catch (err) {
            Logger.error(`[ShieldDaemon] Invalid message: ${err.message}`);
            return;
        }

        switch (msg.metadata?.message_type) {
            case 'session_welcome': {
                if (supersededWs) {
                    debugLog(config, 'Closing superseded socket');
                    supersededWs.close();
                    supersededWs = null;
                }

                // reconnect_url resumes the same session and carries subscriptions over
                const resumed = usingReconnectUrl || msg.payload?.session?.id === sessionId;
                sessionId = msg.payload?.session?.id || null;
                reconnectUrl = null;
                reconnectAttempts = 0;

                if (reconnectTimer) {
                    clearTimeout(reconnectTimer);
                    reconnectTimer = null;
                }

                if (resumed) {
                    debugLog(config, 'Session resumed');
                } else {
                    debugLog(config, 'Session ready');
                    await subscribe(sessionId, config);
                }
                break;
            }

            case 'notification': {
                const type = msg.payload?.subscription?.type;

                if (type === 'stream.online') {
                    if (getIsOnline()) {
                        debugLog(config, 'Online notification ignored, already online');
                        break;
                    }

                    setOnline();
                    Logger.log('[ShieldDaemon] Stream online detected');
                    await disableShieldMode(config);
                    client.say(`#${config.CHANNEL_NAME}`, `🟢 Stream detected... lifting protection ✧`);
                }

                if (type === 'stream.offline') {
                    if (!getIsOnline()) {
                        debugLog(config, 'Offline notification ignored, already offline');
                        break;
                    }

                    setOffline();
                    Logger.log('[ShieldDaemon] Stream offline detected');
                    await enableShieldMode(config);
                    const messages = [
                        `🛡️ Stream ended... protection protocols engaged ✧`,
                        `Shield Mode activated... system integrity preserved 💾`,
                        `Incoming silence detected... defensive systems online 🫧`,
                        `Stream offline... entering protected state ✨`
                    ];
                    client.say(`#${config.CHANNEL_NAME}`, messages[Math.floor(Math.random() * messages.length)]);
                }
                break;
            }

            case 'session_keepalive':
                debugLog(config, 'Keepalive');
                break;

            case 'session_reconnect': {
                debugLog(config, 'Reconnecting...');
                if (stopped || reconnectUrl) break;

                reconnectUrl = msg.payload?.session?.reconnect_url || null;
                if (reconnectTimer) {
                    clearTimeout(reconnectTimer);
                    reconnectTimer = null;
                }

                if (!reconnectUrl) {
                    scheduleReconnect(client, config);
                    break;
                }

                // keep the old socket alive until the new welcome confirms the session
                supersededWs = ws;
                startShieldSystem(client, config);
                break;
            }
        }
    });

    ws.on('close', () => {
        if (ws === supersededWs) {
            supersededWs = null;
            debugLog(config, 'Superseded socket closed');
            return;
        }

        if (ws !== shieldWs) return;

        if (reconnectUrl) {
            if (supersededWs && supersededWs.readyState === WebSocket.OPEN) {
                debugLog(config, 'Reconnect URL attempt failed, restoring old socket');
                shieldWs = supersededWs;
                supersededWs = null;
                reconnectUrl = null;
                return;
            }

            debugLog(config, 'Reconnect URL attempt failed, fresh session next retry');
            reconnectUrl = null;
        }

        debugLog(config, 'Closed');
        if (!stopped) scheduleReconnect(client, config);
    });

    ws.on('error', (err) => Logger.error(`[ShieldDaemon] Error: ${err}`));
}

function stopShieldSystem() {
    stopped = true;
    sessionId = null;
    reconnectUrl = null;
    reconnectAttempts = 0;

    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }

    if (shieldWs) {
        shieldWs.removeAllListeners();
        shieldWs.close();
        shieldWs = null;
    }

    if (supersededWs) {
        supersededWs.removeAllListeners();
        supersededWs.close();
        supersededWs = null;
    }

    debugLog(null, 'Stopped');
}

async function subscribe(sessionId, config) {
    const headers = {
        'Client-ID': config.CLIENT_ID,
        'Authorization': `Bearer ${config.BOT_ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
    };

    try {
        await axios.post('https://api.twitch.tv/helix/eventsub/subscriptions', {
            type: 'stream.online',
            version: '1',
            condition: {broadcaster_user_id: config.BROADCASTER_ID},
            transport: {method: 'websocket', session_id: sessionId}
        }, {headers});

        await axios.post('https://api.twitch.tv/helix/eventsub/subscriptions', {
            type: 'stream.offline',
            version: '1',
            condition: {broadcaster_user_id: config.BROADCASTER_ID},
            transport: {method: 'websocket', session_id: sessionId}
        }, {headers});

        debugLog(config, 'Subscribed to stream.online and stream.offline');
    } catch (err) {
        Logger.error(`[ShieldDaemon] Subscription error: ${err.response?.data || err}`);
    }
}

async function syncShieldState(config) {
    try {
        const res = await axios.get('https://api.twitch.tv/helix/streams', {
            headers: {
                'Client-ID': config.CLIENT_ID,
                'Authorization': `Bearer ${config.BOT_ACCESS_TOKEN}`
            },
            params: {user_id: config.BROADCASTER_ID}
        });

        const isLive = res.data.data && res.data.data.length > 0;

        if (isLive) {
            Logger.log('[ShieldDaemon] Stream is LIVE on startup, disabling shield');
            setOnline();
            await disableShieldMode(config);
        } else {
            Logger.log('[ShieldDaemon] Stream is OFFLINE on startup, enabling shield');
            setOffline();
            await enableShieldMode(config);
        }
    } catch (err) {
        Logger.error(`[ShieldDaemon] Startup sync error: ${err.response?.data || err}`);
    }
}

async function enableShieldMode(config) {
    try {
        await axios.put(
            'https://api.twitch.tv/helix/moderation/shield_mode',
            null,
            {
                headers: {
                    'Client-ID': config.CLIENT_ID,
                    'Authorization': `Bearer ${config.BROADCASTER_ACCESS_TOKEN}`
                },
                params: {
                    broadcaster_id: config.BROADCASTER_ID,
                    moderator_id: config.BROADCASTER_ID,
                    is_active: true
                }
            }
        );
        Logger.log('[ShieldDaemon] Shield ENABLED');
    } catch (err) {
        Logger.error(`[ShieldDaemon] Enable error: ${err.response?.data || err}`);
    }
}

async function disableShieldMode(config) {
    try {
        await axios.put(
            'https://api.twitch.tv/helix/moderation/shield_mode',
            null,
            {
                headers: {
                    'Client-ID': config.CLIENT_ID,
                    'Authorization': `Bearer ${config.BROADCASTER_ACCESS_TOKEN}`
                },
                params: {
                    broadcaster_id: config.BROADCASTER_ID,
                    moderator_id: config.BROADCASTER_ID,
                    is_active: false
                }
            }
        );
        Logger.log('[ShieldDaemon] Shield DISABLED');
    } catch (err) {
        Logger.error(`[ShieldDaemon] Disable error: ${err.response?.data || err}`);
    }
}

module.exports = {startShieldSystem, stopShieldSystem};
