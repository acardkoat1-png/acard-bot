/**
 * مكافأة إضافة الأعضاء — كل عضو يُضيفه اللاعب للمجموعة = 10 نجوم 🌟
 * مسار الملف: scripts/events/acardMemberReward.js
 */
const stars = require("../../func/stars.js");

module.exports = {
	config: {
		name: "acardMemberReward",
		version: "1.0",
		author: "Acard",
		category: "events"
	},

	onStart: async ({ api, event, usersData, message }) => {
		if (event.logMessageType !== "log:subscribe") return;

		const botID = String(api.getCurrentUserID());
		const author = event.author ? String(event.author) : null;
		const added = (event.logMessageData && event.logMessageData.addedParticipants) || [];

		// لا مكافأة عند إضافة البوت نفسه أو عندما يُضيف البوت أحدًا
		if (!author || author === botID) return;
		const humans = added.filter(p => String(p.userFbId) !== botID);
		if (!humans.length) return;

		// سقف يومي: 5 أعضاء مكافَأين فقط في اليوم (يمنع إضافة وإخراج الحسابات لتكرار المكافأة)
		const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
		const authorUser = await usersData.get(author);
		const adData = (authorUser && authorUser.data) || {};
		const doneToday = adData.inviteDay === today ? Number(adData.inviteToday) || 0 : 0;
		const rewardable = Math.max(0, Math.min(humans.length, 5 - doneToday));
		const reward = rewardable * stars.MEMBER_ADD_STARS;
		const total = reward > 0 ? await stars.addStars(usersData, author, reward) : (Number(adData.stars) || 0);
		const authorName = (await usersData.getName(author)) || "عضو";

		// تسجيل عدد الأعضاء المُضافين (تُستخدم في لوحة /tops)
		const user = await usersData.get(author);
		const data = { ...((user && user.data) || {}) };
		data.invites = (data.invites || 0) + humans.length;
		data.inviteDay = today;
		data.inviteToday = doneToday + rewardable;
		await usersData.set(author, { ...user, data });

		await message.send(
			`🌟 | مكافأة إضافة أعضاء!\n━━━━━━━━━━━━\n` +
			`👤 | ${authorName} أضاف ${humans.length} عضو للمجموعة\n` +
			(reward > 0 ? `➕ | +${reward} نجمة (${stars.MEMBER_ADD_STARS} عن كل عضو)\n` : `🔒 | بلغت الحد اليومي للمكافآت (5 أعضاء)\n`) +
			`👥 | إجمالي من أضافهم: ${data.invites}\n` +
			`⭐ | رصيده الآن: ${total} 🌟`
		);
	}
};
