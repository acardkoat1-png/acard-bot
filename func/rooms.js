/**
 * ذاكرة الغرف والرتب — Acard Rooms
 * مسار الملف: func/rooms.js
 * يحفظ: المجموعات الموثّقة، الغرف (Parties)، وتصنيف اللاعبين لكل مود (LT5 → HT1).
 * الحفظ في database/data/acardRooms.json (استعمل Volume على Railway حتى لا يضيع).
 */
"use strict";

const ui = require("./ui.js");

const DEFAULT_MAIN_THREAD = "1125153923299872"; // مجموعة casino
const store = ui.makeStore("acardRooms.json", { verified: {}, parties: {}, ratings: {}, pairs: {} });

/* ————————————————— المجموعات المسموحة ————————————————— */
function mainThreadID() {
	return String(process.env.MAIN_THREAD_ID || DEFAULT_MAIN_THREAD);
}

function isMain(tid) {
	return String(tid) === mainThreadID();
}

function isVerified(tid) {
	return !!store.data.verified[String(tid)];
}

function verify(tid, by) {
	store.data.verified[String(tid)] = { at: Date.now(), by: String(by || "") };
	store.save();
}

function unverify(tid) {
	const had = !!store.data.verified[String(tid)];
	delete store.data.verified[String(tid)];
	store.save();
	return had;
}

function listVerified() {
	return Object.entries(store.data.verified).map(([id, v]) => ({ id, ...v }));
}

/** هل يعمل البوت في هذه المحادثة؟ (الرئيسية + الموثّقة + غرف الأطراف المفتوحة) */
function isAllowedThread(tid) {
	const t = String(tid);
	if (isMain(t) || isVerified(t)) return true;
	return !!findByThread(t);
}

/* ————————————————— الغرف ————————————————— */
const LOBBY_TTL = 10 * 60 * 1000;       // انتظار أول مدعو
const IDLE_TTL = 45 * 60 * 1000;        // إغلاق تلقائي بعد خمول
const MAX_TTL = 3 * 60 * 60 * 1000;     // أقصى عمر للغرفة
const INVITE_TTL = 5 * 60 * 1000;

function newID() {
	return "p" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
}

function createLobby(hostID, hostName) {
	const now = Date.now();
	const p = {
		id: newID(), hostID: String(hostID), hostName: hostName || "لاعب",
		title: `${hostName || "Player"}'s party`,
		threadID: null, state: "lobby",
		members: [{ id: String(hostID), name: hostName || "لاعب" }],
		invites: {}, createdAt: now, lastActive: now
	};
	store.data.parties[p.id] = p;
	store.save();
	return p;
}

function activeParties() {
	return Object.values(store.data.parties).filter(p => p.state !== "closed");
}

function findByHost(uid) {
	return activeParties().find(p => p.hostID === String(uid)) || null;
}

function findByMember(uid) {
	return activeParties().find(p => p.members.some(m => m.id === String(uid))) || null;
}

function findByThread(tid) {
	return activeParties().find(p => p.threadID && p.threadID === String(tid)) || null;
}

function save() { store.save(); }

function touch(p) {
	p.lastActive = Date.now();
	store.save();
}

function addInvite(p, toID, byID) {
	p.invites[String(toID)] = { by: String(byID), at: Date.now() };
	store.save();
}

/** الدعوة الأحدث الصالحة لهذا الشخص */
function findInviteFor(uid) {
	const now = Date.now();
	let best = null;
	for (const p of activeParties()) {
		const inv = p.invites[String(uid)];
		if (inv && now - inv.at <= INVITE_TTL && (!best || inv.at > best.inv.at)) best = { party: p, inv };
	}
	return best;
}

function clearInvite(p, uid) {
	delete p.invites[String(uid)];
	store.save();
}

function addMember(p, uid, name) {
	if (!p.members.some(m => m.id === String(uid))) p.members.push({ id: String(uid), name: name || "لاعب" });
	store.save();
}

function removeMember(p, uid) {
	p.members = p.members.filter(m => m.id !== String(uid));
	store.save();
}

function closeParty(p) {
	p.state = "closed";
	p.closedAt = Date.now();
	store.save();
	// تنظيف القديم: نبقي آخر 30 غرفة مغلقة فقط
	const closed = Object.values(store.data.parties).filter(x => x.state === "closed").sort((a, b) => a.closedAt - b.closedAt);
	while (closed.length > 30) delete store.data.parties[closed.shift().id];
	store.save();
}

/** سبب الإغلاق التلقائي إن وُجد */
function expiryReason(p, now = Date.now()) {
	if (p.state === "lobby" && now - p.createdAt > LOBBY_TTL) return "لم ينضم أحد";
	if (now - p.createdAt > MAX_TTL) return "انتهى الحد الأقصى لعمر الغرفة";
	if (p.state === "open" && now - p.lastActive > IDLE_TTL) return "خمول الغرفة";
	return null;
}

/* ————————————————— الرتب (Elo لكل مود) ————————————————— */
const START_RATING = 900;
const K = 36;
const HT1_MIN = 1760;
// حدود الرتب من الأدنى إلى الأعلى
const BANDS = [
	{ name: "LT5", min: -Infinity }, { name: "HT5", min: 1000 },
	{ name: "LT4", min: 1060 }, { name: "HT4", min: 1130 },
	{ name: "LT3", min: 1210 }, { name: "HT3", min: 1300 },
	{ name: "LT2", min: 1400 }, { name: "HT2", min: 1510 },
	{ name: "LT1", min: 1630 }, { name: "HT1", min: HT1_MIN }
];

function modeTable(mode) {
	if (!store.data.ratings[mode]) store.data.ratings[mode] = {};
	return store.data.ratings[mode];
}

function getPlayer(mode, uid) {
	const t = modeTable(mode);
	if (!t[uid]) t[uid] = { r: START_RATING, g: 0, w: 0, l: 0, t: 0 };
	return t[uid];
}

/** صاحب HT1 الوحيد في المود (الأعلى تقييمًا بين من تجاوزوا الحد) */
function ht1Holder(mode) {
	let best = null;
	for (const [uid, p] of Object.entries(modeTable(mode))) {
		if (p.r >= HT1_MIN && p.g >= 5 && (!best || p.r > best.r)) best = { uid, r: p.r };
	}
	return best ? best.uid : null;
}

function tierOf(mode, uid) {
	const p = modeTable(mode)[uid];
	const r = p ? p.r : START_RATING;
	let name = "LT5";
	for (const b of BANDS) if (r >= b.min) name = b.name;
	if (name === "HT1" && ht1Holder(mode) !== String(uid)) name = "LT1";
	return { tier: name, rating: Math.round(r), games: p ? p.g : 0 };
}

const TIER_EMOJI = { LT5: "⬜", HT5: "⬜", LT4: "🟫", HT4: "🟫", LT3: "🟩", HT3: "🟩", LT2: "🟦", HT2: "🟦", LT1: "🟪", HT1: "👑" };

/**
 * يطبّق نتيجة مباراة. placements: [{id, score}] (أي ترتيب). يرجع تغيّر كل لاعب.
 * - تُهمل المباراة إذا كان فيها أقل من لاعبين اثنين.
 * - تقل قيمة التغيير (×0.25) إن لعب نفس الاثنين أكثر من 5 مرات خلال 24 ساعة (منع التلاعب).
 */
function applyMatch(mode, placements) {
	const now = Date.now();
	const list = placements.map(p => ({ id: String(p.id), score: Number(p.score) || 0 }));
	if (list.length < 2) return [];
	const n = list.length;
	const before = Object.fromEntries(list.map(p => [p.id, { ...tierOf(mode, p.id) }]));
	const delta = Object.fromEntries(list.map(p => [p.id, 0]));

	for (let i = 0; i < n; i++) {
		for (let j = i + 1; j < n; j++) {
			const a = list[i], b = list[j];
			const pa = getPlayer(mode, a.id), pb = getPlayer(mode, b.id);
			const sa = a.score > b.score ? 1 : a.score < b.score ? 0 : 0.5;
			const ea = 1 / (1 + Math.pow(10, (pb.r - pa.r) / 400));

			const key = [a.id, b.id].sort().join(":");
			const arr = (store.data.pairs[key] || []).filter(t => now - t < 24 * 3600 * 1000);
			const factor = arr.length >= 5 ? 0.25 : 1;
			arr.push(now);
			store.data.pairs[key] = arr;

			const change = (K / (n - 1)) * (sa - ea) * factor;
			delta[a.id] += change;
			delta[b.id] -= change;
		}
	}

	const topScore = Math.max(...list.map(p => p.score));
	const winners = list.filter(p => p.score === topScore);
	for (const p of list) {
		const pl = getPlayer(mode, p.id);
		pl.r = Math.max(0, pl.r + delta[p.id]);
		pl.g += 1;
		if (winners.length === 1 && winners[0].id === p.id) pl.w += 1;
		else if (p.score < topScore) pl.l += 1;
		pl.t = now;
	}
	store.save();

	return list.map(p => ({
		id: p.id, score: p.score,
		delta: Math.round(delta[p.id]),
		before: before[p.id],
		after: tierOf(mode, p.id)
	}));
}

function leaderboard(mode, limit = 10) {
	return Object.entries(modeTable(mode))
		.filter(([, p]) => p.g > 0)
		.sort((a, b) => b[1].r - a[1].r)
		.slice(0, limit)
		.map(([uid, p]) => ({ uid, ...p, ...tierOf(mode, uid) }));
}

module.exports = {
	store, mainThreadID, isMain, isVerified, verify, unverify, listVerified, isAllowedThread,
	LOBBY_TTL, IDLE_TTL, MAX_TTL, INVITE_TTL,
	createLobby, activeParties, findByHost, findByMember, findByThread, save, touch,
	addInvite, findInviteFor, clearInvite, addMember, removeMember, closeParty, expiryReason,
	START_RATING, BANDS, TIER_EMOJI, tierOf, applyMatch, leaderboard, ht1Holder
};
