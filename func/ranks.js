/**
 * نظام الرتب — Acard Ranks
 * ---------------------------------------------------------------
 * ثلاث رتب كما في ديسكورد:
 *   owner  → الأونر (المعرّف في adminBot داخل config) — كل الصلاحيات
 *   mod    → مشرف (يُمنح بأمر الأونر فقط)
 *   member → عضو عادي
 *
 * مسار الملف: func/ranks.js
 * من الأوامر: require("../../func/ranks.js")
 */
"use strict";

const ui = require("./ui.js");
const store = ui.makeStore("ranks.json", { users: {} });

// ترتيب الأسبقية: كل ما زاد رقمه زادت صلاحيته
const ORDER = { member: 0, mod: 1, owner: 2 };

const META = {
	owner: { key: "owner", label: "الأونر", badge: "👑", nick: "acard • owner 👑" },
	mod: { key: "mod", label: "مشرف", badge: "🛡️", nick: "acard • mod 🛡️" },
	member: { key: "member", label: "عضو", badge: "🌟", nick: "acard • member" }
};

/** رتبة العضو: الأونر يُحدَّد من adminBot دائمًا، والباقي من المخزن */
function get(userID) {
	const id = String(userID || "");
	if (!id) return "member";
	if (ui.isBotAdmin(id)) return "owner";
	const r = store.data.users[id];
	return r === "mod" ? "mod" : "member";
}

function level(userID) {
	return ORDER[get(userID)];
}

function isOwner(userID) {
	return get(userID) === "owner";
}

function isMod(userID) {
	return level(userID) >= ORDER.mod;
}

// بونص الرتب: مضاعف بسيط على المكاسب + حظ إضافي (يستخدمه الاقتصاد والألعاب)
const WIN_BONUS = { member: 1, mod: 1.1, owner: 1.2 };
const LUCK = { member: 0, mod: 0.04, owner: 0.06 };

function winBonus(userID) {
	return WIN_BONUS[get(userID)] || 1;
}

function luck(userID) {
	return LUCK[get(userID)] || 0;
}

function meta(userID) {
	return META[get(userID)];
}

/** يمنح رتبة mod (لا يمكن منح owner — فهو الأونر في الإعدادات) */
function setMod(userID) {
	const id = String(userID || "");
	if (!id) return false;
	store.data.users[id] = "mod";
	store.save();
	return true;
}

function remove(userID) {
	const id = String(userID || "");
	if (!store.data.users[id]) return false;
	delete store.data.users[id];
	store.save();
	return true;
}

/** كل المشرفين */
function listMods() {
	return Object.entries(store.data.users)
		.filter(([, r]) => r === "mod")
		.map(([id]) => ({ id, rank: "mod" }));
}

/** نص رتبة للعرض: 🌟 عضو · 🛡️ مشرف · 👑 الأونر */
function badge(userID) {
	return META[get(userID)].badge;
}

function label(userID) {
	return META[get(userID)].label;
}

module.exports = {
	ORDER, META,
	get, level, isOwner, isMod, meta,
	setMod, remove, listMods,
	badge, label,
	winBonus, luck
};
