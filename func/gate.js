/**
 * حارس البوت — يعمل في مجموعة casino والغرف فقط + قبول الصداقة تلقائيًا
 * مسار الملف: func/gate.js
 * يُستدعى من bot/handler/handlerAction.js قبل أي معالجة.
 */
"use strict";

const rooms = require("./rooms.js");
const ui = require("./ui.js");

/** هل يُسمح بمعالجة هذا الحدث؟ */
function allow(event) {
	const tid = event && event.threadID;
	if (!tid) return true; // أحداث بلا محادثة (حضور…)
	const uid = String(event.senderID || event.userID || event.author || "");
	const isAdmin = ui.isBotAdmin(uid);

	if (rooms.isAllowedThread(tid)) return true;

	// أمر /verify من الأدمن يمرّ في أي مجموعة (الخيار الأخير لتوثيق مجموعة جديدة)
	if ((event.type === "message" || event.type === "message_reply") && isAdmin) {
		const prefix = (global.GoatBot && global.GoatBot.config && global.GoatBot.config.prefix) || "/";
		const body = String(event.body || "").trim().toLowerCase();
		if (body === `${prefix}verify` || body.startsWith(`${prefix}verify `)) return true;
	}

	// الأدمن في الخاص (صيانة)
	if (isAdmin && event.isGroup === false) return true;
	return false;
}

/* ————————————————— قبول الصداقة ————————————————— */
const acceptedAt = [];

function onFriendRequest(api, event) {
	try {
		const uid = String(event.actorFbId || "");
		if (!uid) return;
		const now = Date.now();
		while (acceptedAt.length && now - acceptedAt[0] > 3600 * 1000) acceptedAt.shift();
		if (acceptedAt.length >= 20) { console.log("[gate] تجاوز حد قبول الصداقة بالساعة، سيُرفض الانتظار"); return; }
		acceptedAt.push(now);

		// تأخير عشوائي 5–20 ثانية ليبدو الأمر طبيعيًا
		const delay = 5000 + Math.floor(Math.random() * 15000);
		setTimeout(() => {
			try {
				api.handleFriendRequest(uid, true, (err) => {
					if (err) console.log("[gate] تعذّر قبول الصداقة:", err.error || err.message || err);
					else console.log(`[gate] ✅ قُبل طلب الصداقة من ${uid}`);
				});
			}
			catch (e) { console.log("[gate] خطأ قبول الصداقة:", e.message); }
		}, delay);
	}
	catch (e) { /* تجاهل */ }
}

module.exports = { allow, onFriendRequest };
