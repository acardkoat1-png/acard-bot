/**
 * /christmas — حدث كريسماس الموسمي
 * مسار الملف: scripts/cmds/christmas.js
 * يتفعّل تلقائياً في ديسمبر (أو يدوياً من الأدمن)، ويمنح الأعضاء هدية عيد
 * كل ٦ ساعات: مال + نجوم، وأحياناً درع مجاني. كل الحركات تمرّ من الاقتصاد.
 */
const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");
const stars = require("../../func/stars.js");

const store = ui.makeStore("christmas.json", { override: null });

const CLAIM_CD = 6 * 60 * 60 * 1000;    // هدية كل ٦ ساعات
const MONEY_MIN_PCT = 0.03;             // ٣٪ من الرصيد
const MONEY_MAX_PCT = 0.08;             // حتى ٨٪
const MONEY_FLOOR = 500;
const SHIELD_CHANCE = 0.20;             // فرصة درع مجاني
const SHIELD_MS = 10 * ui.MIN;

function isActive() {
	if (store.data.override === true) return true;
	if (store.data.override === false) return false;
	return new Date().getMonth() === 11; // 11 = ديسمبر
}

module.exports = {
	config: {
		name: "christmas",
		aliases: ["كريسماس", "نويل", "عيد", "هديه"],
		version: "1.0",
		author: "Acard",
		countDown: 5,
		role: 0,
		category: "event",
		shortDescription: { ar: "🎄 حدث كريسماس — هدية عيد كل ٦ ساعات" },
		guide: {
			ar: "{pn} — استلام هدية العيد\n{pn} on|off|auto — تشغيل/إيقاف الحدث (للأدمن)"
		}
	},

	onStart: async function ({ message, event, args, usersData, role }) {
		const { senderID } = event;
		const action = ui.norm(ui.toLatinDigits(args[0] || ""));

		// ————— إعدادات الأدمن —————
		if (["on", "off", "auto", "تشغيل", "ايقاف", "إيقاف", "تلقائي"].includes(action)) {
			if (Number(role) < 2) return message.reply("⛔ | هذا الإعداد للأدمن فقط.");
			if (["on", "تشغيل"].includes(action)) { store.data.override = true; store.save(); return message.reply("🎄 | تم تشغيل حدث كريسماس يدوياً."); }
			if (["off", "ايقاف", "إيقاف"].includes(action)) { store.data.override = false; store.save(); return message.reply("🔕 | تم إيقاف حدث كريسماس."); }
			store.data.override = null; store.save();
			return message.reply("🔄 | عاد الحدث للتشغيل التلقائي (نوفمبر–ديسمبر).");
		}

		if (!isActive()) {
			return message.reply(
				"🎄 | حدث كريسماس\n━━━━━━━━━━━━━━━━━━━\n" +
				"⏳ | الحدث غير مفعّل حالياً\n💡 | يتفعّل تلقائياً في ديسمبر — أو يُشغّله الأدمن بأمر christmas on"
			);
		}

		const result = await eco.withWallet(usersData, senderID, async w => {
			const last = eco.num(w.get("christmasClaim", 0), 0);
			const now = Date.now();
			const gap = now - last;
			if (last > 0 && gap < CLAIM_CD) return { wait: CLAIM_CD - gap, balance: w.money };

			const pct = MONEY_MIN_PCT + Math.random() * (MONEY_MAX_PCT - MONEY_MIN_PCT);
			const money = Math.max(MONEY_FLOOR, Math.floor(w.money * pct));
			const starGift = eco.rint(1, 3);
			const shield = Math.random() < SHIELD_CHANCE ? SHIELD_MS : 0;

			w.add(money);
			if (shield) w.set("shieldUntil", Math.max(eco.num(w.get("shieldUntil", 0), 0), now) + shield);
			w.set("christmasClaim", now);
			w.stat("christmasGifts", 1);

			return { money, pct, starGift, shield, balance: w.money };
		});

		if (result.wait) {
			return message.reply(
				"🎄 | أخذت هدية العيد بالفعل!\n━━━━━━━━━━━━━━━━━━━\n" +
				`⏰ | الهدية القادمة بعد: ${ui.fmtDuration(result.wait)}\n` +
				eco.balanceLine(result.balance)
			);
		}

		const starTotal = await stars.addStars(usersData, senderID, result.starGift);

		const lines = [
			"🎅 | هدية عيد سعيد!",
			"━━━━━━━━━━━━━━━━━━━",
			`💵 | مال: +${eco.fmt(result.money)}$  (${Math.round(result.pct * 100)}%)`,
			`⭐ | نجوم: +${result.starGift} 🌟  (المجموع: ${starTotal})`
		];
		if (result.shield) lines.push(`🛡️ | ومفاجأة: درع مجاني لمدة ${ui.fmtDuration(SHIELD_MS)}!`);
		lines.push("━━━━━━━━━━━━━━━━━━━");
		lines.push(`💳 | رصيدك: ${eco.fmt(result.balance)}$`);
		lines.push("🎁 | عُد بعد ٦ ساعات لهدية جديدة!");

		return message.reply(lines.join("\n"));
	}
};
