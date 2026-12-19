/**
 * أحداث الغرف — يتابع انضمام ومغادرة الأعضاء في غرف البارتي ويحدّث ذاكرة الغرفة
 * مسار الملف: scripts/events/acardPartyEvents.js
 */
const rooms = require("../../func/rooms.js");

module.exports = {
	config: {
		name: "acardPartyEvents",
		version: "1.0",
		author: "Acard",
		category: "events"
	},

	onStart: async ({ api, event, usersData }) => {
		const type = event.logMessageType;
		if (type !== "log:subscribe" && type !== "log:unsubscribe") return;
		const party = rooms.findByThread(event.threadID);
		if (!party) return;
		const botID = String(api.getCurrentUserID());

		if (type === "log:subscribe") {
			const added = (event.logMessageData && event.logMessageData.addedParticipants) || [];
			for (const p of added) {
				const id = String(p.userFbId);
				if (id === botID || party.members.some(m => m.id === id)) continue;
				let name = p.fullName || "لاعب";
				try { name = (await usersData.getName(id)) || name; } catch (e) { /* تجاهل */ }
				rooms.addMember(party, id, name);
			}
			return;
		}

		// log:unsubscribe
		const left = String((event.logMessageData && event.logMessageData.leftParticipantFbId) || "");
		if (!left) return;
		if (left === botID) { rooms.closeParty(party); return; } // أُخرج البوت: تُغلق الغرفة في الذاكرة
		rooms.removeMember(party, left);
		if (party.hostID === left) {
			if (party.members.length >= 1) {
				party.hostID = party.members[0].id;
				party.hostName = party.members[0].name;
				rooms.save();
				try { await api.sendMessage(`👑 غادر المضيف، المضيف الجديد: ${party.hostName}`, party.threadID); } catch (e) { /* تجاهل */ }
			}
			else rooms.closeParty(party);
		}
	}
};
