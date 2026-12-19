/**
 * نظام النجوم — Acard Stars
 * ---------------------------------------------------------------
 * النجمة 🌟 عملة نادرة تُولَّد من المراسلة فقط:
 *   • كل 10 رسائل = نجمة واحدة للعضو العادي
 *   • المشرف والأونر يحصلان على 5 نجوم لكل 10 رسائل (بونص الرتبة)
 *   • كل عضو يُضيفه اللاعب للمجموعة = 10 نجوم
 *
 * مسار الملف: func/stars.js
 * من الأوامر: require("../../func/stars.js")
 */
"use strict";

const eco = require("./economy.js");

const MSG_PER_STAR = 10;         // عدد الرسائل المطلوبة لكل نجمة
const STAR_RATE = 40;            // سعر تحويل النجمة إلى مال (1🌟 = 40$) — كان 5000$ فيطبع المال من المراسلة
const DAILY_CONVERT_LIMIT = 25;  // أقصى نجوم يمكن تحويلها إلى مال في اليوم
const DAILY_EARN_CAP = { member: 60, mod: 200, owner: 200 }; // أقصى نجوم من المراسلة في اليوم
const MEMBER_ADD_STARS = 10;     // نجوم مقابل كل عضو يُضاف للمجموعة
const ROLE_PER_BLOCK = { member: 1, mod: 5, owner: 5 }; // نجوم لكل 10 رسائل حسب الرتبة

// حماية من السبام (لا تُحفظ): لا تُحتسب رسالة إن سبقتها رسالة محتسبة بأقل من 6 ثوانٍ
const lastTick = new Map();

function getStars(user) {
	return eco.num(user && user.data && user.data.stars, 0);
}

/** يضيف نجومًا داخل قفل آمن ويعيد الرصيد الجديد */
async function addStars(usersData, userID, amount) {
	const id = String(userID);
	return eco.withLock("stars:" + id, async () => {
		const u = await usersData.get(id);
		const data = u && u.data && typeof u.data === "object" ? { ...u.data } : {};
		data.stars = Math.max(0, eco.num(data.stars, 0) + Math.floor(eco.num(amount, 0)));
		await usersData.set(id, { ...(u || { userID: id }), data });
		return data.stars;
	});
}

/**
 * يحتسب رسالة جديدة ويحدّث عدّاد النجوم.
 * يعيد: { awarded, stars, progress, need } أو null إذا احتُجبت (سبام).
 */
async function tick(usersData, userID, rank) {
	const id = String(userID);
	const now = Date.now();
	if (now - (lastTick.get(id) || 0) < 6000) return null;
	lastTick.set(id, now);

	return eco.withLock("stars:" + id, async () => {
		const u = await usersData.get(id);
		const data = u && u.data && typeof u.data === "object" ? { ...u.data } : {};
		let count = eco.num(data.starMsg, 0) + 1;
		let awarded = 0;
		const perBlock = ROLE_PER_BLOCK[rank] ?? ROLE_PER_BLOCK.member;

		const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
		if (data.starDay !== today) { data.starDay = today; data.starToday = 0; }
		const cap = DAILY_EARN_CAP[rank] ?? DAILY_EARN_CAP.member;

		if (count >= MSG_PER_STAR) {
			const blocks = Math.floor(count / MSG_PER_STAR);
			count = count % MSG_PER_STAR;
			awarded = Math.max(0, Math.min(blocks * perBlock, cap - eco.num(data.starToday, 0)));
			data.stars = eco.num(data.stars, 0) + awarded;
			data.starToday = eco.num(data.starToday, 0) + awarded;
		}
		data.starMsg = count;
		await usersData.set(id, { ...(u || { userID: id }), data });
		return { awarded, stars: eco.num(data.stars, 0), progress: count, need: MSG_PER_STAR };
	});
}

module.exports = {
	MSG_PER_STAR,
	STAR_RATE,
	DAILY_CONVERT_LIMIT,
	DAILY_EARN_CAP,
	MEMBER_ADD_STARS,
	ROLE_PER_BLOCK,
	getStars,
	addStars,
	tick
};
