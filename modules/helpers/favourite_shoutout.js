// modules/helpers/favourite_shoutout.js
// Auto-shouts out favourited streamers the first time they talk each stream.
// The favourites list is shared with the Discord bot and read from its JSON
// (config.FAVOURITES_FILE), so editing it once updates both bots.
const fs = require('fs');
const {config} = require('../../config');
const {Logger} = require('../../services');
const {chatShoutout} = require('../functions/shoutout');
const {setGate, onRestoreGate} = require('./session_gates');
const {isBroadcaster} = require('./permissions');

//-------------------STATE-------------------
const CACHE_TTL_MS = 30 * 1000; // reload the shared file at most every 30s

let greeted = new Set();     // userIds already shouted out this stream
let favourites = null;       // lowercased usernames allowed for twitch shoutout
let ageRatings = new Map();  // lowercased login -> ageRating string or null
let lastLoaded = 0;

//------------------FAVOURITES LIST------------------
function loadFavourites() {
    const now = Date.now();
    if (favourites && now - lastLoaded < CACHE_TTL_MS) return favourites;

    try {
        const raw = JSON.parse(fs.readFileSync(config.FAVOURITES_FILE, 'utf8'));
        favourites = new Set();
        ageRatings = new Map();

        const allowedTags = new Set(['discord', 'twitch', 'shoutout']);

        for (const [name, val] of Object.entries(raw)) {
            const login = name.toLowerCase();

            if (typeof val === 'string') {
                // old format: treat as both
                favourites.add(login);
                ageRatings.set(login, null);
                continue;
            }

            if (val && typeof val === 'object') {
                const ageRating = typeof val.ageRating === 'string' && val.ageRating.trim()
                    ? val.ageRating.trim()
                    : null;

                ageRatings.set(login, ageRating);

                let tags = [];
                if (Array.isArray(val.tags)) {
                    tags = val.tags
                        .map(t => String(t).trim().toLowerCase())
                        .filter(t => allowedTags.has(t));
                } else if (typeof val.type === 'number') {
                    // legacy type 0 and 2 kept twitch shoutouts
                    tags = val.type === 1 ? ['discord'] : ['twitch', 'discord'];
                } else {
                    tags = ['twitch', 'discord'];
                }

                if (tags.includes('twitch')) favourites.add(login);
            }
        }
    } catch (err) {
        Logger.warn(`[FavShoutout] Could not load favourites list (${err.message}), will retry`);
        favourites = favourites || new Set();
        ageRatings = ageRatings || new Map();
    }
    lastLoaded = now;
    return favourites;
}

//------------------CHECK ON MESSAGE------------------
async function checkFavouriteShoutout(client, channel, tags, senderName) {
    try {
        if (isBroadcaster(tags)) return; // never shoutout the host

        const userId = tags['user-id'];
        if (!userId || greeted.has(userId)) return;

        const login = (tags.username || '').toLowerCase();
        if (!loadFavourites().has(login)) return;

        greeted.add(userId);
        setGate('greetedShoutouts', [...greeted]);
        Logger.log(`[FavShoutout] First message from favourited user ${senderName}, shouting out`);
        await chatShoutout(client, config, login);
    } catch (err) {
        Logger.error(`[FavShoutout] Failed to shout out ${senderName}: ${err.message}`);
    }
}

onRestoreGate((gates) => {
    if (Array.isArray(gates.greetedShoutouts)) {
        greeted = new Set(gates.greetedShoutouts);
        Logger.log(`[FavShoutout] Restored ${greeted.size} already-greeted user(s)`);
    }
});

function getFavouriteAgeRating(login) {
    if (!login) return null;
    loadFavourites();
    return ageRatings.get(login.toLowerCase()) || null;
}

// clears per-stream greeted state; called on bot start/stop
function resetFavouriteShoutout() {
    greeted = new Set();
    favourites = null;
    ageRatings = new Map();
    lastLoaded = 0;
}

module.exports = {checkFavouriteShoutout, resetFavouriteShoutout, getFavouriteAgeRating};