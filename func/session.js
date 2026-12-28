/**
 * حفظ جلسة فيسبوك (fbstate) المتجددة داخل database/data
 * فيسبوك يغيّر الكوكيز أثناء العمل، فنحفظ آخر نسخة ونستعملها عند إعادة التشغيل.
 * إذا غيّرت ACCOUNT_B64 تُستعمل القيمة الجديدة وتُهمل النسخة المحفوظة.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const FILE = path.join(ROOT, "database", "data", "session.json");
const ACCOUNT = path.join(ROOT, "account.txt");
let timer = null;

/** تُستدعى مرة واحدة بعد كتابة account.txt من المتغيّر */
function rememberSource() {
	try {
		process.env.ACARD_SESSION_SOURCE = crypto.createHash("sha256").update(fs.readFileSync(ACCOUNT)).digest("hex");
	}
	catch (e) { /* لا يوجد account.txt */ }
}

/** تُستدعى قبل كل تشغيل للبوت */
function restore() {
	try {
		const saved = JSON.parse(fs.readFileSync(FILE, "utf8"));
		if (saved.source !== process.env.ACARD_SESSION_SOURCE) return false;
		fs.writeFileSync(ACCOUNT, JSON.stringify(saved.cookies));
		console.log("[session] ✓ استعمال آخر جلسة محفوظة");
		return true;
	}
	catch (e) {
		return false;
	}
}

function save(api) {
	try {
		const cookies = api.getAppState();
		if (!["c_user", "xs"].every(key => cookies.some(c => c.key === key && c.value))) return;
		fs.mkdirSync(path.dirname(FILE), { recursive: true });
		fs.writeFileSync(FILE + ".tmp", JSON.stringify({ source: process.env.ACARD_SESSION_SOURCE, cookies }));
		fs.renameSync(FILE + ".tmp", FILE);
	}
	catch (e) {
		console.log("[session] تعذّر حفظ الجلسة:", e.message);
	}
}

function start(api) {
	stop();
	save(api);
	timer = setInterval(() => save(api), 10 * 60 * 1000);
}

function stop() {
	clearInterval(timer);
}

module.exports = { rememberSource, restore, save, start, stop };
