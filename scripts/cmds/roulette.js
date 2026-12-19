/**
 * /roulette — الروليت الروسي
 * مسار الملف: scripts/cmds/roulette.js
 * ست طلقات متساوية الاحتمال، مردود متوقع ≈ 93% (لا يمكن ربح المال بلا نهاية).
 * يلعب الشخص برصيده فقط، ولا يمكن إشراك شخص آخر.
 */

const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");

module.exports.config = {
	name: "roulette",
	aliases: ["روليت", "rl"],
	version: "6.0",
	author: "Acard",
	countDown: 8,
	role: 0,
	category: "economy",
	shortDescription: "الروليت الروسي: ست طلقات ومردود عادل 93%",
	guide: { ar: "{pn} <المبلغ>\n   مثال: {pn} 500\n   {pn} all — تراهن بأقصى مبلغ مسموح" }
};

// ست طلقات متساوية: مجموع المضاعفات 5.6 ÷ 6 = 93.3%
const CHAMBERS = [
	{ m: 0, emoji: "💀", text: "BANG! أُصبت… خسرت رهانك" },
	{ m: 0, emoji: "💥", text: "الطلقة أصابت الكتف… خسرت رهانك" },
	{ m: 0.6, emoji: "🩹", text: "نجوت بجرح خفيف… استعدت 60% من رهانك" },
	{ m: 1, emoji: "😮‍💨", text: "طلقة فارغة… تعادل واسترجعت رهانك" },
	{ m: 1.5, emoji: "🥈", text: "طلقة فضية! ربحت x1.5" },
	{ m: 2.5, emoji: "🥇", text: "طلقة ذهبية! ربحت x2.5" }
];

module.exports.onStart = async function ({ api, event, args, usersData }) {
	const { senderID, threadID, messageID } = event;
	const parsed = eco.parseAmount(args[0]);

	if (parsed === null) {
		return api.sendMessage(
			`${ui.head("🔫", "ROULETTE", "الروليت الروسي")}\n` +
			`📌 الاستخدام: roulette <المبلغ>\n` +
			`💡 الحد الأدنى ${eco.MIN_BET}$ — أقصى رهان 20% من رصيدك\n` +
			`🎲 ست طلقات: خسارتان · جرح · فارغة · فضية · ذهبية\n` +
			`🎯 مثال: roulette 500`,
			threadID, messageID
		);
	}

	const result = await eco.withWallet(usersData, senderID, async (w) => {
		const maxBet = Math.max(eco.MIN_BET, Math.floor(w.money * 0.2));
		const bet = parsed === "all" ? maxBet : parsed;

		if (bet < eco.MIN_BET) return { error: `الحد الأدنى للرهان هو ${eco.MIN_BET}$` };
		if (bet > maxBet) return { error: `أقصى رهان مسموح: ${eco.fmt(maxBet)}$ (20% من رصيدك)` };
		if (w.money < bet) return { error: "رصيدك غير كافٍ لهذا الرهان" };

		const chamber = CHAMBERS[eco.rint(0, CHAMBERS.length - 1)];
		const payout = Math.floor(bet * chamber.m);
		const net = payout - bet;

		w.add(net);
		w.recordGame("roulette", net > 0);
		if (net > 0) w.best("biggestWin", net);

		return { bet, chamber, net, balance: w.money };
	});

	if (result.error) return api.sendMessage(`❌ ${result.error}`, threadID, messageID);

	const { bet, chamber, net, balance } = result;
	const netText = net >= 0 ? `+${eco.fmt(net)}$` : `-${eco.fmt(Math.abs(net))}$`;

	await api.sendMessage(`${ui.head("🔫", "ROULETTE", "الروليت الروسي")}\n🌀 تُدار الأسطوانة…`, threadID, messageID);
	setTimeout(() => {
		api.sendMessage(
			`${chamber.emoji} ${chamber.text}\n` +
			`💰 ${netText} (راهنت ${eco.fmt(bet)}$)\n` +
			eco.balanceLine(balance),
			threadID
		);
	}, 2500);
};
