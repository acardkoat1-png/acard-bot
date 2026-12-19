/**
 * /wordle — لعبة ووردل العربية (5 أحرف)
 * مسار الملف: scripts/cmds/wordle.js
 * قواعد اللعبة: ✅ الحرف في مكانه · ⭐ موجود لكن في مكان آخر · ⬛ غير موجود
 * نسختان: /wordle open (للجميع) و/wordle closed (للشخص الذي بدأها فقط)
 * الجوائز: مبالغ ثابتة تقل مع كثرة المحاولات، وبسقف يومي (النسبة من الرصيد كانت تضاعف الأموال أسّيًا).
 */
const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");

const MAX_TRIES = 6;
const WORD_LEN = 5;
const MIN_BALANCE = 500;         // أقل رصيد لبدء جولة خاصة
const PRIZES = [700, 560, 440, 340, 250, 170]; // الجائزة حسب رقم المحاولة الفائزة (1..6)
const DAILY_WIN_CAP = 6;         // أقصى فوز بجائزة في اليوم
const LOSE_PENALTY = 100;        // خسارة ثابتة في الجولة الخاصة
const TIMEOUT_MS = 15 * 60 * 1000;

// 🎯 قاعدة الكلمات: أكثر من 300 كلمة عربية من 5 أحرف
const BASE_WORDS = [
	"مدرسة", "حديقة", "ملعقة", "مكتبة", "جميلة", "كبيرة", "صغيرة", "قديمة", "جديدة", "سريعة",
	"بطيئة", "ضعيفة", "طويلة", "قصيرة", "واسعة", "عميقة", "سعيدة", "حزينة", "غريبة", "عجيبة",
	"جماعة", "طالبة", "ممرضة", "معلمة", "مهندس", "طبيبة", "صيدلي", "محامي", "صحيفة", "إذاعة",
	"رسالة", "جريدة", "رواية", "قصيدة", "أغنية", "تمثال", "سينما", "بطولة", "جائزة", "دقيقة",
	"ثانية", "ساعات", "أسبوع", "مرحلة", "بداية", "نهاية", "نتيجة", "مشروع", "حاسوب", "نافذة",
	"أرضية", "طاولة", "خزانة", "ستارة", "وسادة", "سجادة", "مصباح", "مفتاح", "تفاحة", "بطيخة",
	"رمانة", "ليمون", "طماطم", "بطاطا", "ملفوف", "سبانخ", "زرافة", "نعامة", "بطريق", "دلفين",
	"ثعبان", "تمساح", "سحلية", "فراشة", "طاووس", "ببغاء", "حمامة", "عصفور", "خنزير", "عيادة",
	"جراحة", "حرارة", "رياضة", "عضلات", "لياقة", "سباحة", "سعادة", "شجاعة", "أمانة", "عدالة",
	"كرامة", "مدينة", "عاصمة", "جزيرة", "صحراء", "ميناء", "جامعة", "كنيسة", "محكمة", "مطافئ",
	"عمارة", "عاصفة", "سحابة", "فيضان", "زلزال", "إعصار", "تاريخ", "كتابة", "قراءة", "خسارة",
	"تعادل", "هندسة", "دائرة", "زاوية", "مساحة", "تصميم", "ألوان", "بيانو", "جيتار", "إيقاع",
	"تمثيل", "جمهور", "مسلسل", "شخصية", "سيارة", "طائرة", "سفينة", "دراجة", "حافلة", "شاحنة",
	"مركبة", "بنزين", "قيادة", "إشارة", "معرفة", "تجربة", "مهارة", "موهبة", "إبداع", "ولادة",
	"طفولة", "عائلة", "والدة", "ثلاجة", "غسالة", "مكواة", "مكنسة", "منشفة", "صابون", "معجون",
	"فرشاة", "ملابس", "بنطال", "جوارب", "قلادة", "أسورة", "حقيبة", "محفظة", "نظارة", "مزارع",
	"محاسب", "مصرفي", "روائي", "مبرمج", "أستاذ", "إبريق", "مقلاة", "شريكة", "مطرقة", "منشار",
	"مسمار", "زجاجة", "صندوق", "سلسلة", "ولاعة", "كبريت", "ممحاة", "مسطرة", "كرتون", "خريطة",
	"سبورة", "مشروب", "شوربة", "بيتزا", "شطيرة", "فطيرة", "عنوان", "بطاقة", "تذكرة", "وثيقة",
	"ميثاق", "قانون", "دستور", "حاشية", "هوامش", "ترجمة", "تشكيل", "إعراب", "بلاغة", "قافية",
	"تشبيه", "كناية", "مرادف", "مفعول", "مبتدأ", "برقية", "تهاني", "مبروك", "عزيمة", "ترحيب",
	"عرفان", "مسامح", "اتفاق", "شهادة", "إثبات", "برهان", "تفكير", "تركيز", "إلهام", "إرادة",
	"إصرار", "إنجاز", "تطوير", "تحسين", "تدمير", "إصلاح", "تجديد", "تغيير", "تحويل", "تسريع",
	"هزيمة", "تسجيل", "تمرير", "تصويب", "مهاجم", "مدافع", "حراسة", "سنجاب", "يمامة", "دجاجة",
	"ريحان", "نعناع", "صفصاف", "صنوبر", "زيتون", "بحيرة", "رمادي", "سماوي", "مدفأة", "سخانة",
	"مروحة", "خزائن", "زخرفة", "ديكور", "لوحات", "أضواء", "لمبات", "ستائر", "وسائد", "مخدات",
	"أغطية", "أكواب", "أطباق", "ملاعق", "صواني", "تسلية", "ترفيه", "سكينة", "إيمان", "إحساس",
	"مشاعر", "عواطف", "عاطفة", "وجدان", "إدراك", "ذاكرة", "نسيان", "تحليل", "تركيب", "تصنيف",
	"ترتيب", "تنظيم", "تخطيط", "إدارة", "مراقب", "تنسيق", "تحكيم", "تحقيق", "درجات", "علامة",
	"تقييم", "دبلوم", "إجازة", "وظيفة", "ترقية", "علاوة", "تقاعد", "تعيين", "ترشيح", "تصويت",
	"دعاية", "إعلان", "تسويق", "تجارة", "أرباح", "خسائر", "تمويل", "عمولة", "إيصال", "إيداع",
	"عملات", "بضاعة", "مخزون", "توصيل", "طلبات", "خدمات", "تخفيض", "جوائز", "هدايا", "قسائم",
	"كوبون"
];
// دمج قاموس اللعبة مع القاموس الموسّع (func/wordle_words.js) بدون تكرار
const WORDS = (() => {
	const map = new Map();
	for (const w of [...BASE_WORDS, ...require("../../func/wordle_words.js")]) {
		const n = ui.norm(String(w).replace(/[\u064B-\u0652\u0670\u0640]/g, ""));
		if (n.length === WORD_LEN && /^[\u0621-\u064A\u0629]+$/.test(n) && !map.has(n)) map.set(n, w);
	}
	return [...map.values()];
})();

// الكلمات مطبّعة + مجموعة للتحقق السريع
const WORD_SET = new Set(WORDS.map(w => ui.norm(w)));

const EMOJI = { green: "✅", yellow: "⭐", red: "⬛" };
const ACTIVE = global.acardWordleGames || (global.acardWordleGames = new Map());

/* ————————————————— أدوات ————————————————— */

/** ينظّف تخمين المستخدم ويحوّله لأحرف عربية فقط */
function cleanGuess(body) {
	let t = String(body || "");
	t = t.replace(/[\u064B-\u0652\u0670\u0640]/g, ""); // تشكيل + تطويل
	t = t.replace(/[^\u0600-\u06FF]/g, "");             // أحرف عربية فقط
	return t;
}

/** يطبّع الكلمة (توحيد الهمزات والتاء المربوطة والياء) */
function normalize(word) {
	return ui.norm(cleanGuess(word));
}

/**
 * يحسب نتيجة التخمين: green/yellow/red مع مراعاة تكرار الحروف.
 */
function feedback(guess, answer) {
	const n = answer.length;
	const res = new Array(n).fill("red");
	const used = new Array(n).fill(false);
	const g = guess.split("");
	const a = answer.split("");

	for (let i = 0; i < n; i++) {
		if (g[i] === a[i]) {
			res[i] = "green";
			used[i] = true;
		}
	}

	const counts = {};
	for (let i = 0; i < n; i++) if (!used[i]) counts[a[i]] = (counts[a[i]] || 0) + 1;

	for (let i = 0; i < n; i++) {
		if (res[i] === "green") continue;
		const ch = g[i];
		if (counts[ch] > 0) {
			res[i] = "yellow";
			counts[ch] -= 1;
		}
	}
	return res;
}

function dayKey() {
	return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** يبني نص اللوحة (المربّعات معكوسة لتنطبق مع اتجاه القراءة من اليمين) */
function renderBoard(game) {
	const lines = [];
	const title = game.mode === "open" ? "🌐 مفتوحة للجميع" : "🔒 خاصة بصاحبها";
	lines.push("🎯 | ووردل العربية — " + title);
	lines.push("━━━━━━━━━━━━━━━━━");

	for (let i = 0; i < MAX_TRIES; i++) {
		if (i < game.guesses.length) {
			const g = game.guesses[i];
			const emojis = g.result.map(r => EMOJI[r]).reverse().join("");
			lines.push(`${i + 1}️⃣ ${emojis}`);
			lines.push(`    ${g.word}`);
		}
		else {
			lines.push(`${i + 1}️⃣ ⬜⬜⬜⬜⬜`);
		}
	}

	// الحروف المكتشفة (موجودة ومكانها)
	const found = new Set();
	for (const g of game.guesses) {
		g.result.forEach((r, idx) => { if (r !== "red") found.add(g.word[idx]); });
	}

	lines.push("━━━━━━━━━━━━━━━━━");
	lines.push(`✍️ | خمّن كلمة من ${WORD_LEN} أحرف عربية بالردّ على هذه الرسالة`);
	if (found.size) lines.push(`🔍 | حروف ظهرت: ${[...found].join(" ")}`);
	lines.push("✅ في مكانه · ⭐ موجود بمكان آخر · ⬛ غير موجود");
	return lines.join("\n");
}

/** ينظّف اللعبة من السجلّات والمؤقّت */
function clearGame(game) {
	if (game.boardID) global.GoatBot.onReply.delete(game.boardID);
	if (game.timer) clearTimeout(game.timer);
	ACTIVE.delete(String(game.threadID));
}

/* ————————————————— الأمر ————————————————— */

module.exports = {
	config: {
		name: "wordle",
		aliases: ["ووردل", "وردل", "كلمة", "تخمين"],
		version: "1.0",
		author: "Acard",
		countDown: 5,
		role: 0,
		category: "game",
		shortDescription: { ar: "🎯 لعبة ووردل العربية — خمّن كلمة من 5 أحرف" },
		guide: {
			ar: "{pn} open — جولة مفتوحة للمجموعة كلها"
				+ "\n{pn} closed — جولة خاصة بصاحبها فقط"
				+ "\n{pn} stop — إيقاف جولتك الحالية"
		}
	},

	onStart: async function ({ message, event, args, usersData, commandName }) {
		const { senderID, threadID } = event;
		const action = ui.norm(String(args[0] || ""));   // (normalize القديمة تحذف الحروف اللاتينية فكان /wordle open لا يعمل)

		if (action === "stop" || action === "ايقاف" || action === "ايقاف") {
			const game = ACTIVE.get(String(threadID));
			if (!game) return message.reply("⚠️ | لا توجد جولة نشطة في هذه المجموعة");
			if (String(game.author) !== String(senderID)) return message.reply("⚠️ | لا يمكنك إيقاف جولة لم تبدأها");
			clearGame(game);
			return message.reply(`🛑 | تم إيقاف الجولة\n💡 | الكلمة كانت: ${game.answerDisp}`);
		}

		const mode = ["open", "مفتوح", "مفتوحه", "مفتوحة"].includes(action) ? "open"
			: ["closed", "مغلق", "مغلقه", "مغلقة", "خاص"].includes(action) ? "closed"
				: null;

		if (!mode) {
			return message.reply(
				"🎯 | ووردل العربية\n━━━━━━━━━━━━━━━━━\n"
				+ "🌐 /wordle open — يشارك الجميع في التخمين\n"
				+ "🔒 /wordle closed — تخمّنها أنت وحدك\n"
				+ "🛑 /wordle stop — إيقاف الجولة\n"
				+ "━━━━━━━━━━━━━━━━━\n"
				+ `✍️ خمّن كلمة من ${WORD_LEN} أحرف عربية في ${MAX_TRIES} محاولات`
			);
		}

		if (ACTIVE.has(String(threadID))) {
			return message.reply("⚠️ | توجد جولة ووردل نشطة في هذه المجموعة بالفعل\n🛑 | أوقفها أولاً بـ /wordle stop");
		}

		if (mode === "closed") {
			const balance = await eco.withWallet(usersData, senderID, async w => w.money);
			if (balance < MIN_BALANCE) {
				return message.reply(`❌ | تحتاج ${eco.fmt(MIN_BALANCE)}$ على الأقل لبدء جولة خاصة\n💳 | رصيدك: ${eco.fmt(balance)}$`);
			}
		}

		const answerDisp = eco.pick(WORDS);
		const game = {
			answer: normalize(answerDisp),
			answerDisp,
			guesses: [],
			mode,
			author: senderID,
			threadID,
			locked: false
		};

		ACTIVE.set(String(threadID), game);

		const info = await ui.replyInfo(message, renderBoard(game));
		game.boardID = info && info.messageID;
		if (game.boardID) {
			global.GoatBot.onReply.set(game.boardID, {
				commandName, messageID: game.boardID,
				author: senderID, threadID, game
			});
		}

		game.timer = setTimeout(() => {
			if (!ACTIVE.has(String(threadID))) return;
			clearGame(game);
			message.reply(`⏰ | انتهى وقت الجولة!\n💡 | الكلمة كانت: ${game.answerDisp}`);
		}, TIMEOUT_MS);
	},

	onReply: async function ({ message, event, usersData, Reply }) {
		const game = Reply.game;
		if (!game || !ACTIVE.has(String(game.threadID))) return;

		const { senderID } = event;

		if (game.mode === "closed" && String(senderID) !== String(game.author)) return;

		if (game.locked) return;
		const word = cleanGuess(event.body);
		const guess = normalize(word);

		if (guess.length !== WORD_LEN) {
			return message.reply(`⚠️ | اكتب كلمة من ${WORD_LEN} أحرف عربية بالضبط`);
		}
		if (!WORD_SET.has(guess) && guess !== game.answer) {
			// لا نمنع التخمين لكن ننبّه أن الكلمة غير موجودة في القاموس
			message.reply("ℹ️ | ملاحظة: هذه الكلمة ليست ضمن قاموس اللعبة، تابع إن أردت");
		}

		game.locked = true;
		const result = feedback(guess, game.answer);
		game.guesses.push({ word, result, by: senderID });

		const solved = guess === game.answer;

		// فوز
		if (solved) {
			const attempts = game.guesses.length;
			const prize = PRIZES[attempts - 1] || PRIZES[PRIZES.length - 1];
			const payout = await eco.withWallet(usersData, senderID, async w => {
				const today = dayKey();
				const wd = w.data.wordle && typeof w.data.wordle === "object" ? w.data.wordle : {};
				const wins = wd.day === today ? Number(wd.wins) || 0 : 0;
				const before = w.money;
				let capped = false;
				if (wins < DAILY_WIN_CAP) {
					w.add(prize);
					w.set("wordle", { day: today, wins: wins + 1 });
				} else capped = true;
				const credited = w.money - before;
				w.recordGame("wordle", true);
				if (credited > 0) w.best("biggestWin", credited);
				return { credited, balance: w.money, capped, left: Math.max(0, DAILY_WIN_CAP - wins - 1) };
			});

			clearGame(game);
			const final = renderBoard(game);
			const medals = ["🥇", "🥈", "🥉", "🏅", "🎖️", "🏆"];
			return message.reply(
				`${final}\n━━━━━━━━━━━━━━━━━\n`
				+ `🎉 | أحسنت! الكلمة كانت: ${game.answerDisp}\n`
				+ `${medals[attempts - 1] || "🏆"} | حللتها من المحاولة ${attempts}/${MAX_TRIES}\n`
				+ (payout.capped ? `🔒 | بلغت حد الجوائز اليومي (${DAILY_WIN_CAP})، عد غدًا\n` : `💰 | ربحت: +${eco.fmt(payout.credited)}$  (متبقي اليوم: ${payout.left})\n`)
				+ `💳 | رصيدك: ${eco.fmt(payout.balance)}$`
			);
		}

		// نفاد المحاولات
		if (game.guesses.length >= MAX_TRIES) {
			clearGame(game);
			const final = renderBoard(game);
			let tail = "😅 | حظ أوفر في المرة القادمة";
			if (game.mode === "closed") {
				const after = await eco.withWallet(usersData, game.author, async w => {
					const before = w.money;
					const penalty = Math.min(before, LOSE_PENALTY);
					w.add(-penalty);
					w.recordGame("wordle", false);
					return { penalty: before - w.money, balance: w.money };
				});
				tail = `💸 | خسرت: -${eco.fmt(after.penalty)}$\n💳 | رصيدك: ${eco.fmt(after.balance)}$`;
			}
			return message.reply(
				`${final}\n━━━━━━━━━━━━━━━━━\n`
				+ `❌ | انتهت المحاولات! الكلمة كانت: ${game.answerDisp}\n${tail}`
			);
		}

		// متابعة: نحدّث اللوحة نفسها
		try { if (game.boardID) message.unsend(game.boardID); } catch (e) { /* تجاهل */ }
		const info = await ui.replyInfo(message, renderBoard(game));
		if (info && info.messageID) {
			game.boardID = info.messageID;
			global.GoatBot.onReply.set(game.boardID, {
				commandName: "wordle", messageID: game.boardID,
				author: game.author, threadID: game.threadID, game
			});
		}
		game.locked = false;
	}
};
