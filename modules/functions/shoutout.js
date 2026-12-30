const axios = require("axios");
const {refreshAppToken, refreshBotToken, withTokenRetry} = require('../../auth');
const {Logger} = require('../../services');

//---------------------SHOUTOUT HELPERS---------------------

async function getUsersByLogin(logins, config) {
    const params = new URLSearchParams();
    logins.forEach(login => params.append('login', login.replace(/^@/, '')));

    return withTokenRetry(async () => {
        const res = await axios.get('https://api.twitch.tv/helix/users', {
            params,
            headers: {
                'Client-ID': config.CLIENT_ID,
                'Authorization': `Bearer ${config.APP_TOKEN}`
            }
        });
        return res.data.data;
    }, refreshAppToken);
}

async function getChannelsByIds(ids, config) {
    const params = new URLSearchParams();
    ids.forEach(id => params.append('broadcaster_id', id));

    return withTokenRetry(async () => {
        const res = await axios.get('https://api.twitch.tv/helix/channels', {
            params,
            headers: {
                'Client-ID': config.CLIENT_ID,
                'Authorization': `Bearer ${config.APP_TOKEN}`
            }
        });
        return res.data.data;
    }, refreshAppToken);
}

async function getUsersAndGames(usernames, config) {
    const users = await getUsersByLogin(usernames, config);
    if (users.length === 0) return [];

    const channels = await getChannelsByIds(users.map(u => u.id), config);
    const gameById = new Map(channels.map(c => [c.broadcaster_id, c.game_name]));

    return users.map(u => ({
        id: u.id,
        user: u.display_name,
        login: u.login,
        game: gameById.get(u.id) || 'something mysterious',
        link: `https://www.twitch.tv/${u.login}`
    }));
}

async function sendTwitchShoutout(targetId, targetName, config) {
    try {
        await withTokenRetry(async () => {
            await axios.post(
                'https://api.twitch.tv/helix/chat/shoutouts',
                null,
                {
                    params: {
                        from_broadcaster_id: config.BROADCASTER_ID,
                        to_broadcaster_id: targetId,
                        moderator_id: config.BOT_ID,
                    },
                    headers: {
                        'Client-ID': config.CLIENT_ID,
                        'Authorization': `Bearer ${config.BOT_ACCESS_TOKEN}`
                    }
                }
            );
        }, refreshBotToken);
        Logger.log(`Shoutout: official /shoutout sent for ${targetName}`);
    } catch (err) {
        if (err.response?.status === 429) {
            Logger.warn(`Shoutout: official /shoutout for ${targetName} skipped, cooldown active`);
        } else {
            Logger.error(`Shoutout: official /shoutout API error: ${err.response?.data || err}`);
        }
    }
}


//---------------------SHOUTOUT LOGIC---------------------

const soPool = [
    `Hey! go say hi to {user} 🦊💙 they were last streaming {game}, go give them some signal: {link}`,
    `Connection worth checking out: {user}, last seen playing {game}. go reinforce it: {link}`,
    `🦊 Quick signal boost for {user}! catch their last stream of {game} here: {link}`,
    `Psst, go connect with {user}, last spotted streaming {game}: {link}`,
    `{user} deserves some signal today 💙 they were last live with {game}: {link}`
];

const massSoPool = [
    `🦊 A few connections worth reinforcing today, go check them out:`,
    `Signal boost time, multiple nodes detected, go say hi to all of them:`,
    `Before we go, let's send some signal to a couple of friends of the Proxy:`,
    `Quick batch of connections worth your time today:`
];

const massSoUserPool = [
    `> {user}, last streaming {game}: {link}`,
    `> {user}, last seen with {game}: {link}`,
    `> {user}, signal reinforced. last playing {game}: {link}`
];

function getAgeWarning(login) {
    try {
        const {getFavouriteAgeRating} = require('../helpers/favourite_shoutout');
        const rating = getFavouriteAgeRating(login);
        if (!rating) return '';

        // only 18+ and higher get a warning
        const match = String(rating).trim().match(/^(\d+)/);
        if (!match || Number(match[1]) < 18) return '';

        return ` ⚠️ Mature audience (${rating}) - may not be welcoming to our community's younger audiences.`;
    } catch {
        return '';
    }
}

const fillTemplate = (template, data) => {
    const base = template.replace('{user}', data.user).replace('{game}', data.game).replace('{link}', data.link);
    return base + getAgeWarning(data.login || data.user);
};

async function postSingleShoutoutMessage(client, config, data) {
    const line = soPool[Math.floor(Math.random() * soPool.length)];
    try {
        await client.say(`#${config.CHANNEL_NAME}`, fillTemplate(line, data));
        return true;
    } catch (err) {
        Logger.error(`Shoutout: message failed: ${err}`);
        return false;
    }
}

// Recent native shoutout notifications, keyed by target and event start time.
// Twitch may redeliver EventSub notifications, so repeats within the TTL are dropped.
const nativeShoutoutSeen = new Map(); // key -> expiry timestamp (ms)
const NATIVE_SHOUTOUT_TTL_MS = 10 * 60 * 1000; // 10 minutes

function pruneNativeShoutoutSeen(now) {
    for (const [key, expiresAt] of nativeShoutoutSeen) {
        if (expiresAt <= now) nativeShoutoutSeen.delete(key);
    }
}

async function eventShoutout(event, client, config) {
    const raider = event.from_broadcaster_user_name;
    const raiderLogin = (event.from_broadcaster_user_login || raider).toLowerCase();
    const raiderId = event.from_broadcaster_user_id;
    const viewers = event.viewers;

    Logger.log(`EventHandlers: ${raider} raided with ${viewers} viewers`);

    const ageWarning = getAgeWarning(raiderLogin);
    client.say(
        `#${config.CHANNEL_NAME}`,
        `🟢 Active network expanded: ${raider} arrived with ${viewers} connections! Welcome in, raiders, the Glosso-Sphere just got a little brighter ✨ Be sure to check out ${raider} and return the signal: https://www.twitch.tv/${raider} 🦊💬${ageWarning}`
    ).catch(err => Logger.error(`EventHandlers: Raid message failed: ${err}`));

    await sendTwitchShoutout(raiderId, raider, config);
}

async function shoutout(client, config, users) {
    const results = await getUsersAndGames(users, config);

    if (results.length === 0) {
        Logger.warn(`Shoutout: none of the provided usernames resolved ${users}`);
        return;
    }

    if (results.length === 1) {
        await postSingleShoutoutMessage(client, config, results[0]);

        // official Twitch shoutout for single-user case
        await sendTwitchShoutout(results[0].id, results[0].user, config);
        return;
    }

    await client.say(
        `#${config.CHANNEL_NAME}`,
        massSoPool[Math.floor(Math.random() * massSoPool.length)]
    ).catch(err => Logger.error(`Shoutout: opener failed: ${err}`));

    for (const data of results) {
        const line = massSoUserPool[Math.floor(Math.random() * massSoUserPool.length)];
        await client.say(`#${config.CHANNEL_NAME}`, fillTemplate(line, data))
            .catch(err => Logger.error(`Shoutout: user line failed: ${err}`));
    }
}

// text-only shoutout, no official /shoutout API call.
// used to auto-greet favourited streamers when they first talk in chat.
async function chatShoutout(client, config, username) {
    const results = await getUsersAndGames([username], config);

    if (results.length === 0) {
        Logger.warn(`Shoutout: could not resolve ${username} for auto-shoutout`);
        return;
    }

    await postSingleShoutoutMessage(client, config, results[0]);
}

// Handle native /shoutout commands from moderators or the broadcaster.
// Bot-originated API sends already post their own message, so they are skipped.
async function nativeShoutout(event, client, config) {
    if (event.moderator_user_id === config.BOT_ID) {
        Logger.log(`Shoutout: skipping bot-originated shoutout event for ${event.to_broadcaster_user_name}`);
        return;
    }

    const now = Date.now();
    pruneNativeShoutoutSeen(now);
    const key = `${event.to_broadcaster_user_id}:${event.started_at}`;
    if (nativeShoutoutSeen.has(key)) {
        Logger.log(`Shoutout: duplicate native shoutout event ignored for ${event.to_broadcaster_user_name}`);
        return;
    }
    nativeShoutoutSeen.set(key, now + NATIVE_SHOUTOUT_TTL_MS);

    try {
        const results = await getUsersAndGames([event.to_broadcaster_user_login], config);
        if (results.length === 0) {
            nativeShoutoutSeen.delete(key);
            Logger.warn(`Shoutout: could not resolve ${event.to_broadcaster_user_login} for native /shoutout`);
            return;
        }

        const sent = await postSingleShoutoutMessage(client, config, results[0]);
        if (!sent) nativeShoutoutSeen.delete(key);
    } catch (err) {
        nativeShoutoutSeen.delete(key);
        Logger.error(`Shoutout: native /shoutout handler error: ${err}`);
    }
}

module.exports = {eventShoutout, nativeShoutout, shoutout, chatShoutout};