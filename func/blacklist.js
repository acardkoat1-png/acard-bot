/**
 * قائمة الحظر — تخزين + فحص سريع
 * مسار الملف: func/blacklist.js
 */
"use strict";

const ui = require("./ui.js");
const store = ui.makeStore("blacklist.json", { users: {} });

function get(uid) {
	const key = String(uid);
	const r = store.data.users[key];
	if (!r) return null;
	if (r.until && r.until <= Date.now()) {
		delete store.data.users[key];
		store.save();
		return null;
	}
	return r;
}

function add(uid, { name, reason, durationMs, by }) {
	const now = Date.now();
	store.data.users[String(uid)] = {
		name: name || "مستخدم",
		reason: reason || "بدون سبب",
		at: now,
		duration: durationMs || 0,
		until: durationMs ? now + durationMs : 0,
		by: by ? String(by) : ""
	};
	store.save();
	return store.data.users[String(uid)];
}

function remove(uid) {
	const key = String(uid);
	if (!store.data.users[key]) return false;
	delete store.data.users[key];
	store.save();
	return true;
}

function list() {
	const now = Date.now();
	let changed = false;
	for (const [id, r] of Object.entries(store.data.users)) {
		if (r.until && r.until <= now) { delete store.data.users[id]; changed = true; }
	}
	if (changed) store.save();
	return Object.entries(store.data.users).map(([id, r]) => ({ id, ...r })).sort((a, b) => b.at - a.at);
}

module.exports = { get, add, remove, list };
