const axios = require("axios");
const moment = require("moment-timezone");
const Canvas = require("canvas");
const fs = require("fs-extra");

Canvas.registerFont(__dirname + "/assets/font/BeVietnamPro-SemiBold.ttf", { family: "BeVietnamPro-SemiBold" });
Canvas.registerFont(__dirname + "/assets/font/BeVietnamPro-Regular.ttf", { family: "BeVietnamPro-Regular" });

function convertFtoC(F) { return Math.floor((F - 32) / 1.8); }
function formatHours(hours) { return moment(hours).tz("Asia/Ho_Chi_Minh").format("HH[h]mm[p]"); }

module.exports = {
	config: {
		name: "weather",
		version: "2.0",
		author: "Acard",
		countDown: 5,
		role: 0,
		description: { ar: "عرض توقعات الطقس الحالية والأيام القادمة" },
		category: "ai",
		guide: { ar: "{pn} <المدينة>" },
		envGlobal: { weatherApiKey: "" }
	},
