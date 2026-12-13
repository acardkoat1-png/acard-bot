/**
 * بيانات متجر الأصوات والحِزم
 * مسار الملف: func/voiceshop.js
 * كل ما يُشترى ينتهي بعد 24 ساعة ثم يعود المستخدم للصوت الافتراضي.
 */
"use strict";

const ui = require("./ui.js");
const store = ui.makeStore("voiceShop.json", { users: {} });

const DURATION_MS = 24 * 3600 * 1000;

/** أقسام المتجر الرئيسية */
const SHOP_ITEMS = [
	{ id: 1, key: "voices", name: "VOICES", emoji: "🎙️", desc: "غيّر صوت البوت معك" },
	{ id: 2, key: "packs", name: "SOUND PACKS", emoji: "🎧", desc: "حِزم صوتية يرسلها البوت لك" },
	{ id: 3, key: "shield", name: "SHIELD", emoji: "🛡️", desc: "احمِ رصيدك من السرقة" },
	{ id: 4, key: "blacklist", name: "BLACKLIST", emoji: "🚫", desc: "اكتم عضوًا لمدة تختارها" }
];

/** الدرع: يحمي من السرقة بعدة مستويات ومُدد محدودة (ينتهي فيصبح قابلاً للسرقة مجددًا) */
const SHIELD_ITEMS = [
	{ id: 1, key: "shield_s", name: "SHIELD • S", emoji: "🛡️", minutes: 10, price: 5000, pct: 0.02, desc: "حماية من السرقة لمدة 10 دقائق" },
	{ id: 2, key: "shield_m", name: "SHIELD • M", emoji: "🛡️", minutes: 60, price: 25000, pct: 0.05, desc: "حماية من السرقة لمدة ساعة كاملة" },
	{ id: 3, key: "shield_l", name: "SHIELD • L", emoji: "🛡️", minutes: 1440, price: 120000, pct: 0.10, desc: "حماية من السرقة ليوم كامل (24 ساعة)" }
];

/** البلاك ليست الشخصي: اكتم عضوًا لمدة (1 / 5 / 10 دقائق) بأسعار مختلفة */
const BLACKLIST_ITEMS = [
	{ id: 1, key: "bl_1", name: "MUTE • 1 min", emoji: "🚫", minutes: 1, price: 3000, pct: 0.02, desc: "اكتم عضوًا لمدة دقيقة واحدة" },
	{ id: 2, key: "bl_5", name: "MUTE • 5 min", emoji: "🚫", minutes: 5, price: 12000, pct: 0.05, desc: "اكتم عضوًا لمدة 5 دقائق" },
	{ id: 3, key: "bl_10", name: "MUTE • 10 min", emoji: "🚫", minutes: 10, price: 20000, pct: 0.08, desc: "اكتم عضوًا لمدة 10 دقائق" }
];

/** الأصوات: من الأرخص (المجاني) إلى الأغلى */
const VOICE_ITEMS = [
	{ id: 1, key: "default", name: "DEFAULT", emoji: "🎙️", voice: "jamal", price: 0, desc: "الصوت الافتراضي — ثخين وواثق" },
	{ id: 2, key: "shakir", name: "SHAKIR", emoji: "😏", voice: "shakir", price: 600, desc: "مصري خفيف الظل" },
	{ id: 3, key: "alpha", name: "ALPHA", emoji: "💪", voice: "alpha", price: 1200, desc: "رجل قوي، صوت ثخين وشخصية قوية" },
	{ id: 4, key: "laith", name: "LAITH", emoji: "🔥", voice: "laith", price: 1500, desc: "شامي شاب" },
	{ id: 5, key: "shy", name: "SHY BOY", emoji: "🌸", voice: "shy", price: 1800, desc: "ولد ناعم خجول بصوت رقيق" },
	{ id: 6, key: "salma", name: "SALMA", emoji: "✨", voice: "salma", price: 2000, desc: "مصرية دافئة" },
	{ id: 7, key: "mouna", name: "MOUNA", emoji: "💫", voice: "mouna", price: 2400, desc: "مغربية ساحرة" },
	{ id: 8, key: "velvet", name: "VELVET", emoji: "👑", voice: "velvet", price: 3500, desc: "صوت أنثوي فاتن وهادئ" }
];

/** الحِزم الصوتية: يُرسل البوت كل المقاطع بترتيب عشوائي وبينها 10 ثوانٍ */
const PACK_ITEMS = [
	{ id: 1, key: "laugh", name: "LAUGH PACK", emoji: "😂", price: 3000, desc: "10 مقاطع مرحة بالدارجة" }
];

const LAUGH_SEQUENCE = [
	{ text: "ياك واش كاين شي واحد هنا؟" },
	{ text: "أنا ماشي بوت عادي، أنا بوت الشناقة", rate: "+4%" },
	{ text: "عطيني الفلوس وغادي نضحك معاك", rate: "-3%" },
	{ text: "واه شحال من رصيد، الله يحفظ" },
	{ text: "هاد السلوط ما كايخسرش، غير بغيت نصدق", rate: "+3%" },
	{ text: "أنا جيت نتسلى ماشي نخدم" },
	{ text: "اللي ما عندو رصيد يقعد يتفرج", rate: "-4%" },
	{ text: "حتى أنا بغيت نربح الجاكبوت" },
	{ text: "ضحك شوية، الحياة قصيرة", rate: "-2%" },
	{ text: "هههه ما قدرتش نوقف الضحك", rate: "+5%" }
];

function packSequence(packKey) {
	if (packKey === "laugh") return LAUGH_SEQUENCE.slice();
	return [];
}

/* ————————————————— حالة المستخدمين ————————————————— */
function userData(userID) {
	const id = String(userID);
	if (!store.data.users[id]) store.data.users[id] = { voice: null, items: {} };
	const u = store.data.users[id];
	if (!u.items) u.items = {};
	return u;
}

function activeVoice(userID) {
	const record = userData(userID);
	if (record.voice && record.voice.expiresAt > Date.now()) return record.voice.voice;
	return "jamal";
}

function voiceExpiry(userID) {
	const record = userData(userID);
	return record.voice && record.voice.expiresAt > Date.now() ? record.voice.expiresAt : 0;
}

function setVoice(userID, voiceKey, expiresAt) {
	const record = userData(userID);
	record.voice = { voice: voiceKey, expiresAt, at: Date.now() };
	store.save();
	return record.voice;
}

function isOwned(userID, kind, key) {
	const record = userData(userID);
	const item = record.items[`${kind}:${key}`];
	if (!item) return false;
	if (item.expiresAt > Date.now()) return true;
	delete record.items[`${kind}:${key}`];
	store.save();
	return false;
}

function grant(userID, kind, key, expiresAt) {
	const record = userData(userID);
	record.items[`${kind}:${key}`] = { expiresAt, at: Date.now() };
	store.save();
	return record.items[`${kind}:${key}`];
}

module.exports = {
	DURATION_MS, SHOP_ITEMS, VOICE_ITEMS, PACK_ITEMS, SHIELD_ITEMS, BLACKLIST_ITEMS,
	activeVoice, voiceExpiry, setVoice, isOwned, grant, packSequence,
	toLatin: ui.toLatinDigits
};
