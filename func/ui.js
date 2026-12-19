/**
 * أدوات مشتركة — Acard UI helpers
 * مسار الملف: func/ui.js
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

/* ————————————————— خطوط غليظة (Unicode) ————————————————— */
function bold(text) {
	let out = "";
	for (const ch of String(text)) {
		const c = ch.codePointAt(0);
		if (c >= 65 && c <= 90) out += String.fromCodePoint(0x1D5D4 + c - 65);
		else if (c >= 97 && c <= 122) out += String.fromCodePoint(0x1D5EE + c - 97);
		else if (c >= 48 && c <= 57) out += String.fromCodePoint(0x1D7EC + c - 48);
		else out += ch;
	}
	return out;
}

/* ————————————————— رأس الرسائل الموحّد ————————————————— */
const LINE = "━━━━━━━━━━━━━━━━━━━";

/** رأس موحّد: 🎰 𝗦𝗟𝗢𝗧 · السلوتس  ثم خط فاصل */
function head(emoji, en, ar) {
	return `${emoji} ${bold(en)}${ar ? " · " + ar : ""}\n${LINE}`;
}

/* ————————————————— نصوص ————————————————— */
function norm(s) {
	return String(s || "")
		.trim()
		.toLowerCase()
		.replace(/[أإآ]/g, "ا")
		.replace(/ى/g, "ي")
		.replace(/ة/g, "ه");
}

function toLatinDigits(text) {
	const map = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };
	return String(text || "").replace(/[٠-٩]/g, d => map[d] || d);
}

/* ————————————————— المدد الزمنية ————————————————— */
const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, DAY = 24 * HOUR, WEEK = 7 * DAY, MONTH = 30 * DAY;

const UNIT_TABLE = {
	s: SEC, sec: SEC, secs: SEC, second: SEC, seconds: SEC, ثانيه: SEC, ثواني: SEC, ث: SEC,
	m: MIN, min: MIN, mins: MIN, minute: MIN, minutes: MIN, دقيقه: MIN, دقايق: MIN, دقائق: MIN, د: MIN,
	h: HOUR, hr: HOUR, hrs: HOUR, hour: HOUR, hours: HOUR, ساعه: HOUR, ساعات: HOUR, س: HOUR,
	d: DAY, day: DAY, days: DAY, يوم: DAY, ايام: DAY, ي: DAY,
	w: WEEK, wk: WEEK, week: WEEK, weeks: WEEK, اسبوع: WEEK, اسابيع: WEEK,
	mo: MONTH, mon: MONTH, month: MONTH, months: MONTH, شهر: MONTH, اشهر: MONTH
};
const PERMANENT_WORDS = ["perm", "permanent", "forever", "دائم", "للابد", "ابدي", "نهائي"];

/** يرجع: عدد المللي ثانية، أو 0 = دائم، أو null = ليست مدة */
function parseDuration(token) {
	const t = norm(toLatinDigits(token));
	if (!t) return null;
	if (PERMANENT_WORDS.includes(t)) return 0;
	const m = t.match(/^(\d+(?:\.\d+)?)([a-z\u0600-\u06FF]+)$/);
	if (!m) return null;
	const unit = UNIT_TABLE[m[2]];
	if (!unit) return null;
	const ms = Math.round(parseFloat(m[1]) * unit);
	if (!isFinite(ms) || ms <= 0) return null;
	return ms;
}

const UNIT_FORMS = [
	[MONTH, ["شهر", "شهران", "أشهر", "شهرًا"]],
	[WEEK, ["أسبوع", "أسبوعان", "أسابيع", "أسبوعًا"]],
	[DAY, ["يوم", "يومان", "أيام", "يومًا"]],
	[HOUR, ["ساعة", "ساعتان", "ساعات", "ساعة"]],
	[MIN, ["دقيقة", "دقيقتان", "دقائق", "دقيقة"]],
	[SEC, ["ثانية", "ثانيتان", "ثوانٍ", "ثانية"]]
];

function unitText(n, forms) {
	if (n === 1) return forms[0];
	if (n === 2) return forms[1];
	if (n >= 3 && n <= 10) return `${n} ${forms[2]}`;
	return `${n} ${forms[3]}`;
}

/** يعرض أكبر وحدتين غير صفريتين */
function fmtDuration(ms) {
	ms = Math.max(0, Math.round(ms));
	if (ms < SEC) return "أقل من ثانية";
	const parts = [];
	let left = ms;
	for (const [size, forms] of UNIT_FORMS) {
		const n = Math.floor(left / size);
		if (n > 0) {
			parts.push(unitText(n, forms));
			left -= n * size;
		}
		if (parts.length === 2) break;
	}
	return parts.join(" و ");
}

/* ————————————————— الصلاحيات والأسماء ————————————————— */
function isBotAdmin(id) {
	const list = (global.GoatBot && global.GoatBot.config && global.GoatBot.config.adminBot) || [];
	return list.map(String).includes(String(id));
}

async function getName(usersData, uid) {
	try {
		if (usersData && typeof usersData.getName === "function") {
			const n = await usersData.getName(uid);
			if (n) return String(n);
		}
	}
	catch (e) { /* تجاهل */ }
	try {
		const u = await usersData.get(uid);
		if (u && u.name) return String(u.name);
	}
	catch (e) { /* تجاهل */ }
	return "مستخدم";
}

/* ————————————————— تحليل الرسالة ————————————————— */
/**
 * الوسائط الخام كما كتبها المستخدم (بدون تحويل 1m إلى مليون الذي يفعله البوت)
 * وتحذف نصوص الإشارات @ حتى لا تختلط بالسبب.
 */
function rawArgs(event) {
	let body = String(event.body || "").trim();
	if (event.mentions && typeof event.mentions === "object") {
		for (const v of Object.values(event.mentions)) {
			if (typeof v === "string" && v) body = body.split(v).join(" ");
		}
	}
	const parts = body.split(/\s+/).filter(Boolean);
	parts.shift();
	return parts;
}

/** الهدف: الرد على رسالة، أو إشارة @ */
function getTarget(event) {
	if (event.messageReply && event.messageReply.senderID) return String(event.messageReply.senderID);
	const mentions = event.mentions ? Object.keys(event.mentions) : [];
	if (mentions.length) return String(mentions[0]);
	return null;
}

/* ————————————————— تخزين JSON بسيط ————————————————— */
function makeStore(fileName, defaults) {
	const dir = path.join(process.cwd(), "database", "data");
	const file = path.join(dir, fileName);
	let data;
	try {
		data = JSON.parse(fs.readFileSync(file, "utf8"));
	}
	catch (e) {
		data = null;
	}
	if (!data || typeof data !== "object") data = JSON.parse(JSON.stringify(defaults));
	for (const k of Object.keys(defaults)) if (data[k] === undefined) data[k] = JSON.parse(JSON.stringify(defaults[k]));

	return {
		data,
		save() {
			try {
				fs.mkdirSync(dir, { recursive: true });
				const tmp = file + ".tmp";
				fs.writeFileSync(tmp, JSON.stringify(data));
				fs.renameSync(tmp, file);
			}
			catch (e) {
				console.log(`[store] تعذّر حفظ ${fileName}:`, e.message);
			}
		}
	};
}

/* ————————————————— الصور (canvas) ————————————————— */
const FONT = '"Noto Sans Arabic","Noto Sans","DejaVu Sans",Arial,sans-serif';

function roundRect(ctx, x, y, w, h, r) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + w - r, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + r);
	ctx.lineTo(x + w, y + h - r);
	ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	ctx.lineTo(x + r, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - r);
	ctx.lineTo(x, y + r);
	ctx.quadraticCurveTo(x, y, x + r, y);
	ctx.closePath();
}

/** يضمن اتجاه اليمين لليسار للنصوص العربية التي تبدأ برقم (للرسم داخل الصور فقط) */
function rtl(text) {
	const t = String(text || "");
	return /[\u0600-\u06FF]/.test(t) ? "\u200F" + t : t;
}

/** يقصّ النص ليناسب العرض */
function fit(ctx, text, maxW) {
	let t = String(text || "");
	if (ctx.measureText(t).width <= maxW) return t;
	while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
	return t + "…";
}

async function sendImage(message, buffer, body) {
	const file = path.join(os.tmpdir(), `acard_${Date.now()}_${Math.floor(Math.random() * 100000)}.png`);
	fs.writeFileSync(file, buffer);
	try {
		return await message.reply({ body: body || "", attachment: fs.createReadStream(file) });
	}
	finally {
		setTimeout(() => { try { fs.unlinkSync(file); } catch (e) { /* تجاهل */ } }, 60000);
	}
}

/**
 * يرسل رسالة ويرجع معلوماتها ({messageID}) سواء أرجعها البوت بوعد (Promise) أو بدالة رد (callback).
 * لازم لتسجيل الردود المتسلسلة (onReply).
 */
function replyInfo(message, form) {
	return new Promise((resolve) => {
		let done = false;
		const finish = (info) => { if (!done) { done = true; resolve(info || null); } };
		try {
			const p = message.reply(form, (err, info) => finish(err ? null : info));
			if (p && typeof p.then === "function") p.then(info => { if (info && info.messageID) finish(info); }).catch(() => finish(null));
		}
		catch (e) { finish(null); }
		setTimeout(() => finish(null), 30000);
	});
}

/** نفس الفكرة لإرسال صورة */
async function sendImageInfo(message, buffer, body) {
	const file = path.join(os.tmpdir(), `acard_${Date.now()}_${Math.floor(Math.random() * 100000)}.png`);
	fs.writeFileSync(file, buffer);
	try {
		return await replyInfo(message, { body: body || "", attachment: fs.createReadStream(file) });
	}
	finally {
		setTimeout(() => { try { fs.unlinkSync(file); } catch (e) { /* تجاهل */ } }, 60000);
	}
}

/** أقرب اسم من قائمة (لتصحيح الأخطاء الإملائية) */
function closest(word, list) {
	const a = String(word || "").toLowerCase();
	if (!a) return null;
	let best = null, bestScore = 99;
	for (const item of list) {
		const b = String(item).toLowerCase();
		const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
		for (let j = 1; j <= b.length; j++) dp[0][j] = j;
		for (let i = 1; i <= a.length; i++) {
			for (let j = 1; j <= b.length; j++) {
				dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			}
		}
		const d = dp[a.length][b.length];
		if (d < bestScore) { bestScore = d; best = item; }
	}
	return bestScore <= Math.max(2, Math.floor(a.length / 3)) ? best : null;
}

module.exports = {
	bold, head, LINE, norm, toLatinDigits,
	parseDuration, fmtDuration, SEC, MIN, HOUR, DAY, WEEK, MONTH,
	isBotAdmin, getName, rawArgs, getTarget, makeStore,
	FONT, roundRect, fit, rtl, sendImage, sendImageInfo, replyInfo, closest
};
