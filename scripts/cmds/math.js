/**
 * /hunter — لعبة الصياد: اكتب الكلمة قبل انتهاء الوقت
 * مسار الملف: scripts/cmds/math.js
 * جائزة صغيرة + انتظار 30 دقيقة بين كل جولتين (لا يمكن تحويلها إلى مطبعة نقود).
 */

const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");

module.exports.config = {
	name: "hunter",
	aliases: ["sayd", "صياد", "صيد"],
	version: "3.0",
	author: "Acard",
	countDown: 5,
	role: 0,
	category: "economy",
	shortDescription: "لعبة الصياد: اكتب الكلمة بسرعة واربح جائزة صغيرة",
	guide: { ar: "{pn}\n   تظهر كلمة، اكتبها خلال 10 ثوانٍ بالرد على رسالة البوت" }
};

const COOLDOWN = 30 * 60 * 1000;
const WORDS = ["ثعلب", "نجمة", "قمر", "شمس", "بحر", "جبل", "وردة", "كتاب", "قلم", "باب", "نافذة", "حديقة", "مدرسة", "مستشفى", "سيارة", "طائرة", "قطار", "سفينة", "دراجة", "طريق", "أسد", "نمر", "فيل", "زرافة", "بطريق", "دلفين", "نسر", "صقر", "حمامة", "عصفور", "تفاح", "برتقال", "عنب", "موز", "فراولة", "مانجو", "بطيخ", "رمان", "ليمون", "خوخ", "أحمر", "أزرق", "أخضر", "أصفر", "بنفسجي", "ذهبي", "فضي", "أبيض", "أسود"];
const settled = new Set();

function rewardFor(balance) {
	if (balance < 10000) return { prize: 150, penalty: 50 };
	if (balance < 100000) return { prize: 120, penalty: 60 };
	if (balance < 1000000) return { prize: 90, penalty: 70 };
	return { prize: 60, penalty: 80 };
}

module.exports.onStart = async function ({ message, event, usersData }) {
	const { senderID } = event;

	const start = await eco.withWallet(usersData, senderID, async (w) => {
		const cd = w.cooldown("hunter", COOLDOWN);
		if (!cd.ok) return { wait: cd.left };
		const r = rewardFor(w.money);
		w.mark("hunter");
		return { ...r };
	});

	if (start.wait) {
		return message.reply(`${ui.head("🎯", "HUNTER", "الصياد")}\n⏳ يمكنك اللعب بعد ${eco.timeLeft(start.wait)}`);
	}

	const word = WORDS[Math.floor(Math.random() * WORDS.length)];
	const info = await ui.replyInfo(message,
		`${ui.head("🎯", "HUNTER", "الصياد")}\n` +
		`✍️ اكتب هذه الكلمة بالرد على هذه الرسالة:\n\n` +
		`        「 ${word} 」\n\n` +
		`⏱ لديك 10 ثوانٍ\n` +
		`💰 الجائزة: +${start.prize}$  ·  الخطأ: -${start.penalty}$`
	);
	if (!info || !info.messageID) return;

	global.GoatBot.onReply.set(info.messageID, {
		commandName: "hunter", messageID: info.messageID, author: String(senderID),
		word, prize: start.prize, penalty: start.penalty
	});

	setTimeout(async () => {
		if (settled.has(info.messageID) || !global.GoatBot.onReply.has(info.messageID)) return;
		settled.add(info.messageID);
		global.GoatBot.onReply.delete(info.messageID);
		const res = await eco.withWallet(usersData, senderID, async (w) => {
			const loss = Math.min(w.money, start.penalty);
			w.add(-loss);
			w.recordGame("hunter", false);
			return { loss, balance: w.money };
		});
		message.reply(`⏰ ${ui.bold("TIME UP")}\nانتهى الوقت! الكلمة كانت: ${word}\n💸 -${res.loss}$\n${eco.balanceLine(res.balance)}`);
	}, 10000);
};

module.exports.onReply = async function ({ message, event, usersData, Reply }) {
	const { senderID, body } = event;
	if (String(senderID) !== String(Reply.author)) return;
	if (settled.has(Reply.messageID)) return;
	settled.add(Reply.messageID);
	global.GoatBot.onReply.delete(Reply.messageID);

	const correct = String(body || "").trim() === Reply.word;
	const res = await eco.withWallet(usersData, senderID, async (w) => {
		if (correct) {
			w.add(Reply.prize);
			w.recordGame("hunter", true);
			return { delta: Reply.prize, balance: w.money };
		}
		const loss = Math.min(w.money, Reply.penalty);
		w.add(-loss);
		w.recordGame("hunter", false);
		return { delta: -loss, balance: w.money };
	});

	if (correct) {
		return message.reply(`🎉 ${ui.bold("NICE")}\nصياد ماهر! كتبتها صحيحة\n💰 +${res.delta}$\n${eco.balanceLine(res.balance)}`);
	}
	return message.reply(`❌ ${ui.bold("MISSED")}\nفاتك الهدف! الكلمة كانت: ${Reply.word}\n💸 ${res.delta}$\n${eco.balanceLine(res.balance)}`);
};
