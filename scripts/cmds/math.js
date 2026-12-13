/**
 * /hunter — لعبة الصياد (اكتب الكلمة قبل انتهاء الوقت)
 * مسار الملف: scripts/cmds/math.js
 * الدفع نسبة متغيرة حسب الرصيد، وكل الحركات تمرّ من الاقتصاد (بونص الرتبة + قفل).
 */
const eco = require("../../func/economy.js");

const WIN_PCT = 0.06;   // ربح 6% من الرصيد
const LOSE_PCT = 0.04;  // خسارة 4% من الرصيد
const MIN_STAKE = 200;
const TIMEOUT_MS = 10000;

module.exports = {
	config: {
		name: "hunter",
		aliases: ["sayd", "صياد", "صيد"],
		version: "3.0",
		author: "Acard",
		role: 0,
		category: "economy",
		shortDescription: "🎯 لعبة الصياد — اكتب الكلمة قبل انتهاء الوقت (ربح 6% / خسارة 4%)",
		countDown: 5
	},

	langs: {
		ar: {
			noBalance: "❌ | رصيدك غير كافٍ!\n💳 | رصيدك الحالي: %1$\n📌 | تحتاج %2$ على الأقل للصيد",
			gameStart: "🎯 | لــعــبــة الــصــيــاد\n━━━━━━━━━━━━━━━━━\n✍️ | اكتب هذه الكلمة بسرعة:\n\n           🎯 %1\n\n━━━━━━━━━━━━━━━━━\n⏱ | لديك 10 ثوانٍ فقط!\n💰 | الجائزة: +%2$\n❌ | الخطأ: -%3$",
			win: "🎉 | صــيــاد مــاهــر!\n━━━━━━━━━━━━━━━━━\n✅ | أحسنت! كتبتها بشكل صحيح\n💰 | ربحت: +%1$\n💳 | رصيدك: %2$",
			lose: "❌ | فــاتــك الــهــدف!\n━━━━━━━━━━━━━━━━━\n💸 | الكلمة كانت: %1\n💸 | خسرت: -%2$\n💳 | رصيدك: %3$",
			timeout: "⏰ | انــتــهى الــوقــت!\n━━━━━━━━━━━━━━━━━\n💸 | الكلمة كانت: %1\n💸 | خسرت: -%2$\n💳 | رصيدك: %3$"
		}
	},

	onStart: async function ({ message, event, usersData, getLang }) {
		const { senderID } = event;
		const balance = await eco.withWallet(usersData, senderID, async (w) => w.money);

		if (balance < MIN_STAKE) return message.reply(getLang("noBalance", eco.fmt(balance), eco.fmt(MIN_STAKE)));

		const bonus = Math.max(100, Math.floor(balance * WIN_PCT));
		const penalty = Math.max(50, Math.floor(balance * LOSE_PCT));

		const words = ["ثعلب", "نجمة", "قمر", "شمس", "بحر", "جبل", "وردة", "كتاب", "قلم", "باب", "نافذة", "حديقة", "مدرسة", "مستشفى", "سيارة", "طائرة", "قطار", "سفينة", "دراجة", "طريق", "أسد", "نمر", "فيل", "زرافة", "بطريق", "دلفين", "نسر", "صقر", "حمامة", "عصفور", "تفاح", "برتقال", "عنب", "موز", "فراولة", "مانجو", "بطيخ", "رمان", "ليمون", "خوخ", "أحمر", "أزرق", "أخضر", "أصفر", "بنفسجي", "ذهبي", "فضي", "أبيض", "أسود"];
		const targetWord = eco.pick(words);
		const gameMsg = await message.reply(getLang("gameStart", targetWord, eco.fmt(bonus), eco.fmt(penalty)));

		global.GoatBot.onReply.set(gameMsg.messageID, {
			commandName: "hunter", messageID: gameMsg.messageID,
			targetWord, author: senderID, bonus, penalty
		});

		setTimeout(async () => {
			if (!global.GoatBot.onReply.has(gameMsg.messageID)) return;
			global.GoatBot.onReply.delete(gameMsg.messageID);
			const after = await eco.withWallet(usersData, senderID, async (w) => {
				w.add(-penalty);
				w.recordGame("hunter", false);
				return w.money;
			});
			message.reply(getLang("timeout", targetWord, eco.fmt(penalty), eco.fmt(after)));
		}, TIMEOUT_MS);
	},

	onReply: async function ({ message, event, usersData, Reply, getLang }) {
		const { senderID, body } = event;
		const { targetWord, author, bonus, penalty } = Reply;
		if (senderID !== author) return;
		global.GoatBot.onReply.delete(Reply.messageID);

		if (body.trim() === targetWord) {
			const after = await eco.withWallet(usersData, senderID, async (w) => {
				w.add(bonus);
				w.recordGame("hunter", true);
				w.best("biggestWin", bonus);
				return w.money;
			});
			return message.reply(getLang("win", eco.fmt(bonus), eco.fmt(after)));
		}

		const after = await eco.withWallet(usersData, senderID, async (w) => {
			w.add(-penalty);
			w.recordGame("hunter", false);
			return w.money;
		});
		return message.reply(getLang("lose", targetWord, eco.fmt(penalty), eco.fmt(after)));
	}
};
