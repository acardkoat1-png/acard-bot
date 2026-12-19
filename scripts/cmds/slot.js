/**
 * /slot — السلوتس (3 بكرات)
 * مسار الملف: scripts/cmds/slot.js
 * مردود اللعبة المتوقع ≈ 93% (لا يمكن ربح المال بلا نهاية) — المحفظة آمنة ضد الضغط المتزامن.
 */

const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");

module.exports.config = {
	name: "slot",
	aliases: ["سلوت", "سلوتس"],
	version: "5.0",
	author: "Acard",
	countDown: 6,
	role: 0,
	category: "economy",
	shortDescription: "السلوتس: ثلاث بكرات ومردود عادل 93%",
	guide: { ar: "{pn} <المبلغ>\n   مثال: {pn} 500\n   {pn} all — تراهن بأقصى مبلغ مسموح" }
};

module.exports.onStart = async function ({ api, event, args, usersData }) {
	const { senderID, threadID, messageID } = event;
	const parsed = eco.parseAmount(args[0]);

	if (parsed === null) {
		return api.sendMessage(
			`${ui.head("🎰", "SLOT", "السلوتس")}\n` +
			`📌 الاستخدام: slot <المبلغ>\n` +
			`💡 الحد الأدنى ${eco.MIN_BET}$ — أقصى رهان 20% من رصيدك\n` +
			`🍒🍒 = x1.2  ·  🍒🍒🍒 = x4  ·  7️⃣7️⃣7️⃣ = x60\n` +
			`🎲 مثال: slot 500`,
			threadID, messageID
		);
	}

	const result = await eco.withWallet(usersData, senderID, async (w) => {
		const maxBet = Math.max(eco.MIN_BET, Math.floor(w.money * 0.2));
		const bet = parsed === "all" ? maxBet : parsed;

		if (bet < eco.MIN_BET) return { error: `الحد الأدنى للرهان هو ${eco.MIN_BET}$` };
		if (bet > maxBet) return { error: `أقصى رهان مسموح: ${eco.fmt(maxBet)}$ (20% من رصيدك)` };
		if (w.money < bet) return { error: "رصيدك غير كافٍ لهذا الرهان" };

		const spin = eco.spinSlot();
		const payout = Math.floor(bet * spin.multiplier);
		const net = payout - bet;

		w.add(net);
		w.recordGame("slot", net > 0);
		if (net > 0) w.best("biggestWin", net);
		if (spin.multiplier >= 12) w.stat("bigWins", 1);

		return { bet, spin, net, balance: w.money };
	});

	if (result.error) return api.sendMessage(`❌ ${result.error}`, threadID, messageID);

	const { bet, spin, net, balance } = result;
	const reels = spin.reels.map(r => r.emoji).join(" | ");

	let verdict;
	if (spin.multiplier === 0) verdict = "💀 لم تتطابق البكرات… خسرت";
	else if (spin.multiplier < 2) verdict = `🟢 ${spin.line} — ربح صغير (x${spin.multiplier})`;
	else if (spin.multiplier < 25) verdict = `🔥 ${spin.line} — ربح! (x${spin.multiplier})`;
	else verdict = `👑 ${spin.line} — جاكبوت!! (x${spin.multiplier})`;

	const netText = net >= 0 ? `+${eco.fmt(net)}$` : `-${eco.fmt(Math.abs(net))}$`;

	return api.sendMessage(
		`${ui.head("🎰", "SLOT", "السلوتس")}\n` +
		`[ ${reels} ]\n` +
		`${verdict}\n` +
		`💰 ${netText} (راهنت ${eco.fmt(bet)}$)\n` +
		eco.balanceLine(balance),
		threadID, messageID
	);
};
