// modules/twitch_events.js
const WebSocket = require('ws');
const axios = require('axios');
const {Logger} = require('../../../services');

let _client = null;
let _ws = null;
let sessionId = null;
let stopped = false;

// Reconnect state
let reconnectUrl = null;     // set by session_reconnect
let reconnectTimer = null;
let reconnectAttempts = 0;
let supersededWs = null;     // old socket kept alive until the new one is confirmed

// Registry of subscriptions to create once session is ready.
// Each entry: { type, version, condition(config), handler(event, client, config), tokenKey }
const subscriptionRegistry = [];

// Register a new EventSub subscription type.
// @param type    Twitch EventSub subscription type, e.g. 'channel.follow'
// @param version Subscription version, e.g. '2'
// @param condition (config) => { ...condition object }
// @param handler   (event, client, config) => void, called on notification
// @param options   optional settings, tokenKey selects config token for subscription auth
function registerSubscription(type, version, condition, handler, options = {}) {
    subscriptionRegistry.push({
        type,
        version,
        condition,
        handler,
        tokenKey: options.tokenKey || 'BROADCASTER_ACCESS_TOKEN'
    });
}

// Reconnect after an unexpected close, with exponential backoff capped at 60s.
function scheduleReconnect(client, config) {
    if (stopped || reconnectTimer) return;
    const delay = Math.min(1000 * 2 ** reconnectAttempts, 60000);
    reconnectAttempts++;
    Logger.log(`TwitchEvents: Reconnecting in ${Math.round(delay / 1000)}s (attempt ${reconnectAttempts})`);
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        startEventSub(client, config);
    }, delay);
}

function handleEventSubMessage(msg, client, config) {
    switch (msg.metadata?.message_type) {
        case 'session_welcome': {
            // New connection confirmed, old socket can be torn down now. On a
            // non-resumed (fresh) session this must happen before subscribing to
            // avoid duplicate deliveries from the old session.
            if (supersededWs) {
                Logger.log('TwitchEvents: Closing superseded old socket');
                supersededWs.close();
                supersededWs = null;
            }

            // Same session id means we resumed on the reconnect_url, no resubscribe needed
            const resumed = msg.payload.session.id === sessionId;
            sessionId = msg.payload.session.id;
            reconnectUrl = null;       // reconnect notice consumed
            reconnectAttempts = 0;

            if (resumed) {
                Logger.log('TwitchEvents: EventSub session resumed');
            } else {
                Logger.log('TwitchEvents: Session ready, subscribing to all registered events...');
                subscribeAll(client, config);
            }
            break;
        }

        case 'notification': {
            const subType = msg.payload?.subscription?.type;
            const event = msg.payload?.event;
            const entry = subscriptionRegistry.find(s => s.type === subType);

            if (entry) {
                Logger.log(`TwitchEvents: Notification received for "${subType}"`);
                try {
                    entry.handler(event, client, config);
                } catch (err) {
                    Logger.error(`TwitchEvents: Handler error for "${subType}": ${err}`);
                }
            } else {
                Logger.warn(`TwitchEvents: No handler registered for "${subType}"`);
            }
            break;
        }

        case 'session_keepalive':
            Logger.log('TwitchEvents: EventSub keepalive');
            break;

        case 'session_reconnect':
            Logger.log('TwitchEvents: EventSub requested reconnect');
            if (!stopped) {
                reconnectUrl = msg.payload?.session?.reconnect_url || null;
                if (reconnectTimer) {
                    clearTimeout(reconnectTimer);
                    reconnectTimer = null;
                }
                // Keep the old socket open until the new one is confirmed, so the
                // session is still live when we connect to the reconnect_url.
                supersededWs = _ws;
                startEventSub(client, config);
            }
            break;

        default:
            Logger.log(`TwitchEvents: Unhandled message type "${msg.metadata?.message_type}"`);
    }
}

async function subscribeAll(client, config) {
    if (!sessionId) {
        Logger.error('TwitchEvents: No session ID, cannot subscribe');
        return;
    }

    Logger.log(`TwitchEvents: Subscribing to ${subscriptionRegistry.length} EventSub subscriptions...`);

    for (const sub of subscriptionRegistry) {
        try {
            const conditionObj = sub.condition(config);
            Logger.log(
                `TwitchEvents: Creating subscription for "${sub.type}" (version ${sub.version}) with condition: ${JSON.stringify(conditionObj)}`
            );

            const response = await axios.post(
                'https://api.twitch.tv/helix/eventsub/subscriptions',
                {
                    type: sub.type,
                    version: sub.version,
                    condition: conditionObj,
                    transport: {
                        method: 'websocket',
                        session_id: sessionId
                    }
                },
                {
                    headers: {
                        'Client-ID': config.CLIENT_ID,
                        'Authorization': `Bearer ${config[sub.tokenKey]}`,
                        'Content-Type': 'application/json'
                    }
                }
            );

            Logger.log(`✓ TwitchEvents: Successfully subscribed to "${sub.type}"`);
        } catch (err) {
            // Note: err.response.data is {error, message, status}, interpolating the raw
            // object would log as "[object Object]", so pick out the human-readable message.
            const apiMessage = err.response?.data?.message;
            Logger.error(
                `✗ TwitchEvents: Failed to subscribe to "${sub.type}": ${apiMessage || err.message}` +
                (apiMessage ? ` (status ${err.response.data.status})` : '')
            );
        }
    }

    Logger.log('TwitchEvents: EventSub subscription process completed');
}

async function startEventSub(client, config) {
    stopped = false;  // reset on each start
    _client = client;
    const url = reconnectUrl || 'wss://eventsub.wss.twitch.tv/ws';
    const ws = new WebSocket(url);
    _ws = ws;
    client._ws = ws;
    client._eventSubHandler = (msg) => handleEventSubMessage(msg, client, config);

    ws.on('open', () => Logger.log('TwitchEvents: EventSub connected'));
    ws.on('message', (data) => client._eventSubHandler(JSON.parse(data)));
    ws.on('close', () => {
        Logger.log('TwitchEvents: EventSub WebSocket closed');
        if (ws !== _ws && ws !== supersededWs) return;   // unrelated socket
        if (ws === supersededWs) {
            supersededWs = null;   // old socket closed by us or by Twitch, forget it
            return;
        }
        // The active socket died.
        if (reconnectUrl) {
            // This was a reconnect_url attempt that failed (no welcome). The old
            // socket may still be alive and delivering, so restore it as active
            // instead of forcing a fresh session and duplicating subscriptions.
            if (supersededWs && supersededWs.readyState === WebSocket.OPEN) {
                Logger.log('TwitchEvents: Reconnect URL attempt failed, restoring old socket');
                _ws = supersededWs;
                if (_client) _client._ws = supersededWs;
                supersededWs = null;
                reconnectUrl = null;
                return;
            }
            Logger.warn('TwitchEvents: Reconnect URL attempt failed and old socket gone, fresh session next retry');
            reconnectUrl = null;
        }
        scheduleReconnect(client, config);
    });
    ws.on('error', (err) => Logger.error(`TwitchEvents: EventSub WebSocket error: ${err}`));
}

function stopEventSub() {
    stopped = true; // prevents reconnect handler from re-opening
    sessionId = null;
    reconnectUrl = null;
    reconnectAttempts = 0;
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }

    if (_ws) {
        _ws.close();
        _ws = null;
    }
    if (supersededWs) {
        supersededWs.close();
        supersededWs = null;
    }
    if (_client) _client._ws = null;

    _client = null;
    Logger.log('TwitchEvents: Stopped');
}

module.exports = {startEventSub, stopEventSub, handleEventSubMessage, registerSubscription};