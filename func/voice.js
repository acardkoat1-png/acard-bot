/**
 * محرّك الأصوات — Acard Voice Engine
 * مسار الملف: func/voice.js
 *
 * المحرّك الأساسي: Microsoft Edge Neural TTS (مجاني، بلا مفتاح) عبر الحزمة node-edge-tts.
 * الاحتياطي: Google Translate TTS إن فشل الأول نهائيًا.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const https = require("https");
const ui = require("./ui.js");

let EdgeTTSCtor = null;
try {
	const mod = require("node-edge-tts");
	EdgeTTSCtor = mod.EdgeTTS || (mod.default && mod.default.EdgeTTS) || null;
}
catch (error) {
	console.log("[voice] الحزمة node-edge-tts غير مثبتة:", error.message);
}

/*
 * الأصوات. rate = السرعة ، pitch = النبرة (سالب = أغلظ ، موجب = أرق).
 * الأرقام تقريبية وتُعدَّل من هنا إن أردت صوتًا أغلظ أو أنعم.
 */
const VOICES = {
	jamal: { id: "ar-MA-JamalNeural", lang: "ar-MA", label: "جمال", desc: "مغربي ثخين وواثق", rate: "default", pitch: "default" },
	shakir: { id: "ar-EG-ShakirNeural", lang: "ar-EG", label: "شاكر", desc: "مصري خفيف الظل", rate: "default", pitch: "default" },
	alpha: { id: "ar-SA-HamedNeural", lang: "ar-SA", label: "الألفا", desc: "رجل قوي بصوت ثخين وشخصية قوية", rate: "-8%", pitch: "-14Hz" },
	laith: { id: "ar-SY-LaithNeural", lang: "ar-SY", label: "ليث", desc: "شامي شاب", rate: "default", pitch: "default" },
	shy: { id: "ar-SY-LaithNeural", lang: "ar-SY", label: "الخجول", desc: "ولد ناعم خجول بصوت رقيق", rate: "+4%", pitch: "+55Hz" },
	salma: { id: "ar-EG-SalmaNeural", lang: "ar-EG", label: "سلمى", desc: "مصرية دافئة", rate: "default", pitch: "default" },
	mouna: { id: "ar-MA-MounaNeural", lang: "ar-MA", label: "منى", desc: "مغربية ساحرة", rate: "default", pitch: "default" },
	velvet: { id: "ar-SA-ZariyahNeural", lang: "ar-SA", label: "المخملي", desc: "صوت أنثوي فاتن وهادئ", rate: "-12%", pitch: "-4Hz" },
	// أسماء قديمة للتوافق
	hamed: { id: "ar-SA-HamedNeural", lang: "ar-SA", label: "حامد", desc: "خليجي عميق", rate: "default", pitch: "default" },
	zariyah: { id: "ar-SA-ZariyahNeural", lang: "ar-SA", label: "زارية", desc: "خليجي ناعم", rate: "default", pitch: "default" },
	amany: { id: "ar-SY-AmanyNeural", lang: "ar-SY", label: "أماني", desc: "شامية", rate: "default", pitch: "default" }
};

const DEFAULT_VOICE = "jamal";

const ARABIC_DIGITS = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };

function toLatinDigits(text) {
	return String(text).replace(/[٠-٩]/g, d => ARABIC_DIGITS[d] || d);
}

function sanitize(text, maxLength = 300) {
	let value = toLatinDigits(String(text || ""))
		.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "")
		.replace(/https?:\/\/\S+/g, "")
		.replace(/\s+/g, " ")
		.trim();
	if (value.length > maxLength) value = value.slice(0, maxLength) + "…";
	return value;
}

function sleep(ms) {
	return new Promise(resolve => setTimeout(resolve, ms));
}

async function withTimeout(promise, ms, label) {
	let timer;
	const guard = new Promise((resolve, reject) => {
		timer = setTimeout(() => reject(new Error(`${label} timeout`)), ms);
	});
	try {
		return await Promise.race([promise, guard]);
	}
	finally {
		clearTimeout(timer);
	}
}


/* ————————————————— ElevenLabs (الجودة الأعلى — اختياري) ————————————————— */
/*
 * يعمل فقط إذا وُضع المفتاح في المتغيّر ELEVENLABS_API_KEY على Railway.
 * وإلا (أو عند أي فشل / تجاوز الحد الشهري) يرجع تلقائيًا إلى Edge ثم Google.
 * يختار البوت لكل صوت في المتجر أنسب صوت جاهز في حسابك (حسب الجنس والعمر والوصف) ويحفظ الاختيار.
 */
const eStore = ui.makeStore("elevenVoices.json", { map: {}, usage: { month: "", chars: 0 } });
const ELEVEN_MAX_CHARS = 220;
let elevenPausedUntil = 0;
let mapFailedAt = 0;

// مواصفات كل صوت: الجنس والأعمار والكلمات الدالة + إعدادات النبرة
const SLOTS = {
	jamal: { gender: "male", ages: ["middle_aged"], words: ["deep", "confident", "authoritative", "professional", "calm"], st: 0.5, style: 0.1, speed: 1.0 },
	shakir: { gender: "male", ages: ["young", "middle_aged"], words: ["casual", "friendly", "playful", "cheeky", "conversational"], st: 0.4, style: 0.25, speed: 1.05 },
	alpha: { gender: "male", ages: ["middle_aged", "old"], words: ["deep", "raspy", "gravelly", "strong", "intense", "authoritative", "serious"], st: 0.6, style: 0.2, speed: 0.95 },
	laith: { gender: "male", ages: ["young"], words: ["energetic", "friendly", "upbeat", "casual"], st: 0.45, style: 0.2, speed: 1.0 },
	shy: { gender: "female", ages: ["young"], words: ["soft", "gentle", "sweet", "cute", "playful", "bright"], st: 0.35, style: 0.35, speed: 1.05 },
	salma: { gender: "female", ages: ["middle_aged", "young"], words: ["warm", "friendly", "calm", "pleasant"], st: 0.5, style: 0.15, speed: 1.0 },
	mouna: { gender: "female", ages: ["young"], words: ["pleasant", "bright", "upbeat", "charming"], st: 0.45, style: 0.2, speed: 1.0 },
	velvet: { gender: "female", ages: ["middle_aged", "young"], words: ["sultry", "seductive", "velvety", "husky", "soft", "warm", "smooth"], st: 0.5, style: 0.3, speed: 0.92 }
};
const SLOT_ORDER = ["alpha", "velvet", "shy", "jamal", "shakir", "laith", "salma", "mouna"];

function elevenKey() { return process.env.ELEVENLABS_API_KEY || ""; }
function elevenEnabled() { return !!elevenKey(); }
function elevenModel() { return process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2"; }
function elevenCap() { return Number(process.env.ELEVENLABS_MONTHLY_CHARS) || 9000; }

function defaultHttp({ method, host, path: reqPath, headers, body, timeout }) {
	return new Promise((resolve, reject) => {
		const req = https.request({ method, host, path: reqPath, headers, timeout: timeout || 20000 }, (res) => {
			const chunks = [];
			res.on("data", (c) => chunks.push(c));
			res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, buffer: Buffer.concat(chunks) }));
		});
		req.on("error", reject);
		req.on("timeout", () => req.destroy(new Error("ElevenLabs timeout")));
		if (body) req.write(body);
		req.end();
	});
}
let httpImpl = defaultHttp;

function usageNow() {
	const month = new Date().toISOString().slice(0, 7);
	if (eStore.data.usage.month !== month) { eStore.data.usage = { month, chars: 0 }; eStore.save(); }
	return eStore.data.usage;
}

function scoreVoice(v, spec) {
	const L = v.labels || {};
	let s = 0;
	if (String(L.gender || "").toLowerCase() === spec.gender) s += 10; else s -= 20;
	const age = String(L.age || "").toLowerCase().replace(/[ -]/g, "_");
	if (spec.ages.includes(age)) s += 4;
	const text = `${L.descriptive || ""} ${L.description || ""} ${L.use_case || ""} ${v.description || ""}`.toLowerCase();
	for (const w of spec.words) if (text.includes(w)) s += 2;
	if (v.category === "premade") s += 1;
	return s;
}

function assignVoices(list, existing) {
	const map = { ...existing };
	const used = new Set(Object.values(map).map(x => x.id));
	for (const slot of SLOT_ORDER) {
		if (map[slot]) continue;
		let best = null, bestScore = -1e9;
		for (const v of list) {
			if (!v.voice_id || used.has(v.voice_id)) continue;
			const sc = scoreVoice(v, SLOTS[slot]);
			if (sc > bestScore) { bestScore = sc; best = v; }
		}
		if (best) { map[slot] = { id: best.voice_id, name: best.name || best.voice_id }; used.add(best.voice_id); }
	}
	return map;
}

async function fetchVoiceList() {
	const headers = { "xi-api-key": elevenKey(), Accept: "application/json" };
	for (const p of ["/v2/voices?page_size=100", "/v1/voices"]) {
		try {
			const res = await httpImpl({ method: "GET", host: "api.elevenlabs.io", path: p, headers, timeout: 15000 });
			if (res.status !== 200) continue;
			const data = JSON.parse(res.buffer.toString("utf8"));
			if (Array.isArray(data.voices) && data.voices.length) {
				const premade = data.voices.filter(v => v.category === "premade");
				return premade.length >= 4 ? premade : data.voices;
			}
		}
		catch (error) { /* جرّب المسار التالي */ }
	}
	return null;
}

async function ensureMap() {
	const missing = SLOT_ORDER.some(k => !eStore.data.map[k]);
	if (!missing) return eStore.data.map;
	if (Date.now() - mapFailedAt < 60000) return eStore.data.map;
	const list = await fetchVoiceList();
	if (!list) { mapFailedAt = Date.now(); return eStore.data.map; }
	eStore.data.map = assignVoices(list, eStore.data.map);
	eStore.save();
	return eStore.data.map;
}

async function generateEleven({ text, voiceKey, filePath }) {
	if (!elevenEnabled()) throw new Error("ElevenLabs غير مفعّل");
	const spec = SLOTS[voiceKey];
	if (!spec) throw new Error("لا يوجد صوت ElevenLabs لهذا الاسم");
	if (Date.now() < elevenPausedUntil) throw new Error("ElevenLabs موقوف مؤقتًا");
	if (text.length > ELEVEN_MAX_CHARS) text = text.slice(0, ELEVEN_MAX_CHARS);
	const usage = usageNow();
	if (usage.chars + text.length > elevenCap()) throw new Error("تجاوز الحد الشهري لـ ElevenLabs");

	const map = await ensureMap();
	const entry = map && map[voiceKey];
	if (!entry) throw new Error("تعذّر اختيار صوت ElevenLabs");

	const body = JSON.stringify({
		text,
		model_id: elevenModel(),
		voice_settings: { stability: spec.st, similarity_boost: 0.75, style: spec.style, use_speaker_boost: true, speed: spec.speed }
	});
	const res = await withTimeout(httpImpl({
		method: "POST",
		host: "api.elevenlabs.io",
		path: `/v1/text-to-speech/${entry.id}?output_format=mp3_44100_64`,
		headers: { "xi-api-key": elevenKey(), "Content-Type": "application/json", Accept: "audio/mpeg", "Content-Length": Buffer.byteLength(body) },
		body,
		timeout: 25000
	}), 30000, "ElevenLabs");

	if (res.status !== 200) {
		if ([401, 402, 403, 429].includes(res.status)) elevenPausedUntil = Date.now() + 10 * 60 * 1000;
		let detail = "";
		try { detail = JSON.parse(res.buffer.toString("utf8")).detail; detail = typeof detail === "string" ? detail : (detail && detail.message) || ""; } catch (e) { /* تجاهل */ }
		throw new Error(`ElevenLabs HTTP ${res.status}${detail ? " — " + detail : ""}`);
	}
	if (res.buffer.length < 1200) throw new Error("رد ElevenLabs فارغ");
	fs.writeFileSync(filePath, res.buffer);
	usage.chars += text.length;
	eStore.save();
	return filePath;
}

function elevenStatus() {
	const usage = usageNow();
	return {
		enabled: elevenEnabled(),
		model: elevenModel(),
		used: usage.chars,
		cap: elevenCap(),
		paused: Date.now() < elevenPausedUntil,
		map: eStore.data.map
	};
}

async function elevenRefresh() {
	eStore.data.map = {};
	mapFailedAt = 0;
	return ensureMap();
}

function elevenSet(slot, voiceId, name) {
	if (!SLOTS[slot]) return false;
	eStore.data.map[slot] = { id: String(voiceId), name: name || String(voiceId) };
	eStore.save();
	return true;
}

/* ————————————————— التوليد ————————————————— */
async function generateEdge({ text, voiceKey, filePath, rate, pitch }) {
	if (!EdgeTTSCtor) throw new Error("Edge TTS غير متاح");
	const voice = VOICES[voiceKey] || VOICES[DEFAULT_VOICE];

	const tts = new EdgeTTSCtor({
		voice: voice.id,
		lang: voice.lang,
		outputFormat: "audio-24khz-48kbitrate-mono-mp3",
		rate: rate || voice.rate || "default",
		pitch: pitch || voice.pitch || "default",
		timeout: 20000
	});

	await withTimeout(tts.ttsPromise(text, filePath), 25000, "Edge TTS");
	const size = fs.statSync(filePath).size;
	if (size < 1200) throw new Error("ملف صوت فارغ");
	return filePath;
}

async function generateGoogle({ text, filePath }) {
	const https = require("https");
	const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text.slice(0, 200))}&tl=ar&client=tw-ob`;
	return new Promise((resolve, reject) => {
		const request = https.get(url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }, timeout: 20000 }, (response) => {
			if (response.statusCode !== 200) {
				response.resume();
				return reject(new Error(`Google HTTP ${response.statusCode}`));
			}
			const chunks = [];
			response.on("data", (chunk) => chunks.push(chunk));
			response.on("end", () => {
				const buffer = Buffer.concat(chunks);
				if (buffer.length < 800) return reject(new Error("رد Google فارغ"));
				fs.writeFileSync(filePath, buffer);
				resolve(filePath);
			});
		});
		request.on("error", reject);
		request.on("timeout", () => { request.destroy(new Error("Google timeout")); });
	});
}

/**
 * يولّد ملفًا صوتيًا ويعيد مساره. يجرّب Edge ثلاث مرات ثم Google.
 * options: { text, voiceKey, filePath, rate?, pitch? }
 */
async function synthesize({ text, voiceKey, filePath, rate, pitch }) {
	const clean = sanitize(text);
	if (!clean) throw new Error("النص فارغ");
	fs.mkdirSync(path.dirname(filePath), { recursive: true });

	if (elevenEnabled() && SLOTS[voiceKey]) {
		try {
			return await generateEleven({ text: clean, voiceKey, filePath });
		}
		catch (error) {
			console.log("[voice] ElevenLabs فشل → Edge:", error.message);
		}
	}

	let lastError = null;
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			return await generateEdge({ text: clean, voiceKey, filePath, rate, pitch });
		}
		catch (error) {
			lastError = error;
			await sleep(600 + attempt * 600);
		}
	}

	console.log("[voice] Edge فشل → Google:", lastError ? lastError.message : "?");
	try {
		return await generateGoogle({ text: clean, filePath });
	}
	catch (error) {
		throw new Error(`تعذّر توليد الصوت (${lastError ? lastError.message : "?"} / ${error.message})`);
	}
}

function cleanup(filePath, delay = 20000) {
	setTimeout(() => {
		try { fs.unlinkSync(filePath); }
		catch (error) { /* تجاهل */ }
	}, delay);
}

function voiceInfo(voiceKey) {
	return VOICES[voiceKey] || VOICES[DEFAULT_VOICE];
}

function isValidVoice(voiceKey) {
	return Object.prototype.hasOwnProperty.call(VOICES, String(voiceKey));
}

module.exports = {
	VOICES, DEFAULT_VOICE, voiceInfo, isValidVoice, synthesize, cleanup, sanitize, toLatinDigits,
	elevenStatus, elevenRefresh, elevenSet, SLOT_ORDER,
	__setHttp: (fn) => { httpImpl = fn || defaultHttp; elevenPausedUntil = 0; mapFailedAt = 0; }
};
