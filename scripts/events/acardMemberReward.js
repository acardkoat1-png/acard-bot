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

		const reward = humans.length * stars.MEMBER_ADD_STARS;
		const total = await stars.addStars(usersData, author, reward);
		const authorName = (await usersData.getName(author)) || "عضو";

		// تسجيل عدد الأعضاء المُضافين (تُستخدم في لوحة /tops)
		const user = await usersData.get(author);
		const data = { ...((user && user.data) || {}) };
		data.invites = (data.invites || 0) + humans.length;
		await usersData.set(author, { ...user, data });

		await message.send(
			`🌟 | مكافأة إضافة أعضاء!\n━━━━━━━━━━━━\n` +
			`👤 | ${authorName} أضاف ${humans.length} عضو للمجموعة\n` +
			`➕ | +${reward} نجمة (${stars.MEMBER_ADD_STARS} عن كل عضو)\n` +
			`👥 | إجمالي من أضافهم: ${data.invites}\n` +
			`⭐ | رصيده الآن: ${total} 🌟`
		);
	}
};
