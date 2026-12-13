/**
 * /invest — لعبة الاستثمار
 * مسار الملف: scripts/cmds/invest.js
 * تستثمر مبلغاً لمدة تختارها، يُجمّد المبلغ ثم يعود إليك رأس المال + ربح
 * يتحدّد حسب عائد السوق المتغيّر (لا ربح مضمون بنسبة ثابتة).
 * كل الأرباح تمرّ من نواة الاقتصاد فيطبّق بونص الرتبة تلقائياً.
 */
const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");

const MIN_INVEST = 500;          // أقل مبلغ للاستثمار
const MARKET_MIN = 0.75;         // أدنى تقلّب للسوق
const MARKET_MAX = 1.35;         // أقصى تقلّب للسوق

/* ————————————————— خطط الاستثمار (المدة + العائد الأساسي) ————————————————— */
const PLANS = [
	{ key: "30m", label: "نصف ساعة", ms: 30 * ui.MIN, base: 0.02, aliases: ["30m", "نص ساعه", "نصف ساعه", "٣٠د"] },
	{ key: "1h", label: "ساعة واحدة", ms: ui.HOUR, base: 0.05, aliases: ["1h", "ساعه", "ساعه واحده"] },
	{ key: "3h", label: "3 ساعات", ms: 3 * ui.HOUR, base: 0.10, aliases: ["3h", "3 ساعات", "ثلاث ساعات"] },
	{ key: "6h", label: "6 ساعات", ms: 6 * ui.HOUR, base: 0.16, aliases: ["6h", "6 ساعات", "ست ساعات"] },
	{ key: "12h", label: "12 ساعة", ms: 12 * ui.HOUR, base: 0.26, aliases: ["12h", "12 ساعه", "نصف يوم"] },
	{ key: "24h", label: "24 ساعة", ms: 24 * ui.HOUR, base: 0.45, aliases: ["24h", "24 ساعه", "يوم", "يوم كامل"] }
];

const PLAN_INDEX = new Map();
for (const plan of PLANS) {
	PLAN_INDEX.set(ui.norm(plan.key), plan);
	for (const alias of plan.aliases) PLAN_INDEX.set(ui.norm(alias), plan);
}

function findPlan(text) {
	const key = ui.norm(ui.toLatinDigits(String(text || "")));
	return PLAN_INDEX.get(key) || null;
}

/* ————————————————— نصوص مساعدة ————————————————— */

function helpText() {
	const lines = [
		"📈 | الاستثمار — Acard",
		"━━━━━━━━━━━━━━━━━━━",
		"📌 | الاستخدام: invest <المبلغ> <المدة>",
		"🗓 | المدد المتاحة والعائد الأساسي:"
	];
	for (const plan of PLANS) lines.push(`   • ${plan.key} — ${Math.round(plan.base * 100)}%`);
	lines.push("💹 | العائد النهائي يتغيّر حسب السوق (٧٥٪ – ١٣٥٪ من الأساس)");
	lines.push(`💵 | الحد الأدنى للاستثمار: ${eco.fmt(MIN_INVEST)}$`);
	lines.push("💡 | مثال: invest 5000 6h");
	return lines.join("\n");
}

function remainingText(inv) {
	const left = Number(inv.end) - Date.now();
	return (
		"📈 | استثمارك الحالي\n━━━━━━━━━━━━━━━━━━━\n" +
		`💵 | المبلغ: ${eco.fmt(inv.amount)}$\n` +
		`📊 | العائد: ~${Math.round(Number(inv.rate) * 100)}%\n` +
		`⏳ | يتبقّى: ${ui.fmtDuration(left)}\n` +
		`💡 | الربح المتوقّع: ${eco.fmt(Math.floor(inv.amount * inv.rate))}$`
	);
}

/* ————————————————— تسوية الاستثمار عند نضوجه ————————————————— */

async function settle(usersData, userID) {
	return eco.withWallet(usersData, userID, async w => {
		const inv = w.get("invest", null);
		if (!inv || Number(inv.end) > Date.now()) return { ok: false };

		const amount = eco.toMoney(inv.amount);
		const rate = Number(inv.rate) || 0;
		const profit = Math.floor(amount * rate);
		const plan = PLANS.find(p => p.key === inv.plan);

		w.setMoney(w.money + amount); // إعادة رأس المال دون بونص
		w.add(profit);                // الربح (يطبّق بونص الرتبة)
		const balance = w.money;
		w.set("invest", null);

		return {
			ok: true,
			amount,
			profit,
			balance,
			rate,
			label: plan ? plan.label : "—"
		};
	});
}

function settledText(r) {
	const face = r.profit >= 0 ? "🎉" : "😬";
	return (
		`${face} | انتهى استثمارك!\n━━━━━━━━━━━━━━━━━━━\n` +
		`💵 | رأس المال: ${eco.fmt(r.amount)}$  (${r.label})\n` +
		`📊 | العائد: ${r.profit >= 0 ? "+" : ""}${Math.round(r.rate * 100)}%\n` +
		`💰 | الربح: ${r.profit >= 0 ? "+" : ""}${eco.fmt(r.profit)}$\n` +
		`💳 | رصيدك: ${eco.fmt(r.balance)}$`
	);
}

/* ————————————————— الأمر ————————————————— */

module.exports = {
	config: {
		name: "invest",
		aliases: ["استثمار", "استثمر"],
		version: "1.0",
		author: "Acard",
		countDown: 5,
		role: 0,
		category: "economy",
		shortDescription: { ar: "📈 استثمر مالك لمدة تختارها وعد بربح حسب السوق" },
		guide: {
			ar: "{pn} <المبلغ> <المدة>\n   المدد: 30m · 1h · 3h · 6h · 12h · 24h\n   {pn} — عرض الحالة والمساعدة"
		}
	},

	onStart: async function ({ api, message, event, args, usersData }) {
		const { senderID, threadID } = event;

		const state = await eco.withWallet(usersData, senderID, async w => ({
			invest: w.get("invest", null),
			money: w.money
		}));

		// استثمار ناضج → اسحبه فوراً
		if (state.invest && Number(state.invest.end) <= Date.now()) {
			const r = await settle(usersData, senderID);
			if (r.ok) {
				const text = settledText(r);
				await api.sendMessage(text, threadID);
				return;
			}
		}

		const action = ui.norm(ui.toLatinDigits(args[0] || ""));

		// عرض الحالة
		if (!args[0] || ["status", "حاله", "حالة"].includes(action)) {
			if (state.invest) return message.reply(remainingText(state.invest));
			return message.reply(helpText());
		}

		if (["claim", "سحب", "استلام", "استلم"].includes(action)) {
			if (!state.invest) return message.reply("⚠️ | لا يوجد لديك استثمار حالياً.");
			return message.reply(remainingText(state.invest));
		}

		if (state.invest) {
			return message.reply("⚠️ | لديك استثمار قائم بالفعل!\n\n" + remainingText(state.invest));
		}

		const rawAmount = args[0];
		const plan = findPlan(args.slice(1).join(" "));
		let amount = eco.parseAmount(rawAmount);
		const isAll = amount === "all";
		if (isAll) amount = state.money;

		if (amount === null || (!isAll && amount < MIN_INVEST)) {
			return message.reply(
				`❌ | الحد الأدنى للاستثمار: ${eco.fmt(MIN_INVEST)}$\n\n${helpText()}`
			);
		}
		if (!plan) {
			return message.reply(`⚠️ | اختر مدة صحيحة للاستثمار.\n\n${helpText()}`);
		}

		const res = await eco.withWallet(usersData, senderID, async w => {
			const value = isAll ? w.money : amount;
			if (value < MIN_INVEST) return { error: `الحد الأدنى للاستثمار: ${eco.fmt(MIN_INVEST)}$` };
			if (w.money < value) return { error: "رصيدك غير كافٍ لهذا الاستثمار" };
			if (w.get("invest", null)) return { error: "لديك استثمار قائم بالفعل!" };

			const market = MARKET_MIN + Math.random() * (MARKET_MAX - MARKET_MIN);
			const rate = Number((plan.base * market).toFixed(4));
			const start = Date.now();
			const end = start + plan.ms;

			w.setMoney(w.money - value); // تجميد المبلغ
			w.set("invest", { amount: value, rate, start, end, plan: plan.key, label: plan.label });

			return { value, rate, end, balance: w.money };
		});

		if (res.error) return message.reply(`❌ | ${res.error}`);

		const profit = Math.floor(res.value * res.rate);
		await message.reply(
			"✅ | بدأ استثمارك بنجاح!\n━━━━━━━━━━━━━━━━━━━\n" +
			`💵 | المبلغ: ${eco.fmt(res.value)}$\n` +
			`🗓 | المدة: ${plan.label}\n` +
			`📊 | عائد السوق: ~${Math.round(res.rate * 100)}%\n` +
			`💡 | الربح المتوقّع: ${eco.fmt(profit)}$\n` +
			`🕒 | ينتهي بعد: ${ui.fmtDuration(plan.ms)}\n` +
			"━━━━━━━━━━━━━━━━━━━\n" +
			`💳 | رصيدك الآن: ${eco.fmt(res.balance)}$`
		);

		// مؤقّت داخل العملية — وإن أُعيد تشغيل البوت يُسوّى عند أول استخدام لاحق
		setTimeout(() => {
			settle(usersData, senderID)
				.then(r => { if (r.ok) api.sendMessage(settledText(r), threadID).catch(() => {}); })
				.catch(() => {});
		}, plan.ms + 1500);
	}
};
