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

module.exports = { VOICES, DEFAULT_VOICE, voiceInfo, isValidVoice, synthesize, cleanup, sanitize, toLatinDigits };
