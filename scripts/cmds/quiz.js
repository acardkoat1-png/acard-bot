/**
 * /quiz — مسابقة المعرفة
 * مسار الملف: scripts/cmds/quiz.js
 * جوائز صغيرة: +120$ للصحيحة (حتى 6 مرات يوميًا) و -60$ للخاطئة، وانتظار دقيقتين بين كل سؤالين.
 */

const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");

module.exports.config = {
	name: "quiz",
	version: "4.0",
	author: "Acard",
	role: 0,
	category: "economy",
	countDown: 10,
	shortDescription: "مسابقة أسئلة عربية: اربح عملات",
	guide: { ar: "{pn}\n   أجب بالرد على السؤال بأحد الحروف: أ ب ج د" }
};

const REWARD = 120;
const PENALTY = 60;
const DAILY_REWARDS = 6;
const COOLDOWN = 2 * 60 * 1000;

const usedQuestions = new Map();
const settled = new Set();

function dayKey() {
	return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const arabicQuestions = [
  // ثقافة وتاريخ
  { question: "ما هي عاصمة المملكة العربية السعودية؟", options: ["أ. الرياض", "ب. جدة", "ج. مكة المكرمة", "د. الدمام"], answer: "أ" },
  { question: "من هو مؤسس الدولة الأموية؟", options: ["أ. عمر بن الخطاب", "ب. معاوية بن أبي سفيان", "ج. علي بن أبي طالب", "د. عثمان بن عفان"], answer: "ب" },
  { question: "في أي عام هاجر النبي محمد ﷺ إلى المدينة؟", options: ["أ. 620 م", "ب. 622 م", "ج. 624 م", "د. 626 م"], answer: "ب" },
  { question: "من هو أول الخلفاء الراشدين؟", options: ["أ. عمر بن الخطاب", "ب. عثمان بن عفان", "ج. أبو بكر الصديق", "د. علي بن أبي طالب"], answer: "ج" },
  { question: "في أي معركة انتصر صلاح الدين الأيوبي على الصليبيين؟", options: ["أ. مؤتة", "ب. حطين", "ج. اليرموك", "د. القادسية"], answer: "ب" },
  { question: "ما هي أطول حضارة في التاريخ؟", options: ["أ. الرومانية", "ب. الفرعونية", "ج. اليونانية", "د. الفارسية"], answer: "ب" },
  { question: "من هو مؤلف كتاب 'الجمهورية'؟", options: ["أ. أرسطو", "ب. سقراط", "ج. أفلاطون", "د. ابن رشد"], answer: "ج" },
  { question: "كم عدد السور في القرآن الكريم؟", options: ["أ. 99 سورة", "ب. 114 سورة", "ج. 120 سورة", "د. 104 سورة"], answer: "ب" },
  { question: "ما هي عاصمة الدولة العباسية؟", options: ["أ. دمشق", "ب. بغداد", "ج. القاهرة", "د. الكوفة"], answer: "ب" },
  { question: "من هو القائد الذي فتح القدس؟", options: ["أ. صلاح الدين الأيوبي", "ب. عمر بن الخطاب", "ج. خالد بن الوليد", "د. عمرو بن العاص"], answer: "ب" },
  
  // علوم
  { question: "ما هو أكبر كوكب في المجموعة الشمسية؟", options: ["أ. الأرض", "ب. المريخ", "ج. المشتري", "د. زحل"], answer: "ج" },
  { question: "ما هو الغاز الأكثر وفرة في الغلاف الجوي للأرض؟", options: ["أ. الأكسجين", "ب. الهيدروجين", "ج. النيتروجين", "د. ثاني أكسيد الكربون"], answer: "ج" },
  { question: "ما هو العنصر الكيميائي الذي رمزه O؟", options: ["أ. الذهب", "ب. الأكسجين", "ج. الفضة", "د. الحديد"], answer: "ب" },
  { question: "كم عدد العظام في جسم الإنسان البالغ؟", options: ["أ. 186 عظمة", "ب. 206 عظمة", "ج. 226 عظمة", "د. 246 عظمة"], answer: "ب" },
  { question: "ما هي وحدة قياس شدة التيار الكهربائي؟", options: ["أ. الفولت", "ب. الأمبير", "ج. الواط", "د. الأوم"], answer: "ب" },
  { question: "ما هو أسرع حيوان بري في العالم؟", options: ["أ. الأسد", "ب. الفهد", "ج. الغزال", "د. الحصان"], answer: "ب" },
  { question: "كم عدد أسنان الإنسان البالغ؟", options: ["أ. 28 سن", "ب. 30 سن", "ج. 32 سن", "د. 34 سن"], answer: "ج" },
  { question: "ما هو الكوكب الأحمر؟", options: ["أ. الزهرة", "ب. المشتري", "ج. المريخ", "د. عطارد"], answer: "ج" },
  
  // جغرافيا
  { question: "ما هو أطول نهر في العالم؟", options: ["أ. الأمازون", "ب. النيل", "ج. المسيسيبي", "د. اليانغتسي"], answer: "ب" },
  { question: "ما هي أكبر قارة في العالم؟", options: ["أ. أفريقيا", "ب. أوروبا", "ج. آسيا", "د. أمريكا الشمالية"], answer: "ج" },
  { question: "ما هي عاصمة اليابان؟", options: ["أ. سيول", "ب. بكين", "ج. طوكيو", "د. بانكوك"], answer: "ج" },
  { question: "كم عدد دول العالم العربي؟", options: ["أ. 20 دولة", "ب. 22 دولة", "ج. 24 دولة", "د. 26 دولة"], answer: "ب" },
  { question: "أين يوجد البحر الميت؟", options: ["أ. بين مصر والسودان", "ب. بين السعودية واليمن", "ج. بين الأردن وفلسطين", "د. بين العراق وإيران"], answer: "ج" },
  { question: "ما هي أكبر جزيرة في العالم؟", options: ["أ. مدغشقر", "ب. جرينلاند", "ج. بورنيو", "د. غينيا الجديدة"], answer: "ب" },
  { question: "ما هي الدولة التي يمر بها خط الإستواء؟", options: ["أ. المغرب", "ب. مصر", "ج. الصومال", "د. تونس"], answer: "ج" },
  
  // متنوع
  { question: "من هي أول امرأة حصلت على جائزة نوبل؟", options: ["أ. ماري كوري", "ب. فلورنس نايتنغيل", "ج. روزا باركس", "د. الأم تيريزا"], answer: "أ" },
  { question: "ما هي اللغة الأكثر تحدثاً في العالم؟", options: ["أ. الإنجليزية", "ب. الإسبانية", "ج. الصينية الماندرين", "د. العربية"], answer: "ج" },
  { question: "في أي عام تم اكتشاف النفط في السعودية؟", options: ["أ. 1932", "ب. 1938", "ج. 1945", "د. 1950"], answer: "ب" },
  { question: "كم عدد ألوان قوس قزح؟", options: ["أ. 5 ألوان", "ب. 6 ألوان", "ج. 7 ألوان", "د. 8 ألوان"], answer: "ج" },
  { question: "ما هو أعمق محيط في العالم؟", options: ["أ. الأطلسي", "ب. الهندي", "ج. الهادئ", "د. المتجمد الشمالي"], answer: "ج" },
  { question: "ما هو الحيوان الذي ينام واقفاً؟", options: ["أ. الجمل", "ب. الفيل", "ج. الحصان", "د. الكلب"], answer: "ج" },
  { question: "كم عدد الساعات في اليوم على كوكب الزهرة؟", options: ["أ. 24 ساعة", "ب. 48 ساعة", "ج. 243 ساعة", "د. 5832 ساعة"], answer: "د" },
  { question: "ما هو أثقل حيوان في العالم؟", options: ["أ. الفيل الأفريقي", "ب. الحوت الأزرق", "ج. فرس النهر", "د. وحيد القرن"], answer: "ب" },
  { question: "ما هي عاصمة أستراليا؟", options: ["أ. سيدني", "ب. ملبورن", "ج. كانبرا", "د. بريسبان"], answer: "ج" },
  { question: "في أي عام سقطت الأندلس؟", options: ["أ. 1453", "ب. 1492", "ج. 1517", "د. 1258"], answer: "ب" },
];

module.exports.onStart = async function ({ api, event, usersData, message }) {
	const { senderID, threadID, messageID } = event;

	const gate = await eco.withWallet(usersData, senderID, async (w) => {
		const cd = w.cooldown("quiz", COOLDOWN);
		if (!cd.ok) return { wait: cd.left };
		w.mark("quiz");
		return { ok: true };
	});
	if (gate.wait) {
		return api.sendMessage(`${ui.head("📝", "QUIZ", "المسابقة")}\n⏳ السؤال التالي بعد ${eco.timeLeft(gate.wait)}`, threadID, messageID);
	}

	const used = usedQuestions.get(senderID) || new Set();
	let pool = arabicQuestions.filter(q => !used.has(q.question));
	if (!pool.length) { used.clear(); pool = arabicQuestions; }
	const quizData = pool[Math.floor(Math.random() * pool.length)];
	used.add(quizData.question);
	if (used.size > 100) used.delete(used.values().next().value);
	usedQuestions.set(senderID, used);

	const text =
		`${ui.head("📝", "QUIZ", "المسابقة")}\n` +
		`❓ ${quizData.question}\n\n` +
		`${quizData.options.join("\n")}\n` +
		`${ui.LINE}\n` +
		`↩️ أجب بالرد على هذه الرسالة: أ · ب · ج · د\n` +
		`💰 صحيحة: +${REWARD}$  ·  خاطئة: -${PENALTY}$  ·  ⏱ دقيقة واحدة`;

	const info = await ui.replyInfo(message, text);
	if (!info || !info.messageID) return;

	global.GoatBot.onReply.set(info.messageID, {
		commandName: "quiz", messageID: info.messageID, answer: quizData.answer, author: String(senderID)
	});

	setTimeout(() => {
		if (settled.has(info.messageID) || !global.GoatBot.onReply.has(info.messageID)) return;
		settled.add(info.messageID);
		global.GoatBot.onReply.delete(info.messageID);
		api.sendMessage("⏰ انتهى الوقت! لم تتم الإجابة.", threadID, info.messageID);
	}, 60000);
};

module.exports.onReply = async function ({ api, event, usersData, Reply }) {
	const { senderID, threadID, messageID, body } = event;
	if (String(senderID) !== String(Reply.author)) return;
	if (settled.has(Reply.messageID)) return;

	const map = { "أ": "أ", "ا": "أ", "a": "أ", "A": "أ", "ب": "ب", "b": "ب", "B": "ب", "ج": "ج", "c": "ج", "C": "ج", "د": "د", "d": "د", "D": "د" };
	const choice = map[String(body || "").trim()];
	if (!choice) return api.sendMessage("⚠️ أجب بأحد الحروف: أ · ب · ج · د", threadID, messageID);

	settled.add(Reply.messageID);
	global.GoatBot.onReply.delete(Reply.messageID);

	const correct = choice === Reply.answer;
	const res = await eco.withWallet(usersData, senderID, async (w) => {
		const today = dayKey();
		const q = w.data.quiz && typeof w.data.quiz === "object" ? w.data.quiz : {};
		const wins = q.day === today ? Number(q.wins) || 0 : 0;

		if (correct) {
			if (wins >= DAILY_REWARDS) {
				w.recordGame("quiz", true);
				return { capped: true, delta: 0, balance: w.money };
			}
			w.set("quiz", { day: today, wins: wins + 1 });
			w.add(REWARD);
			w.recordGame("quiz", true);
			return { delta: REWARD, balance: w.money, left: DAILY_REWARDS - wins - 1 };
		}
		const loss = Math.min(w.money, PENALTY);
		w.add(-loss);
		w.recordGame("quiz", false);
		return { delta: -loss, balance: w.money };
	});

	if (correct) {
		return api.sendMessage(
			`✅ ${ui.bold("CORRECT")}\n🎯 الإجابة الصحيحة: ${Reply.answer}\n` +
			(res.capped ? `🔒 وصلت حد الجوائز اليومي (${DAILY_REWARDS})، عد غدًا.\n` : `💰 +${res.delta}$ (متبقي اليوم: ${res.left})\n`) +
			eco.balanceLine(res.balance),
			threadID, messageID
		);
	}
	return api.sendMessage(
		`❌ ${ui.bold("WRONG")}\n🎯 الإجابة الصحيحة: ${Reply.answer}\n💸 ${res.delta}$\n${eco.balanceLine(res.balance)}`,
		threadID, messageID
	);
};
