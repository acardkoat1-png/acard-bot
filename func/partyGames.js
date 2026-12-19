/**
 * محركات الألعاب التنافسية للغرف — func/partyGames.js
 * المودات: أسئلة · تركيب · تكرار · ووردل (لكل لاعب كلمته ودوره) · القنبلة
 * كل لعبة تتلقى io = { send(text), edit(messageID, text) } وتُنهي بـ onFinish({ placements, extra })
 */
"use strict";

const ui = require("./ui.js");
const data = require("./partyData.js");
const WORDS = require("./wordle_words.js");

const SCALE = Number(process.env.PARTY_TIME_SCALE) || 1;
const T = (ms) => Math.max(15, Math.round(ms * SCALE));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const MODES = {
	questions: { label: "أسئلة", en: "QUESTIONS", emoji: "❓", aliases: ["questions", "question", "q", "اسئلة", "سؤال"], desc: "أسرع إجابة صحيحة تربح النقطة" },
	compose: { label: "تركيب", en: "COMPOSE", emoji: "🧩", aliases: ["compose", "unscramble", "تركيب", "ركب"], desc: "ركّب الحروف المبعثرة في كلمة" },
	repeat: { label: "تكرار", en: "REPEAT", emoji: "⌨️", aliases: ["repeat", "type", "تكرار", "اعاده", "اعادة"], desc: "أسرع من يكتب الجملة كما هي" },
	wordle: { label: "ووردل", en: "WORDLE", emoji: "🔤", aliases: ["wordle", "ووردل", "ورديل"], desc: "لكل لاعب كلمته ودوره" },
	bomb: { label: "القنبلة", en: "BOMB", emoji: "💣", aliases: ["bomb", "قنبله", "قنبلة"], desc: "آخر من يملك القنبلة يخسر" }
};

function modeFrom(word) {
	const w = ui.norm(word);
	for (const [key, m] of Object.entries(MODES)) if (m.aliases.map(ui.norm).includes(w)) return key;
	return null;
}

/* ————————————————— أدوات مشتركة ————————————————— */
function clean(s) {
	return ui.norm(ui.toLatinDigits(String(s || "")).replace(/[\u064B-\u065F\u0670\u0640]/g, "")).replace(/[^\u0621-\u064A0-9a-z\s]/g, "").replace(/\s+/g, " ").trim();
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function shuffle(arr) {
	const a = arr.slice();
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

/** قاعدة مشتركة: طابور لتسلسل الأحداث + إدارة المؤقتات */
class Base {
	constructor(opts) {
		this.io = opts.io;
		this.players = opts.players.map(p => ({ id: String(p.id), name: p.name }));
		this.onFinish = opts.onFinish;
		this.rounds = opts.rounds;
		this.finished = false;
		this.stopped = false;
		this._queue = Promise.resolve();
		this._timers = new Set();
	}
	name(id) { const p = this.players.find(x => x.id === String(id)); return p ? p.name : "لاعب"; }
	has(id) { return this.players.some(p => p.id === String(id)); }
	run(fn) {
		this._queue = this._queue.then(() => (this.stopped ? null : fn())).catch(e => console.log("[party] خطأ:", e.message));
		return this._queue;
	}
	later(ms, fn) {
		const t = setTimeout(() => { this._timers.delete(t); this.run(fn); }, ms);
		this._timers.add(t);
		return t;
	}
	cancel(t) { if (t) { clearTimeout(t); this._timers.delete(t); } }
	stop() {
		this.stopped = true;
		for (const t of this._timers) clearTimeout(t);
		this._timers.clear();
	}
	async finish(placements, extra) {
		if (this.finished) return;
		this.finished = true;
		this.stop();
		await this.onFinish({ placements, extra: extra || {} });
	}
	scoreboard() {
		return this.players.slice().sort((a, b) => (this.scores[b.id] || 0) - (this.scores[a.id] || 0))
			.map(p => `${p.name}: ${this.scores[p.id] || 0}`).join(" · ");
	}
}

/* ————————————————— 1) أسئلة ————————————————— */
class Questions extends Base {
	constructor(o) { super(o); this.rounds = o.rounds || 10; this.scores = {}; this.round = 0; this.cur = null; this.used = new Set(); this.players.forEach(p => (this.scores[p.id] = 0)); }
	async start() { return this.run(() => this.next()); }
	async next() {
		if (this.round >= this.rounds) return this.end();
		this.round++;
		let pool = data.QUESTIONS.map((q, i) => i).filter(i => !this.used.has(i));
		if (!pool.length) { this.used.clear(); pool = data.QUESTIONS.map((q, i) => i); }
		const idx = pick(pool); this.used.add(idx);
		const q = data.QUESTIONS[idx];
		const order = shuffle([0, 1, 2, 3]);
		const opts = order.map(i => q.o[i]);
		const correct = order.indexOf(q.a);
		this.cur = { opts, correct, wrong: new Set(), done: false };
		const L = ["أ", "ب", "ج", "د"];
		await this.io.send(
			`${ui.head("❓", "QUESTION", `${this.round}/${this.rounds}`)}\n${q.q}\n\n${opts.map((o, i) => `${L[i]}) ${o}`).join("\n")}\n${ui.LINE}\n↩️ اكتب الحرف: أ · ب · ج · د`
		);
		this.cur.timer = this.later(T(25000), () => this.timeout());
	}
	parse(body) {
		const b = clean(body);
		const map = { "ا": 0, "أ": 0, "a": 0, "1": 0, "ب": 1, "b": 1, "2": 1, "ج": 2, "c": 2, "3": 2, "د": 3, "d": 3, "4": 3 };
		return b in map ? map[b] : null;
	}
	async onMessage(ev) {
		if (!this.cur || this.cur.done || !this.has(ev.senderID)) return;
		const choice = this.parse(ev.body);
		if (choice === null) return;
		const uid = String(ev.senderID);
		if (this.cur.wrong.has(uid)) return;
		return this.run(async () => {
			if (!this.cur || this.cur.done) return;
			if (choice === this.cur.correct) {
				this.cur.done = true; this.cancel(this.cur.timer);
				this.scores[uid]++;
				await this.io.send(`✅ ${this.name(uid)} أجاب صحيحًا: ${this.cur.opts[this.cur.correct]}\n📊 ${this.scoreboard()}`);
				this.later(T(2500), () => this.next());
			}
			else {
				this.cur.wrong.add(uid);
				if (this.cur.wrong.size >= this.players.length) {
					this.cur.done = true; this.cancel(this.cur.timer);
					await this.io.send(`❌ لم يُجب أحد صحيحًا. الجواب: ${this.cur.opts[this.cur.correct]}`);
					this.later(T(2500), () => this.next());
				}
			}
		});
	}
	async timeout() {
		if (!this.cur || this.cur.done) return;
		this.cur.done = true;
		await this.io.send(`⏰ انتهى الوقت. الجواب: ${this.cur.opts[this.cur.correct]}`);
		this.later(T(2500), () => this.next());
	}
	async end() {
		await this.finish(this.players.map(p => ({ id: p.id, name: p.name, score: this.scores[p.id] })), { unit: "نقطة" });
	}
}

/* ————————————————— 2) تركيب ————————————————— */
class Compose extends Base {
	constructor(o) { super(o); this.rounds = o.rounds || 8; this.scores = {}; this.round = 0; this.cur = null; this.used = new Set(); this.players.forEach(p => (this.scores[p.id] = 0)); }
	async start() { return this.run(() => this.next()); }
	async next() {
		if (this.round >= this.rounds) return this.end();
		this.round++;
		let word;
		do { word = pick(WORDS); } while (this.used.has(word) && this.used.size < WORDS.length);
		this.used.add(word);
		const plain = String(word).replace(/[\u064B-\u065F]/g, "");
		const letters = Array.from(plain);
		let mixed = shuffle(letters);
		for (let i = 0; i < 8 && mixed.join("") === letters.join(""); i++) mixed = shuffle(letters);
		this.cur = { answer: clean(plain), shown: plain, done: false };
		await this.io.send(
			`${ui.head("🧩", "COMPOSE", `${this.round}/${this.rounds}`)}\nركّب هذه الحروف في كلمة صحيحة:\n\n      ${mixed.join("  ")}\n\n📏 عدد الحروف: ${letters.length}\n${ui.LINE}\n↩️ أول من يكتب الكلمة الصحيحة يربح`
		);
		this.cur.hint = this.later(T(12000), async () => {
			if (!this.cur || this.cur.done) return;
			await this.io.send(`💡 تلميح: الكلمة تبدأ بحرف «${Array.from(this.cur.shown)[0]}»`);
		});
		this.cur.timer = this.later(T(28000), () => this.timeout());
	}
	async onMessage(ev) {
		if (!this.cur || this.cur.done || !this.has(ev.senderID)) return;
		if (clean(ev.body) !== this.cur.answer) return;
		const uid = String(ev.senderID);
		return this.run(async () => {
			if (!this.cur || this.cur.done) return;
			this.cur.done = true; this.cancel(this.cur.timer); this.cancel(this.cur.hint);
			this.scores[uid]++;
			await this.io.send(`✅ ${this.name(uid)} ركّبها: ${this.cur.shown}\n📊 ${this.scoreboard()}`);
			this.later(T(2500), () => this.next());
		});
	}
	async timeout() {
		if (!this.cur || this.cur.done) return;
		this.cur.done = true;
		await this.io.send(`⏰ انتهى الوقت. الكلمة: ${this.cur.shown}`);
		this.later(T(2500), () => this.next());
	}
	async end() {
		await this.finish(this.players.map(p => ({ id: p.id, name: p.name, score: this.scores[p.id] })), { unit: "نقطة" });
	}
}

/* ————————————————— 3) تكرار ————————————————— */
class Repeat extends Base {
	constructor(o) { super(o); this.rounds = o.rounds || 8; this.scores = {}; this.round = 0; this.cur = null; this.used = new Set(); this.players.forEach(p => (this.scores[p.id] = 0)); }
	async start() { return this.run(() => this.next()); }
	async next() {
		if (this.round >= this.rounds) return this.end();
		this.round++;
		let s;
		do { s = pick(data.SENTENCES); } while (this.used.has(s) && this.used.size < data.SENTENCES.length);
		this.used.add(s);
		this.cur = { sentence: s, answer: clean(s), done: false };
		await this.io.send(
			`${ui.head("⌨️", "REPEAT", `${this.round}/${this.rounds}`)}\nاكتب هذه الجملة بالضبط:\n\n「 ${s} 」\n${ui.LINE}\n↩️ أسرع من يكتبها كما هي يربح`
		);
		this.cur.timer = this.later(T(30000), () => this.timeout());
	}
	async onMessage(ev) {
		if (!this.cur || this.cur.done || !this.has(ev.senderID)) return;
		if (clean(ev.body) !== this.cur.answer) return;
		const uid = String(ev.senderID);
		return this.run(async () => {
			if (!this.cur || this.cur.done) return;
			this.cur.done = true; this.cancel(this.cur.timer);
			this.scores[uid]++;
			await this.io.send(`✅ ${this.name(uid)} كتبها أولًا!\n📊 ${this.scoreboard()}`);
			this.later(T(2500), () => this.next());
		});
	}
	async timeout() {
		if (!this.cur || this.cur.done) return;
		this.cur.done = true;
		await this.io.send("⏰ انتهى الوقت ولم يكتبها أحد بشكل صحيح.");
		this.later(T(2500), () => this.next());
	}
	async end() {
		await this.finish(this.players.map(p => ({ id: p.id, name: p.name, score: this.scores[p.id] })), { unit: "نقطة" });
	}
}

/* ————————————————— 4) ووردل: كلمة لكل لاعب ودوره ————————————————— */
const WORDLE_POINTS = [6, 5, 4, 3, 2, 1];
const E = { g: "✅", y: "⭐", x: "⬛" };

function feedback(guess, answer) {
	const g = Array.from(guess), a = Array.from(answer);
	const res = Array(g.length).fill("x");
	const left = {};
	for (let i = 0; i < g.length; i++) {
		if (g[i] === a[i]) res[i] = "g"; else left[a[i]] = (left[a[i]] || 0) + 1;
	}
	for (let i = 0; i < g.length; i++) {
		if (res[i] === "g") continue;
		if (left[g[i]] > 0) { res[i] = "y"; left[g[i]]--; }
	}
	return res;
}

class Wordle extends Base {
	constructor(o) {
		super(o); this.rounds = o.rounds || 3; this.round = 0; this.turn = -1;
		this.scores = {}; this.stats = {}; this.cur = null; this.usedWords = new Set();
		this.players.forEach(p => { this.scores[p.id] = 0; this.stats[p.id] = { attempts: [], firstTry: 0, solved: 0 }; });
	}
	async start() { return this.run(() => this.nextRound()); }
	async nextRound() {
		if (this.round >= this.rounds) return this.end();
		this.round++;
		this.turn = -1;
		this.words = {};
		for (const p of this.players) {
			let w;
			do { w = pick(WORDS); } while (this.usedWords.has(w) && this.usedWords.size < WORDS.length);
			this.usedWords.add(w);
			this.words[p.id] = { shown: String(w), key: clean(w) };
		}
		await this.io.send(`${ui.head("🔤", "WORDLE", `الجولة ${this.round}/${this.rounds}`)}\nلكل لاعب كلمته السرية (5 أحرف)، واللعب بالدور.\n${ui.LINE}\n✅ حرف في مكانه · ⭐ في مكان آخر · ⬛ غير موجود\n🎯 الحل من محاولة أولى = 6 نقاط، ثم ينقص نقطة لكل محاولة`);
		return this.nextTurn();
	}
	async nextTurn() {
		this.turn++;
		if (this.turn >= this.players.length) {
			await this.io.send(`📊 نهاية الجولة ${this.round}: ${this.scoreboard()}`);
			this.later(T(2500), () => this.nextRound());
			return;
		}
		const p = this.players[this.turn];
		this.cur = { id: p.id, guesses: [], done: false, hinted: 0 };
		await this.io.send(`🎮 دور @${p.name}\nخمّن كلمتك السرية (5 أحرف) — لديك 6 محاولات`, [p]);
		this.armIdle();
	}
	armIdle() {
		this.cancel(this.cur.idle);
		this.cur.idle = this.later(T(100000), () => this.idleOut());
	}
	async idleOut() {
		if (!this.cur || this.cur.done) return;
		const id = this.cur.id;
		this.cur.done = true;
		this.stats[id].attempts.push(7);
		await this.io.send(`⏰ ${this.name(id)} تأخر كثيرًا. كلمته كانت: ${this.words[id].shown} (0 نقطة)`);
		this.later(T(1500), () => this.nextTurn());
	}
	render() {
		return this.cur.guesses.map(g => `${g.marks.map(m => E[m]).reverse().join("")}  ${g.word}`).join("\n");
	}
	async onMessage(ev) {
		if (!this.cur || this.cur.done || String(ev.senderID) !== this.cur.id) return;
		const guess = clean(ev.body).replace(/\s/g, "");
		if (!/^[\u0621-\u064A]+$/.test(guess)) return;
		return this.run(async () => {
			if (!this.cur || this.cur.done) return;
			if (Array.from(guess).length !== 5) {
				if (this.cur.hinted < 2) { this.cur.hinted++; await this.io.send("⚠️ اكتب كلمة من 5 أحرف بالضبط."); }
				return;
			}
			if (this.cur.guesses.some(g => g.key === guess)) { await this.io.send("ℹ️ جرّبت هذه الكلمة من قبل."); return; }
			const w = this.words[this.cur.id];
			const marks = feedback(guess, w.key);
			this.cur.guesses.push({ key: guess, word: guess, marks });
			this.armIdle();
			const attempts = this.cur.guesses.length;
			const solved = marks.every(m => m === "g");
			const id = this.cur.id;

			if (solved) {
				this.cur.done = true; this.cancel(this.cur.idle);
				const pts = WORDLE_POINTS[attempts - 1];
				this.scores[id] += pts;
				this.stats[id].attempts.push(attempts); this.stats[id].solved++;
				if (attempts === 1) this.stats[id].firstTry++;
				const how = attempts === 1 ? "من أول محاولة! 🤯" : attempts === 2 ? "من المحاولة الثانية 🔥" : `في ${attempts} محاولات`;
				await this.io.send(`${this.render()}\n${ui.LINE}\n🎉 ${this.name(id)} حلّها ${how}\n+${pts} نقاط`);
				this.later(T(1800), () => this.nextTurn());
			}
			else if (attempts >= 6) {
				this.cur.done = true; this.cancel(this.cur.idle);
				this.stats[id].attempts.push(7);
				await this.io.send(`${this.render()}\n${ui.LINE}\n💀 انتهت محاولات ${this.name(id)}. كلمته: ${w.shown}`);
				this.later(T(1800), () => this.nextTurn());
			}
			else {
				await this.io.send(`${this.render()}\n(${attempts}/6)`);
			}
		});
	}
	async end() {
		const placements = this.players.map(p => {
			const att = this.stats[p.id].attempts.reduce((a, b) => a + b, 0);
			return { id: p.id, name: p.name, score: this.scores[p.id], tie: -att,
				note: `${this.stats[p.id].solved} كلمات · ${this.stats[p.id].firstTry} من أول محاولة` };
		});
		await this.finish(placements, { unit: "نقطة" });
	}
}

/* ————————————————— 5) القنبلة ————————————————— */
function lexKey(s) {
	let k = clean(s).replace(/\s/g, "");
	if (k.startsWith("ال") && k.length > 3) k = k.slice(2);
	return k;
}

const LEX = {};
for (const [name, c] of Object.entries(data.CATEGORIES)) LEX[name] = new Set(c.items.map(lexKey));

class Bomb extends Base {
	constructor(o) {
		super(o);
		this.alive = this.players.map(p => p.id);
		this.eliminated = []; // بالترتيب
		this.holder = null; this.cat = null; this.used = new Set();
		this.seconds = o.seconds || 5;
		this.canEdit = true; this.msg = null; this.turnToken = 0; this.warned = 0;
	}
	async start() {
		return this.run(async () => {
			await this.io.send(`${ui.head("💣", "BOMB", "آخر من يملك القنبلة يخسر")}\nستصلك القنبلة مع فئة، سمِّ عنصرًا منها قبل انتهاء ${this.seconds} ثوانٍ ثم تنتقل لغيرك.\nلا يمكن تكرار عنصر قيل سابقًا.\n${ui.LINE}\nاستعدوا… 💥`);
			this.holder = pick(this.alive);
			this.later(T(2500), () => this.turn());
		});
	}
	pickCategory() {
		const keys = Object.keys(data.CATEGORIES);
		for (let i = 0; i < 30; i++) {
			const k = pick(keys);
			const free = [...LEX[k]].filter(x => !this.used.has(k + ":" + x));
			if (free.length > 3) return k;
		}
		this.used.clear();
		return pick(keys);
	}
	bar(left) { return "🟥".repeat(left) + "⬜".repeat(Math.max(0, this.seconds - left)); }
	async turn() {
		if (this.finished) return;
		this.turnToken++;
		const token = this.turnToken;
		this.cat = this.pickCategory();
		const prompt = data.CATEGORIES[this.cat].prompt;
		const hp = this.name(this.holder);
		const body = (left) => `💣 القنبلة لدى @${hp}\n❓ سمِّ ${prompt}\n⏳ ${left}  ${this.bar(left)}`;
		this.msg = await this.io.send(body(this.seconds), [{ id: this.holder, name: hp }]);
		this.turnDeadline = Date.now() + T(this.seconds * 1000);
		this.tickLeft = this.seconds;

		const tick = () => {
			this.later(T(1000), async () => {
				if (this.finished || token !== this.turnToken) return;
				this.tickLeft--;
				if (this.tickLeft <= 0) return this.explode(token);
				if (this.canEdit && this.msg && this.msg.messageID) {
					const ok = await this.io.edit(this.msg.messageID, body(this.tickLeft));
					if (!ok) this.canEdit = false;
				}
				tick();
			});
		};
		tick();
	}
	async onMessage(ev) {
		if (this.finished || String(ev.senderID) !== String(this.holder)) return;
		const key = lexKey(ev.body);
		if (!key) return;
		return this.run(async () => {
			if (this.finished || String(ev.senderID) !== String(this.holder)) return;
			const inCat = LEX[this.cat].has(key);
			const used = this.used.has(this.cat + ":" + key);
			if (!inCat || used) {
				if (this.warned < 3) {
					this.warned++;
					await this.io.send(used ? "🔁 هذا العنصر قيل من قبل!" : "❌ ليست من هذه الفئة!");
				}
				return;
			}
			this.used.add(this.cat + ":" + key);
			this.turnToken++;               // يبطل مؤقت هذه الدورة
			this.warned = 0;
			const others = this.alive.filter(id => id !== this.holder);
			const prev = this.holder;
			this.holder = pick(others);
			await this.io.send(`✅ ${this.name(prev)} نجا! القنبلة انتقلت إلى ${this.name(this.holder)}`);
			this.later(T(900), () => this.turn());
		});
	}
	async explode(token) {
		if (this.finished || token !== this.turnToken) return;
		this.turnToken++;
		const lost = this.holder;
		this.alive = this.alive.filter(id => id !== lost);
		this.eliminated.push(lost);
		await this.io.send(`💥💥 انفجرت القنبلة على ${this.name(lost)}!`);
		if (this.alive.length <= 1) return this.end();
		this.holder = pick(this.alive);
		this.warned = 0;
		await this.io.send(`👥 المتبقون: ${this.alive.map(id => this.name(id)).join("، ")}`);
		this.later(T(2500), () => this.turn());
	}
	async end() {
		const order = this.alive.concat(this.eliminated.slice().reverse()); // الفائز أولًا
		const n = order.length;
		const placements = order.map((id, i) => ({ id, name: this.name(id), score: n - i, note: i === 0 ? "نجا حتى النهاية" : `خرج ${i === n - 1 ? "أولًا" : "في المركز " + (i + 1)}` }));
		await this.finish(placements, { unit: "مركز" });
	}
}

const ENGINES = { questions: Questions, compose: Compose, repeat: Repeat, wordle: Wordle, bomb: Bomb };

function createMatch(mode, opts) {
	const Engine = ENGINES[mode];
	if (!Engine) throw new Error("مود غير معروف: " + mode);
	return new Engine(opts);
}

module.exports = { MODES, modeFrom, createMatch, feedback, lexKey, LEX, clean };
