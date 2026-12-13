/**
 * /slowmode (/sm) — التمهّل بين الأوامر: للمجموعة، لشخص محدد، وتلقائي ذكي
 * يتكامل أيضًا مع قائمة الحظر (المحظور يُتجاهل بصمت).
 * مسار الملف: scripts/cmds/slowmode.js
 *
 * ملاحظة: معالج الرسائل يستدعي checkCooldown قبل كل أمر (مباشرةً وبشكل متزامن).
 */
const ui = require("../../func/ui.js");
const blacklist = require("../../func/blacklist.js");
const ranks = require("../../func/ranks.js");

const store = ui.makeStore("slowmode.json", { threads: {} });

// ذاكرة مؤقتة (لا تُحفظ)
const lastCmd = new Map();    // "tid:uid" -> وقت آخر أمر مسموح
const lastNotice = new Map(); // "tid:uid" -> وقت آخر تنبيه
const tracker = new Map();    // "tid:uid" -> رسائل أخيرة لرصد الإزعاج
const flaggedAt = new Map();  // "tid:uid" -> آخر رصد
const alerts = new Map();     // tid -> مخالفات تنتظر الأدمن

const MAX_SECONDS = 3600;
const ON_WORDS = ["on", "enable", "1", "تشغيل", "فتح", "تفعيل", "شغل"].map(ui.norm);
const OFF_WORDS = ["off", "disable", "0", "ايقاف", "اطفاء", "قفل", "تعطيل", "وقف"].map(ui.norm);

function secText(n) {
	return ui.fmtDuration(Math.round(n) * 1000);
}

function countText(n) {
	if (n === 1) return "مخالفة واحدة";
	if (n === 2) return "مخالفتان";
	if (n <= 10) return `${n} مخالفات`;
	return `${n} مخالفة`;
}

function thread(tid) {
	const key = String(tid);
	if (!store.data.threads[key]) store.data.threads[key] = { on: false, seconds: 5, auto: false, users: {} };
	const t = store.data.threads[key];
	if (!t.users) t.users = {};
	return t;
}

function switchValue(word) {
	const w = ui.norm(word);
	if (ON_WORDS.includes(w)) return true;
	if (OFF_WORDS.includes(w)) return false;
	return null;
}

function parseSeconds(token) {
	const t = ui.toLatinDigits(token || "").trim();
	if (/^\d+$/.test(t)) return parseInt(t, 10);
	const ms = ui.parseDuration(t);
	return ms ? Math.round(ms / 1000) : null;
}

function cleanMaps(now) {
	for (const m of [lastCmd, lastNotice, flaggedAt]) {
		if (m.size > 5000) for (const [k, v] of m) if (now - v > 600000) m.delete(k);
	}
	if (tracker.size > 5000) tracker.clear();
}

/* ————————————————— الفحص قبل تنفيذ أي أمر (متزامن) ————————————————— */
function checkCooldown({ senderID, threadID, message }) {
	const uid = String(senderID);
	const tid = String(threadID);
	if (ui.isBotAdmin(uid) || ranks.isMod(uid)) return false;
	if (blacklist.get(uid)) return true; // محظور: تجاهل صامت

	const t = store.data.threads[tid];
	if (!t) return false;
	const now = Date.now();
	cleanMaps(now);

	let seconds = 0;
	const u = t.users[uid];
	if (u && u.on) {
		if (u.until && u.until <= now) { u.on = false; u.until = 0; store.save(); }
		else seconds = Math.max(seconds, u.seconds || t.seconds || 10);
	}
	if (t.on) seconds = Math.max(seconds, t.seconds || 5);
	if (!seconds) return false;

	const key = `${tid}:${uid}`;
	const last = lastCmd.get(key) || 0;
	const left = seconds * 1000 - (now - last);
	if (left > 0) {
		if (now - (lastNotice.get(key) || 0) > 4000) {
			lastNotice.set(key, now);
			try {
				Promise.resolve(message.reply(`⏳ تمهّل قليلًا، انتظر ${secText(Math.ceil(left / 1000))} قبل الأمر التالي.`)).catch(() => { });
			}
			catch (e) { /* تجاهل */ }
		}
		return true;
	}
	lastCmd.set(key, now);
	return false;
}

/* ————————————————— الرصد الذكي للإزعاج ————————————————— */
function detectSpam(tid, uid, body, prefix, now) {
	const key = `${tid}:${uid}`;
	const text = ui.norm(body).slice(0, 200);
	let arr = tracker.get(key) || [];
	arr = arr.filter(x => now - x.t <= 30000);
	arr.push({ t: now, text });
	tracker.set(key, arr);

	if (now - (flaggedAt.get(key) || 0) < 30000) return null;

	const isCmd = body.startsWith(prefix);
	const same = arr.filter(x => now - x.t <= 20000 && x.text === text).length;
	const recent = arr.filter(x => now - x.t <= 10000).length;

	if (same >= (isCmd ? 3 : 4)) return { type: "repeat", text: body.slice(0, 40), count: same };
	if (recent >= 8) return { type: "flood", count: recent };
	return null;
}

function pushAlert(tid, alert) {
	const list = alerts.get(tid) || [];
	list.push(alert);
	if (list.length > 15) list.shift();
	alerts.set(tid, list);
}

function describe(a) {
	if (a.type === "repeat") return `كرّر «${a.text}» ${a.count} مرات خلال 20 ثانية`;
	return `أرسل ${a.count} رسائل خلال 10 ثوانٍ`;
}

function statusText(t) {
	const penalized = Object.values(t.users).filter(u => u.on && (!u.until || u.until > Date.now())).length;
	return [
		`🐢 ${ui.bold("SLOWMODE")}`,
		"━━━━━━━━━━━━",
		`👥 المجموعة: ${t.on ? `مفعّل ✅ (${secText(t.seconds)})` : `متوقف ⛔ (المدة ${secText(t.seconds)})`}`,
		`🤖 الرصد الذكي: ${t.auto ? "مفعّل ✅" : "متوقف ⛔"}`,
		`👤 أشخاص مقيّدون: ${penalized}`
	].join("\n");
}

function usageText(prefix) {
	return [
		`🐢 ${ui.bold("SLOWMODE")}`,
		"━━━━━━━━━━━━",
		"👥 للمجموعة:",
		`${prefix}sm on  ·  ${prefix}sm off`,
		`${prefix}sm set 10s`,
		"━━━━━━━━━━━━",
		"👤 لشخص محدد (بالرد على رسالته):",
		`${prefix}sm on  ·  ${prefix}sm off`,
		`${prefix}sm set 30s`,
		"━━━━━━━━━━━━",
		"🤖 الرصد التلقائي:",
		`${prefix}sm auto on  ·  ${prefix}sm auto off`,
		"━━━━━━━━━━━━",
		`📋 ${prefix}sm list — المقيّدون   🧹 ${prefix}sm reset`,
		"⏳ الوحدات: s ثانية · m دقيقة · h ساعة"
	].join("\n");
}

module.exports = {
	config: {
		name: "slowmode",
		aliases: ["sm", "ms", "سلومود"],
		version: "3.0",
		author: "Acard",
		countDown: 2,
		role: { onStart: 0, onChat: 0 },
		category: "admin",
		shortDescription: { ar: "التمهّل بين الأوامر (عام / لشخص / تلقائي)", en: "Slowmode (group / user / auto)" },
		description: { ar: "التمهّل بين الأوامر (عام / لشخص / تلقائي)", en: "Slowmode (group / user / auto)" },
		guide: {
			ar: "{pn} on|off — تشغيل/إيقاف\n{pn} set 10s — تحديد المدة\n(بالرد على شخص = له وحده)\n{pn} auto on|off — الرصد الذكي",
			en: "{pn} on|off · {pn} set 10s · {pn} auto on|off"
		},
		guideAdmin: "الأدمن معفيّ دائمًا من التمهّل.\n{pn} list — المقيّدون · {pn} reset — إلغاء قيود شخص (بالرد) أو الكل"
	},

	checkCooldown,

	onStart: async function ({ message, event, usersData, prefix }) {
		if (!ranks.isMod(event.senderID)) {
			return message.reply(`⛔ ${ui.bold("SLOWMODE")}\nهذا الأمر للمشرفين والأونر فقط.\n💡 تريد رتبة مشرف؟ اطلبها من الأونر.`);
		}
		const tid = String(event.threadID);
		const t = thread(tid);
		const tokens = ui.rawArgs(event);
		const target = ui.getTarget(event);
		const a0 = ui.norm(tokens[0] || "");

		if (!a0) return message.reply(`${statusText(t)}\n━━━━━━━━━━━━\nللمساعدة: ${prefix}help sm`);

		// رصد تلقائي
		if (a0 === "auto" || a0 === "ذكي" || a0 === "تلقائي") {
			const v = switchValue(tokens[1]);
			if (v === null) return message.reply(`⚠️ اكتب on أو off بعد auto.\nمثال: ${prefix}sm auto on`);
			t.auto = v; store.save();
			return message.reply(v
				? `🤖 ${ui.bold("AUTO ON")}\nسأراقب التكرار والإزعاج، وأقيّد المزعج تلقائيًا وأخبرك بما حدث.`
				: `🤖 ${ui.bold("AUTO OFF")}\nتم إيقاف الرصد التلقائي.`);
		}

		// تشغيل / إيقاف
		const sw = switchValue(a0);
		if (sw !== null) {
			if (target) {
				if (ui.isBotAdmin(target)) return message.reply("ℹ️ الأدمن معفيّ من التمهّل دائمًا.");
				const name = await ui.getName(usersData, target);
				const u = t.users[target] || (t.users[target] = { on: false, seconds: 0, until: 0 });
				u.on = sw; u.until = 0;
				if (sw && !u.seconds) u.seconds = Math.max(t.seconds || 5, 10);
				store.save();
				return message.reply(sw
					? `🐢 ${ui.bold("USER SLOWMODE ON")}\n👤 ${name}\n⏳ ${secText(u.seconds)} بين كل أمرين`
					: `✅ ${ui.bold("USER SLOWMODE OFF")}\n👤 ${name}\nتم رفع التمهّل عنه.`);
			}
			t.on = sw; store.save();
			return message.reply(sw
				? `🐢 ${ui.bold("SLOWMODE ON")}\n👥 ${secText(t.seconds)} بين كل أمرين لجميع الأعضاء.\n(الأدمن معفيّ)`
				: `✅ ${ui.bold("SLOWMODE OFF")}\nتم إيقاف التمهّل في المجموعة.`);
		}

		// تحديد المدة
		if (a0 === "set" || a0 === "مده" || a0 === "ضبط") {
			if (!tokens[1]) return message.reply(`⚠️ اكتب المدة.\nأمثلة: ${prefix}sm set 10s  ·  ${prefix}sm set 2m`);
			const sec = parseSeconds(tokens[1]);
			if (sec === null) return message.reply(`⚠️ المدة «${tokens[1]}» غير مفهومة.\nاكتب رقمًا ثم وحدة: 10s (ثواني) · 2m (دقائق) · 1h (ساعة).`);
			if (sec < 1 || sec > MAX_SECONDS) return message.reply(`⚠️ المدة يجب أن تكون بين ثانية واحدة وساعة (3600 ثانية).`);
			if (target) {
				if (ui.isBotAdmin(target)) return message.reply("ℹ️ الأدمن معفيّ من التمهّل دائمًا.");
				const name = await ui.getName(usersData, target);
				const u = t.users[target] || (t.users[target] = { on: false, seconds: 0, until: 0 });
				u.seconds = sec; store.save();
				return message.reply(`🐢 ${ui.bold("USER SLOWMODE")}\n👤 ${name}\n⏳ المدة: ${ui.fmtDuration(sec * 1000)}${u.on ? "" : `\n(غير مفعّل بعد — فعّله بالرد: ${prefix}sm on)`}`);
			}
			t.seconds = sec; store.save();
			return message.reply(`🐢 ${ui.bold("SLOWMODE")}\n⏳ المدة: ${ui.fmtDuration(sec * 1000)}${t.on ? "" : `\n(غير مفعّل بعد — فعّله: ${prefix}sm on)`}`);
		}

		// القائمة
		if (a0 === "list" || a0 === "قائمه") {
			const now = Date.now();
			const rows = [];
			for (const [uid, u] of Object.entries(t.users)) {
				if (!u.on || (u.until && u.until <= now)) continue;
				const name = await ui.getName(usersData, uid);
				rows.push(`• ${name} — ${secText(u.seconds)}${u.until ? ` (متبقي ${ui.fmtDuration(u.until - now)})` : ""}${u.auto ? " 🤖" : ""}`);
			}
			return message.reply(rows.length ? `🐢 ${ui.bold("RESTRICTED")}\n━━━━━━━━━━━━\n${rows.join("\n")}` : "✅ لا أحد مقيّد حاليًا.");
		}

		// إلغاء القيود
		if (a0 === "reset" || a0 === "مسح") {
			if (target) {
				delete t.users[target]; store.save();
				return message.reply("✅ تم مسح قيود هذا الشخص وإنذاراته.");
			}
			t.users = {}; store.save();
			return message.reply("✅ تم مسح قيود جميع الأشخاص.");
		}

		// تصحيح ذكي للخطأ
		const guess = ui.closest(a0, ["on", "off", "set", "auto", "list", "reset"]);
		return message.reply(`⚠️ لم أفهم «${tokens[0]}».${guess ? `\nهل تقصد: ${prefix}sm ${guess} ؟` : ""}\n━━━━━━━━━━━━\n${usageText(prefix)}`);
	},

	// رصد الإزعاج + تسليم تقرير الأدمن
	onChat: async function ({ event, message, usersData, prefix }) {
		const body = String(event.body || "");
		if (!body) return;
		const uid = String(event.senderID || "");
		const tid = String(event.threadID || "");
		if (!uid || !tid) return;
		if (global.GoatBot && String(global.GoatBot.botID) === uid) return;

		// الأدمن أو المشرف يكتب → سلّمه التقرير المتراكم
		if (ui.isBotAdmin(uid) || ranks.isMod(uid)) {
			const list = alerts.get(tid);
			if (list && list.length) {
				alerts.delete(tid);
				const lines = list.map((a, i) => `${i + 1}) ${a.name} — ${describe(a)}\n   ↳ ${a.action}`);
				await message.reply(`📋 ${ui.bold("ADMIN REPORT")}\n━━━━━━━━━━━━\nأثناء غيابك رُصد ${countText(list.length)}:\n${lines.join("\n")}`);
			}
			return;
		}

		const t = store.data.threads[tid];
		if (!t || !t.auto) return;
		if (blacklist.get(uid)) return;

		const now = Date.now();
		const spam = detectSpam(tid, uid, body, prefix, now);
		if (!spam) return;

		const key = `${tid}:${uid}`;
		flaggedAt.set(key, now);
		tracker.delete(key);

		const u = t.users[uid] || (t.users[uid] = { on: false, seconds: 0, until: 0 });
		if (u.lastOffense && now - u.lastOffense > 24 * 3600 * 1000) { u.offenses = 0; u.warns = 0; }
		u.offenses = (u.offenses || 0) + 1;
		u.warns = (u.warns || 0) + 1;
		u.lastOffense = now;
		u.seconds = Math.min(15 * Math.pow(2, u.offenses - 1), 120);
		const minutes = Math.min(10 * u.offenses, 60);
		u.until = now + minutes * 60000;
		u.on = true;
		u.auto = true;
		store.save();

		const name = await ui.getName(usersData, uid);
		let action = `تمهّل ${secText(u.seconds)} لمدة ${ui.fmtDuration(minutes * 60000)} (إنذار ${u.warns}/3)`;
		if (u.warns >= 3) action += `\n   ⚠️ وصل 3 إنذارات — فكّر في حظره: ${prefix}bl add`;
		pushAlert(tid, { ...spam, name, action });

		await message.reply(`⚠️ ${ui.bold("SPAM ALERT")}\n👤 ${name}\nتم رصد ${spam.type === "repeat" ? "تكرار الرسائل" : "إرسال سريع جدًا"}.\n⏳ تمهّل ${secText(u.seconds)} لمدة ${ui.fmtDuration(minutes * 60000)}\n📌 إنذار ${u.warns}/3`);
	}
};
